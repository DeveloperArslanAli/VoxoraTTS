/**
 * Firebase Auth Client
 *
 * Provides the Firebase Auth instance for client-side usage.
 * Only imports `firebase/auth` — keeps the bundle minimal via tree-shaking.
 *
 * Sprint: S1.05 — Firebase Auth Setup
 * @see docs/11-SECURITY-DESIGN.md Section 2
 */

import { getAuth, type Auth } from 'firebase/auth';

import { firebaseApp } from './config';

/**
 * Singleton Firebase Auth instance.
 * Used by auth helper functions in `./auth.ts`.
 */
export const firebaseAuth: Auth = getAuth(firebaseApp);
