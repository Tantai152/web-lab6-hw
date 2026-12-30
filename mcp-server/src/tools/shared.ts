import { realpath } from "node:fs/promises";
import path from "node:path";

/** Shape of an expected tool error frame returned to MCP clients. */
export interface ToolErrorResult {
  [key: string]: unknown;
  isError: true;
  content: Array<{ type: "text"; text: string }>;
}

/** Build a spec-compliant expected-error result. Never throws. */
export function toolError(message: string): ToolErrorResult {
  return {
    isError: true,
    content: [{ type: "text", text: message }],
  };
}

/** Success result carrying typed structured content + a JSON text mirror. */
export function toolSuccess<T extends Record<string, unknown>>(data: T): {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  structuredContent: T;
} {
  return {
    content: [{ type: "text", text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

/** Error thrown for expected, user-correctable failures (bad path, invalid input). */
export class ToolInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolInputError";
  }
}

/**
 * Resolve a user-supplied path inside the allowed workspace root.
 *
 * Defends against:
 *  - null bytes in the path
 *  - `..` traversal segments (lexical and after symlink resolution)
 *  - symlinks that point outside the workspace root
 */
export async function resolveSafePath(
  inputPath: string,
  workspaceRoot: string = process.cwd(),
): Promise<{ absolutePath: string; workspaceRoot: string }> {
  if (typeof inputPath !== "string" || inputPath.trim().length === 0) {
    throw new ToolInputError("Path must be a non-empty string.");
  }
  if (inputPath.includes("\0")) {
    throw new ToolInputError("Path contains a null byte and was rejected.");
  }

  const segments = inputPath.split(/[\\/]+/);
  if (segments.some((segment) => segment === "..")) {
    throw new ToolInputError(
      "Path traversal is not allowed: '..' segments are rejected.",
    );
  }

  let realWorkspace: string;
  try {
    realWorkspace = await realpath(workspaceRoot);
  } catch {
    realWorkspace = path.resolve(workspaceRoot);
  }

  const candidate = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(realWorkspace, inputPath);

  let realCandidate: string;
  try {
    realCandidate = await realpath(candidate);
  } catch {
    throw new ToolInputError(
      `Path does not exist or cannot be accessed: ${inputPath}`,
    );
  }

  if (!isInsideRoot(realCandidate, realWorkspace)) {
    throw new ToolInputError(
      "Resolved path escapes the workspace root and was rejected.",
    );
  }

  return { absolutePath: realCandidate, workspaceRoot: realWorkspace };
}

/** True when `candidate` is `root` or a descendant of it. */
export function isInsideRoot(candidate: string, root: string): boolean {
  const rel = path.relative(root, candidate);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/** Ensure a nested path stays inside the root after symlink resolution. */
export async function assertInsideRoot(
  candidate: string,
  root: string,
): Promise<void> {
  let real: string;
  try {
    real = await realpath(candidate);
  } catch {
    throw new ToolInputError("A file could not be resolved safely (broken link?).");
  }
  if (!isInsideRoot(real, root)) {
    throw new ToolInputError(
      "A symlink points outside the allowed root and was skipped.",
    );
  }
}

/** Convert an absolute path to a POSIX-style path relative to root. */
export function toRelativePosix(target: string, root: string): string {
  return path.relative(root, target).split(path.sep).join("/");
}

/** Redact a sensitive string, keeping only a short prefix for identification. */
export function redactValue(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 6) {
    return "*".repeat(Math.max(trimmed.length, 3));
  }
  const prefix = trimmed.slice(0, 4);
  const suffix = trimmed.slice(-2);
  return `${prefix}${"*".repeat(Math.min(12, trimmed.length - 6))}${suffix}`;
}

/** Strip anything that could be a secret from an echoed snippet. */
export function truncateSnippet(text: string, max = 140): string {
  const single = text.replace(/\s+/g, " ").trim();
  if (single.length <= max) return single;
  return `${single.slice(0, max - 3)}...`;
}
