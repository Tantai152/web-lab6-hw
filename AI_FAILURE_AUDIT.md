# AI Failure Audit — Lab 6 `hw-3`

## Vulnerability 01: Off-by-One Consecutive Losing-Streak Regression
- **AI Prompt used:** (Cập nhật nếu gặp lỗi khi chạy Zed Agent)
- **AI Generated Code (Error):** Dùng `matches.filter(m => m.result === 'L').length` để tính chuỗi thua liên tiếp thay vì đếm từ trận mới nhất cho đến khi gặp `W`/`D`.
- **Risk:** Báo sai chuỗi thua (tính cả các trận thua cũ trước khi thắng/hòa), sai lệch dữ liệu dashboard.
- **Detection Method:** Viết bộ unit test biên trong `src/utils/streak.test.ts` bằng Vitest (`['W', 'L', 'D', 'L', 'L']` phải trả về `2`, không phải `3`).
- **Engineering Refactor:** Duyệt mảng từ cuối/mới nhất và `break` ngay khi `result !== 'L'`, khóa regression bằng Vitest trong GitHub Actions CI.

## Vulnerability 02: Hardcoded Sentry DSN & Unconditional Crash on Missing Env
- **AI Prompt used:** (Cập nhật nếu gặp lỗi khi chạy Zed Agent)
- **AI Generated Code (Error):** Hardcode DSN thật vào `src/main.tsx` hoặc throw lỗi khi `VITE_SENTRY_DSN` rỗng ở môi trường local/CI.
- **Risk:** Lộ DSN cấu hình và làm crash trắng màn hình khi chạy build/test không có secret.
- **Detection Method:** Audit `src/config/sentry.ts` và chạy `npm run build` + `vitest run` không kèm `.env`.
- **Engineering Refactor:** Đọc `import.meta.env.VITE_SENTRY_DSN`, chỉ bật `Sentry.init` khi DSN tồn tại và luôn có `enabled: Boolean(dsn)`.
