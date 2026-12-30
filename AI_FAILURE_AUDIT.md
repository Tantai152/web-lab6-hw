# AI Failure Audit — Lab 6 `hw-2`

## Vulnerability 01: Autonomous File Mutation Without Human Approval
- **AI Prompt used:** (Cập nhật nếu gặp lỗi khi chạy Zed Agent)
- **AI Generated Code (Error):** Cho phép tool `propose_a11y_patch` ghi trực tiếp unified diff vào mã nguồn mà không hỏi xác nhận.
- **Risk:** AI có thể sinh bản vá sai logic/phá vỡ UI hoặc ghi đè file ngoài ý muốn.
- **Detection Method:** Audit `agent-qa/src/agent.ts` và kiểm thử luồng `start:mock`.
- **Engineering Refactor:** Áp dụng `toolApproval: { propose_a11y_patch: 'user-approval' }` và chỉ xuất unified diff patch cho developer review trước khi apply.

## Vulnerability 02: Unbounded Tool Loop & Corrupted `stdio` Stream
- **AI Prompt used:** (Cập nhật nếu gặp lỗi khi chạy Zed Agent)
- **AI Generated Code (Error):** Không đặt `stopWhen` cho `ToolLoopAgent` và dùng `console.log()` trong MCP `stdio` server.
- **Risk:** Đốt token vô hạn khi agent kẹt lỗi và làm hỏng khung JSON-RPC trên `stdout`.
- **Detection Method:** Kiểm tra `src/agent.ts` và grep `console.log` trong `mcp-server/src/`.
- **Engineering Refactor:** Khóa chặt `stopWhen: isStepCount(15)` và chuyển toàn bộ logging sang `stderr`.
