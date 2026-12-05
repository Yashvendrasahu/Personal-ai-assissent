import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/drive.readonly',
];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory OAuth token cache (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedGoogleUser: { email: string | null; displayName: string | null; photoURL: string | null } | null = null;

export function initGoogleWorkspaceAuth(
  onConnected?: (user: User, token: string) => void,
  onDisconnected?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onConnected?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      cachedGoogleUser = null;
      onDisconnected?.();
    }
  });
}

export async function connectGoogleWorkspace(): Promise<{
  accessToken: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google authorization did not return an access token. Please try again.');
    }
    cachedAccessToken = credential.accessToken;
    cachedGoogleUser = {
      email: result.user.email,
      displayName: result.user.displayName,
      photoURL: result.user.photoURL,
    };
    return {
      accessToken: cachedAccessToken,
      ...cachedGoogleUser,
    };
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function getGoogleAccountInfo() {
  return cachedGoogleUser;
}

export async function disconnectGoogleWorkspace(): Promise<void> {
  cachedAccessToken = null;
  cachedGoogleUser = null;
  try {
    await auth.signOut();
  } catch {
    // Ignore sign-out errors if not currently signed in
  }
}
