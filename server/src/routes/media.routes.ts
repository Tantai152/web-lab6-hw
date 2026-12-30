import { Router } from 'express';
import { z } from 'zod';
import { authGuard } from '../middlewares/authGuard.js';
import { ALLOWED_CONTENT_TYPES, signMediaUpload } from '../utils/mediaSigner.js';

export const mediaRouter = Router();

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const signMediaSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(180)
    .regex(/^[^/\\<>:"|?*]+$/, 'fileName must not contain path separators or reserved characters'),
  contentType: z.enum(ALLOWED_CONTENT_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_UPLOAD_BYTES).optional(),
});

function resolveExpiresIn(): number {
  const configured = Number(process.env.PRESIGN_EXPIRES_SECONDS ?? 300);
  if (!Number.isFinite(configured) || configured <= 0) {
    return 300;
  }
  // Hard cap: signed uploads live at most 300 seconds (5 minutes).
  return Math.min(Math.floor(configured), 300);
}

/**
 * POST /api/v2/media/sign
 * Protected by Firebase Bearer guard. Validates the body with Zod and returns
 * a short-lived presigned PUT URL (R2/S3) or signed Cloudinary params.
 */
mediaRouter.post('/sign', authGuard, (req, res) => {
  const parsed = signMediaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'validation_error',
      message: 'Invalid media sign request.',
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  const user = req.user;
  if (!user) {
    res.status(401).json({ error: 'unauthorized', message: 'Missing authenticated user.' });
    return;
  }

  const signed = signMediaUpload({
    uid: user.uid,
    fileName: parsed.data.fileName,
    contentType: parsed.data.contentType,
    expiresIn: resolveExpiresIn(),
  });

  res.status(200).json({
    ...signed,
    expiresIn: Math.min(signed.expiresIn, 300),
    maxBytes: MAX_UPLOAD_BYTES,
  });
});
