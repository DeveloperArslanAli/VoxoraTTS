/**
 * Unauthorized Page
 *
 * Shown when a user tries to access a resource they don't have
 * permission for (e.g., non-admin accessing /admin).
 *
 * Sprint: S1.07 — Auth Middleware & Guards
 */

import Link from 'next/link';

import { Card } from '@/components/ui/card';

export const metadata = {
  title: 'Unauthorized — Voxora',
  description: 'You do not have permission to access this page.',
};

export default function UnauthorizedPage() {
  return (
    <div className="bg-background flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md p-8 text-center">
        {/* Icon */}
        <div className="bg-danger/10 mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="text-danger h-8 w-8"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M18.364 5.636a9 9 0 11-12.728 0M12 9v4m0 4h.01"
            />
          </svg>
        </div>

        {/* Heading */}
        <h1 className="text-h3 mb-2">Access Denied</h1>
        <p className="text-body-sm text-foreground-muted mb-6">
          You don&apos;t have permission to access this page. If you believe this is an error,
          please contact your administrator.
        </p>

        {/* Actions */}
        <div className="flex flex-col gap-3">
          <Link
            href="/dashboard"
            className="bg-primary text-label-md hover:bg-primary/90 inline-flex items-center justify-center rounded-lg px-4 py-2.5 text-white transition-colors"
          >
            Go to Dashboard
          </Link>
          <Link
            href="/"
            className="border-border text-label-md text-foreground hover:bg-surface-alt inline-flex items-center justify-center rounded-lg border px-4 py-2.5 transition-colors"
          >
            Back to Home
          </Link>
        </div>
      </Card>
    </div>
  );
}
