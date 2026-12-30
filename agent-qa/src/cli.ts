#!/usr/bin/env node
/**
 * hw-2 QA Agent CLI.
 *
 *   node dist/cli.js --mock              Offline deterministic simulation (no key, no browser)
 *   node dist/cli.js [--prompt "..."]    Live Gemini mode (requires GEMINI_API_KEY)
 *
 * Both modes enforce the same governance config from src/agent.ts:
 *   stopWhen: isStepCount(15)
 *   toolApproval: { propose_a11y_patch: 'user-approval' }
 */
import process from "node:process";
import { createInterface } from "node:readline/promises";
import {
  AGENT_CONFIG,
  AGENT_STEP_BUDGET,
  QA_SYSTEM_PROMPT,
  createQaAgent,
} from "./agent.js";
import { McpStdioClient } from "./mcpClient.js";
import { MOCK_ROUTE, MockQaDriver } from "./mockDriver.js";
import { GeminiQaDriver } from "./geminiDriver.js";
import type {
  ApprovalDecision,
  ApprovalHandler,
  ToolCallRecord,
  ToolLoopResult,
  ToolLoopStep,
} from "./toolLoopAgent.js";

interface CliArgs {
  mock: boolean;
  help: boolean;
  prompt?: string;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { mock: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--mock") args.mock = true;
    else if (arg === "--help" || arg === "-h") args.help = true;
    else if (arg === "--prompt") {
      const next = argv[i + 1];
      if (next) {
        args.prompt = next;
        i += 1;
      }
    }
  }
  return args;
}

function printHelp(): void {
  console.log(`hw-2 QA Agent (bounded ToolLoopAgent over the hw-2 MCP server)

Usage:
  npm run start:mock                 Offline simulation: calls all 3 MCP tools and shows the patch approval gate
  npm run start -- [--prompt "..."]] Live mode using GEMINI_API_KEY (and optional GEMINI_MODEL)
  node dist/cli.js --help            Show this help

Safety:
  stopWhen     = isStepCount(${AGENT_STEP_BUDGET})
  toolApproval = { propose_a11y_patch: 'user-approval' }
  propose_a11y_patch never writes files; approval is required to apply its unified diff.`);
}

function printBanner(mode: "mock" | "live"): void {
  console.log("============================================================");
  console.log(` hw-2 QA Agent — ${mode === "mock" ? "OFFLINE MOCK simulation" : "LIVE Gemini mode"}`);
  console.log("============================================================");
  console.log(`model:        ${AGENT_CONFIG.model}`);
  console.log(`stopWhen:     isStepCount(${AGENT_STEP_BUDGET})`);
  console.log(
    `toolApproval: ${JSON.stringify(AGENT_CONFIG.toolApproval)} (HITL gate enabled)`,
  );
  console.log("");
}

function summarizeInput(call: ToolCallRecord): Record<string, unknown> {
  const input = call.input;
  if (call.tool === "scan_env_secrets") {
    return {
      path: input.path,
      ...(input.extensions ? { extensions: input.extensions } : {}),
    };
  }
  if (call.tool === "audit_wcag_route") {
    return {
      route: input.route,
      ...(input.url ? { url: input.url } : {}),
      snapshot: typeof input.snapshot === "string" ? "[provided]" : "[mock fallback]",
    };
  }
  if (call.tool === "propose_a11y_patch") {
    const violations = Array.isArray(input.violations) ? input.violations : [];
    return {
      filePath: input.filePath,
      ...(input.route ? { route: input.route } : {}),
      violations: `${violations.length} item(s)`,
      source: typeof input.source === "string" ? "[inline]" : "[read from disk, read-only]",
    };
  }
  return input;
}

