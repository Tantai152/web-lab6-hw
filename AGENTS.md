# AGENTS.md — Lab 6 Homework 2 (`hw-2`): Custom Web-Dev MCP Server & QA Agent

This repository implements a local, security-hardened **Web-Dev MCP Server** (MCP 2026-07-28, `@modelcontextprotocol/server` v2 + `zod/v4`) and a bounded **QA Agent** (`agent-qa/`) that drives it through three typed tools. This file is the operating manual for humans and AI agents working in this repo.

## 1. Repository Layout

```
.
├─ AGENTS.md                  # This operating manual (architecture, setup, tests, security, HITL rules)
├─ project-rules.md           # Assignment constraints for hw-2
├─ TASK_DECOMPOSITION.md      # Task 1..6 checklist (tick a task only after it is verified)
├─ .env.example               # Placeholder env vars only — never put real secrets here
├─ mcp-server/                # Custom MCP server (MCP 2026-07-28)
│  ├─ package.json
│  ├─ tsconfig.json           # strict: true, NodeNext ESM
│  └─ src/
│     ├─ server.ts            # createMcpServer(): registers the 3 typed tools
│     ├─ stdio.ts             # stdio entrypoint: stdout = JSON-RPC only, logs → stderr
│     ├─ http.ts              # Streamable HTTP entrypoint on 127.0.0.1 with Origin allowlist + /health
│     ├─ utils/logger.ts      # stderr-only structured logger (never touches stdout)
│     └─ tools/
│        ├─ scanEnvSecrets.ts # Tool 1 [read-only]
│        ├─ auditWcagRoute.ts # Tool 2 [read-only]
│        ├─ proposeA11yPatch.ts # Tool 3 [MUTATING — gated by human approval]
│        └─ shared.ts         # Shared types / error frame helpers
└─ agent-qa/                  # Bounded ToolLoopAgent + CLI (live Gemini or --mock)
   ├─ package.json
   ├─ tsconfig.json           # strict: true, NodeNext ESM
   ├─ fixtures/checkout.html  # Demo markup audited/patched by --mock (no secrets)
   └─ src/
      ├─ agent.ts             # ToolLoopAgent config: stopWhen isStepCount(15), toolApproval
      ├─ toolLoopAgent.ts     # Bounded agent loop + isStepCount() + approval-gate handling
      ├─ mcpClient.ts         # Minimal MCP stdio JSON-RPC client (spawns mcp-server/dist/stdio.js)
      ├─ mockDriver.ts        # Deterministic offline model script for --mock
      ├─ geminiDriver.ts      # Live @google/genai function-calling driver
      └─ cli.ts               # Live Gemini mode (GEMINI_API_KEY) + --mock offline simulation
```

## 2. Architecture

### 2.1 MCP Server (`mcp-server/`)

- Built **exclusively** on `@modelcontextprotocol/server` **v2** (`^2.6.0`) and `zod` v4 (`zod/v4`). The legacy v1 package `@modelcontextprotocol/sdk` is **forbidden** and must never be installed or imported.
- `src/server.ts` exposes `createMcpServer()` which builds an `McpServer` and registers the three tools with `server.registerTool(name, { description, inputSchema, outputSchema, annotations }, handler)`. Each schema is a `zod` object, so `tools/list` advertises real JSON Schema for inputs and outputs.
- Every handler returns a typed `structuredContent` object (validated against `outputSchema` by the SDK) plus a JSON text `content` block.
- **Expected errors never crash the process.** A handler catches expected failures (bad path, traversal attempt, missing file, no markup to audit, unsupported patch rule, etc.) and returns:
  ```json
  { "isError": true, "content": [{ "type": "text", "text": "<human-readable reason>" }] }
  ```
  Unexpected exceptions are caught at the same boundary and mapped to the same error frame.
- Transports:
  - **stdio** (`src/stdio.ts`): serves MCP over stdin/stdout via the SDK stdio transport (`serveStdio`/`StdioServerTransport`). `stdout` carries **only** valid JSON-RPC frames; all logging goes to `stderr` through `src/utils/logger.ts`.
  - **Streamable HTTP** (`src/http.ts`): uses the v2 `createMcpHandler` and a Node `http` server bound strictly to `127.0.0.1` (loopback only). Every request is screened for `Origin` before it reaches the MCP handler; `/health` reports liveness.

### 2.2 Tool Contracts

