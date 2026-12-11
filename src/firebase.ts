import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInAnonymously,
  signOut,
  onAuthStateChanged,
  getAdditionalUserInfo,
  User
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, (firebaseConfig as any).firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();

const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/drive.file');
provider.setCustomParameters({ prompt: 'select_account' });

let cachedAccessToken: string | null = null;
let isSigningIn = false;
let anonSignInPromise: Promise<User | null> | null = null;

export const ensureFirebaseSession = async (): Promise<User | null> => {
  if (auth.currentUser) return auth.currentUser;
  if (anonSignInPromise) return anonSignInPromise;

  anonSignInPromise = signInAnonymously(auth)
    .then((cred) => cred.user)
    .catch((err) => {
      console.warn('Anonymous Firebase session failed:', err);
      return null;
    })
    .finally(() => {
      anonSignInPromise = null;
    });

  return anonSignInPromise;
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void,
  onAuthError?: (error: any) => void
) => {
  let triedAutoAnon = false;

  const redirectReady = getRedirectResult(auth)
    .then((result) => {
      if (result) {
        const credential = GoogleAuthProvider.credentialFromResult(result);
        cachedAccessToken = credential?.accessToken || (credential as any)?.accessToken || null;
        if (onAuthSuccess && result.user) {
          onAuthSuccess(result.user, cachedAccessToken);
        }
      }
    })
    .catch((err) => {
      console.error('Redirect sign-in error:', err);
      if (onAuthError) onAuthError(err);
    });

  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      return;
    }

    await redirectReady;
    if (auth.currentUser) return;

    if (!isSigningIn && !triedAutoAnon) {
      triedAutoAnon = true;
      const anonUser = await ensureFirebaseSession();
      if (anonUser) return;
    }

    cachedAccessToken = null;
    if (onAuthFailure) onAuthFailure();
  });
};

export const googleSignIn = async (
  loginHint?: string
): Promise<{ user: User; accessToken: string; verifiedEmails: string[] } | null> => {
  try {
    isSigningIn = true;
    if (loginHint && auth.currentUser && !auth.currentUser.isAnonymous) {
      try {
        await signOut(auth);
        cachedAccessToken = null;
      } catch {}
    }

    const authProvider = new GoogleAuthProvider();
    authProvider.addScope('email');
    authProvider.addScope('profile');
    authProvider.addScope('https://www.googleapis.com/auth/drive.file');
    authProvider.setCustomParameters({
      prompt: 'select_account',
      ...(loginHint ? { login_hint: loginHint } : {})
    });
    try {
      const result = await signInWithPopup(auth, authProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      cachedAccessToken = credential?.accessToken || (credential as any)?.accessToken || null;

      const emailSet = new Set<string>();
      if (result.user?.email) emailSet.add(result.user.email.trim().toLowerCase());
      result.user?.providerData?.forEach(p => {
        if (p?.email) emailSet.add(p.email.trim().toLowerCase());
      });
      const additionalInfo = getAdditionalUserInfo(result);
      const profileEmail = (additionalInfo?.profile as any)?.email;
      if (typeof profileEmail === 'string' && profileEmail.trim()) {
        emailSet.add(profileEmail.trim().toLowerCase());
      }

      if (cachedAccessToken) {
        try {
          const controller = new AbortController();
          const tid = setTimeout(() => controller.abort(), 4000);
          const uRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${cachedAccessToken}` },
            signal: controller.signal,
          });
          clearTimeout(tid);
          if (uRes.ok) {
            const uData = await uRes.json();
            if (typeof uData?.email === 'string' && uData.email.trim() && uData.email_verified !== false) {
              emailSet.add(uData.email.trim().toLowerCase());
            }
          }
        } catch {}
      }

      return {
        user: result.user,
        accessToken: cachedAccessToken || '',
        verifiedEmails: Array.from(emailSet),
      };
    } catch (popupErr: any) {
      if (popupErr?.code === 'auth/popup-blocked') {
        await signInWithRedirect(auth, authProvider);
        return null;
      }
      throw popupErr;
    }
  } catch (error: any) {
    console.error('Sign in error:', error);
    throw error;
  } finally {
    isSigningIn = false;
    if (!auth.currentUser) {
      ensureFirebaseSession().catch(() => {});
    }
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const setCachedAccessToken = (token: string | null) => {
  cachedAccessToken = token;
};

export const logout = async () => {
  await signOut(auth);
  cachedAccessToken = null;
};
