# Task Decomposition — Lab 6 `hw-3` (Man Dan FC Streak Tracker, CI/CD & Observability)

- [x] **Task 1: Scaffold `client/` React 19 + Vite 5 + TS Strict + ESLint + Sentry**
  Khởi tạo `client/package.json` (khóa `"@vitejs/plugin-react": "^4.3.0"`, cài `@sentry/react`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `@playwright/test`, `eslint`), `tsconfig.json` strict, `vite.config.ts`, `eslint.config.js`, `index.html`, và `src/config/sentry.ts` (`browserTracingIntegration()`).
- [x] **Task 2: Implement Streak Calculation Logic, Standings Data & Mock Stories**
  Tạo `client/src/utils/streak.ts` (hàm thuần tính consecutive losing streak + standings delta áp chót) và `client/src/data/matchData.ts` (kết quả trận đấu, BXH có Man Dan FC đứng 2nd-from-bottom, và post-match fan reaction stories).
- [x] **Task 3: Build Web Vitals RUM Panel & Matchday UI Components**
  Tạo `client/src/hooks/useWebVitals.ts` (đọc LCP/INP/CLS qua `PerformanceObserver` có fallback safe), `StreakBanner.tsx`, `StandingsTable.tsx` (highlight hàng áp chót + delta), `FanReactionStories.tsx`, và `RumTelemetryPanel.tsx` (hiển thị trạng thái Sentry RUM + matchday traffic spike simulator).
- [x] **Task 4: Assemble `App.tsx`, WCAG 2.2 AA Styling & `README.md`**
  Hoàn thiện `App.tsx`, `index.css` (contrast cao, focus-visible rõ ràng, semantic landmarks `<header>`, `<main>`, `<section>`), `src/main.tsx` (`createRoot` + `Sentry.init`), và `README.md` kiến trúc ở root.
- [x] **Task 5: Write Vitest Streak-Edge Regression Tests & Playwright E2E Suite**
  Cấu hình `client/vitest.config.ts`, `client/src/test/setup.ts`, `client/src/utils/streak.test.ts` (test biên: rỗng, toàn thắng, toàn thua, đứt chuỗi bởi hòa/thắng), `client/src/App.test.tsx`, `client/playwright.config.ts`, và `client/e2e/tracker.spec.ts`.
- [x] **Task 6: Configure `.github/workflows/ci.yml` & Verify All Local Gates**
  Tạo `.github/workflows/ci.yml` chạy đủ 4 gates (`tsc --noEmit`, `eslint`, `vitest run`, `playwright test`). Chạy `typecheck`, `lint`, `test`, và `build` trong `client/` đảm bảo 0 lỗi.
