/**
 * Live Gemini driver built on @google/genai. It is only constructed when
 * GEMINI_API_KEY is present; the key is read from the environment by the CLI
 * and is never logged or embedded in prompts.
 */
import {
  GoogleGenAI,
  type Content,
  type FunctionDeclaration,
  type Part,
} from "@google/genai";
import type { AgentTool, ModelDriver, ModelTurn, ToolLoopStep } from "./toolLoopAgent.js";

export interface GeminiQaDriverOptions {
  apiKey: string;
  model: string;
  system: string;
  tools: AgentTool[];
  initialPrompt: string;
}

export class GeminiQaDriver implements ModelDriver {
  private readonly ai: GoogleGenAI;
  private readonly model: string;
  private readonly system: string;
  private readonly declarations: FunctionDeclaration[];
  private readonly contents: Content[];

  constructor(options: GeminiQaDriverOptions) {
    this.ai = new GoogleGenAI({ apiKey: options.apiKey });
    this.model = options.model;
    this.system = options.system;
    this.declarations = options.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parametersJsonSchema: tool.inputSchema,
    }));
    this.contents = [{ role: "user", parts: [{ text: options.initialPrompt }] }];
  }

  async next(_step: number, steps: ToolLoopStep[]): Promise<ModelTurn> {
    // Feed the previous step's tool results back to the model.
    const lastStep = steps.length > 0 ? steps[steps.length - 1] : undefined;
    if (lastStep && lastStep.calls.length > 0) {
      const parts: Part[] = lastStep.calls.map((call) => ({
        functionResponse: {
          name: call.tool,
          response: call.ok
            ? { result: call.output ?? {} }
            : { error: { message: call.error ?? "Tool execution failed." } },
        },
      }));
      this.contents.push({ role: "user", parts });
    }

    const response = await this.ai.models.generateContent({
      model: this.model,
      contents: this.contents,
      config: {
        systemInstruction: this.system,
        temperature: 0.2,
        tools: [{ functionDeclarations: this.declarations }],
      },
    });

    const modelContent = response.candidates?.[0]?.content;
    if (modelContent) this.contents.push(modelContent);

    const functionCalls = (response.functionCalls ?? []).filter(
      (call): call is typeof call & { name: string } =>
        typeof call.name === "string" && call.name.length > 0,
    );

    if (functionCalls.length > 0) {
      return {
        toolCalls: functionCalls.map((call) => ({
          name: call.name,
          args: (call.args ?? {}) as Record<string, unknown>,
        })),
      };
    }

    return { text: response.text ?? "" };
  }
}
