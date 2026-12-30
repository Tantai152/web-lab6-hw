/**
 * stderr-only structured logger for the MCP server.
 *
 * In `stdio` transport mode `stdout` is reserved exclusively for JSON-RPC
 * frames, so every diagnostic line MUST be written to `stderr`. This module
 * never touches `console.log`, `console.info`, or `process.stdout`.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function resolveLevel(): LogLevel {
  const raw = (process.env.MCP_LOG_LEVEL ?? "info").toLowerCase();
  if (raw === "debug" || raw === "info" || raw === "warn" || raw === "error") {
    return raw;
  }
  return "info";
}

let currentLevel: LogLevel = resolveLevel();

export function setLogLevel(level: LogLevel): void {
  currentLevel = level;
}

/** Write a single line to stderr. Never writes to stdout. */
function writeLine(line: string): void {
  process.stderr.write(`${line}\n`);
}

function emit(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[currentLevel]) {
    return;
  }
  const entry = {
    ts: new Date().toISOString(),
    level,
    component: "mcp-server",
    message,
    ...(meta ? { meta: redact(meta) } : {}),
  };
  writeLine(JSON.stringify(entry));
}

/** Shallow redaction of obviously sensitive values before logging. */
function redact(meta: Record<string, unknown>): Record<string, unknown> {
  const SENSITIVE_KEY = /(secret|token|password|passwd|api[_-]?key|authorization|cookie)/i;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    out[key] = SENSITIVE_KEY.test(key) ? "[REDACTED]" : value;
  }
  return out;
}

export const logger = {
  debug(message: string, meta?: Record<string, unknown>): void {
    emit("debug", message, meta);
  },
  info(message: string, meta?: Record<string, unknown>): void {
    emit("info", message, meta);
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    emit("warn", message, meta);
  },
  error(message: string, meta?: Record<string, unknown>): void {
    emit("error", message, meta);
  },
};
