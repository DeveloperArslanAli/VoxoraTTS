'use client';

/**
 * Google Sign-In Button
 *
 * Triggers Firebase Google OAuth popup. Displays loading & error states.
 * Returns the Firebase ID token on success (for Supabase exchange in S1.06).
 *
 * Sprint: S1.05 — Firebase Auth Setup
 * @see docs/09-UI-UX-SPECIFICATION.md Section 6.2 — Login Page
 * @see https://developers.google.com/identity/branding-guidelines
 */

import { useState, useCallback } from 'react';

import { Button } from '@/components/ui/button';
import { signInWithGoogle, type GoogleSignInResult } from '@/lib/firebase/auth';
import { cn } from '@/lib/utils';

export interface GoogleSignInButtonProps {
  /** Callback when sign-in succeeds — receives Firebase ID token + user data */
  onSuccess?: (result: GoogleSignInResult) => void;
  /** Callback when sign-in fails */
  onError?: (error: Error) => void;
  /** Externally disable the button (e.g. during token exchange) */
  disabled?: boolean;
  /** Additional CSS class names */
  className?: string;
}

/**
 * "Sign in with Google" button following Google branding guidelines.
 * Handles popup flow, loading indicator, and error display.
 */
export function GoogleSignInButton({
  onSuccess,
  onError,
  disabled = false,
  className,
}: GoogleSignInButtonProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const result = await signInWithGoogle();
      onSuccess?.(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in failed';
      setError(message);
      onError?.(err instanceof Error ? err : new Error(message));
    } finally {
      setIsLoading(false);
    }
  }, [onSuccess, onError]);

  const isDisabled = isLoading || disabled;

  return (
    <div className={cn('flex flex-col items-center gap-3', className)}>
      <Button
        type="button"
        variant="secondary"
        size="lg"
        disabled={isDisabled}
        onClick={handleSignIn}
        className="w-full gap-3"
        aria-label="Sign in with Google"
      >
        {isLoading ? <LoadingSpinner /> : <GoogleIcon />}
        <span>{isLoading ? 'Signing in…' : 'Sign in with Google'}</span>
      </Button>

      {error && (
        <p role="alert" className="text-error text-body-sm animate-in fade-in">
          {error}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components (internal)
// ---------------------------------------------------------------------------

/** Google "G" icon — SVG from Google branding guidelines */
function GoogleIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 01-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"
        fill="#4285F4"
      />
      <path
        d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 009 18z"
        fill="#34A853"
      />
      <path
        d="M3.964 10.71A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.997 8.997 0 000 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
        fill="#FBBC05"
      />
      <path
        d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
        fill="#EA4335"
      />
    </svg>
  );
}

/** Simple spinner for loading state */
function LoadingSpinner() {
  return (
    <svg
      className="animate-spin"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  );
}
