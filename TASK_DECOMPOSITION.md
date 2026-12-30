# Task Decomposition — Lab 6 `hw-2` (Custom Web-Dev MCP Server & QA Agent)

- [x] **Task 1: Author Root `AGENTS.md` & Scaffold `mcp-server/` (MCP v2 + `zod/v4`)**
  Tạo `AGENTS.md` đầy đủ ở root repo. Khởi tạo `mcp-server/package.json` (`@modelcontextprotocol/server`, `zod`, TypeScript strict), `tsconfig.json`, và `src/utils/logger.ts` (chỉ ghi ra `stderr`).
- [x] **Task 2: Implement Tool 1 (`scan_env_secrets`) & Tool 2 (`audit_wcag_route`)**
  Tạo `mcp-server/src/tools/scanEnvSecrets.ts` (regex + basic AST-like token scanning, phát hiện secret lộ & `.env` tracking risk, chặn path traversal) và `mcp-server/src/tools/auditWcagRoute.ts` (audit accessibility tree theo chuẩn WCAG 2.2 AA, có fallback mock snapshot khi offline).
- [x] **Task 3: Implement Tool 3 (`propose_a11y_patch` [MUTATING]) & Register Tools**
  Tạo `mcp-server/src/tools/proposeA11yPatch.ts` (sinh unified diff patch không tự ghi đè file) và `mcp-server/src/server.ts` đăng ký cả 3 tool qua `server.registerTool(...)` với `{ isError: true }` error frames.
- [x] **Task 4: Implement `stdio` & Hardened Streamable HTTP Transports**
  Tạo `mcp-server/src/stdio.ts` (`stdout` thuần JSON-RPC, log ra `stderr`) và `mcp-server/src/http.ts` (bind `127.0.0.1`, validate `Origin` trả HTTP `403` nếu mismatch, route `/health`).
- [x] **Task 5: Implement Bounded `ToolLoopAgent` (`agent-qa/`)**
  Khởi tạo `agent-qa/package.json` (`@google/genai`, `zod`, TypeScript strict), `tsconfig.json`, `src/agent.ts` cấu hình **`stopWhen: isStepCount(15)`** và **`toolApproval: { propose_a11y_patch: 'user-approval' }`**, cùng `src/cli.ts` hỗ trợ chế độ live (`GEMINI_API_KEY`) và `--mock` offline simulation (gọi đủ 3 tool + demo prompt duyệt patch).
- [ ] **Task 6: Verify Typecheck, Build, Security Rules & Offline Smoke Test**
  Chạy `npm run typecheck` và `npm run build` cho cả `mcp-server/` và `agent-qa/`. Chạy `npm run start:mock` trong `agent-qa/` xác nhận tool loop dừng trong giới hạn 15 bước và dừng chờ xác nhận ở `propose_a11y_patch`.
