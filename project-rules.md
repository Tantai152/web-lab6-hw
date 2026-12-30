# Project Rules — Lab 6 Homework 3 (`hw-3`): Man Dan FC Streak Tracker, CI/CD & Observability

## Tech Stack & Versions
- Frontend (`client/`): React 19 (`createRoot`), TypeScript (`strict: true`), Vite 5 (`"^5.4.0"`), **`"@vitejs/plugin-react": "^4.3.0"`** (BẮT BUỘC khóa bản 4.3.0).
- Observability: `@sentry/react` với `browserTracingIntegration()` + Core Web Vitals (`LCP`, `INP`, `CLS`).
- Testing & CI: `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `eslint` (flat config), `@playwright/test`, `.github/workflows/ci.yml`.

## Strict Code Contracts
- **Man Dan FC Crisis & Table Tracker:**
  - Đếm chuỗi trận thua liên tiếp (consecutive losing-streak counter) real-time từ lịch sử kết quả.
  - BXH hiển thị vị trí **áp chót (2nd-from-bottom)** kèm delta lên/xuống hạng so với vòng trước.
  - Khu vực **post-match fan reaction stories** (semantic HTML, WCAG 2.2 AA, `key={item.id}`).
- **Observability & Sentry RUM:**
  - Cấu hình `@sentry/react` ở `client/src/config/sentry.ts` dùng `Sentry.browserTracingIntegration()`, chỉ kích hoạt gửi lên cloud khi có `VITE_SENTRY_DSN` (nếu thiếu vẫn chạy local RUM overlay hiển thị `LCP`, `INP`, `CLS` giả lập/thực tế từ PerformanceObserver mà không crash).
- **CI/CD & Quality Gates (`.github/workflows/ci.yml`):**
  - Chạy đủ 4 gates trên mọi push/PR:
    1. `tsc --noEmit`
    2. `eslint`
    3. `vitest run` (bắt buộc có **streak-edge regression tests**: mảng rỗng, toàn thắng, toàn thua, thua xen kẽ hòa/thắng)
    4. `playwright test` (headless E2E)
- **Portfolio & Accessibility:**
  - Chuẩn WCAG 2.2 AA (mục tiêu Lighthouse >= 95), có `README.md` mô tả kiến trúc, `.env.example`, và `AI_FAILURE_AUDIT.md`.

## React 19 & Local Environment Safety
- 100% frontend offline/mock data (không cần MongoDB hay backend).
- KHÔNG hardcode `VITE_SENTRY_DSN`, KHÔNG tạo `.env` chứa secret thật.
- KHÔNG lồng children vào void tags (`<input>`, `<img>`, `<track>`), KHÔNG truyền `src=""`.
