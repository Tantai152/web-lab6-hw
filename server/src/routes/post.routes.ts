import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authGuard } from '../middlewares/authGuard.js';
import { PostModel } from '../models/Post.js';

export const postRouter = Router();

const createPostSchema = z.object({
  mediaUrl: z.string().trim().url().max(2048),
  mediaType: z.enum(['image', 'video', 'audio']).optional(),
  caption: z.string().trim().min(1, 'Caption is required').max(280, 'Caption must be at most 280 characters'),
});

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  before: z.string().datetime().optional(),
});

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid post id');

function requireDatabase(res: import('express').Response): boolean {
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({
      error: 'database_unavailable',
      message: 'MongoDB is not connected. Start MongoDB or set MONGODB_URI.',
    });
    return false;
  }
  return true;
}

function serializePost(doc: import('mongoose').HydratedDocument<Record<string, unknown>>) {
  const likes = Array.isArray(doc.get('likes')) ? (doc.get('likes') as string[]) : [];
  return {
    _id: String(doc._id),
    authorUid: String(doc.get('authorUid') ?? ''),
    authorName: String(doc.get('authorName') ?? ''),
    mediaUrl: String(doc.get('mediaUrl') ?? ''),
    mediaType: (doc.get('mediaType') as 'image' | 'video' | 'audio' | undefined) ?? 'image',
    caption: String(doc.get('caption') ?? ''),
    likes,
    likeCount: likes.length,
    createdAt: (doc.get('createdAt') as Date | undefined)?.toISOString() ?? new Date().toISOString(),
    updatedAt: (doc.get('updatedAt') as Date | undefined)?.toISOString() ?? new Date().toISOString(),
  };
}

/**
 * GET /api/posts?limit=20&before=<ISO date>
 * Newest-first feed, protected by the Firebase Bearer guard.
 */
postRouter.get('/', authGuard, async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: 'validation_error',
      message: 'Invalid query parameters.',
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  if (!requireDatabase(res)) return;

  const { limit, before } = parsed.data;
  const filter: Record<string, unknown> = {};
  if (before) {
    filter.createdAt = { $lt: new Date(before) };
  }

  const docs = await PostModel.find(filter).sort({ createdAt: -1 }).limit(limit).exec();
  const posts = docs.map((doc) => serializePost(doc as unknown as import('mongoose').HydratedDocument<Record<string, unknown>>));
  const last = posts[posts.length - 1];

  res.status(200).json({
    posts,
    nextCursor: posts.length === limit && last ? last.createdAt : null,
  });
});

/**
 * POST /api/posts
 * Protected: author identity comes from the verified Firebase token, never the body.
 */
postRouter.post('/', authGuard, async (req, res) => {
  const user = req.user;
  if (!user) {
    res.status(401).json({ error: 'unauthorized', message: 'Missing authenticated user.' });
    return;
  }

  const parsed = createPostSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'validation_error',
      message: 'Invalid post payload.',
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  if (!requireDatabase(res)) return;

  const created = await PostModel.create({
    authorUid: user.uid,
    authorName: user.name,
    mediaUrl: parsed.data.mediaUrl,
    mediaType: parsed.data.mediaType ?? 'image',
    caption: parsed.data.caption,
    likes: [],
  });

  res.status(201).json({
    post: serializePost(created as unknown as import('mongoose').HydratedDocument<Record<string, unknown>>),
  });
});

/**
 * PATCH /api/posts/:id/like
 * Protected: atomically toggles the caller's uid in `likes`.
 */
postRouter.patch('/:id/like', authGuard, async (req, res) => {
  const user = req.user;
  if (!user) {
    res.status(401).json({ error: 'unauthorized', message: 'Missing authenticated user.' });
    return;
  }

  const parsedId = objectIdSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    res.status(400).json({ error: 'validation_error', message: 'Invalid post id.' });
    return;
  }

  if (!requireDatabase(res)) return;

  const postId = parsedId.data;

  const existing = await PostModel.findById(postId).exec();
  if (!existing) {
    res.status(404).json({ error: 'not_found', message: 'Post not found.' });
    return;
  }

  const hasLike = (existing.likes as string[]).includes(user.uid);

  // Atomic single-field toggle so concurrent likes cannot lose updates.
  const updated = await PostModel.findByIdAndUpdate(
    postId,
    hasLike ? { $pull: { likes: user.uid } } : { $addToSet: { likes: user.uid } },
    { new: true },
  ).exec();

  const result = updated ?? existing;
  res.status(200).json({
    liked: !hasLike,
    likeCount: (result.likes as string[]).length,
    post: serializePost(result as unknown as import('mongoose').HydratedDocument<Record<string, unknown>>),
  });
});
