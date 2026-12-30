import 'dotenv/config';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';

const PORT = Number(process.env.PORT ?? 5000);
const MONGODB_URI = process.env.MONGODB_URI ?? '';

async function bootstrap(): Promise<void> {
  if (MONGODB_URI) {
    try {
      await connectDatabase(MONGODB_URI);
      console.log('[server] MongoDB connected');
    } catch (error) {
      // The API still boots without a database so /api/health and auth checks stay testable.
      console.warn(
        '[server] MongoDB unavailable — DB-backed routes will return 503.',
        error instanceof Error ? error.message : error,
      );
    }
  } else {
    console.warn('[server] MONGODB_URI not set — running without a database.');
  }

  const app = createApp();
  const server = app.listen(PORT, () => {
    console.log(`[server] hw1-media-server listening on http://localhost:${PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[server] ${signal} received, shutting down…`);
    server.close(() => {
      void disconnectDatabase().finally(() => process.exit(0));
    });
    // Force exit if connections refuse to drain.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void bootstrap();
