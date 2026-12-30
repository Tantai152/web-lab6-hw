import cors from 'cors';
import express, {
  type ErrorRequestHandler,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { ZodError } from 'zod';
import { mediaRouter } from './routes/media.routes.js';
import { postRouter } from './routes/post.routes.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');

  const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / curl requests (no Origin header) and configured clients.
        if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} is not allowed by CORS`));
      },
      methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    }),
  );

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'hw1-media-server', version: 'v2' });
  });

  app.use('/api/posts', postRouter);
  app.use('/api/v2/media', mediaRouter);

  // 404 for unknown routes.
  app.use((req: Request, res: Response) => {
    res.status(404).json({ error: 'not_found', message: `Route ${req.method} ${req.path} not found.` });
  });

  // Central Express 5 error handler (must keep all four arguments).
  const errorHandler: ErrorRequestHandler = (
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction,
  ) => {
    if (res.headersSent) {
      return;
    }

    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'validation_error',
        message: 'Request validation failed.',
        issues: err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      });
      return;
    }

    // body-parser surfaces malformed JSON as a SyntaxError with status 400.
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'invalid_json', message: 'Malformed JSON request body.' });
      return;
    }

    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 500;
    const message =
      err instanceof Error && status < 500 ? err.message : 'Internal server error.';

    if (status >= 500) {
      console.error('[server] unhandled error:', err);
    }

    res.status(status).json({ error: status >= 500 ? 'internal_error' : 'request_error', message });
  };

  app.use(errorHandler);

  return app;
}
