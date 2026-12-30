/**
 * stdio entrypoint for the Web-Dev MCP Server.
 *
 * Protocol rule: `stdout` carries ONLY valid JSON-RPC frames written by the
 * MCP transport. Every diagnostic line goes through `logger` → `stderr`.
 * Do not use `console.log` in this package.
 */
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createMcpServer, SERVER_NAME, SERVER_VERSION } from "./server.js";
import { logger } from "./utils/logger.js";

function main(): void {
  logger.info("Starting MCP server over stdio", {
    name: SERVER_NAME,
    version: SERVER_VERSION,
    transport: "stdio",
  });

  // serveStdio owns the era negotiation (modern 2026-07-28 opening or legacy
  // 2025 initialize) and pins one McpServer instance per connection.
  const handle = serveStdio(() => createMcpServer(), {
    onerror: (error) => {
      logger.error("stdio transport error", { message: error.message });
    },
  });

  let closing = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (closing) return;
    closing = true;
    logger.info("Shutting down stdio server", { signal });
    try {
      await handle.close();
    } catch (error) {
      logger.warn("Error while closing stdio transport", {
        message: error instanceof Error ? error.message : String(error),
      });
    }
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  // stdin EOF closes the transport and the process exits naturally.
  process.stdout.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EPIPE") {
      logger.info("stdout pipe closed by client; exiting");
      process.exit(0);
    }
    logger.error("stdout stream error", { message: error.message });
  });

  process.on("uncaughtException", (error) => {
    logger.error("Uncaught exception in stdio server", { message: error.message });
    process.exit(1);
  });
  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled rejection in stdio server", {
      message: reason instanceof Error ? reason.message : String(reason),
    });
  });
}

main();
