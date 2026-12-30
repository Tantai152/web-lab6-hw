import { z } from 'zod';

/** Content types accepted by POST /api/v2/media/sign. */
export const ALLOWED_UPLOAD_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/mp4',
  'audio/webm',
] as const;

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_CAPTION_LENGTH = 280;

export const mediaTypeSchema = z.enum(['image', 'video', 'audio']);
export type MediaType = z.infer<typeof mediaTypeSchema>;

/** Accepts absolute http(s)/data/blob URLs; rejects empty strings so `src` is never "". */
export function isValidMediaUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^data:(image|video|audio)\/[-a-z0-9.+]*(;[a-z0-9=._-]+)*,/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const mediaUrlSchema = z
  .string()
  .trim()
  .min(1, 'Thiếu đường dẫn media')
  // Data URIs for offline SVG scenes / inline previews are long, so allow up to ~300 KB.
  .max(300_000, 'Đường dẫn media quá dài')
  .refine(isValidMediaUrl, 'Đường dẫn media không hợp lệ');

export const postSchema = z.object({
  _id: z.string().min(1),
  authorUid: z.string().min(1),
  authorName: z.string().min(1).max(80),
  mediaUrl: mediaUrlSchema,
  mediaType: mediaTypeSchema.catch('image'),
  caption: z.string().min(1).max(MAX_CAPTION_LENGTH),
  likes: z.array(z.string()).default([]),
  likeCount: z.number().int().nonnegative().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime().optional(),
});
export type Post = z.infer<typeof postSchema>;

export const feedResponseSchema = z.object({
  posts: z.array(postSchema),
  nextCursor: z.string().nullable().optional(),
});
export type FeedResponse = z.infer<typeof feedResponseSchema>;

export const createPostInputSchema = z.object({
  mediaUrl: mediaUrlSchema,
  mediaType: mediaTypeSchema.default('image'),
  caption: z
    .string()
    .trim()
    .min(1, 'Hãy viết lời chú thích ngắn cho bài đăng')
    .max(MAX_CAPTION_LENGTH, `Chú thích tối đa ${MAX_CAPTION_LENGTH} ký tự`),
});
export type CreatePostInput = z.infer<typeof createPostInputSchema>;

export const createPostResponseSchema = z.object({
  post: postSchema,
});

export const likeResponseSchema = z.object({
  liked: z.boolean(),
  likeCount: z.number().int().nonnegative(),
  post: postSchema.optional(),
});

export const signRequestSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1, 'Thiếu tên tệp')
    .max(180, 'Tên tệp quá dài')
    .regex(/^[^/\\<>:"|?*]+$/, 'Tên tệp chứa ký tự không hợp lệ'),
  contentType: z.enum(ALLOWED_UPLOAD_TYPES, {
    errorMap: () => ({ message: 'Định dạng tệp chưa được hỗ trợ' }),
  }),
  sizeBytes: z
    .number()
    .int()
    .positive('Tệp rỗng không thể tải lên')
    .max(MAX_UPLOAD_BYTES, 'Tệp vượt quá giới hạn 25 MB'),
});
export type SignRequest = z.infer<typeof signRequestSchema>;

export const signResponseSchema = z.object({
  provider: z.enum(['r2', 's3', 'cloudinary']),
  mode: z.enum(['presigned-put', 'cloudinary-signed', 'hmac-local']),
  key: z.string().min(1),
  uploadUrl: z.string().url().nullable(),
  method: z.enum(['PUT', 'POST']),
  headers: z.record(z.string()),
  publicUrl: z.string().optional().default(''),
  expiresIn: z.number().int().positive().max(300),
  expiresAt: z.string().datetime(),
  signature: z.string().min(16),
  signatureAlgorithm: z.string(),
  maxBytes: z.number().int().positive().optional(),
  cloudinary: z
    .object({
      cloudName: z.string(),
      apiKey: z.string(),
      timestamp: z.number().int().positive(),
      publicId: z.string().min(1),
      signature: z.string().min(16),
      signatureAlgorithm: z.string(),
    })
    .optional(),
});
export type SignResponse = z.infer<typeof signResponseSchema>;

/** Validates the selected File in the browser before requesting a signed upload. */
export const uploadFileSchema = z
  .custom<File>(
    (value) => typeof File !== 'undefined' && value instanceof File,
    { message: 'Hãy chọn một tệp media' },
  )
  .refine((file) => file.size > 0, 'Tệp rỗng không thể tải lên')
  .refine((file) => file.size <= MAX_UPLOAD_BYTES, 'Tệp vượt quá giới hạn 25 MB')
  .refine(
    (file) => (ALLOWED_UPLOAD_TYPES as readonly string[]).includes(file.type),
    'Chỉ hỗ trợ ảnh JPG/PNG/WEBP/GIF, video MP4/WEBM và audio MP3/MP4/WEBM',
  );

export const storySchema = z.object({
  _id: z.string().min(1),
  title: z.string().min(1).max(90),
  location: z.string().min(1).max(90),
  dateLabel: z.string().min(1).max(60),
  coverUrl: mediaUrlSchema,
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  summary: z.string().min(1).max(320),
});
export type Story = z.infer<typeof storySchema>;

export const storiesSchema = z.array(storySchema);
