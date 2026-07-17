/**
 * Firebase Configuration
 *
 * Initializes the Firebase app singleton for client-side usage.
 * Only imports `firebase/app` — individual services (auth) are
 * imported where needed to enable tree-shaking.
 *
 * Sprint: S1.05 — Firebase Auth Setup
 * @see docs/11-SECURITY-DESIGN.md Section 2
 */

import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
} as const;

const firebaseEnvMap = {
  apiKey: 'NEXT_PUBLIC_FIREBASE_API_KEY',
  authDomain: 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
  projectId: 'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  appId: 'NEXT_PUBLIC_FIREBASE_APP_ID',
} as const;

/**
 * Returns the singleton Firebase app instance.
 * If an app has already been initialized, returns that existing instance.
 */
function getFirebaseApp(): FirebaseApp {
  const existingApps = getApps();
  if (existingApps.length > 0) {
    return existingApps[0] as FirebaseApp;
  }

  const missingVars = (Object.keys(firebaseConfig) as Array<keyof typeof firebaseConfig>)
    .filter((key) => !firebaseConfig[key])
    .map((key) => firebaseEnvMap[key]);

  if (missingVars.length > 0) {
    throw new Error(
      `Missing Firebase environment variables: ${missingVars.join(', ')}. ` +
        'Set them in .env.local and rerun `npm run firebase:verify`.',
    );
  }

  return initializeApp(firebaseConfig);
}

export const firebaseApp = getFirebaseApp();
