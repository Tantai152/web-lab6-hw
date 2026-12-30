# Lab 6 — Homework 3 (`hw-3`): Man Dan FC Streak Tracker, CI/CD & Observability

Ứng dụng React 19 + Vite 5 + TypeScript strict theo dõi chuỗi trận thua liên tiếp của **Man Dan FC**, vị trí **áp chót (2nd-from-bottom)** trên bảng xếp hạng, phản ứng người hâm mộ sau trận đấu và **Core Web Vitals (LCP / INP / CLS)** qua Sentry RUM.

Toàn bộ dữ liệu là mock 100% ngoại tuyến — không cần backend, không cần MongoDB, không gọi mạng.

## Kiến trúc

```
client/
├── index.html                     # Entry HTML, ngôn ngữ "vi", root #root
├── package.json                   # React 19, Vite ^5.4.0, @vitejs/plugin-react ^4.3.0 (khóa), Sentry, Vitest, Playwright, ESLint 9
├── tsconfig.json                  # strict: true, noUncheckedIndexedAccess, noUnusedLocals
├── vite.config.ts                 # Vite 5 + plugin-react (dev 127.0.0.1:5173, preview 127.0.0.1:4173)
├── vitest.config.ts               # jsdom + Testing Library setup, loại trừ e2e/
├── playwright.config.ts           # Chromium, webServer = vite preview
├── e2e/tracker.spec.ts            # E2E: heading, bộ đếm chuỗi thua, hàng áp chót
└── src/
    ├── main.tsx                   # initSentry() → createRoot(#root).render(<App />)
    ├── App.tsx                    # State lịch sử trận đấu + bố cục <header>/<main>/<section>
    ├── index.css                  # Theme tối tương phản cao, WCAG 2.2 AA, focus-visible, reduced-motion
    ├── config/sentry.ts           # initSentry(), getSentryStatus(), simulateMatchdaySpike()
    ├── hooks/useWebVitals.ts      # PerformanceObserver cho LCP/INP/CLS + fallback giả lập an toàn
    ├── utils/streak.ts            # Hàm thuần: calculateLosingStreak(), getRelegationDelta(), rankStandings()...
    ├── data/matchData.ts          # 10 trận (4 thua cuối), BXH 8 đội (Man Dan FC hạng 7/8), 5 fan stories
    ├── components/
    │   ├── StreakBanner.tsx       # Bộ đếm chuỗi thua real-time + nút thêm kết quả W/D/L mô phỏng
    │   ├── StandingsTable.tsx     # BXH highlight hàng áp chót + delta lên/xuống hạng
    │   ├── FanReactionStories.tsx # Post-match fan reaction stories (key={story.id})
    │   └── RumTelemetryPanel.tsx  # Trạng thái Sentry RUM, badge LCP/INP/CLS, nút "Simulate Matchday Spike"
    ├── test/setup.ts              # @testing-library/jest-dom/vitest
    ├── utils/streak.test.ts       # Regression tests cho biên chuỗi thua + delta áp chót
    └── App.test.tsx               # RTL tests cho UI chính
```

### Luồng dữ liệu

1. `main.tsx` gọi `initSentry()` trước khi render để `browserTracingIntegration()` bắt được page load.
2. `App.tsx` giữ state `matches` khởi tạo từ `MATCH_HISTORY` (cũ → mới, 4 trận thua cuối).
3. `StreakBanner` nhận `matches` và gọi `calculateLosingStreak()` (hàm thuần) để đếm số trận `'L'` liên tiếp từ trận gần nhất; nút **+ Thắng / + Hoà / + Thua** thêm trận mô phỏng vào state, bộ đếm cập nhật tức thì (thắng/hòa cắt chuỗi về 0).
4. `StandingsTable` dùng `rankStandings()` + `getRelegationDelta()` để tìm đội hạng áp chót; Man Dan FC (hạng 7/8) được highlight kèm delta `-1` so với vòng trước.
5. `RumTelemetryPanel` dùng `useWebVitals()` để hiển thị LCP / INP / CLS. Nút **Simulate Matchday Spike** vừa đẩy chỉ số vào vùng "Kém" vừa gọi `simulateMatchdaySpike()` (breadcrumb + message/span Sentry khi có DSN).

