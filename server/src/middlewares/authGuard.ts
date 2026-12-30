import type { NextFunction, Request, Response } from 'express';
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface AuthUser {
  uid: string;
  name: string;
  email?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function getFirebaseApp(): App | null {
  if (getApps().length > 0) {
    return getApps()[0] ?? null;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) {
    return null;
  }

  // Service-account JSON (single line) takes precedence when provided.
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (rawServiceAccount) {
    try {
      const parsed = JSON.parse(rawServiceAccount) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return initializeApp({
          credential: cert({
            projectId: parsed.project_id,
            clientEmail: parsed.client_email,
            privateKey: parsed.private_key.replace(/\\n/g, '\n'),
          }),
          projectId,
        });
      }
    } catch {
      return null;
    }
  }

  // Falls back to GOOGLE_APPLICATION_CREDENTIALS or metadata server.
  return initializeApp({
    credential: applicationDefault(),
    projectId,
  });
}

function unauthorized(res: Response, message: string): void {
  res.status(401).json({ error: 'unauthorized', message });
}

/**
 * Firebase v10+ (modular SDK) Bearer token guard.
 * Every protected mutation must send `Authorization: Bearer <Firebase ID token>`.
 * Missing, malformed, expired or unverifiable tokens always yield HTTP 401.
 */
export async function authGuard(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    unauthorized(res, 'Missing Bearer token. Provide Authorization: Bearer <Firebase ID token>.');
    return;
  }

  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken) {
    unauthorized(res, 'Empty Bearer token.');
    return;
  }

  let app: App | null = null;
  try {
    app = getFirebaseApp();
  } catch {
    app = null;
  }

  if (!app) {
    unauthorized(res, 'Firebase Admin is not configured on this server.');
    return;
  }

  try {
    const decoded = await getAuth(app).verifyIdToken(idToken, true);
    req.user = {
      uid: decoded.uid,
      name: decoded.name ?? decoded.email?.split('@')[0] ?? 'Thành viên ẩn danh',
      email: decoded.email,
    };
    next();
  } catch {
    unauthorized(res, 'Invalid or expired Firebase ID token.');
  }
}
