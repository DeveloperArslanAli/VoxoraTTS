'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft, Menu, ShieldCheck } from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

const SEGMENT_LABELS: Record<string, string> = {
  admin: 'Overview',
  users: 'Users',
  providers: 'Providers',
  config: 'Config',
  'circuit-breaker': 'Circuit Breakers',
  plans: 'Plans',
  analytics: 'Analytics',
  tokens: 'Token Analytics',
  usage: 'Usage Analytics',
  storage: 'Storage',
  monitoring: 'Monitoring',
};

const UUID_SEGMENT_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function toLabel(segment: string) {
  if (UUID_SEGMENT_REGEX.test(segment)) return 'User Detail';
  return SEGMENT_LABELS[segment] ?? segment.replace(/-/g, ' ');
}

function getBreadcrumb(pathname: string) {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length <= 1) return 'Overview';
  return segments.slice(1).map(toLabel).join(' / ');
}

export interface AdminHeaderProps {
  onMenuToggle?: () => void;
  className?: string;
}

export function AdminHeader({ onMenuToggle, className }: AdminHeaderProps) {
  const pathname = usePathname();
  const { user, profile } = useAuth();

  const displayName = profile?.display_name ?? user?.user_metadata?.full_name ?? 'Admin';
  const avatarUrl = profile?.avatar_url ?? user?.user_metadata?.avatar_url ?? null;

  return (
    <header
      className={cn(
        'border-border bg-surface-card mb-6 flex items-center justify-between rounded-xl border px-4 py-3 lg:px-5',
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Toggle admin navigation"
          onClick={onMenuToggle}
          className="text-foreground-muted hover:bg-surface-elevated hover:text-foreground inline-flex items-center justify-center rounded-md p-2 transition-colors lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-3">
          <div className="bg-primary/10 text-primary hidden rounded-lg p-2 sm:block">
            <ShieldCheck className="h-5 w-5" />
          </div>

          <div>
            <p className="text-caption text-foreground-muted font-semibold tracking-wider uppercase">
              Admin Panel
            </p>
            <p className="text-body-sm text-foreground font-medium">{getBreadcrumb(pathname)}</p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Link
          href="/dashboard"
          className="text-body-sm text-foreground-muted hover:text-foreground inline-flex items-center gap-1.5 font-medium transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to App
        </Link>

        <div className="hidden items-center gap-2 sm:flex">
          <Avatar src={avatarUrl} name={displayName} size="sm" />
          <div className="hidden md:block">
            <p className="text-caption text-foreground font-medium">{displayName}</p>
            <p className="text-caption text-foreground-muted">Administrator</p>
          </div>
        </div>
      </div>
    </header>
  );
}
