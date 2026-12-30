import { execFileSync } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod/v4";
import {
  ToolInputError,
  assertInsideRoot,
  redactValue,
  resolveSafePath,
  toRelativePosix,
  truncateSnippet,
} from "./shared.js";

/* ------------------------------------------------------------------ */
/* Schemas                                                             */
/* ------------------------------------------------------------------ */

export const scanEnvSecretsInputSchema = z.object({
  path: z
    .string()
    .min(1)
    .describe(
      "Workspace-relative or absolute path to a directory or single file to scan (read-only).",
    ),
  extensions: z
    .array(z.string().min(1))
    .optional()
    .describe(
      "Optional list of file extensions to include, e.g. ['.ts', '.env', '.json'].",
    ),
  maxFileSizeBytes: z
    .number()
    .int()
    .positive()
    .max(2_000_000)
    .optional()
    .describe("Skip files larger than this many bytes (default 512000)."),
});

export const secretFindingSchema = z.object({
  file: z.string(),
  line: z.number().int().positive(),
  rule: z.string(),
  severity: z.enum(["low", "medium", "high", "critical"]),
  message: z.string(),
  redactedPreview: z.string(),
});

export const scanEnvSecretsOutputSchema = z.object({
  scanRoot: z.string(),
  filesScanned: z.number().int().nonnegative(),
  findings: z.array(secretFindingSchema),
  gitignore: z.object({
    present: z.boolean(),
    envIgnored: z.boolean(),
  }),
  envFiles: z.array(
    z.object({
      file: z.string(),
      exists: z.literal(true),
      gitTracked: z.boolean(),
    }),
  ),
  summary: z.object({
    total: z.number().int().nonnegative(),
    critical: z.number().int().nonnegative(),
    high: z.number().int().nonnegative(),
    medium: z.number().int().nonnegative(),
    low: z.number().int().nonnegative(),
  }),
  notes: z.array(z.string()),
});

export type ScanEnvSecretsInput = z.infer<typeof scanEnvSecretsInputSchema>;
export type ScanEnvSecretsOutput = z.infer<typeof scanEnvSecretsOutputSchema>;
type SecretFinding = z.infer<typeof secretFindingSchema>;

/* ------------------------------------------------------------------ */
/* Secret detection rules                                             */
/* ------------------------------------------------------------------ */

interface SecretRule {
  rule: string;
  severity: SecretFinding["severity"];
  message: string;
  pattern: RegExp;
  /** Optional capture-group index holding the secret value (defaults to 0). */
  valueGroup?: number;
}

