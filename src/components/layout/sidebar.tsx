'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Clock,
  Coins,
  CreditCard,
  LayoutDashboard,
  Mic,
  Server,
  Settings,
  UserCog,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';

/* -----------------------------------------------------------------
 * Sidebar Navigation Component
 * Reference: 09-UI-UX-SPECIFICATION.md Section 6.1
 * Sprint: S1.08 — Dashboard Shell
 *
 * Width: 240px (desktop), hidden on mobile (see mobile-nav.tsx)
 * ----------------------------------------------------------------- */

// ---------------------------------------------------------------------------
// Navigation item definitions
// ---------------------------------------------------------------------------

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

/** User navigation items */
export const USER_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Generate', href: '/generate', icon: Mic },
  { label: 'Tokens', href: '/tokens', icon: Coins },
  { label: 'Plans', href: '/plans', icon: CreditCard },
  { label: 'History', href: '/history', icon: Clock },
  { label: 'Settings', href: '/settings', icon: Settings },
];

/** Admin navigation items (only visible to admin users) */
export const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Admin Dashboard', href: '/admin', icon: BarChart3 },
  { label: 'Users', href: '/admin/users', icon: UserCog },
  { label: 'Providers', href: '/admin/providers', icon: Server },
];

// ---------------------------------------------------------------------------
// NavLink sub-component
// ---------------------------------------------------------------------------

interface NavLinkProps {
  item: NavItem;
  isActive: boolean;
  onClick?: () => void;
}

function NavLink({ item, isActive, onClick }: NavLinkProps) {
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      onClick={onClick}
      className={cn(
        'group text-body-sm flex items-center gap-3 rounded-md px-3 py-2.5 font-medium transition-colors',
        isActive
          ? 'bg-primary/10 text-primary border-primary -ml-px border-l-2'
          : 'text-foreground-muted hover:bg-surface-elevated hover:text-foreground',
      )}
      aria-current={isActive ? 'page' : undefined}
    >
      <Icon
        className={cn(
          'h-5 w-5 shrink-0 transition-colors',
          isActive ? 'text-primary' : 'text-foreground-muted group-hover:text-foreground',
        )}
      />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Sidebar component
// ---------------------------------------------------------------------------

export interface SidebarProps {
  /** Callback fired when a nav item is clicked (used to close mobile nav) */
  onNavigate?: () => void;
  className?: string;
}

/**
 * Desktop sidebar navigation.
 *
 * - Core TTS user nav items (Dashboard, Generate, Tokens, Plans, History, Settings)
 * - Admin section shown only when `profile.role === 'admin'`
 * - Active route highlighted with primary colour accent
 */
export function Sidebar({ onNavigate, className }: SidebarProps) {
  const pathname = usePathname();
  const { profile } = useAuth();

  const isAdmin = profile?.role === 'admin';

  /**
   * Determines if a nav item should be highlighted as active.
   * Matches exact path or prefix for nested routes.
   */
  function isActive(href: string): boolean {
    if (href === '/dashboard') return pathname === '/dashboard';
    return pathname === href || pathname.startsWith(href + '/');
  }

  return (
    <nav className={cn('flex flex-col gap-1 p-4', className)} aria-label="Main navigation">
      {/* ---- User navigation ---- */}
      <div className="flex flex-col gap-0.5">
        {USER_NAV_ITEMS.map((item) => (
          <NavLink
            key={item.href}
            item={item}
            isActive={isActive(item.href)}
            onClick={onNavigate}
          />
        ))}
      </div>

      {/* ---- Admin section (conditional) ---- */}
      {isAdmin && (
        <>
          <div className="my-3 flex items-center gap-2 px-3">
            <div className="bg-border h-px flex-1" />
            <span className="text-caption text-foreground-muted font-semibold tracking-wider uppercase">
              Admin
            </span>
            <div className="bg-border h-px flex-1" />
          </div>

          <div className="flex flex-col gap-0.5">
            {ADMIN_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                isActive={isActive(item.href)}
                onClick={onNavigate}
              />
            ))}
          </div>
        </>
      )}
    </nav>
  );
}