function describeResult(call: ToolCallRecord): string {
  const out = call.output ?? {};
  if (call.tool === "scan_env_secrets") {
    const summary = (out.summary ?? {}) as Record<string, number>;
    return `filesScanned=${String(out.filesScanned ?? "?")} findings=${String(summary.total ?? 0)} (critical=${String(summary.critical ?? 0)} high=${String(summary.high ?? 0)} medium=${String(summary.medium ?? 0)} low=${String(summary.low ?? 0)})`;
  }
  if (call.tool === "audit_wcag_route") {
    const summary = (out.summary ?? {}) as Record<string, number>;
    const violations = Array.isArray(out.violations) ? out.violations : [];
    const rules = violations
      .map((v) => (v && typeof v === "object" ? (v as Record<string, unknown>).rule : undefined))
      .filter((rule): rule is string => typeof rule === "string");
    return `source=${String(out.source ?? "?")} violations=${String(summary.total ?? violations.length)} [${Array.from(new Set(rules)).join(", ")}]`;
  }
  if (call.tool === "propose_a11y_patch") {
    return `unified diff +${String(out.additions ?? 0)}/-${String(out.deletions ?? 0)} (requiresApproval=${String(out.requiresApproval)}, applied=${String(out.applied)})`;
  }
  return JSON.stringify(out).slice(0, 160);
}

function printStep(step: ToolLoopStep): void {
  for (const call of step.calls) {
    const gateTag = call.approvalRequired ? " [MUTATING — HUMAN APPROVAL REQUIRED]" : "";
    console.log(
      `[step ${step.index}/${AGENT_STEP_BUDGET}] tool=${call.tool} input=${JSON.stringify(summarizeInput(call))}${gateTag}`,
    );
    if (call.ok) {
      console.log(`  -> OK: ${describeResult(call)}`);
    } else {
      console.log(`  -> ERROR: ${call.error ?? "unknown tool error"}`);
    }
  }
}

function printSummary(result: ToolLoopResult, mode: "mock" | "live"): void {
  const invoked = Array.from(
    new Set(result.steps.flatMap((s) => s.calls.map((c) => c.tool))),
  );
  console.log("");
  console.log("---------------- Run summary ----------------");
  console.log(`steps used:     ${result.stepsUsed} / ${AGENT_STEP_BUDGET} (limit respected: ${result.stepsUsed <= AGENT_STEP_BUDGET ? "yes" : "NO"})`);
  console.log(`stopped by:     ${result.stoppedBy}`);
  console.log(`tools invoked:  ${invoked.join(", ") || "(none)"}`);
  if (result.approval) {
    console.log(
      `approval gate:  ${result.approval.tool} → ${result.approval.decision.toUpperCase()} (files were not auto-modified)`,
    );
  }
  console.log(`files modified: none by the agent (propose_a11y_patch never writes to disk)`);
  if (mode === "live" && result.finalText.length > 0) {
    console.log("");
    console.log("---------------- Agent answer ----------------");
    console.log(result.finalText);
  }
  console.log("---------------------------------------------");
}

/** Build the fail-closed human approval handler for propose_a11y_patch. */
function createApprovalHandler(): ApprovalHandler {
  return async ({ tool, output }): Promise<ApprovalDecision> => {
    const patch = typeof output.patch === "string" ? output.patch : "";
    const notes = Array.isArray(output.notes)
      ? output.notes.filter((n): n is string => typeof n === "string")
      : [];

    console.log("");
    console.log(`=== HUMAN APPROVAL GATE: ${tool} ===`);
    console.log(`target:   ${String(output.filePath ?? "(unknown)")}`);
    console.log(
      `changes:  +${String(output.additions ?? 0)} / -${String(output.deletions ?? 0)} lines (requiresApproval=${String(output.requiresApproval)}, applied=${String(output.applied)})`,
    );
    for (const note of notes) console.log(`note:     ${note}`);
    console.log("--- unified diff ---");
    console.log(patch.trimEnd().length > 0 ? patch.trimEnd() : "(empty patch — nothing auto-fixable)");
    console.log("--- end unified diff ---");

    if (process.stdin.isTTY !== true) {
      console.log(
        "APPROVAL GATE: stdin is not interactive → failing closed. Decision: REJECTED (no files modified).",
      );
      return "rejected";
    }

    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const answer = (await rl.question("Apply this patch? [y/N] ")).trim().toLowerCase();
      const approved = answer === "y" || answer === "yes";
      if (approved) {
        console.log(
          "APPROVAL GATE: Decision: APPROVED — review the diff above and apply it manually; the agent does not write files itself.",
        );
      } else {
        console.log("APPROVAL GATE: Decision: REJECTED — no files modified.");
      }
      return approved ? "approved" : "rejected";
    } catch {
      console.log("APPROVAL GATE: could not read confirmation → failing closed. Decision: REJECTED.");
      return "rejected";
    } finally {
      rl.close();
    }
  };
}

