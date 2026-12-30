/**
 * Optional Firebase v10+ Modular SDK integration.
 * When VITE_FIREBASE_* keys are absent the app stays fully offline and uses a demo token.
 * The SDK is imported dynamically so it is code-split out of the initial bundle and
 * only downloaded when the user actually signs in.
 */
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId,
);

export interface FirebaseSession {
  uid: string;
  token: string;
  displayName: string;
}

/** Signs in anonymously and returns a real Firebase ID token (or null when unavailable). */
export async function signInWithFirebase(): Promise<FirebaseSession | null> {
  if (!isFirebaseConfigured) return null;

  try {
    const [{ getApp, getApps, initializeApp }, { getAuth, signInAnonymously }] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
    ]);

    const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    const credential = await signInAnonymously(getAuth(app));
    const token = await credential.user.getIdToken();

    return {
      uid: credential.user.uid,
      token,
      displayName: credential.user.displayName ?? 'Thành viên ẩn danh',
    };
  } catch {
    // Anonymous auth disabled / network offline — caller falls back to a demo token.
    return null;
  }
}

export async function signOutFromFirebase(): Promise<void> {
  if (!isFirebaseConfigured) return;

  try {
    const [{ getApp, getApps }, { getAuth, signOut }] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
    ]);

    if (getApps().length === 0) return;
    const auth = getAuth(getApp());
    if (auth.currentUser) {
      await signOut(auth);
    }
  } catch {
    // Ignore sign-out failures; the local session is cleared regardless.
  }
}