## Observability (Sentry RUM + Core Web Vitals)

- **DSN chỉ đọc từ `import.meta.env.VITE_SENTRY_DSN`** (không hardcode, không tạo `.env`; chỉ có `.env.example` ở root với giá trị mẫu).
- `Sentry.init({ enabled: Boolean(dsn), ... integrations: [Sentry.browserTracingIntegration()] })`:
  - Có DSN → gửi lỗi/span/message lên Sentry cloud.
  - Thiếu DSN → SDK là no-op an toàn, không gọi mạng, không crash; overlay RUM cục bộ vẫn theo dõi và hiển thị LCP/INP/CLS.
- `dataCollection` tắt gửi thông tin người dùng, cookie, header và query params; `beforeSend` xoá thêm header `authorization` / `cookie` nếu có.
- `useWebVitals` đăng ký `PerformanceObserver` cho `largest-contentful-paint`, `event` (Event Timing, ngưỡng 40ms), `layout-shift` (bỏ qua shift do người dùng gây ra). Khi trình duyệt không hỗ trợ (jsdom/headless) hoặc chỉ số chưa xuất hiện, hook dùng baseline giả lập an toàn `{ lcp: 1240ms, inp: 84ms, cls: 0.03 }` và ghi rõ nguồn chỉ số trên UI.
- "Simulate Matchday Spike" hiển thị `{ lcp: 3860ms, inp: 468ms, cls: 0.27 }` (cả 3 đều "Kém") để minh hoạ sự cố khi lượng CĐV truy cập tăng đột biến sau trận thua.

### Biến môi trường (`.env.example`)

| Biến | Ý nghĩa |
| --- | --- |
| `VITE_SENTRY_DSN` | DSN Sentry; để trống → Sentry tắt an toàn, RUM cục bộ vẫn chạy |
| `VITE_SENTRY_ENVIRONMENT` | Tên môi trường (mặc định theo `MODE`) |
| `VITE_SENTRY_TRACES_SAMPLE_RATE` | Tỉ lệ sample traces 0..1 (mặc định `1.0`) |
| `VITE_APP_NAME` | Tên hiển thị phụ (không bắt buộc) |

## CI Gates (`.github/workflows/ci.yml`)

Workflow chạy trên mọi `push` và `pull_request` (Node 20, `npm ci` trong `client/`, cài Chromium cho Playwright) với 4 gate:

| Gate | Lệnh | Nội dung |
| --- | --- | --- |
| 1. Type safety | `npm run typecheck` → `tsc --noEmit` | TypeScript strict, 0 lỗi |
| 2. Lint | `npm run lint` → `eslint .` | ESLint 9 flat config + typescript-eslint + react-hooks |
| 3. Unit/Component tests | `npm run test` → `vitest run` | `streak.test.ts` (rỗng, toàn thắng, toàn thua, đứt chuỗi, 1 trận thua, delta áp chót) + `App.test.tsx` |
| 4. E2E tests | `npm run test:e2e` → `playwright test` | Heading, bộ đếm cập nhật khi bấm W/L, hàng áp chót + delta hiển thị |

## Chạy cục bộ

```powershell
cd client
npm install
npm run dev          # http://127.0.0.1:5173
npm run typecheck
npm run lint
npm run test
npm run build
npx playwright install chromium   # lần đầu
npm run test:e2e
```

## Quy ước chất lượng

- React 19 (`createRoot`), không lồng children vào thẻ void, không `src=""`; landmark `<header>`, `<main>`, `<section>`; `<button type="button">`; `key={id}` cho mọi danh sách.
- WCAG 2.2 AA: tương phản cao trên nền tối, focus ring 3px `:focus-visible`, touch target ≥ 44px, `aria-live`/`role="status"` cho cập nhật động, hỗ trợ `prefers-reduced-motion` và `forced-colors`.
- Sau mỗi task trong `TASK_DECOMPOSITION.md` có một commit nguyên tử dạng `<type>(hw-3): complete task N <mô tả>`.