| Tool | Kind | Purpose | Input (zod) | Output (zod) |
|---|---|---|---|---|
| `scan_env_secrets` | Read-only | AST-like + regex scan of project files for exposed API keys, unmasked tokens, and `.env` tracking/ignore risks. | `path` (required, workspace-relative or absolute), optional `extensions`, `includeContent` | `{ scanRoot, filesScanned, findings[], summary }` |
| `audit_wcag_route` | Read-only | Audits an accessibility tree / HTML snapshot for WCAG 2.2 AA violations (missing labels, clickable `<div>`/`<span>`, images without `alt`, empty `src`, `<center>`, skipped headings, etc.). Falls back to a bundled offline mock snapshot when `snapshot` is absent. | `route` (required), optional `snapshot` (Playwright `browser_snapshot`-compatible string/object), `url` | `{ route, source, violations[], summary }` |
| `propose_a11y_patch` | **MUTATING (gated)** | Turns audit violations + source markup into a **unified diff** suggestion. **Never writes to disk** — it only returns the diff for human review. | `filePath` (required), `violations` (required), optional `source` (current file content), `route` | `{ filePath, patch, additions, deletions, requiresApproval: true, applied: false, notes[] }` |

Output files that might contain secrets are never echoed verbatim. Secret findings contain only a **redacted preview** (first/last characters) so the scanner can report safely.

### 2.3 ToolLoopAgent (`agent-qa/`)

- `src/agent.ts` exports the agent configuration with the mandatory safety limits:
  - **`stopWhen: isStepCount(15)`** — hard cap of 15 model/tool steps per run.
  - **`toolApproval: { propose_a11y_patch: 'user-approval' }`** — the mutating tool is locked behind an explicit human approval gate.
- Each of the three MCP tools is exposed as a typed agent tool. Read-only tools (`scan_env_secrets`, `audit_wcag_route`) may run automatically; `propose_a11y_patch` must surface its unified diff and wait for a human `y/N` decision before being considered approved.
- `src/cli.ts`:
  - **Live mode:** when `GEMINI_API_KEY` is set, uses `@google/genai` to drive Gemini with the typed tool declarations; the approval gate is still enforced locally.
  - **`--mock` mode (offline):** no network, no API key, no browser required. Runs a deterministic simulation that invokes all three tools over a real MCP stdio subprocess, prints each result, and demonstrates the `propose_a11y_patch` unified diff approval prompt. When stdin is not a TTY (CI/pipes), the approval gate fails closed and reports the patch as REJECTED without hanging. `npm run start:mock` requires `mcp-server/` to be built first.
  - If `GEMINI_API_KEY` is missing and `--mock` was not passed, the CLI prints a clear message and exits non-zero (or falls back per its own help text) — it never pretends to be a live model call.

## 3. Setup

Prerequisites: **Node.js ≥ 20** (verified on Node 24) and npm.

```powershell
# From the repository root
cd mcp-server
npm install

cd ..\agent-qa
npm install
```

Environment configuration is documented in `.env.example` (root). Copy the values you need into your shell or a local `.env` file that is **git-ignored**:

| Variable | Default | Used by | Notes |
|---|---|---|---|
| `MCP_HTTP_HOST` | `127.0.0.1` | `mcp-server` HTTP | Hard-forced to loopback regardless of value |
| `MCP_HTTP_PORT` | `3100` | `mcp-server` HTTP | Loopback port |
| `MCP_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | `mcp-server` HTTP | Comma-separated exact-match allowlist |
| `GEMINI_API_KEY` | *(unset)* | `agent-qa` live mode | Optional; never commit a real key |
| `GEMINI_MODEL` | `gemini-2.5-flash` | `agent-qa` live mode | Model id |
| `QA_TARGET_URL` | `http://localhost:5173` | `agent-qa` | Target app for audits |

`.env` and `.env.local` are git-ignored. Only `.env.example` with placeholder values is tracked. **Never create or commit a real `.env` in this repo.**

## 4. Commands & Verification

Run from each package directory.

### `mcp-server/`

| Command | What it does |
|---|---|
| `npm run typecheck` | `tsc -p tsconfig.json --noEmit` (strict) |
| `npm run build` | Compile `src/` → `dist/` |
| `npm run start:stdio` | Run the stdio server (`node dist/stdio.js`) |
| `npm run start:http` | Run the Streamable HTTP server on `127.0.0.1` (`node dist/http.js`) |

### `agent-qa/`

| Command | What it does |
|---|---|
| `npm run typecheck` | `tsc -p tsconfig.json --noEmit` (strict) |
| `npm run build` | Compile `src/` → `dist/` |
| `npm run start` | Live Gemini agent (requires `GEMINI_API_KEY`) |
| `npm run start:mock` | Offline end-to-end simulation of all 3 tools + approval gate |

### Required acceptance checks (Task 6)

```powershell
cd mcp-server; npm run typecheck; npm run build
cd ..\agent-qa; npm run typecheck; npm run build; npm run start:mock
```

The `start:mock` run must show:
1. The loop never exceeds **15 steps** (`stopWhen: isStepCount(15)`).
2. All three tools (`scan_env_secrets`, `audit_wcag_route`, `propose_a11y_patch`) were invoked with typed results.
3. `propose_a11y_patch` printed a unified diff and **stopped at the user-approval gate**.

Manual transport smoke tests (optional but recommended):

