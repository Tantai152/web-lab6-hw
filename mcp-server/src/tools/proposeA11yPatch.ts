import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { z } from "zod/v4";
import { ToolInputError, isInsideRoot, toRelativePosix } from "./shared.js";

/* ------------------------------------------------------------------ */
/* Schemas                                                             */
/* ------------------------------------------------------------------ */

export const patchViolationInputSchema = z.object({
  rule: z.string().min(1).describe("Violation rule id from audit_wcag_route, e.g. 'image-alt'."),
  wcag: z.string().optional(),
  selector: z.string().optional(),
  element: z.string().optional(),
  line: z.number().int().positive().nullable().optional(),
  message: z.string().optional(),
});

export const proposeA11yPatchInputSchema = z.object({
  filePath: z
    .string()
    .min(1)
    .describe(
      "Workspace-relative or absolute path of the single source file to patch. Never written to disk.",
    ),
  violations: z
    .array(patchViolationInputSchema)
    .min(1)
    .describe("WCAG violations (from audit_wcag_route) to remediate in the unified diff."),
  source: z
    .string()
    .optional()
    .describe(
      "Optional current file content. When omitted, the file is read (read-only) from disk.",
    ),
  route: z.string().optional().describe("Optional route associated with the patch."),
});

export const proposeA11yPatchOutputSchema = z.object({
  filePath: z.string(),
  route: z.string().nullable(),
  mutating: z.literal(true),
  requiresApproval: z.literal(true),
  applied: z.literal(false),
  patch: z.string(),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  rulesApplied: z.array(z.string()),
  unresolvedRules: z.array(z.string()),
  notes: z.array(z.string()),
});

export type ProposeA11yPatchInput = z.infer<typeof proposeA11yPatchInputSchema>;
export type ProposeA11yPatchOutput = z.infer<typeof proposeA11yPatchOutputSchema>;

/* ------------------------------------------------------------------ */
/* Target path guard                                                   */
/* ------------------------------------------------------------------ */

const PROTECTED_BASENAMES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
  ".gitignore",
]);

function assertPatchablePath(filePath: string): void {
  if (filePath.includes("\0")) {
    throw new ToolInputError("filePath contains a null byte and was rejected.");
  }
  if (filePath.split(/[\\/]+/).some((segment) => segment === "..")) {
    throw new ToolInputError("Path traversal is not allowed in filePath.");
  }
  const base = path.basename(filePath).toLowerCase();
  if (base === ".env" || base.startsWith(".env.") || base === ".npmrc" || base === ".netrc") {
    throw new ToolInputError("Refusing to generate patches for environment/credential files.");
  }
  if (PROTECTED_BASENAMES.has(base)) {
    throw new ToolInputError("Refusing to generate patches for lockfiles or ignore rules.");
  }
  if (/(^|[\\/])(node_modules|dist|build|\.git)([\\/]|$)/i.test(filePath)) {
    throw new ToolInputError("Refusing to patch generated or dependency directories.");
  }
}

async function resolvePatchTarget(
  filePath: string,
  workspaceRoot: string,
): Promise<{ absolutePath: string; displayPath: string }> {
  assertPatchablePath(filePath);
  const realRoot = await realpath(workspaceRoot).catch(() => path.resolve(workspaceRoot));
  const candidate = path.isAbsolute(filePath)
    ? path.resolve(filePath)
    : path.resolve(realRoot, filePath);

  if (!isInsideRoot(candidate, realRoot)) {
    throw new ToolInputError("filePath resolves outside the workspace root and was rejected.");
  }

  // If the target exists, ensure a symlink cannot redirect it outside the root.
  let realCandidate: string | null = null;
  try {
    realCandidate = await realpath(candidate);
  } catch {
    realCandidate = null;
  }
  if (realCandidate !== null && !isInsideRoot(realCandidate, realRoot)) {
    throw new ToolInputError("filePath resolves through a symlink outside the workspace root.");
  }

  return {
    absolutePath: realCandidate ?? candidate,
    displayPath: toRelativePosix(realCandidate ?? candidate, realRoot),
  };
}

/* ------------------------------------------------------------------ */
/* Remediation transforms (in-memory only)                             */
/* ------------------------------------------------------------------ */

interface TransformResult {
  next: string;
  applied: boolean;
}

function escapeComment(text: string): string {
  return text.replace(/--/g, "—");
}

