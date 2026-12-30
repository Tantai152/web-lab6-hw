/**
 * Minimal, dependency-free bounded agent loop ("ToolLoopAgent") modeled on the
 * AI SDK contract used in the hw-2 rules:
 *
 *   new ToolLoopAgent({
 *     stopWhen: isStepCount(15),
 *     toolApproval: { propose_a11y_patch: "user-approval" },
 *     ...
 *   })
 *
 * The loop is driven by a ModelDriver (mock/offline or Gemini live) and:
 *  - hard-stops when `stopWhen` is satisfied (never runs more than N steps),
 *  - pauses at a human-approval gate for every tool mapped to
 *    `"user-approval"` and never continues the loop past that gate,
 *  - converts thrown tool errors into recorded step failures instead of crashing.
 */

export interface StopConditionContext {
  steps: number;
}

export type StopCondition = (context: StopConditionContext) => boolean;

/** Stop after `maxSteps` loop iterations have completed. */
export function isStepCount(maxSteps: number): StopCondition {
  const limit = Number.isFinite(maxSteps) ? Math.max(0, Math.floor(maxSteps)) : 0;
  return ({ steps }: StopConditionContext): boolean => steps >= limit;
}

export type ToolApprovalMode = "user-approval" | "auto";

export type ToolInput = Record<string, unknown>;
export type ToolOutput = Record<string, unknown>;

export interface AgentTool {
  name: string;
  description: string;
  /** JSON Schema (object) describing the tool input; also sent to Gemini. */
  inputSchema: ToolInput;
  execute(input: ToolInput): Promise<ToolOutput>;
  mutating?: boolean;
}

export interface ToolCallRecord {
  step: number;
  tool: string;
  input: ToolInput;
  ok: boolean;
  output?: ToolOutput;
  error?: string;
  approvalRequired?: boolean;
}

export interface ToolLoopStep {
  index: number;
  calls: ToolCallRecord[];
}

export interface ModelTurn {
  text?: string;
  toolCalls?: Array<{ name: string; args: ToolInput }>;
}

export interface ModelDriver {
  /** Produce the next model turn. `steps` holds all completed tool steps. */
  next(step: number, steps: ToolLoopStep[]): Promise<ModelTurn>;
}

export type ApprovalDecision = "approved" | "rejected";

export interface ApprovalRequest {
  tool: string;
  input: ToolInput;
  output: ToolOutput;
}

export type ApprovalHandler = (request: ApprovalRequest) => Promise<ApprovalDecision>;

export interface ToolLoopAgentConfig {
  model: string;
  system: string;
  stopWhen: StopCondition;
  toolApproval: Record<string, ToolApprovalMode>;
  tools: AgentTool[];
}

export type StopReason = "final-answer" | "step-limit" | "approval-gate";

export interface ToolLoopResult {
  model: string;
  finalText: string;
  steps: ToolLoopStep[];
  stepsUsed: number;
  stoppedBy: StopReason;
  approval: { tool: string; decision: ApprovalDecision } | null;
}

export interface ToolLoopHooks {
  /** Called after each completed tool step (for live progress output). */
  onStep?: (step: ToolLoopStep) => void;
  /** Called when a tool with `toolApproval: "user-approval"` produces a proposal. */
  onApproval?: ApprovalHandler;
}

// Defensive ceiling independent of `stopWhen`, so a bad predicate can never hang the CLI.
const HARD_SAFETY_STEP_CEILING = 100;

export class ToolLoopAgent {
  private readonly config: ToolLoopAgentConfig;
  private readonly toolsByName: Map<string, AgentTool>;

  constructor(config: ToolLoopAgentConfig) {
    if (typeof config.stopWhen !== "function") {
      throw new Error("ToolLoopAgent requires a stopWhen condition (e.g. isStepCount(15)).");
    }
    this.config = config;
    this.toolsByName = new Map(config.tools.map((tool) => [tool.name, tool]));
  }

  get model(): string {
    return this.config.model;
  }

  get toolApproval(): Record<string, ToolApprovalMode> {
    return this.config.toolApproval;
  }

  get tools(): AgentTool[] {
    return this.config.tools;
  }

  requiresUserApproval(toolName: string): boolean {
    return this.config.toolApproval[toolName] === "user-approval";
  }

  async run(driver: ModelDriver, hooks: ToolLoopHooks = {}): Promise<ToolLoopResult> {
    const steps: ToolLoopStep[] = [];
    let finalText = "";
    let stoppedBy: StopReason = "step-limit";
    let approval: ToolLoopResult["approval"] = null;

    const shouldStop = (): boolean =>
      this.config.stopWhen({ steps: steps.length }) ||
      steps.length >= HARD_SAFETY_STEP_CEILING;

    while (!shouldStop()) {
      const stepIndex = steps.length + 1;
      const turn = await driver.next(stepIndex, steps);

      const calls = turn.toolCalls ?? [];
      if (calls.length === 0) {
        finalText = (turn.text ?? "").trim();
        stoppedBy = "final-answer";
        break;
      }

      const record: ToolLoopStep = { index: stepIndex, calls: [] };

      for (const call of calls) {
        const tool = this.toolsByName.get(call.name);
        if (!tool) {
          record.calls.push({
            step: stepIndex,
            tool: call.name,
            input: call.args,
            ok: false,
            error: `Unknown tool: ${call.name}`,
          });
          continue;
        }

        try {
          const output = await tool.execute(call.args);
          const callRecord: ToolCallRecord = {
            step: stepIndex,
            tool: call.name,
            input: call.args,
            ok: true,
            output,
          };

          if (this.requiresUserApproval(call.name)) {
            callRecord.approvalRequired = true;
          }

          record.calls.push(callRecord);
        } catch (error) {
          record.calls.push({
            step: stepIndex,
            tool: call.name,
            input: call.args,
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      steps.push(record);
      hooks.onStep?.(record);

      // Human-in-the-loop gate: ask for approval AFTER the step is recorded so
      // progress output shows the tool call before its approval prompt.
      for (const callRecord of record.calls) {
        if (!callRecord.approvalRequired || !callRecord.ok) continue;
        // Fail closed: if no handler is wired, the proposal is rejected.
        const decision: ApprovalDecision = hooks.onApproval
          ? await hooks.onApproval({
              tool: callRecord.tool,
              input: callRecord.input,
              output: callRecord.output ?? {},
            })
          : "rejected";
        approval = { tool: callRecord.tool, decision };
      }

      if (approval !== null) {
        // Never auto-continue the loop after a gated proposal.
        stoppedBy = "approval-gate";
        break;
      }
      if (shouldStop()) {
        stoppedBy = "step-limit";
        break;
      }
    }

    return {
      model: this.config.model,
      finalText,
      steps,
      stepsUsed: steps.length,
      stoppedBy,
      approval,
    };
  }
}
