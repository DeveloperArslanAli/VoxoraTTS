'use client';

import { useRouter } from 'next/navigation';
import { LogOut, Menu, Settings } from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import { useCurrentSubscription } from '@/hooks';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/ui/avatar';
import { TokenBalanceBadge } from '@/components/features/token/token-balance-badge';
import {
  Dropdown,
  DropdownDivider,
  DropdownItem,
  DropdownLabel,
  DropdownMenu,
  DropdownTrigger,
} from '@/components/ui/dropdown';

/* -----------------------------------------------------------------
 * TopBar Component
 * Reference: 09-UI-UX-SPECIFICATION.md Section 6.1
 * Sprint: S1.08 — Dashboard Shell
 *
 * Layout: [Logo]  Voxora     [Token: 8,500] [Avatar ▼]
 * Height: 64px — fixed at top
 * ----------------------------------------------------------------- */

export interface TopBarProps {
  /** Callback to toggle the mobile sidebar */
  onMenuToggle?: () => void;
  className?: string;
}

export function TopBar({ onMenuToggle, className }: TopBarProps) {
  const { user, profile, signOut } = useAuth();
  const { subscription } = useCurrentSubscription();
  const router = useRouter();

  const displayName = profile?.display_name ?? user?.user_metadata?.full_name ?? 'User';
  const email = user?.email ?? '';
  const photoURL = profile?.avatar_url ?? user?.user_metadata?.avatar_url ?? null;

  const tokenBalance = subscription?.token_balance ?? 0;
  const tokenLimit = subscription?.monthly_tokens;

  return (
    <header
      className={cn(
        'border-border bg-surface-card flex h-16 shrink-0 items-center justify-between border-b px-4 lg:px-6',
        className,
      )}
    >
      {/* ---- Left: Hamburger (mobile) + Logo ---- */}
      <div className="flex items-center gap-3">
        {/* Mobile menu toggle */}
        <button
          type="button"
          aria-label="Toggle navigation menu"
          onClick={onMenuToggle}
          className="text-foreground-muted hover:bg-surface-elevated hover:text-foreground inline-flex items-center justify-center rounded-md p-2 transition-colors lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Logo */}
        <button
          type="button"
          onClick={() => router.push('/dashboard')}
          className="flex items-center gap-2"
          aria-label="Go to dashboard"
        >
          <span className="font-heading text-h3 from-primary to-accent bg-gradient-to-r bg-clip-text font-bold text-transparent">
            Voxora
          </span>
        </button>
      </div>

      {/* ---- Right: Token badge + Avatar dropdown ---- */}
      <div className="flex items-center gap-3">
        {/* Token balance badge — clickable, navigates to /tokens */}
        <div className="hidden sm:block">
          <TokenBalanceBadge balance={tokenBalance} limit={tokenLimit} />
        </div>

        {/* User dropdown */}
        <Dropdown>
          <DropdownTrigger
            className="focus-visible:ring-primary/50 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            aria-label="User menu"
          >
            <Avatar src={photoURL} name={displayName} size="sm" />
          </DropdownTrigger>

          <DropdownMenu align="right">
            <DropdownLabel>
              <p className="text-body-sm text-foreground truncate font-medium">{displayName}</p>
              <p className="text-caption text-foreground-muted truncate">{email}</p>
            </DropdownLabel>

            {/* Mobile-only token display */}
            <div className="px-3 py-1.5 sm:hidden">
              <TokenBalanceBadge balance={tokenBalance} limit={tokenLimit} />
            </div>

            <DropdownDivider />

            <DropdownItem onClick={() => router.push('/settings')}>
              <Settings className="h-4 w-4" />
              Settings
            </DropdownItem>

            <DropdownDivider />

            <DropdownItem variant="danger" onClick={signOut}>
              <LogOut className="h-4 w-4" />
              Sign out
            </DropdownItem>
          </DropdownMenu>
        </Dropdown>
      </div>
    </header>
  );
}