function deriveLabel(tag: string, fallback: string): string {
  const placeholder = /\bplaceholder\s*=\s*"([^"]+)"/i.exec(tag)?.[1];
  const title = /\btitle\s*=\s*"([^"]+)"/i.exec(tag)?.[1];
  const name = /\bname\s*=\s*"([^"]+)"/i.exec(tag)?.[1];
  const raw = placeholder ?? title ?? name ?? fallback;
  const cleaned = raw
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length === 0) return fallback;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function applyRule(content: string, rule: string): TransformResult {
  let changed = false;
  const replace = (re: RegExp, fn: (...args: string[]) => string): void => {
    const next = content.replace(re, (...args: unknown[]) => {
      const groups = args.slice(0, -2).map((g) => (typeof g === "string" ? g : ""));
      const out = fn(...groups);
      if (out !== (groups[0] ?? "")) changed = true;
      return out;
    });
    content = next;
  };

  switch (rule) {
    case "empty-src": {
      replace(
        /<img\b[^>]*\bsrc\s*=\s*(?:"\s*"|'\s*')[^>]*>/gi,
        (match) => `<!-- a11y-patch: broken image removed (empty src): ${escapeComment(match)} -->`,
      );
      break;
    }
    case "image-alt": {
      replace(/<img\b(?![^>]*\balt\s*=)[^>]*>/gi, (match) => {
        if (match.includes("a11y-patch")) return match;
        return match.replace(/\s*(\/?)>$/, ' alt="Descriptive image text"$1>');
      });
      break;
    }
    case "clickable-div": {
      replace(
        /<(div|span)\b([^>]*\bonclick\s*=\s*(?:"[^"]*"|'[^']*')[^>]*)>([\s\S]*?)<\/\1>/gi,
        (match, _tag, attrs, inner) => {
          if (!attrs || /\bonclick/i.test(match) === false) return match;
          const cleanedAttrs = (attrs ?? "").replace(/\s+role\s*=\s*"(?:button|link)"/gi, "");
          return `<button type="button"${cleanedAttrs}>${inner ?? ""}</button>`;
        },
      );
      break;
    }
    case "missing-label": {
      replace(
        /<(input|select|textarea)\b(?![^>]*\b(?:aria-label|aria-labelledby)\s*=)([^>]*?)(\/?)>/gi,
        (match, tag, attrs, slash) => {
          const attrsStr = attrs ?? "";
          const tagStr = tag ?? "input";
          if (match.includes("a11y-patch")) return match;
          if (tagStr.toLowerCase() === "input") {
            const type = /\btype\s*=\s*"([^"]*)"/i.exec(attrsStr)?.[1]?.toLowerCase() ?? "text";
            if (["hidden", "submit", "button", "reset", "image"].includes(type)) return match;
          }
          // An id may be referenced by an external <label for="...">; skip to stay safe.
          if (/\bid\s*=\s*"/i.test(attrsStr)) return match;
          const label = deriveLabel(match, tagStr.toLowerCase() === "select" ? "Select option" : "Form field");
          return `<${tagStr}${attrsStr} aria-label="${label}"${slash ?? ""}>`;
        },
      );
      break;
    }
    case "button-name": {
      replace(
        /<button\b(?![^>]*\b(?:aria-label|aria-labelledby)\s*=)([^>]*)>\s*<\/button>/gi,
        (_match, attrs) => `<button${attrs ?? ""} aria-label="Action button"></button>`,
      );
      break;
    }
    case "link-name": {
      replace(
        /<a\b(?![^>]*\b(?:aria-label|aria-labelledby)\s*=)([^>]*\bhref\s*=\s*"([^"]+)"[^>]*)>\s*<\/a>/gi,
        (match, attrs, href) => {
          const target = (href ?? "").trim();
          if (target === "" || target === "#") return match;
          const segment = target.split(/[?#]/)[0]?.split("/").filter(Boolean).pop() ?? "Link";
          const label = segment
            .replace(/\.(html?|jsx?|tsx?)$/i, "")
            .replace(/[-_]+/g, " ")
            .replace(/\b\w/g, (c) => c.toUpperCase());
          return `<a${attrs ?? ""} aria-label="${label || "Link"}"></a>`;
        },
      );
      break;
    }
    case "center-tag": {
      replace(/<center\b[^>]*>/gi, () => '<div style="text-align: center">');
      replace(/<\/center\s*>/gi, () => "</div>");
      break;
    }
    case "html-lang": {
      replace(/<html\b(?![^>]*\blang\s*=)([^>]*)>/gi, (_m, attrs) => `<html${attrs ?? ""} lang="en">`);
      break;
    }
    case "zoom-disabled": {
      replace(/<meta\b([^>]*\bname\s*=\s*"viewport"[^>]*)>/gi, (match, attrs) => {
        if (!/\bcontent\s*=\s*"[^"]*(?:user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?:\.0+)?(?!\d))[^"]*"/i.test(attrs ?? "")) {
          return match;
        }
        return `<meta${(attrs ?? "").replace(/\bcontent\s*=\s*"[^"]*"/i, 'content="width=device-width, initial-scale=1"')}>`;
      });
      break;
    }
    default:
      // Not an auto-fixable rule.
      return { next: content, applied: false };
  }

  return { next: content, applied: changed };
}

