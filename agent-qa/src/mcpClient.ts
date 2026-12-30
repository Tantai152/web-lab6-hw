/**
 * Tiny MCP stdio client used by agent-qa to call the hw-2 MCP server as a real
 * subprocess. It speaks newline-delimited JSON-RPC 2.0 over stdin/stdout and
 * never reads logs from stdout (server diagnostics arrive on stderr).
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ToolInput, ToolOutput } from "./toolLoopAgent.js";

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, "..", "..");

export function resolveRepoRoot(): string {
  return REPO_ROOT;
}

/** Path to the compiled MCP stdio entrypoint (mcp-server/dist/stdio.js). */
export function resolveMcpServerScript(): string {
  return path.join(REPO_ROOT, "mcp-server", "dist", "stdio.js");
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: NodeJS.Timeout;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: unknown;
  error?: { code?: number; message?: string; data?: unknown };
}

interface CallToolResult {
  isError?: boolean;
  content?: Array<{ type?: string; text?: string }>;
  structuredContent?: ToolOutput;
}

export interface McpStdioClientOptions {
  serverScript?: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  requestTimeoutMs?: number;
}

export class McpStdioClient {
  private readonly options: Required<McpStdioClientOptions>;
  private child: ChildProcessWithoutNullStreams | null = null;
  private buffer = "";
  private nextId = 1;
  private readonly pending = new Map<number, PendingRequest>();
  private stderrTail = "";
  private exited = false;

  constructor(options: McpStdioClientOptions = {}) {
    this.options = {
      serverScript: options.serverScript ?? resolveMcpServerScript(),
      cwd: options.cwd ?? REPO_ROOT,
      env: options.env ?? process.env,
      requestTimeoutMs: options.requestTimeoutMs ?? 30_000,
    };
  }

  get stderrDiagnostics(): string {
    return this.stderrTail;
  }

  async connect(): Promise<void> {
    if (this.child) return;
    if (!existsSync(this.options.serverScript)) {
      throw new Error(
        `MCP server build not found at ${this.options.serverScript}. Run "npm run build" in mcp-server/ first.`,
      );
    }

    this.child = spawn(process.execPath, [this.options.serverScript], {
      cwd: this.options.cwd,
      env: { ...this.options.env, MCP_LOG_LEVEL: this.options.env.MCP_LOG_LEVEL ?? "warn" },
      stdio: ["pipe", "pipe", "pipe"],
    });

    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", (chunk: string) => this.onStdout(chunk));

    this.child.stderr.setEncoding("utf8");
    this.child.stderr.on("data", (chunk: string) => {
      // Keep only a short tail for diagnostics; never echo to stdout.
      this.stderrTail = `${this.stderrTail}${chunk}`.slice(-4000);
    });

    this.child.on("error", (error) => {
      this.failAllPending(new Error(`MCP server process error: ${error.message}`));
    });
    this.child.on("exit", (code, signal) => {
      this.exited = true;
      this.failAllPending(
        new Error(
          `MCP server exited unexpectedly (code=${code ?? "null"}, signal=${signal ?? "null"}).`,
        ),
      );
    });

    await this.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "hw-2-agent-qa", version: "1.0.0" },
    });
    this.notify("notifications/initialized", {});
  }

  async listTools(): Promise<Array<{ name: string; description?: string }>> {
    const result = (await this.request("tools/list", {})) as {
      tools?: Array<{ name: string; description?: string }>;
    };
    return result.tools ?? [];
  }

  async callTool(name: string, args: ToolInput): Promise<ToolOutput> {
    const raw = (await this.request("tools/call", { name, arguments: args })) as CallToolResult;
    const text = raw.content?.find((c) => c.type === "text")?.text ?? "";
    if (raw.isError) {
      throw new Error(text || `Tool ${name} returned an error frame.`);
    }
    if (raw.structuredContent && typeof raw.structuredContent === "object") {
      return raw.structuredContent;
    }
    if (text.length > 0) {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as ToolOutput;
      }
    }
    return {};
  }

  async close(): Promise<void> {
    const child = this.child;
    this.child = null;
    if (!child || this.exited) return;
    await new Promise<void>((resolve) => {
      const done = (): void => resolve();
      child.once("exit", done);
      try {
        child.stdin.end();
      } catch {
        // ignore
      }
      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // ignore
        }
      }, 1000);
      timer.unref?.();
      // Resolve immediately after ending stdin; the child exits on EOF.
      setTimeout(done, 150).unref?.();
    });
  }

  // ------------------------------------------------------------------

  private notify(method: string, params: Record<string, unknown>): void {
    this.write({ jsonrpc: "2.0", method, params });
  }

  private request(method: string, params: Record<string, unknown>): Promise<unknown> {
    const child = this.child;
    if (!child || this.exited) {
      return Promise.reject(new Error("MCP client is not connected."));
    }
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timed out waiting for MCP response to ${method} (id=${id}).`));
      }, this.options.requestTimeoutMs);
      timer.unref?.();
      this.pending.set(id, { resolve, reject, timer });
      this.write({ jsonrpc: "2.0", id, method, params });
    });
  }

  private write(payload: Record<string, unknown>): void {
    const child = this.child;
    if (!child) return;
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  private onStdout(chunk: string): void {
    this.buffer += chunk;
    let newlineIndex = this.buffer.indexOf("\n");
    while (newlineIndex !== -1) {
      const line = this.buffer.slice(0, newlineIndex).trim();
      this.buffer = this.buffer.slice(newlineIndex + 1);
      if (line.length > 0) this.handleLine(line);
      newlineIndex = this.buffer.indexOf("\n");
    }
  }

  private handleLine(line: string): void {
    let message: JsonRpcResponse;
    try {
      message = JSON.parse(line) as JsonRpcResponse;
    } catch {
      // stdout must only contain JSON-RPC frames; ignore anything else safely.
      return;
    }
    if (typeof message.id !== "number") return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    clearTimeout(pending.timer);
    if (message.error) {
      pending.reject(
        new Error(`MCP error ${message.error.code ?? ""}: ${message.error.message ?? "unknown error"}`),
      );
      return;
    }
    pending.resolve(message.result);
  }

  private failAllPending(error: Error): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      this.pending.delete(id);
    }
  }
}
