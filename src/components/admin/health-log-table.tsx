'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export type HealthLogStatusFilter = 'all' | 'healthy' | 'down';

export interface HealthLogItem {
  id: string;
  provider_id: string;
  status: 'healthy' | 'down';
  latency_ms: number | null;
  error_message: string | null;
  checked_at: string;
}

export interface HealthLogPagination {
  page: number;
  limit: number;
  total_items: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

interface HealthLogTableProps {
  items: HealthLogItem[];
  pagination: HealthLogPagination | null;
  isLoading?: boolean;
  statusFilter: HealthLogStatusFilter;
  fromDate: string;
  toDate: string;
  onStatusFilterChange: (value: HealthLogStatusFilter) => void;
  onFromDateChange: (value: string) => void;
  onToDateChange: (value: string) => void;
  onApplyFilters: () => void;
  onResetFilters: () => void;
  onPageChange: (page: number) => void;
}

function formatLatency(latency: number | null) {
  if (latency === null) return '--';
  return `${latency.toFixed(1)} ms`;
}

export function HealthLogTable({
  items,
  pagination,
  isLoading = false,
  statusFilter,
  fromDate,
  toDate,
  onStatusFilterChange,
  onFromDateChange,
  onToDateChange,
  onApplyFilters,
  onResetFilters,
  onPageChange,
}: HealthLogTableProps) {
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-border bg-surface-elevated/40 border-b p-4">
        <div className="grid gap-3 md:grid-cols-5">
          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={statusFilter}
            onChange={(event) => onStatusFilterChange(event.target.value as HealthLogStatusFilter)}
          >
            <option value="all">All Status</option>
            <option value="healthy">Healthy</option>
            <option value="down">Down</option>
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(event) => onFromDateChange(event.target.value)}
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
          />

          <input
            type="date"
            value={toDate}
            onChange={(event) => onToDateChange(event.target.value)}
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
          />

          <Button variant="secondary" size="sm" className="md:h-10" onClick={onApplyFilters}>
            Apply Filters
          </Button>

          <Button variant="ghost" size="sm" className="md:h-10" onClick={onResetFilters}>
            Reset
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full">
          <thead className="bg-surface-elevated/20 border-border border-b">
            <tr>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Timestamp
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Status
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Latency
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Error Message
              </th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {isLoading ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center">
                  <p className="text-body-sm text-foreground-muted">Loading health history...</p>
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center">
                  <p className="text-body-sm text-foreground-muted">No health events found.</p>
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="hover:bg-surface-elevated/30 transition-colors">
                  <td className="px-4 py-3 text-sm">
                    {new Date(item.checked_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={item.status === 'healthy' ? 'success' : 'error'}>
                      {item.status === 'healthy' ? 'Healthy' : 'Down'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-sm">{formatLatency(item.latency_ms)}</td>
                  <td className="text-foreground-muted px-4 py-3 text-sm">
                    {item.error_message ?? '--'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pagination && pagination.total_pages > 1 ? (
        <div className="border-border flex items-center justify-between border-t p-4">
          <p className="text-caption text-foreground-muted">
            Page {pagination.page} of {pagination.total_pages} ({pagination.total_items} events)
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
