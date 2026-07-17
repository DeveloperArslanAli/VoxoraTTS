import Link from 'next/link';

import { Card } from '@/components/ui/card';

export const metadata = {
  title: 'Account Suspended — Voxora',
  description: 'Your account is currently suspended.',
};

export default function SuspendedPage() {
  return (
    <div className="bg-background flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md p-8 text-center">
        <div className="bg-warning/10 mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="text-warning h-8 w-8"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l9 16H3l9-16z" />
          </svg>
        </div>

        <h1 className="text-h3 mb-2">Account Suspended</h1>
        <p className="text-body-sm text-foreground-muted mb-6">
          Your account has been disabled by an administrator. Please contact support or your
          organization admin to restore access.
        </p>

        <div className="flex flex-col gap-3">
          <Link
            href="/"
            className="bg-primary text-label-md hover:bg-primary/90 inline-flex items-center justify-center rounded-lg px-4 py-2.5 text-white transition-colors"
          >
            Back to Home
          </Link>
          <Link
            href="/login"
            className="border-border text-label-md text-foreground hover:bg-surface-alt inline-flex items-center justify-center rounded-lg border px-4 py-2.5 transition-colors"
          >
            Sign in with another account
          </Link>
        </div>
      </Card>
    </div>
  );
}