function countFailedCalls(result: ToolLoopResult): number {
  return result.steps.reduce((sum, step) => sum + step.calls.filter((c) => !c.ok).length, 0);
}

async function runMock(): Promise<number> {
  printBanner("mock");
  const client = new McpStdioClient();
  try {
    await client.connect();
  } catch (error) {
    console.error(
      `Failed to start the MCP server over stdio: ${error instanceof Error ? error.message : String(error)}`,
    );
    console.error(client.stderrDiagnostics.trim());
    return 1;
  }

  const agent = createQaAgent(client);
  const driver = new MockQaDriver(process.env.QA_TARGET_URL ?? "http://localhost:5173");

  try {
    console.log(`mock target route: ${MOCK_ROUTE} (bundled offline snapshot fallback)`);
    console.log("");
    const result = await agent.run(driver, {
      onStep: printStep,
      onApproval: createApprovalHandler(),
    });
    printSummary(result, "mock");

    const invoked = new Set(result.steps.flatMap((s) => s.calls.map((c) => c.tool)));
    const allThree =
      invoked.has("scan_env_secrets") &&
      invoked.has("audit_wcag_route") &&
      invoked.has("propose_a11y_patch");
    const failures = countFailedCalls(result);
    if (!allThree) {
      console.error("Mock verification failed: not all three MCP tools were invoked successfully.");
      return 1;
    }
    if (failures > 0) {
      console.error(`Mock verification failed: ${failures} tool call(s) returned errors.`);
      return 1;
    }
    if (result.stepsUsed > AGENT_STEP_BUDGET) {
      console.error("Mock verification failed: step budget exceeded.");
      return 1;
    }
    console.log(
      `MOCK VERIFICATION PASSED: all 3 tools invoked, ${result.stepsUsed} <= ${AGENT_STEP_BUDGET} steps, propose_a11y_patch stopped at the user-approval gate.`,
    );
    return 0;
  } catch (error) {
    console.error(`Mock run failed: ${error instanceof Error ? error.message : String(error)}`);
    const diag = client.stderrDiagnostics.trim();
    if (diag.length > 0) console.error(`MCP server diagnostics:\n${diag}`);
    return 1;
  } finally {
    await client.close();
  }
}

async function runLive(args: CliArgs): Promise<number> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error(
      "GEMINI_API_KEY is not set. Run the offline simulation with `npm run start:mock`, or export GEMINI_API_KEY (see .env.example) to use live Gemini mode.",
    );
    return 1;
  }

  printBanner("live");
  const client = new McpStdioClient();
  try {
    await client.connect();
  } catch (error) {
    console.error(
      `Failed to start the MCP server over stdio: ${error instanceof Error ? error.message : String(error)}`,
    );
    console.error(client.stderrDiagnostics.trim());
    return 1;
  }

  const agent = createQaAgent(client);
  const targetUrl = process.env.QA_TARGET_URL ?? "http://localhost:5173";
  const prompt =
    args.prompt?.trim() ||
    [
      "Perform a QA pass on the local web project and summarize the results.",
      `1. Call scan_env_secrets with path "agent-qa/src" and report the summary.`,
      `2. Call audit_wcag_route for route "${MOCK_ROUTE}" (url ${targetUrl}${MOCK_ROUTE}), omitting snapshot so the offline fallback is used.`,
      `3. If violations are found, call propose_a11y_patch for file "agent-qa/fixtures/checkout.html" with the reported violations. It is approval-gated; present the unified diff and wait for the human decision.`,
    ].join("\n");

  const driver = new GeminiQaDriver({
    apiKey,
    model: AGENT_CONFIG.model,
    system: QA_SYSTEM_PROMPT,
    tools: agent.tools,
    initialPrompt: prompt,
  });

  try {
    const result = await agent.run(driver, {
      onStep: printStep,
      onApproval: createApprovalHandler(),
    });
    if (result.finalText.length === 0 && result.stoppedBy === "final-answer") {
      console.log("(model returned no text)");
    }
    printSummary(result, "live");
    return countFailedCalls(result) > 0 ? 1 : 0;
  } catch (error) {
    console.error(
      `Live Gemini run failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 1;
  } finally {
    await client.close();
  }
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return 0;
  }
  return args.mock ? runMock() : runLive(args);
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(`Unexpected CLI failure: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
