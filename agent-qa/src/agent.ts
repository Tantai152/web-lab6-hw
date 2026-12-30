/**
 * QA Agent configuration for hw-2.
 *
 * Governance invariants (do not weaken):
 *   - stopWhen: isStepCount(15)                  → hard cap of 15 loop steps
 *   - toolApproval: { propose_a11y_patch: 'user-approval' }
 *                                                 → mutating tool gated by a human
 */
import {
  ToolLoopAgent,
  isStepCount,
  type AgentTool,
  type ToolApprovalMode,
  type ToolInput,
  type ToolOutput,
} from "./toolLoopAgent.js";

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

/** Step budget displayed in CLI summaries; keep in sync with isStepCount(15) below. */
export const AGENT_STEP_BUDGET = 15;

export const QA_SYSTEM_PROMPT = [
  "You are the hw-2 QA agent for a web application.",
  "Use scan_env_secrets to check the project for leaked secrets and unsafe .env hygiene.",
  "Use audit_wcag_route to audit a frontend route against WCAG 2.2 AA (pass a Playwright snapshot when available; otherwise the tool uses a bundled offline mock snapshot).",
  "Use propose_a11y_patch ONLY when violations were found; it returns a unified diff and never writes files.",
  "propose_a11y_patch always requires explicit user approval. Present the unified diff, wait for the user's decision, and never claim a patch was applied.",
  "Be concise. Never invent tool output. Never print or request real secrets.",
].join("\n");

/** Optional MCP invoker so tests can inject a fake client. */
export interface ToolInvoker {
  callTool(name: string, args: ToolInput): Promise<ToolOutput>;
}

/** Tool schemas exposed to Gemini and used to validate call arguments. */
export const QA_TOOL_SPECS = [
  {
    name: "scan_env_secrets",
    description:
      "Read-only secret hygiene scanner. Detects exposed API keys, unmasked tokens, hardcoded credentials, and unsafe .env/.gitignore configuration. Path traversal and symlink escapes are rejected. Secret values are returned only as redacted previews.",
    inputSchema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Workspace-relative or absolute directory/file path to scan.",
        },
        extensions: {
          type: "array",
          items: { type: "string" },
          description: "Optional file extensions to include, e.g. ['.ts', '.env'].",
        },
        maxFileSizeBytes: {
          type: "integer",
          description: "Optional maximum file size in bytes (default 512000).",
        },
      },
      required: ["path"],
    },
  },
  {
    name: "audit_wcag_route",
    description:
      "Read-only WCAG 2.2 AA accessibility audit for a frontend route. Accepts a Playwright browser_snapshot or HTML string in 'snapshot'. If omitted, a bundled offline mock snapshot is audited (no browser needed).",
    inputSchema: {
      type: "object",
      properties: {
        route: { type: "string", description: "Frontend route, e.g. '/checkout'." },
        snapshot: {
          type: "string",
          description: "Optional Playwright accessibility snapshot or HTML markup of the route.",
        },
        url: { type: "string", description: "Optional URL of the route (informational only)." },
      },
      required: ["route"],
    },
  },
  {
    name: "propose_a11y_patch",
    description:
      "MUTATING, HUMAN-APPROVAL-GATED tool. Generates a unified diff that fixes auto-fixable WCAG violations in one file. It NEVER writes files; it returns a patch for review with requiresApproval=true and applied=false.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: {
          type: "string",
          description: "Workspace-relative or absolute path of the single file to patch.",
        },
        violations: {
          type: "array",
          description: "Violations from audit_wcag_route to remediate.",
          items: {
            type: "object",
            properties: {
              rule: { type: "string" },
              wcag: { type: "string" },
              selector: { type: "string" },
              element: { type: "string" },
              line: { type: "integer" },
              message: { type: "string" },
            },
            required: ["rule"],
          },
        },
        source: {
          type: "string",
          description: "Optional inline source content; when omitted the file is read read-only.",
        },
        route: { type: "string", description: "Optional route associated with the patch." },
      },
      required: ["filePath", "violations"],
    },
  },
] as const;

/**
 * Build the typed agent tools backed by MCP tool calls. Read-only tools run
 * automatically; `propose_a11y_patch` is marked mutating and is additionally
 * locked by `toolApproval` on the agent.
 */
export function createAgentTools(invoker: ToolInvoker): AgentTool[] {
  const call = (name: string, input: ToolInput): Promise<ToolOutput> =>
    invoker.callTool(name, input);

  return [
    {
      name: "scan_env_secrets",
      description: QA_TOOL_SPECS[0].description,
      inputSchema: QA_TOOL_SPECS[0].inputSchema as unknown as ToolInput,
      execute: (input) => call("scan_env_secrets", input),
      mutating: false,
    },
    {
      name: "audit_wcag_route",
      description: QA_TOOL_SPECS[1].description,
      inputSchema: QA_TOOL_SPECS[1].inputSchema as unknown as ToolInput,
      execute: (input) => call("audit_wcag_route", input),
      mutating: false,
    },
    {
      name: "propose_a11y_patch",
      description: QA_TOOL_SPECS[2].description,
      inputSchema: QA_TOOL_SPECS[2].inputSchema as unknown as ToolInput,
      execute: (input) => call("propose_a11y_patch", input),
      mutating: true,
    },
  ];
}

/**
 * Mandatory agent configuration. Exported as data so tests/demos can display
 * the active safety settings.
 */
export const AGENT_CONFIG = {
  model: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
  system: QA_SYSTEM_PROMPT,
  stopWhen: isStepCount(15),
  toolApproval: { propose_a11y_patch: "user-approval" } as Record<string, ToolApprovalMode>,
};

/** Create the bounded QA agent wired to the given MCP invoker. */
export function createQaAgent(invoker: ToolInvoker): ToolLoopAgent {
  return new ToolLoopAgent({
    model: AGENT_CONFIG.model,
    system: AGENT_CONFIG.system,
    stopWhen: AGENT_CONFIG.stopWhen,
    toolApproval: AGENT_CONFIG.toolApproval,
    tools: createAgentTools(invoker),
  });
}