// Patterns are assembled from fragments so this source file never contains a
// literal credential-shaped string that another scanner could flag.
const RULES: SecretRule[] = [
  {
    rule: "aws-access-key-id",
    severity: "critical",
    message: "Possible AWS access key id exposed in source.",
    pattern: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/,
  },
  {
    rule: "google-api-key",
    severity: "critical",
    message: "Possible Google API key exposed in source.",
    pattern: /\bAIza[0-9A-Za-z_-]{35}\b/,
  },
  {
    rule: "openai-style-key",
    severity: "critical",
    message: "Possible OpenAI-style secret key exposed in source.",
    pattern: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/,
  },
  {
    rule: "github-token",
    severity: "critical",
    message: "Possible GitHub personal access token exposed in source.",
    pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  },
  {
    rule: "slack-token",
    severity: "high",
    message: "Possible Slack token exposed in source.",
    pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  },
  {
    rule: "private-key-block",
    severity: "critical",
    message: "Private key material committed to the project.",
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY(?: BLOCK)?-----/,
  },
  {
    rule: "jwt-token",
    severity: "high",
    message: "Possible JSON Web Token hardcoded in source.",
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  },
  {
    rule: "generic-secret-assignment",
    severity: "high",
    message: "Hardcoded credential-like value assigned in source.",
    pattern:
      /\b(?:api[_-]?key|apikey|secret[_-]?key|client[_-]?secret|access[_-]?token|auth[_-]?token|password|passwd|pwd)\b\s*[:=]\s*["'`]([^"'`\s]{12,})["'`]/i,
    valueGroup: 1,
  },
];

const PLACEHOLDER_HINTS = [
  "your_",
  "your-",
  "changeme",
  "change_me",
  "change-me",
  "placeholder",
  "example",
  "sample",
  "dummy",
  "fake",
  "redacted",
  "xxxxxxxx",
  "process.env",
  "import.meta",
  "<",
  "${",
];

function looksLikePlaceholder(value: string): boolean {
  const lower = value.toLowerCase();
  if (PLACEHOLDER_HINTS.some((hint) => lower.includes(hint))) return true;
  // Values made of a single repeated character (e.g. "aaaaaaaaaaaa") are fixtures.
  if (new Set(lower).size <= 2) return true;
  return false;
}

function scanTextForSecrets(
  text: string,
  relativeFile: string,
  isEnvFile: boolean,
): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const lines = text.split(/\r?\n/);

  lines.forEach((line, index) => {
    const lineNumber = index + 1;

    for (const rule of RULES) {
      const match = rule.pattern.exec(line);
      if (!match) continue;

      const rawValue = rule.valueGroup !== undefined ? match[rule.valueGroup] : match[0];
      if (!rawValue) continue;
      if (looksLikePlaceholder(rawValue)) continue;

      // Generic assignments inside .env files are expected; only flag them if
      // the value is not a placeholder AND the file is not an ignored .env.
      if (rule.rule === "generic-secret-assignment" && isEnvFile) {
        // `.env` with a real-looking live credential is still worth reporting.
        const livePrefix = /^(sk-|pk_|AIza|ghp_|gho_|xox|AKIA)/;
        if (!livePrefix.test(rawValue)) continue;
      }

      findings.push({
        file: relativeFile,
        line: lineNumber,
        rule: rule.rule,
        severity: rule.severity,
        message: rule.message,
        redactedPreview: redactValue(rawValue),
      });
    }
  });

  return findings;
}

/* ------------------------------------------------------------------ */
/* Filesystem walking                                                  */
/* ------------------------------------------------------------------ */

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  ".next",
  ".nuxt",
  ".turbo",
  ".cache",
  "out",
]);

const DEFAULT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".yaml",
  ".yml",
  ".toml",
  ".ini",
  ".cfg",
  ".conf",
  ".properties",
  ".md",
  ".txt",
  ".sh",
  ".ps1",
  ".html",
  ".env",
]);

const ENV_FILE_RE = /^\.env(?:\.(?!example$)[A-Za-z0-9_-]+)?$/;

function normalizeExtension(ext: string): string {
  const trimmed = ext.trim().toLowerCase();
  if (trimmed.length === 0) return trimmed;
  return trimmed.startsWith(".") ? trimmed : `.${trimmed}`;
}

function fileExtension(fileName: string): string {
  const base = path.basename(fileName).toLowerCase();
  if (base.startsWith(".env")) return ".env";
  const ext = path.extname(base);
  return ext;
}

function shouldIncludeFile(
  fileName: string,
  allowed: Set<string> | undefined,
): boolean {
  const base = path.basename(fileName);
  const ext = fileExtension(fileName);
  if (allowed) {
    return allowed.has(ext) || (ext === ".env" && allowed.has(".env"));
  }
  if (ENV_FILE_RE.test(base)) return true;
  if (base === ".npmrc" || base === ".pypirc" || base === ".netrc") return true;
  return DEFAULT_EXTENSIONS.has(ext);
}

async function collectFiles(
  target: string,
  root: string,
  allowed: Set<string> | undefined,
  maxSize: number,
  out: string[],
): Promise<void> {
  const info = await stat(target);
  if (info.isFile()) {
    if (shouldIncludeFile(target, allowed) && info.size <= maxSize) {
      out.push(target);
    }
    return;
  }
  if (!info.isDirectory()) return;

  const entries = await readdir(target, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue; // never follow links during scans
    const child = path.join(target, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      await collectFiles(child, root, allowed, maxSize, out);
    } else if (entry.isFile()) {
      if (!shouldIncludeFile(entry.name, allowed)) continue;
      const childInfo = await stat(child);
      if (childInfo.size > maxSize) continue;
      try {
        await assertInsideRoot(child, root);
      } catch {
        continue;
      }
      out.push(child);
    }
  }
}

/* ------------------------------------------------------------------ */
/* .env / .gitignore hygiene                                           */
/* ------------------------------------------------------------------ */

async function readGitignore(root: string): Promise<{
  present: boolean;
  envIgnored: boolean;
}> {
  try {
    const content = await readFile(path.join(root, ".gitignore"), "utf8");
    const lines = content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#") && !line.startsWith("!"));
    const envIgnored = lines.some((line) => {
      const normalized = line.replace(/^\//, "").replace(/\/$/, "");
      return (
        normalized === ".env" ||
        normalized === ".env*" ||
        normalized === "*.env" ||
        normalized === ".env.*" ||
        normalized === "*/.env" ||
        normalized === "**/.env"
      );
    });
    return { present: true, envIgnored };
  } catch {
    return { present: false, envIgnored: false };
  }
}

function isGitTracked(root: string, absoluteFile: string): boolean {
  try {
    const relative = toRelativePosix(absoluteFile, root);
    execFileSync(
      "git",
      ["-C", root, "ls-files", "--error-unmatch", "--", relative],
      { stdio: "ignore", timeout: 4000 },
    );
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Handler                                                             */
/* ------------------------------------------------------------------ */

export async function runScanEnvSecrets(
  input: ScanEnvSecretsInput,
  workspaceRoot: string = process.cwd(),
): Promise<ScanEnvSecretsOutput> {
  const { absolutePath, workspaceRoot: realRoot } = await resolveSafePath(
    input.path,
    workspaceRoot,
  );

  const allowed = input.extensions
    ? new Set(input.extensions.map(normalizeExtension).filter(Boolean))
    : undefined;
  const maxSize = input.maxFileSizeBytes ?? 512_000;

  const files: string[] = [];
  await collectFiles(absolutePath, realRoot, allowed, maxSize, files);

  // Scan root = target directory for directory scans; parent dir for a single file.
  const targetInfo = await stat(absolutePath);
  const scanRoot = targetInfo.isDirectory() ? absolutePath : path.dirname(absolutePath);

  const gitignore = await readGitignore(realRoot);

  const findings: SecretFinding[] = [];
  const envFiles: ScanEnvSecretsOutput["envFiles"] = [];
  const notes: string[] = [];
  const envSeen = new Set<string>();

  for (const file of files) {
    const base = path.basename(file);
    const relativeFile = toRelativePosix(file, realRoot);
    const isEnvFile =
      ENV_FILE_RE.test(base) &&
      !/\.example$/.test(base) &&
      !/\.sample$/.test(base) &&
      !/\.template$/.test(base);

    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch {
      notes.push(`Skipped unreadable file: ${relativeFile}`);
      continue;
    }

    findings.push(...scanTextForSecrets(text, relativeFile, isEnvFile));

    if (isEnvFile && !envSeen.has(relativeFile)) {
      envSeen.add(relativeFile);
      const gitTracked = isGitTracked(realRoot, file);
      envFiles.push({ file: relativeFile, exists: true, gitTracked });

      if (gitTracked) {
        findings.push({
          file: relativeFile,
          line: 1,
          rule: "env-file-tracked",
          severity: "critical",
          message: "A real .env file is tracked by git; remove it from the index and rotate any secrets it held.",
          redactedPreview: "[env file]",
        });
      } else if (!gitignore.envIgnored) {
        findings.push({
          file: relativeFile,
          line: 1,
          rule: "env-file-not-ignored",
          severity: "high",
          message: "A real .env file exists but .gitignore does not ignore .env; it could be committed by accident.",
          redactedPreview: "[env file]",
        });
      }
    }
  }

  if (!gitignore.envIgnored) {
    const gitignorePath = path.join(realRoot, ".gitignore");
    let line = 1;
    try {
      const existing = await readFile(gitignorePath, "utf8");
      line = existing.split(/\r?\n/).length;
    } catch {
      line = 1;
    }
    findings.push({
      file: ".gitignore",
      line,
      rule: "gitignore-missing-env",
      severity: "medium",
      message: gitignore.present
        ? ".gitignore does not contain an entry ignoring .env files."
        : "No .gitignore found at the workspace root; add one that ignores .env.",
      redactedPreview: "[gitignore]",
    });
  }

  if (files.length === 0) {
    notes.push("No scannable files matched the selected extensions.");
  }
  notes.push("Scan was read-only; no files were created, modified, or deleted.");

  const summary = {
    total: findings.length,
    critical: findings.filter((f) => f.severity === "critical").length,
    high: findings.filter((f) => f.severity === "high").length,
    medium: findings.filter((f) => f.severity === "medium").length,
    low: findings.filter((f) => f.severity === "low").length,
  };

  return {
    scanRoot: toRelativePosix(scanRoot, realRoot) || ".",
    filesScanned: files.length,
    findings,
    gitignore,
    envFiles,
    summary,
    notes,
  };
}

/** Exported for tests: scan a single text blob without touching disk. */
export function scanText(text: string, relativeFile = "<memory>"): SecretFinding[] {
  return scanTextForSecrets(text, relativeFile, false);
}

export { truncateSnippet, ToolInputError };