```powershell
# stdio: stdout must contain only JSON-RPC lines; diagnostics go to stderr
'{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"smoke","version":"0.0.0"}}}' |
  node dist/stdio.js 2>$null

# HTTP: /health is open; POST without/with bad Origin must be 403
Invoke-WebRequest http://127.0.0.1:3100/health -UseBasicParsing
Invoke-WebRequest http://127.0.0.1:3100/mcp -Method Post -Headers @{ Origin = 'http://evil.example' } -Body '{}' -ContentType 'application/json'
```

## 5. Security Boundaries

### 5.1 Transport security

- **stdio:** stdout is a pure JSON-RPC channel. Do **not** use `console.log` anywhere in `mcp-server/src`; use `logger` (`src/utils/logger.ts`) which writes only to `stderr`. A stray stdout write corrupts the protocol stream.
- **Streamable HTTP:**
  - Bind address is **always `127.0.0.1`**. Never `0.0.0.0`, never `::`, never a configurable public host.
  - **`Origin` validation:** every non-`/health` request must present an `Origin` header that exactly matches an entry in the allowlist (`MCP_ALLOWED_ORIGINS`). Missing `Origin` or any mismatch → HTTP **403** with a JSON error body; the request never reaches the MCP handler.
  - `GET /health` returns `200 { status: "ok", ... }` for local liveness checks and does not expose secrets, file paths, or environment values.
  - Request bodies are size-limited and malformed JSON is rejected with `400`/`403` as appropriate, without crashing.

### 5.2 Filesystem security (tools)

- `scan_env_secrets` and `propose_a11y_patch` resolve paths through a shared guard:
  - Reject `..` traversal segments and null bytes.
  - Reject symlinks that resolve outside the scan root (`fs.realpath` containment check).
  - Only scan regular files; skip `node_modules`, `.git`, `dist`, `build`, and binary/large files.
- `scan_env_secrets` is **read-only** — it never modifies, creates, or deletes files.
- `audit_wcag_route` is **read-only** and works fully offline: if no snapshot is supplied it uses a bundled mock snapshot; it never launches a browser or fetches a remote URL implicitly.
- `propose_a11y_patch` is **read-only with respect to disk**: it computes a unified diff in memory and returns it as text. It must **never** write, overwrite, rename, or delete project files. The only way a patch reaches disk is a human manually applying the diff (or approving it through an external workflow).

### 5.3 Secrets & local environment

- No hardcoded credentials anywhere in source, tests, fixtures, or docs. Test fixtures use obviously fake placeholders (e.g. `sk_test_...` constructed at runtime or `AKIAIOSFODNN7EXAMPLE`).
- Never create `.env`/`.env.local` as part of setup; only `.env.example` is tracked.
- `GEMINI_API_KEY` is read lazily from `process.env` in live mode only; it is never logged or embedded in output.
- `.gitignore` covers `node_modules/`, `dist/`, `.env`, `.env.local`, `*.log`, `.DS_Store`.
- Do not install `@modelcontextprotocol/sdk` (v1). Verify with `npm ls @modelcontextprotocol/sdk` → empty.

## 6. Human-in-the-Loop (HITL) Patch Approval Rules

`propose_a11y_patch` is the **only mutating tool** and is classified `[MUTATING]`. The following rules are non-negotiable:

1. **Approval gate is always on.** The agent configuration MUST keep
   ```ts
   stopWhen: isStepCount(15),
   toolApproval: { propose_a11y_patch: 'user-approval' },
   ```
   Removing, weakening, or bypassing either setting is a security regression.
2. **No silent writes.** The tool returns a unified diff and `applied: false`, `requiresApproval: true`. It must never modify the filesystem. Any auto-apply feature is out of scope.
3. **Show before asking.** Before requesting approval, the agent/CLI prints the target file path and the full unified diff so the human can review every added/removed line.
4. **Explicit decision.** Approval requires an affirmative human response (default **No**; empty input or anything other than `y`/`yes` rejects). Rejection leaves files untouched and the agent reports "patch not applied".
5. **Bounded loop.** Regardless of approval decisions, the agent stops after at most 15 steps.
6. **Fail closed.** If approval cannot be obtained (non-interactive shell, no TTY, timeout), treat it as **rejected**.
7. **Scope.** A proposed patch may only touch the file named in `filePath` and only lines tied to reported violations; never touch secrets, `.env*`, lockfiles, or build output.

## 7. Working Agreements for Contributors (human or AI)

- Follow `TASK_DECOMPOSITION.md` in order (Task 1 → Task 6). Tick the checkbox only after the task's acceptance criteria are met.
- Keep TypeScript `strict: true` clean; no `any` escape hatches in public tool contracts.
- Use the `write`/`edit` tools for files containing non-ASCII text (Vietnamese) to preserve UTF-8.
- Commit format after each task: `<type>(hw-2): complete task N <short summary>` (e.g. `feat(hw-2): complete task 2 implement secret and wcag tools`).
- Do not delete unrelated user work or leftover directories (`client/`, `server/`) from other branches.
- Report results honestly: if a command was not run, say so.