/* ------------------------------------------------------------------ */
/* Unified diff                                                        */
/* ------------------------------------------------------------------ */

interface DiffOp {
  type: "equal" | "delete" | "insert";
  line: string;
  oldNo: number;
  newNo: number;
}

const MAX_LCS_CELLS = 6_000_000;

function splitLines(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function buildDiffOps(oldLines: string[], newLines: string[]): DiffOp[] {
  const n = oldLines.length;
  const m = newLines.length;

  if (n * m > MAX_LCS_CELLS) {
    const ops: DiffOp[] = [];
    oldLines.forEach((line, i) => ops.push({ type: "delete", line, oldNo: i + 1, newNo: 0 }));
    newLines.forEach((line, j) => ops.push({ type: "insert", line, oldNo: 0, newNo: j + 1 }));
    return ops;
  }

  // LCS lengths table (size (n+1) x (m+1)).
  const lcs: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    const row = lcs[i];
    const nextRow = lcs[i + 1];
    if (!row || !nextRow) continue;
    for (let j = m - 1; j >= 0; j -= 1) {
      if (oldLines[i] === newLines[j]) {
        row[j] = (nextRow[j + 1] ?? 0) + 1;
      } else {
        row[j] = Math.max(nextRow[j] ?? 0, row[j + 1] ?? 0);
      }
    }
  }

  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      ops.push({ type: "equal", line: oldLines[i] ?? "", oldNo: i + 1, newNo: j + 1 });
      i += 1;
      j += 1;
    } else if ((lcs[i + 1]?.[j] ?? 0) >= (lcs[i]?.[j + 1] ?? 0)) {
      ops.push({ type: "delete", line: oldLines[i] ?? "", oldNo: i + 1, newNo: j });
      i += 1;
    } else {
      ops.push({ type: "insert", line: newLines[j] ?? "", oldNo: i, newNo: j + 1 });
      j += 1;
    }
  }
  while (i < n) {
    ops.push({ type: "delete", line: oldLines[i] ?? "", oldNo: i + 1, newNo: m });
    i += 1;
  }
  while (j < m) {
    ops.push({ type: "insert", line: newLines[j] ?? "", oldNo: n, newNo: j + 1 });
    j += 1;
  }
  return ops;
}

