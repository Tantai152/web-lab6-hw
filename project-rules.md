# Project Rules — Lab 6 Homework 2 (`hw-2`): Custom Web-Dev MCP Server & QA Agent

## Tech Stack & Architecture
- `mcp-server/`: Custom MCP Server v2 (`@modelcontextprotocol/server`, `zod/v4`, TypeScript `strict: true`).
- `agent-qa/`: Bounded `ToolLoopAgent` (`@google/genai`, `zod`, TypeScript `strict: true`).
- `AGENTS.md`: Đặt tại root repo chuẩn AAIF, mô tả kiến trúc, setup, test, boundary rules và quy trình duyệt patch.

## Strict Code Contracts (MCP 2026-07-28)
- **3 Typed Dev-Agent MCP Tools** (đăng ký bằng `server.registerTool(name, { description, inputSchema, outputSchema }, handler)`):
  1. `scan_env_secrets` (Read-only): AST + regex scanner quét file dự án phát hiện API key lộ, token chưa mask, hoặc cấu hình `.env` chưa được ignore/commit an toàn.
  2. `audit_wcag_route` (Read-only): Kiểm tra accessibility tree (tương thích Playwright `browser_snapshot`) cho frontend route nhằm phát hiện lỗi WCAG 2.2 AA (thiếu label, clickable `<div>`, ảnh thiếu `alt`, `src=""`, `<center>`).
  3. `propose_a11y_patch` (**[MUTATING]**): Phân tích lỗi A11y và sinh **unified diff patch**; BẮT BUỘC bị khóa sau cổng xác nhận người dùng.
- **Agent Safety & Governance:**
  - `ToolLoopAgent` BẮT BUỘC có giới hạn vòng lặp: **`stopWhen: isStepCount(15)`**.
  - BẮT BUỘC bật cổng Human-in-the-Loop: **`toolApproval: { propose_a11y_patch: 'user-approval' }`**.
- **Transport Security:**
  - `stdio`: Chỉ ghi JSON-RPC frames hợp lệ ra `stdout`; mọi log/debug phải ghi ra `stderr`.
  - Streamable HTTP: Chỉ bind `127.0.0.1` và kiểm tra header `Origin` (trả HTTP `403` nếu sai/mismatch).
  - Lỗi runtime dự kiến phải trả `{ isError: true, content: [{ type: 'text', text: '...' }] }`, KHÔNG crash process.

## Local Environment Safety
- CẤM dùng legacy v1 `@modelcontextprotocol/sdk`.
- CHỈ tạo `.env.example`, tuyệt đối không hardcode secret thật.
- `agent-qa/` BẮT BUỘC có chế độ offline/mock (`--mock`) chạy mượt khi không có `GEMINI_API_KEY` hay Playwright browser.
