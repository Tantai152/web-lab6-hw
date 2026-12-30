/**
 * Hardened Streamable HTTP entrypoint for the Web-Dev MCP Server.
 *
 * Security boundaries:
 *  - ALWAYS binds to 127.0.0.1 (loopback). MCP_HTTP_HOST is ignored if it is
 *    anything other than a loopback address.
 *  - Every request except `GET /health` must present an `Origin` header that
 *    exactly matches the allowlist (`MCP_ALLOWED_ORIGINS`); otherwise → 403.
 *  - Request bodies are capped at 1 MiB; malformed requests never crash.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createMcpHandler, type McpHttpHandler } from "@modelcontextprotocol/server";
import { createMcpServer, SERVER_NAME, SERVER_VERSION } from "./server.js";
import { logger } from "./utils/logger.js";

export const LOOPBACK_HOST = "127.0.0.1";
export const DEFAULT_PORT = 3100;
export const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];
const MAX_BODY_BYTES = 1_048_576;
const MCP_PATH = "/mcp";
const HEALTH_PATH = "/health";

export interface HttpServerConfig {
  port: number;
  allowedOrigins: Set<string>;
}

function parseAllowedOrigins(raw: string | undefined): Set<string> {
  const list = (raw ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter((origin) => origin.length > 0);
  const effective = list.length > 0 ? list : DEFAULT_ALLOWED_ORIGINS;
  return new Set(effective);
}

function parsePort(raw: string | undefined): number {
  if (!raw) return DEFAULT_PORT;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    logger.warn("Invalid MCP_HTTP_PORT; falling back to default", {
      configured: raw,
      fallback: DEFAULT_PORT,
    });
    return DEFAULT_PORT;
  }
  return value;
}

export function resolveHttpConfig(env: NodeJS.ProcessEnv = process.env): HttpServerConfig {
  const requestedHost = env.MCP_HTTP_HOST;
  if (requestedHost && requestedHost !== LOOPBACK_HOST) {
    logger.warn("MCP_HTTP_HOST ignored: server always binds to loopback", {
      requestedHost,
      enforcedHost: LOOPBACK_HOST,
    });
  }
  return {
    port: parsePort(env.MCP_HTTP_PORT),
    allowedOrigins: parseAllowedOrigins(env.MCP_ALLOWED_ORIGINS),
  };
}

function applyCorsHeaders(res: ServerResponse, origin: string): void {
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
  origin?: string,
): void {
  if (origin) applyCorsHeaders(res, origin);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage, limit: number): Promise<Buffer | "too-large"> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
    total += buf.length;
    if (total > limit) return "too-large";
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function toRequestHeaders(req: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const v of value) headers.append(key, v);
    } else {
      headers.set(key, value);
    }
  }
  return headers;
}

/** Create the HTTP server (not yet listening). Exported for tests. */
export function createHttpServer(
  config: HttpServerConfig = resolveHttpConfig(),
  handler?: McpHttpHandler,
): { server: Server; handler: McpHttpHandler } {
  const mcpHandler: McpHttpHandler =
    handler ??
    createMcpHandler(() => createMcpServer(), {
      legacy: "stateless",
      logger: {
        debug: (message?: unknown) => logger.debug("sdk", { detail: String(message ?? "") }),
        warn: (message?: unknown) => logger.warn("sdk", { detail: String(message ?? "") }),
      },
      onerror: (error) => logger.error("MCP HTTP handler error", { message: error.message }),
    });

  const server = createServer((req, res) => {
    void handleRequest(req, res, config, mcpHandler).catch((error: unknown) => {
      logger.error("Unhandled HTTP request error", {
        message: error instanceof Error ? error.message : String(error),
      });
      if (!res.headersSent) {
        sendJson(res, 500, { error: "internal_error", message: "Internal server error." });
      } else {
        res.end();
      }
    });
  });

  return { server, handler: mcpHandler };
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  config: HttpServerConfig,
  mcpHandler: McpHttpHandler,
): Promise<void> {
  const method = (req.method ?? "GET").toUpperCase();
  const url = new URL(req.url ?? "/", `http://${LOOPBACK_HOST}:${config.port}`);
  const pathname = url.pathname;

  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");

  // ---- /health: open liveness probe, never touches MCP or env values ----
  if (pathname === HEALTH_PATH) {
    if (method !== "GET" && method !== "HEAD") {
      sendJson(res, 405, { error: "method_not_allowed" });
      return;
    }
    sendJson(res, 200, {
      status: "ok",
      service: SERVER_NAME,
      version: SERVER_VERSION,
      transport: "streamable-http",
      bind: LOOPBACK_HOST,
      path: MCP_PATH,
    });
    return;
  }

  // ---- Origin allowlist: mandatory before anything reaches MCP ----
  const rawOrigin = req.headers.origin;
  const origin = typeof rawOrigin === "string" ? rawOrigin.trim().replace(/\/+$/, "") : "";
  if (origin.length === 0 || !config.allowedOrigins.has(origin)) {
    logger.warn("Rejected request with missing or disallowed Origin", {
      method,
      path: pathname,
      origin: origin.length > 0 ? origin : "[missing]",
    });
    sendJson(res, 403, {
      error: "forbidden",
      message: "Origin header is missing or not in the allowlist.",
    });
    return;
  }

  // CORS preflight for allowlisted browser origins.
  if (method === "OPTIONS") {
    applyCorsHeaders(res, origin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-Id",
    );
    res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id, Mcp-Protocol-Version");
    res.setHeader("Access-Control-Max-Age", "600");
    res.statusCode = 204;
    res.end();
    return;
  }

  if (pathname !== MCP_PATH) {
    sendJson(res, 404, { error: "not_found", message: `Use ${MCP_PATH} or ${HEALTH_PATH}.` }, origin);
    return;
  }

  if (method !== "POST" && method !== "GET" && method !== "DELETE") {
    sendJson(res, 405, { error: "method_not_allowed" }, origin);
    return;
  }

  let body: string | undefined;
  if (method === "POST") {
    const raw = await readBody(req, MAX_BODY_BYTES);
    if (raw === "too-large") {
      sendJson(res, 413, { error: "payload_too_large" }, origin);
      return;
    }
    body = raw.toString("utf8");
  }

  const request = new Request(url, {
    method,
    headers: toRequestHeaders(req),
    ...(body !== undefined ? { body } : {}),
  });

  let response: Response;
  try {
    response = await mcpHandler.fetch(request);
  } catch (error) {
    logger.error("MCP handler.fetch threw", {
      message: error instanceof Error ? error.message : String(error),
    });
    sendJson(res, 500, { error: "internal_error" }, origin);
    return;
  }

  applyCorsHeaders(res, origin);
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === "access-control-allow-origin") return;
    if (key.toLowerCase() === "vary") return;
    res.setHeader(key, value);
  });
  res.statusCode = response.status;
  const buffer = Buffer.from(await response.arrayBuffer());
  res.end(buffer);
}