function formatUnifiedDiff(
  ops: DiffOp[],
  oldHeader: string,
  newHeader: string,
  context = 3,
): { patch: string; additions: number; deletions: number } {
  const changeIdx: number[] = [];
  ops.forEach((op, idx) => {
    if (op.type !== "equal") changeIdx.push(idx);
  });
  if (changeIdx.length === 0) return { patch: "", additions: 0, deletions: 0 };

  // Merge change ranges separated by <= 2*context equal lines.
  const ranges: Array<{ start: number; end: number }> = [];
  for (const idx of changeIdx) {
    const start = Math.max(0, idx - context);
    const end = Math.min(ops.length - 1, idx + context);
    const last = ranges[ranges.length - 1];
    if (last && start <= last.end + 1) {
      last.end = Math.max(last.end, end);
    } else {
      ranges.push({ start, end });
    }
  }

  const out: string[] = [`--- ${oldHeader}`, `+++ ${newHeader}`];
  let additions = 0;
  let deletions = 0;

  for (const range of ranges) {
    const slice = ops.slice(range.start, range.end + 1);
    let oldCount = 0;
    let newCount = 0;
    let oldStart = 0;
    let newStart = 0;

    for (const op of slice) {
      if (op.type === "equal") {
        oldCount += 1;
        newCount += 1;
        if (oldStart === 0) oldStart = op.oldNo;
        if (newStart === 0) newStart = op.newNo;
      } else if (op.type === "delete") {
        oldCount += 1;
        if (oldStart === 0) oldStart = op.oldNo;
        deletions += 1;
      } else {
        newCount += 1;
        if (newStart === 0) newStart = op.newNo;
        additions += 1;
      }
    }

    // Pure insertions have no old line; anchor after the previous old line.
    if (oldStart === 0) {
      const prevOld = ops
        .slice(0, range.start)
        .reverse()
        .find((op) => op.type !== "insert");
      oldStart = prevOld ? prevOld.oldNo : 0;
    }
    if (newStart === 0) {
      const prevNew = ops
        .slice(0, range.start)
        .reverse()
        .find((op) => op.type !== "delete");
      newStart = prevNew ? prevNew.newNo : 0;
    }

    out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
    for (const op of slice) {
      if (op.type === "equal") out.push(` ${op.line}`);
      else if (op.type === "delete") out.push(`-${op.line}`);
      else out.push(`+${op.line}`);
    }
  }

  return { patch: `${out.join("\n")}\n`, additions, deletions };
}

/* ------------------------------------------------------------------ */
/* Handler                                                             */
/* ------------------------------------------------------------------ */

export async function runProposeA11yPatch(
  input: ProposeA11yPatchInput,
  workspaceRoot: string = process.cwd(),
): Promise<ProposeA11yPatchOutput> {
  const { absolutePath, displayPath } = await resolvePatchTarget(input.filePath, workspaceRoot);

  let original: string;
  if (input.source !== undefined) {
    original = input.source;
  } else {
    try {
      original = await readFile(absolutePath, "utf8");
    } catch {
      throw new ToolInputError(
        "Source was not provided and the target file could not be read from disk.",
      );
    }
  }

  if (original.length === 0) {
    throw new ToolInputError("Source markup is empty; nothing to patch.");
  }
  if (original.length > 500_000) {
    throw new ToolInputError("Source markup is too large to patch safely (limit 500000 chars).");
  }
  if (!/<[a-zA-Z]/.test(original)) {
    throw new ToolInputError(
      "Source does not look like HTML/JSX markup; only markup accessibility patches are supported.",
    );
  }

  const requestedRules = Array.from(new Set(input.violations.map((v) => v.rule)));
  const rulesApplied: string[] = [];
  const unresolvedRules: string[] = [];
  let updated = original;

  // Order matters: remove broken images before adding alt text.
  const orderedRules = [
    ...requestedRules.filter((r) => r === "empty-src"),
    ...requestedRules.filter((r) => r !== "empty-src"),
  ];

  for (const rule of orderedRules) {
    const result = applyRule(updated, rule);
    if (result.applied) {
      updated = result.next;
      rulesApplied.push(rule);
    } else {
      unresolvedRules.push(rule);
    }
  }

  const oldLines = splitLines(original);
  const newLines = splitLines(updated);
  const ops = buildDiffOps(oldLines, newLines);
  const { patch, additions, deletions } = formatUnifiedDiff(
    ops,
    `a/${displayPath}`,
    `b/${displayPath}`,
  );

  const notes: string[] = [
    "MUTATING TOOL: this patch was generated in memory only. No file was written to disk.",
    "Human approval is required before applying; review the unified diff and apply it manually.",
  ];
  if (patch === "") {
    notes.push("No automatically applicable change matched the reported violations.");
  }
  if (unresolvedRules.length > 0) {
    notes.push(
      `Not auto-fixable (manual review required): ${unresolvedRules.join(", ")}.`,
    );
  }
  if (rulesApplied.includes("image-alt")) {
    notes.push('Inserted alt="Descriptive image text" placeholders; replace them with meaningful text.');
  }
  if (rulesApplied.includes("html-lang")) {
    notes.push('Inserted lang="en" as a default; change it to the page\'s actual language.');
  }

  return {
    filePath: displayPath,
    route: input.route ?? null,
    mutating: true,
    requiresApproval: true,
    applied: false,
    patch,
    additions,
    deletions,
    rulesApplied,
    unresolvedRules,
    notes,
  };
}
