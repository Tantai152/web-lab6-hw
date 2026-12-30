# AI Failure Audit — Lab 6 `hw-1`

## Vulnerability 01: Unauthenticated Mutations & Legacy Heroku/GridFS Endpoints
- **AI Prompt used:** (Cập nhật nếu gặp lỗi khi chạy Zed Agent)
- **AI Generated Code (Error):** Tạo `POST /api/posts` không có auth middleware, gọi URL cũ `*.herokuapp.com` hoặc cài `gridfs-stream`.
- **Risk:** Bất kỳ ai cũng spam/xóa được dữ liệu media, endpoint chết, và DB nghẽn connection pool.
- **Detection Method:** Audit route middleware trong `server/src/routes/` và grep `herokuapp`/`gridfs`.
- **Engineering Refactor:** Bảo vệ toàn bộ mutation bằng Firebase v10+ Bearer Token guard (HTTP `401`), dùng `POST /api/v2/media/sign` cho Direct Upload R2/S3/Cloudinary.

## Vulnerability 02: Non-Accessible Clickable Divs & Missing Pusher Cleanup
- **AI Prompt used:** (Cập nhật nếu gặp lỗi khi chạy Zed Agent)
- **AI Generated Code (Error):** Dùng `<div onClick={handleLike}>` không có `aria-pressed`, thiếu `channel.unbind_all()`/`pusher.disconnect()` khi unmount.
- **Risk:** Vi phạm WCAG 2.2 AA (không điều khiển được bằng bàn phím/screen reader) và rò rỉ WebSocket listener.
- **Detection Method:** Kiểm tra JSX bằng keyboard navigation và audit `useEffect` cleanup.
- **Engineering Refactor:** Dùng semantic `<button type="button" aria-pressed={liked}>`, stable `key={post._id}`, và teardown Pusher đầy đủ.
