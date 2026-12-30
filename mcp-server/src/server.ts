import { McpServer } from "@modelcontextprotocol/server";
import { logger } from "./utils/logger.js";
import { ToolInputError, toolError, toolSuccess } from "./tools/shared.js";
import {
  runScanEnvSecrets,
  scanEnvSecretsInputSchema,
  scanEnvSecretsOutputSchema,
} from "./tools/scanEnvSecrets.js";
import {
  auditWcagRouteInputSchema,
  auditWcagRouteOutputSchema,
  runAuditWcagRoute,
} from "./tools/auditWcagRoute.js";
import {
  proposeA11yPatchInputSchema,
  proposeA11yPatchOutputSchema,
  runProposeA11yPatch,
} from "./tools/proposeA11yPatch.js";

export const SERVER_NAME = "hw-2-web-dev-mcp";
export const SERVER_VERSION = "1.0.0";

/** Convert any thrown value into a safe, human-readable error message. */
function describeError(error: unknown): string {
  if (error instanceof ToolInputError) return error.message;
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return "Unknown tool error.";
}

/**
 * Build a fresh McpServer with the three typed Web-Dev tools registered.
 * A factory is used because Streamable HTTP may create one instance per
 * session/era, and stdio pins a single instance per connection.
 */
export function createMcpServer(): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { capabilities: { tools: {} } },
  );

  // -----------------------------------------------------------------
  // Tool 1 — scan_env_secrets [READ-ONLY]
  // -----------------------------------------------------------------
  server.registerTool(
    "scan_env_secrets",
    {
      title: "Scan Environment & Secrets",
      description:
        "Read-only secret hygiene scanner. Walks project files (regex + AST-like token patterns) to detect exposed API keys, unmasked tokens, hardcoded credentials, and unsafe .env/.gitignore configuration. Secret values are never echoed; only redacted previews are returned. Path traversal and symlink escapes are rejected.",
      inputSchema: scanEnvSecretsInputSchema,
      outputSchema: scanEnvSecretsOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await runScanEnvSecrets(args, process.cwd());
        logger.info("scan_env_secrets completed", {
          filesScanned: result.filesScanned,
          findings: result.summary.total,
        });
        return toolSuccess(result);
      } catch (error) {
        logger.warn("scan_env_secrets failed", { reason: describeError(error) });
        return toolError(describeError(error));
      }
    },
  );

  // -----------------------------------------------------------------
  // Tool 2 — audit_wcag_route [READ-ONLY]
  // -----------------------------------------------------------------
  server.registerTool(
    "audit_wcag_route",
    {
      title: "Audit WCAG 2.2 AA Route",
      description:
        "Read-only WCAG 2.2 AA accessibility auditor for a frontend route. Accepts a Playwright browser_snapshot / accessibility tree or HTML string via 'snapshot'; when omitted it audits a bundled offline mock snapshot (no browser or network needed). Detects missing labels, clickable <div>/<span>, images without alt, empty img src, <center>, unnamed buttons/links, missing html lang, zoom-disabled viewports and heading-order issues.",
      inputSchema: auditWcagRouteInputSchema,
      outputSchema: auditWcagRouteOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = runAuditWcagRoute(args);
        logger.info("audit_wcag_route completed", {
          route: result.route,
          violations: result.summary.total,
        });
        return toolSuccess(result);
      } catch (error) {
        logger.warn("audit_wcag_route failed", { reason: describeError(error) });
        return toolError(describeError(error));
      }
    },
  );

  // -----------------------------------------------------------------
  // Tool 3 — propose_a11y_patch [MUTATING — HUMAN APPROVAL REQUIRED]
  // -----------------------------------------------------------------
  server.registerTool(
    "propose_a11y_patch",
    {
      title: "Propose Accessibility Patch (mutating, approval-gated)",
      description:
        "MUTATING tool gated behind explicit human approval. Given audit_wcag_route violations and a single target file (source markup inline or read-only from disk), generates a unified diff that remediates auto-fixable WCAG issues (missing alt, missing labels, clickable divs, unnamed buttons/links, <center>, html lang, zoom-disabled viewport). It NEVER writes, overwrites, or deletes files: it returns the diff with requiresApproval=true and applied=false so a human can review and apply it.",
      inputSchema: proposeA11yPatchInputSchema,
      outputSchema: proposeA11yPatchOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await runProposeA11yPatch(args, process.cwd());
        logger.info("propose_a11y_patch generated diff (not applied)", {
          filePath: result.filePath,
          additions: result.additions,
          deletions: result.deletions,
        });
        return toolSuccess(result);
      } catch (error) {
        logger.warn("propose_a11y_patch failed", { reason: describeError(error) });
        return toolError(describeError(error));
      }
    },
  );

  return server;
}

export const TOOL_NAMES = [
  "scan_env_secrets",
  "audit_wcag_route",
  "propose_a11y_patch",
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];
