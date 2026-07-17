'use client';

/**
 * Login Page
 *
 * Centered card with Voxora branding and Google OAuth sign-in.
 * On success:
 *   1. Exchanges the Google OIDC token for a Supabase session
 *   2. Syncs the session to the browser Supabase client
 *   3. Redirects to /dashboard
 *
 * Sprint: S1.06 — Auth Flow Integration
 * @see docs/09-UI-UX-SPECIFICATION.md Section 6.2
 * @see docs/11-SECURITY-DESIGN.md Section 2.1
 */

import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

import { Card } from '@/components/ui/card';
import { GoogleSignInButton } from '@/components/features/auth';
import { createClient } from '@/lib/supabase/client';
import type { GoogleSignInResult } from '@/lib/firebase/auth';

export default function LoginPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [isExchanging, setIsExchanging] = useState(false);
  const [exchangeError, setExchangeError] = useState<string | null>(null);

  const handleSuccess = useCallback(
    async (result: GoogleSignInResult) => {
      setIsExchanging(true);
      setExchangeError(null);

      try {
        // Step 1: Exchange the Google OIDC token for a Supabase session
        const response = await fetch('/api/auth/firebase-exchange', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: result.idToken }),
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.error?.message ?? 'Token exchange failed. Please try again.');
        }

        // Step 2: Sync the session to the browser Supabase client
        // This triggers onAuthStateChange → AuthProvider picks up the user.
        const { error: setSessionError } = await supabase.auth.setSession({
          access_token: data.data.session.access_token,
          refresh_token: data.data.session.refresh_token,
        });

        if (setSessionError) {
          throw new Error(setSessionError.message);
        }

        // Step 3: Navigate to the dashboard
        router.push('/dashboard');
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Authentication failed.';
        setExchangeError(message);
        console.error('[LoginPage] Exchange error:', message);
      } finally {
        setIsExchanging(false);
      }
    },
    [router, supabase],
  );

  const handleError = useCallback((error: Error) => {
    console.error('[LoginPage] Sign-in error:', error.message);
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-sm text-center">
        {/* Branding */}
        <div className="mb-8">
          <h1 className="text-h2 bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-accent)] bg-clip-text text-transparent">
            Voxora
          </h1>
          <p className="text-body-sm text-foreground-muted mt-2">
            AI-powered text-to-speech platform
          </p>
        </div>

        {/* Divider */}
        <div className="border-border mb-6 border-t" />

        {/* Google Sign-In */}
        <GoogleSignInButton
          onSuccess={handleSuccess}
          onError={handleError}
          disabled={isExchanging}
        />

        {/* Exchange loading indicator */}
        {isExchanging && (
          <p className="text-body-sm text-foreground-muted mt-4 animate-pulse">
            Setting up your account…
          </p>
        )}

        {/* Exchange error */}
        {exchangeError && (
          <p role="alert" className="text-error text-body-sm animate-in fade-in mt-4">
            {exchangeError}
          </p>
        )}

        {/* Footer */}
        <p className="text-caption text-foreground-muted mt-8">
          By signing in, you agree to our Terms of Service
        </p>
      </Card>
    </main>
  );
}
