/**
 * Firebase Library Barrel Export
 *
 * Sprint: S1.05 — Firebase Auth Setup
 */

export { firebaseApp } from './config';
export { firebaseAuth } from './client';
export { signInWithGoogle, signOutFirebase, getFirebaseIdToken } from './auth';
export type { GoogleSignInResult } from './auth';
