'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BarChart3,
  CreditCard,
  Database,
  Gauge,
  Home,
  Server,
  Shield,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface AdminNavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { label: 'Overview', href: '/admin', icon: Home },
  { label: 'Users', href: '/admin/users', icon: Users },
  { label: 'Providers', href: '/admin/providers', icon: Server },
  { label: 'Circuit Breakers', href: '/admin/circuit-breaker', icon: Shield },
  { label: 'Plans', href: '/admin/plans', icon: CreditCard },
  { label: 'Token Analytics', href: '/admin/analytics/tokens', icon: BarChart3 },
  { label: 'Usage Analytics', href: '/admin/analytics/usage', icon: Gauge },
  { label: 'Storage', href: '/admin/storage', icon: Database },
  { label: 'Monitoring', href: '/admin/monitoring', icon: Activity },
];

interface NavLinkProps {
  item: AdminNavItem;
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

export interface AdminSidebarProps {
  onNavigate?: () => void;
  className?: string;
}

export function AdminSidebar({ onNavigate, className }: AdminSidebarProps) {
  const pathname = usePathname();

  function isActive(href: string) {
    if (href === '/admin') return pathname === '/admin';
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <nav className={cn('flex flex-col gap-1 p-4', className)} aria-label="Admin navigation">
      <p className="text-caption text-foreground-muted px-3 pb-2 font-semibold tracking-wider uppercase">
        Admin Panel
      </p>

      {ADMIN_NAV_ITEMS.map((item) => (
        <NavLink key={item.href} item={item} isActive={isActive(item.href)} onClick={onNavigate} />
      ))}
    </nav>
  );
}
