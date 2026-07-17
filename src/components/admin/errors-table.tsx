'use client';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { MonitoringRecentErrorItem } from '@/types/monitoring';

interface ErrorsTableProps {
  items: MonitoringRecentErrorItem[];
  isLoading?: boolean;
}

function typeVariant(type: MonitoringRecentErrorItem['type']) {
  if (type === 'tts_error') return 'error' as const;
  if (type === 'auth_error') return 'warning' as const;
  if (type === 'storage_error') return 'info' as const;
  return 'default' as const;
}

function typeLabel(type: MonitoringRecentErrorItem['type']) {
  if (type === 'tts_error') return 'TTS Error';
  if (type === 'auth_error') return 'Auth Error';
  if (type === 'storage_error') return 'Storage Error';
  return 'Other';
}

export function ErrorsTable({ items, isLoading = false }: ErrorsTableProps) {
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-border bg-surface-elevated/40 border-b p-4">
        <h3 className="text-h4">Recent Errors</h3>
        <p className="text-caption text-foreground-muted mt-1">
          Latest 50 incidents across API, providers, and platform components.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full">
          <thead className="bg-surface-elevated/20 border-border border-b">
            <tr>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Timestamp
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Type
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                User
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Message
              </th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {isLoading ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center">
                  <p className="text-body-sm text-foreground-muted">Loading recent errors...</p>
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center">
                  <p className="text-body-sm text-foreground-muted">No recent errors recorded.</p>
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="hover:bg-surface-elevated/30 transition-colors">
                  <td className="px-4 py-3 text-sm">{new Date(item.timestamp).toLocaleString()}</td>
                  <td className="px-4 py-3">
                    <Badge variant={typeVariant(item.type)}>{typeLabel(item.type)}</Badge>
                  </td>
                  <td className="text-foreground-muted px-4 py-3 text-sm">
                    {item.user_display_name ?? item.user_id ?? '--'}
                  </td>
                  <td className="px-4 py-3 text-sm">{item.message}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
