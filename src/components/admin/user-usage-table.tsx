'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { TokenUsageUserItem, TokenUsageUserPagination } from '@/types/token-analytics';

interface UserUsageTableProps {
  items: TokenUsageUserItem[];
  pagination: TokenUsageUserPagination | null;
  isLoading: boolean;
  onPageChange: (page: number) => void;
}

function formatTokens(value: number) {
  return new Intl.NumberFormat('en-US').format(value);
}

export function UserUsageTable({
  items,
  pagination,
  isLoading,
  onPageChange,
}: UserUsageTableProps) {
  if (isLoading) {
    return (
      <Card className="space-y-2 p-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={`usage-row-skeleton-${index}`} className="flex items-center gap-3 py-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="ml-auto h-4 w-20" />
          </div>
        ))}
      </Card>
    );
  }

  if (items.length === 0) {
    return (
      <Card className="p-8 text-center">
        <p className="text-body-sm text-foreground-muted">
          No users matched the selected usage filters.
        </p>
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
                Allocated
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Consumed
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Remaining
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Utilization
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-right font-semibold tracking-wider uppercase">
                Action
              </th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {items.map((item) => (
              <tr
                key={`usage-user-${item.user_id}`}
                className="hover:bg-surface-elevated/40 transition-colors"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-body-sm font-medium">{item.display_name}</span>
                    {item.is_top_consumer ? <Badge variant="warning">Top</Badge> : null}
                  </div>
                </td>

                <td className="px-4 py-3">
                  <div>
                    <p className="text-body-sm font-medium">{item.plan_name}</p>
                    <p className="text-caption text-foreground-muted uppercase">{item.plan_slug}</p>
                  </div>
                </td>

                <td className="text-body-sm px-4 py-3">{formatTokens(item.tokens_allocated)}</td>
                <td className="text-body-sm px-4 py-3 font-semibold">
                  {formatTokens(item.tokens_consumed)}
                </td>
                <td className="text-body-sm px-4 py-3">{formatTokens(item.tokens_remaining)}</td>
                <td className="px-4 py-3">
                  <Badge
                    variant={
                      item.utilization_pct > 80
                        ? 'warning'
                        : item.utilization_pct < 20
                          ? 'info'
                          : 'success'
                    }
                  >
                    {item.utilization_pct.toFixed(1)}%
                  </Badge>
                </td>

                <td className="px-4 py-3 text-right">
                  <Link
                    href={`/admin/users/${item.user_id}`}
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

      {pagination && pagination.total_pages > 1 ? (
        <div className="border-border flex items-center justify-between border-t p-4">
          <p className="text-caption text-foreground-muted">
            Page {pagination.page} of {pagination.total_pages} ({pagination.total_items} users)
          </p>

          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={!pagination.has_prev}
              onClick={() => onPageChange(Math.max(1, pagination.page - 1))}
            >
              Previous
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!pagination.has_next}
              onClick={() => onPageChange(pagination.page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
