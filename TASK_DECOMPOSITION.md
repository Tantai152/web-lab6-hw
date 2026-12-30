# Task Decomposition — Lab 6 `hw-1` (#JusticeForHimassTanVuu Media Social Platform)

- [x] **Task 1: Scaffold `server/` Express 5 + Mongoose 8 + Firebase Bearer Guard**
  Khởi tạo `server/package.json`, `tsconfig.json` strict, `src/config/db.ts` (clean Mongoose 8), `src/models/Post.ts` (`timestamps: true`, index `{ createdAt: -1 }`), và `src/middlewares/authGuard.ts` (kiểm tra `Authorization: Bearer <token>`, trả HTTP `401` khi thiếu/không hợp lệ).
- [x] **Task 2: Implement `POST /api/v2/media/sign` & Protected Post Mutations**
  Tạo `server/src/routes/media.routes.ts` (`POST /api/v2/media/sign` validate bằng Zod, bind `ContentType`, `expiresIn: 300`, không GridFS) và `server/src/routes/post.routes.ts` (`GET /api/posts`, `POST /api/posts`, `PATCH /api/posts/:id/like` đều bảo vệ bởi `authGuard`), cùng `server/src/app.ts` & `src/index.ts`.
- [x] **Task 3: Scaffold `client/` React 19 + Vite 5 + TS Strict & Schemas**
  Khởi tạo `client/package.json` (khóa `"@vitejs/plugin-react": "^4.3.0"`), `tsconfig.json` strict, `vite.config.ts`, `index.html`, `src/main.tsx` (`createRoot`), `src/schemas/post.schema.ts` (Zod), `src/data/mockFeed.ts` (dữ liệu Stories + Posts fallback cho `#JusticeForHimassTanVuu`). Chạy `npm install` trong `client/`.
- [ ] **Task 4: Implement `useMediaFeed` (Delta Sync + Optimistic Updates + Upload Progress)**
  Tạo `client/src/hooks/useMediaFeed.ts`: lấy mock/API feed, Pusher delta-sync deduplicate theo `_id` kèm cleanup `channel.unbind_all()` & `pusher.disconnect()`, optimistic toggle like & prepend post, kèm upload simulator (request `/api/v2/media/sign` -> progress 0→100% -> save metadata) khi offline.
- [ ] **Task 5: Build Stories Carousel, Native `FormData` Uploader & WCAG PostCard**
  Tạo `StoriesCarousel.tsx`, `MediaUploader.tsx` (native browser `FormData`, Zod validation, real-time progress bar, `src={previewUrl || undefined}`), và `PostCard.tsx` (semantic `<button type="button">`, `aria-pressed` cho Like/Bookmark, stable `key={post._id}`).
- [ ] **Task 6: Assemble `App.tsx`, Styling, Verify Typecheck & Build**
  Hoàn thiện giao diện `#JusticeForHimassTanVuu` sạch đẹp (kèm nút "Simulate Pusher Delta" + auth toggle để test Bearer token header). Chạy `npm run typecheck` ở cả `server/` & `client/`, và `npm run build` ở `client/`.
