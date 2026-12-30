# Project Rules — Lab 6 Homework 1 (`hw-1`): #JusticeForHimassTanVuu Media Social Platform

## Tech Stack & Versions
- Frontend (`client/`): React 19 (`createRoot`), TypeScript (`strict: true`), Vite 5 (`"^5.4.0"`), **`"@vitejs/plugin-react": "^4.3.0"`** (BẮT BUỘC khóa bản 4.3.0), `zod`, Firebase v10+ Modular SDK, `pusher-js`.
- Backend (`server/`): Express 5, Mongoose 8, TypeScript (`strict: true`), `zod`, `firebase-admin` (Bearer token guard).

## Strict Code Contracts
- **Frontend:**
  - `createRoot` từ `react-dom/client` (CẤM `ReactDOM.render`), TypeScript strict + Zod validate mọi user input.
  - Incident **Stories carousel** + **Post cards** đạt chuẩn WCAG 2.2 AA: semantic `<button type="button">`, `aria-pressed` cho toggle Like/Bookmark, stable `key={post._id}`, 0 console warning.
  - Native browser `FormData` upload (CẤM Node `'form-data'`, CẤM set tay `Content-Type: multipart/form-data`) kèm thanh tiến trình upload real-time và **optimistic update**.
  - Pusher delta-sync: prepend & deduplicate theo `_id`, cleanup `channel.unbind_all()` và `pusher.disconnect()` khi unmount.
- **Backend:**
  - Express 5 + Mongoose 8 `Post` schema strict (`authorUid`, `mediaUrl`, `caption`, `likes`, `timestamps: true`), index `{ createdAt: -1 }`.
  - Expose **`POST /api/v2/media/sign`** trả về short-lived presigned PUT URL (R2/S3) hoặc signed Cloudinary params (`expiresIn <= 300s`, bind `ContentType`).
  - Mọi mutation route bảo vệ bởi **Firebase v10+ Bearer Token** middleware; không có/sai token trả HTTP `401`.
  - **ZERO Legacy Debt:** CẤM `gridfs-stream`, `multer-gridfs-storage`, `*.herokuapp.com`, `useNewUrlParser`, `useUnifiedTopology`, Mongoose 5 callbacks.

## React 19 & Local Environment Safety
- Không có MongoDB local: CHỈ tạo `.env.example`, không bắt buộc chạy `server/` hay MongoDB thật.
- `client/` BẮT BUỘC có mock/fallback data & upload progress simulator khi `fetch()` gặp `ERR_CONNECTION_REFUSED` hoặc thiếu env keys.
- KHÔNG lồng children vào void tags (`<input>`, `<img>`, `<track>`), KHÔNG truyền `src=""` (dùng `src={url || undefined}`).
