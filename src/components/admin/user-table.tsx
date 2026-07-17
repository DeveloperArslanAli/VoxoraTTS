'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export interface AdminUserTableItem {
  id: string;
  display_name: string;
  avatar_url: string | null;
  email: string;
  role: 'user' | 'admin';
  status: 'active' | 'disabled';
  joined_at: string;
  plan: { name: string; slug: string } | null;
  token_balance: number;
  last_active_at: string | null;
}

export interface AdminUserTableProps {
  items: AdminUserTableItem[];
  isLoading?: boolean;
  emptyMessage?: string;
}

function formatDate(iso: string | null) {
  if (!iso) return 'Never';
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTokens(value: number) {
  return new Intl.NumberFormat('en-US').format(value);
}

export function UserTable({
  items,
  isLoading = false,
  emptyMessage = 'No users matched your filters.',
}: AdminUserTableProps) {
  if (isLoading) {
    return (
      <Card className="space-y-2 p-4">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="flex items-center gap-3 py-2">
            <Skeleton className="h-8 w-8" circle />
            <Skeleton className="h-4 w-44" />
            <Skeleton className="ml-auto h-4 w-24" />
          </div>
        ))}
      </Card>
    );
  }

  if (items.length === 0) {
    return (
      <Card className="p-8 text-center">
        <p className="text-body-sm text-foreground-muted">{emptyMessage}</p>
      </Card>
    );
  }

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full">
          <thead className="bg-surface-elevated/60 border-border border-b">
            <tr>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                User
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Plan
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Role
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Status
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Tokens
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Joined
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Last Active
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-right font-semibold tracking-wider uppercase">
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-border divide-y">
            {items.map((item) => (
              <tr key={item.id} className="hover:bg-surface-elevated/40 transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar src={item.avatar_url} name={item.display_name} size="sm" />
                    <div className="min-w-0">
                      <p className="text-body-sm truncate font-medium">{item.display_name}</p>
                      <p className="text-caption text-foreground-muted truncate">{item.email}</p>
                    </div>
                  </div>
                </td>

                <td className="px-4 py-3">
                  {item.plan ? (
                    <div>
                      <p className="text-body-sm font-medium">{item.plan.name}</p>
                      <p className="text-caption text-foreground-muted uppercase">
                        {item.plan.slug}
                      </p>
                    </div>
                  ) : (
                    <span className="text-caption text-foreground-muted">None</span>
                  )}
                </td>

                <td className="px-4 py-3">
                  <Badge variant={item.role === 'admin' ? 'info' : 'default'}>{item.role}</Badge>
                </td>

                <td className="px-4 py-3">
                  <Badge variant={item.status === 'active' ? 'success' : 'error'}>
                    {item.status}
                  </Badge>
                </td>

                <td className="px-4 py-3">
                  <span className="text-body-sm">{formatTokens(item.token_balance)}</span>
                </td>

                <td className="px-4 py-3">
                  <span className="text-body-sm">{formatDate(item.joined_at)}</span>
                </td>

                <td className="px-4 py-3">
                  <span className="text-body-sm">{formatDate(item.last_active_at)}</span>
                </td>

                <td className="px-4 py-3 text-right">
                  <Link
                    href={`/admin/users/${item.id}`}
                    className="text-primary hover:text-primary-light text-body-sm inline-flex items-center gap-1 font-semibold"
                  >
                    View
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
