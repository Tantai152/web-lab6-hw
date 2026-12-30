/**
 * Deterministic offline "model" for `--mock` mode. It plays a fixed, realistic
 * QA script: scan secrets → audit a mock route → propose an approval-gated
 * accessibility patch. No network, no API key, no browser.
 */
import type { ModelDriver, ModelTurn, ToolLoopStep } from "./toolLoopAgent.js";

export const MOCK_ROUTE = "/checkout";
export const MOCK_TARGET_FILE = "agent-qa/fixtures/checkout.html";
export const MOCK_SCAN_PATH = "agent-qa/src";

function findToolOutput(
  steps: ToolLoopStep[],
  toolName: string,
): Record<string, unknown> | undefined {
  for (const step of steps) {
    for (const call of step.calls) {
      if (call.tool === toolName && call.ok && call.output) return call.output;
    }
  }
  return undefined;
}

interface AuditViolation {
  rule: string;
  wcag?: string;
  selector?: string;
  element?: string;
  line?: number | null;
  message?: string;
}

function normalizeViolations(auditOutput: Record<string, unknown> | undefined): AuditViolation[] {
  const raw = auditOutput?.violations;
  if (!Array.isArray(raw)) return [];
  const out: AuditViolation[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const v = item as Record<string, unknown>;
    if (typeof v.rule !== "string" || v.rule.length === 0) continue;
    out.push({
      rule: v.rule,
      ...(typeof v.wcag === "string" ? { wcag: v.wcag } : {}),
      ...(typeof v.selector === "string" ? { selector: v.selector } : {}),
      ...(typeof v.element === "string" ? { element: v.element } : {}),
      ...(typeof v.line === "number" ? { line: v.line } : {}),
      ...(typeof v.message === "string" ? { message: v.message } : {}),
    });
  }
  return out;
}

export class MockQaDriver implements ModelDriver {
  private readonly targetUrl: string;

  constructor(targetUrl: string = process.env.QA_TARGET_URL ?? "http://localhost:5173") {
    this.targetUrl = targetUrl;
  }

  async next(step: number, steps: ToolLoopStep[]): Promise<ModelTurn> {
    if (step === 1) {
      return {
        toolCalls: [{ name: "scan_env_secrets", args: { path: MOCK_SCAN_PATH } }],
      };
    }

    if (step === 2) {
      return {
        toolCalls: [
          {
            name: "audit_wcag_route",
            args: { route: MOCK_ROUTE, url: `${this.targetUrl}${MOCK_ROUTE}` },
          },
        ],
      };
    }

    if (step === 3) {
      const auditOutput = findToolOutput(steps, "audit_wcag_route");
      const violations = normalizeViolations(auditOutput);
      if (violations.length === 0) {
        return {
          text: "Mock QA complete: no WCAG violations were found, so no patch is proposed.",
        };
      }
      return {
        toolCalls: [
          {
            name: "propose_a11y_patch",
            args: {
              filePath: MOCK_TARGET_FILE,
              route: MOCK_ROUTE,
              violations,
            },
          },
        ],
      };
    }

    return {
      text: "Mock QA complete: scan, audit and approval-gated patch proposal finished.",
    };
  }
}
