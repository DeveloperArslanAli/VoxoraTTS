/**
 * Firebase Auth Helpers
 *
 * Client-side authentication functions for Google OAuth via Firebase.
 * Extracts the Google OIDC ID token for Supabase signInWithIdToken exchange.
 *
 * Sprint: S1.06 — Auth Flow Integration
 * @see docs/11-SECURITY-DESIGN.md Section 2.1
 */

import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type UserCredential,
} from 'firebase/auth';

import { firebaseAuth } from './client';

/** Reusable Google provider instance with prompt=select_account */
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/** Result returned from a successful Google sign-in */
export interface GoogleSignInResult {
  /** Google OIDC ID token — for Supabase signInWithIdToken() exchange */
  idToken: string;
  /** User display name from Google */
  displayName: string | null;
  /** User email from Google */
  email: string | null;
  /** User profile photo URL from Google */
  photoURL: string | null;
  /** Firebase UID */
  uid: string;
}

/**
 * Initiates Google OAuth sign-in via popup.
 * Falls back to redirect-based flow if popup is blocked.
 *
 * Extracts the Google OIDC ID token from the credential for use with
 * Supabase's `signInWithIdToken({ provider: 'google', token })`.
 *
 * @returns The Google OIDC ID token and user profile data
 * @throws Error if sign-in is cancelled or fails
 */
export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  let credential: UserCredential;

  try {
    credential = await signInWithPopup(firebaseAuth, googleProvider);
  } catch (error: unknown) {
    // If popup is blocked, fall back to redirect flow
    if (isPopupBlockedError(error)) {
      await signInWithRedirect(firebaseAuth, googleProvider);
      // signInWithRedirect will navigate away — this line is unreachable
      // The redirect result is handled by `getRedirectResult()` on page load
      throw new Error('Redirecting to Google sign-in...');
    }
    throw normalizeAuthError(error);
  }

  // Extract the Google OIDC ID token from the OAuth credential.
  // This is the token Supabase needs for signInWithIdToken({ provider: 'google' }).
  const googleCredential = GoogleAuthProvider.credentialFromResult(credential);
  const idToken = googleCredential?.idToken;

  if (!idToken) {
    throw new Error('Failed to obtain Google ID token from credential. Please try again.');
  }

  return {
    idToken,
    displayName: credential.user.displayName,
    email: credential.user.email,
    photoURL: credential.user.photoURL,
    uid: credential.user.uid,
  };
}

/**
 * Signs out the current Firebase user.
 * Call this alongside Supabase sign-out to clear both sessions.
 */
export async function signOutFirebase(): Promise<void> {
  await firebaseSignOut(firebaseAuth);
}

/**
 * Gets a fresh Firebase ID token for the currently signed-in user.
 * Returns null if no user is signed in.
 *
 * @param forceRefresh Whether to force a token refresh even if not expired
 */
export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  const user = firebaseAuth.currentUser;
  if (!user) return null;
  return user.getIdToken(forceRefresh);
}

// ---------------------------------------------------------------------------
// Error Helpers
// ---------------------------------------------------------------------------

/** Known Firebase Auth error codes */
type FirebaseAuthErrorCode =
  | 'auth/popup-blocked'
  | 'auth/popup-closed-by-user'
  | 'auth/cancelled-popup-request'
  | 'auth/network-request-failed'
  | 'auth/too-many-requests'
  | 'auth/user-disabled'
  | 'auth/internal-error'
  | 'auth/invalid-api-key'
  | 'auth/unauthorized-domain'
  | 'auth/operation-not-allowed';

/** User-friendly error messages mapped to Firebase error codes */
const ERROR_MESSAGES: Record<FirebaseAuthErrorCode, string> = {
  'auth/popup-blocked': 'Sign-in popup was blocked. Trying redirect...',
  'auth/popup-closed-by-user': 'Sign-in was cancelled.',
  'auth/cancelled-popup-request': 'Sign-in was cancelled.',
  'auth/network-request-failed': 'Network error. Please check your connection.',
  'auth/too-many-requests': 'Too many sign-in attempts. Please try again later.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/internal-error':
    'Google sign-in failed to initialize. This is commonly caused by CSP blocking Google auth scripts or an invalid Firebase auth domain setup. Verify CSP allows apis.google.com, www.gstatic.com, and accounts.google.com, then run `npm run firebase:verify`.',
  'auth/invalid-api-key':
    'Invalid Firebase API key. Update NEXT_PUBLIC_FIREBASE_API_KEY in .env.local.',
  'auth/unauthorized-domain':
    'This domain is not authorized in Firebase Auth. Add localhost to authorized domains.',
  'auth/operation-not-allowed':
    'Google sign-in is not enabled for this Firebase project. Enable it in Firebase Authentication settings.',
};

function isPopupBlockedError(error: unknown): boolean {
  return isFirebaseError(error) && error.code === 'auth/popup-blocked';
}

function isFirebaseError(error: unknown): error is { code: string; message: string } {
  return typeof error === 'object' && error !== null && 'code' in error && 'message' in error;
}

function normalizeAuthError(error: unknown): Error {
  if (isFirebaseError(error)) {
    const code = error.code as FirebaseAuthErrorCode;
    const message =
      ERROR_MESSAGES[code] ?? `Firebase sign-in failed (${error.code}): ${error.message}`;
    return new Error(message);
  }
  if (error instanceof Error) return error;
  return new Error('An unexpected error occurred during sign-in.');
}