export interface RunningHttpServer {
  server: Server;
  handler: McpHttpHandler;
  port: number;
  host: string;
  close(): Promise<void>;
}

/** Start listening on 127.0.0.1:<port>. */
export function startHttpServer(
  config: HttpServerConfig = resolveHttpConfig(),
  handler?: McpHttpHandler,
): Promise<RunningHttpServer> {
  const { server, handler: mcpHandler } = createHttpServer(config, handler);

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, LOOPBACK_HOST, () => {
      server.removeListener("error", reject);
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : config.port;
      logger.info("MCP server listening over Streamable HTTP", {
        host: LOOPBACK_HOST,
        port,
        path: MCP_PATH,
        health: HEALTH_PATH,
        allowedOrigins: Array.from(config.allowedOrigins),
      });
      resolve({
        server,
        handler: mcpHandler,
        port,
        host: LOOPBACK_HOST,
        close: async () => {
          await new Promise<void>((done) => {
            server.close(() => done());
            server.closeAllConnections?.();
          });
          await mcpHandler.close();
        },
      });
    });
  });
}

async function main(): Promise<void> {
  const config = resolveHttpConfig();
  let running: RunningHttpServer;
  try {
    running = await startHttpServer(config);
  } catch (error) {
    logger.error("Failed to start HTTP server", {
      message: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
    return;
  }

  let closing = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (closing) return;
    closing = true;
    logger.info("Shutting down HTTP server", { signal });
    try {
      await running.close();
    } catch (error) {
      logger.warn("Error while shutting down HTTP server", {
        message: error instanceof Error ? error.message : String(error),
      });
    }
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("uncaughtException", (error) => {
    logger.error("Uncaught exception in HTTP server", { message: error.message });
  });
  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled rejection in HTTP server", {
      message: reason instanceof Error ? reason.message : String(reason),
    });
  });
}

const invokedPath = process.argv[1];
if (invokedPath && import.meta.url === pathToFileURL(path.resolve(invokedPath)).href) {
  void main();
}
