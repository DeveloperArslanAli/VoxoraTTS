'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export type BreakerHistoryEventType =
  | 'all'
  | 'health_check'
  | 'opened'
  | 'closed'
  | 'half_open'
  | 'manual_open'
  | 'manual_close'
  | 'reset';

export type BreakerHistoryTrigger = 'all' | 'auto' | 'manual';

export interface BreakerHistoryItem {
  id: string;
  provider_id: string;
  provider_name: string;
  provider_slug: string;
  event_type: Exclude<BreakerHistoryEventType, 'all'>;
  trigger: Exclude<BreakerHistoryTrigger, 'all'>;
  is_healthy: boolean;
  latency_ms: number | null;
  error_message: string | null;
  details: unknown;
  checked_at: string;
}

export interface BreakerHistoryPagination {
  page: number;
  limit: number;
  total_items: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

interface ProviderOption {
  id: string;
  name: string;
  slug: string;
}

interface BreakerHistoryTableProps {
  items: BreakerHistoryItem[];
  pagination: BreakerHistoryPagination | null;
  isLoading?: boolean;
  providers: ProviderOption[];
  providerFilter: string;
  eventTypeFilter: BreakerHistoryEventType;
  triggerFilter: BreakerHistoryTrigger;
  fromDate: string;
  toDate: string;
  onProviderFilterChange: (value: string) => void;
  onEventTypeFilterChange: (value: BreakerHistoryEventType) => void;
  onTriggerFilterChange: (value: BreakerHistoryTrigger) => void;
  onFromDateChange: (value: string) => void;
  onToDateChange: (value: string) => void;
  onApplyFilters: () => void;
  onResetFilters: () => void;
  onPageChange: (page: number) => void;
}

function eventLabel(value: BreakerHistoryItem['event_type']) {
  if (value === 'health_check') return 'Health Check';
  if (value === 'half_open') return 'Half Open';
  if (value === 'manual_open') return 'Manual Open';
  if (value === 'manual_close') return 'Manual Close';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function eventVariant(value: BreakerHistoryItem['event_type']) {
  if (value === 'opened' || value === 'manual_open') return 'error' as const;
  if (value === 'half_open') return 'warning' as const;
  if (value === 'closed' || value === 'manual_close' || value === 'reset')
    return 'success' as const;
  return 'info' as const;
}

function detailsText(item: BreakerHistoryItem) {
  const details = item.details;
  if (details && typeof details === 'object' && !Array.isArray(details)) {
    const detailRecord = details as Record<string, unknown>;
    const action = typeof detailRecord.action === 'string' ? detailRecord.action : null;
    const admin =
      typeof detailRecord.admin_user_id === 'string'
        ? detailRecord.admin_user_id.slice(0, 8)
        : null;
    const previousState =
      typeof detailRecord.previous_state === 'string' ? detailRecord.previous_state : null;
    const nextState = typeof detailRecord.next_state === 'string' ? detailRecord.next_state : null;

    const pieces = [
      action ? `action=${action}` : null,
      previousState && nextState ? `${previousState} → ${nextState}` : null,
      admin ? `admin=${admin}` : null,
    ].filter((value): value is string => Boolean(value));

    if (pieces.length > 0) {
      return pieces.join(' · ');
    }
  }

  if (item.error_message) return item.error_message;
  if (typeof item.latency_ms === 'number') return `${item.latency_ms.toFixed(1)} ms`;
  return '--';
}

export function BreakerHistoryTable({
  items,
  pagination,
  isLoading = false,
  providers,
  providerFilter,
  eventTypeFilter,
  triggerFilter,
  fromDate,
  toDate,
  onProviderFilterChange,
  onEventTypeFilterChange,
  onTriggerFilterChange,
  onFromDateChange,
  onToDateChange,
  onApplyFilters,
  onResetFilters,
  onPageChange,
}: BreakerHistoryTableProps) {
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-border bg-surface-elevated/40 border-b p-4">
        <div className="grid gap-3 md:grid-cols-7">
          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm md:col-span-2"
            value={providerFilter}
            onChange={(event) => onProviderFilterChange(event.target.value)}
          >
            <option value="all">All Providers</option>
            {providers.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.name} ({provider.slug})
              </option>
            ))}
          </select>

          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={eventTypeFilter}
            onChange={(event) =>
              onEventTypeFilterChange(event.target.value as BreakerHistoryEventType)
            }
          >
            <option value="all">All Events</option>
            <option value="health_check">Health Check</option>
            <option value="opened">Opened</option>
            <option value="closed">Closed</option>
            <option value="half_open">Half Open</option>
            <option value="manual_open">Manual Open</option>
            <option value="manual_close">Manual Close</option>
            <option value="reset">Reset</option>
          </select>

          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={triggerFilter}
            onChange={(event) => onTriggerFilterChange(event.target.value as BreakerHistoryTrigger)}
          >
            <option value="all">All Triggers</option>
            <option value="auto">Auto</option>
            <option value="manual">Manual</option>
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

          <div className="flex gap-2 md:col-span-7 md:justify-end">
            <Button variant="secondary" size="sm" className="md:h-10" onClick={onApplyFilters}>
              Apply Filters
            </Button>
            <Button variant="ghost" size="sm" className="md:h-10" onClick={onResetFilters}>
              Reset
            </Button>
          </div>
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
                Provider
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Event
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Trigger
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Details
              </th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center">
                  <p className="text-body-sm text-foreground-muted">Loading breaker history...</p>
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center">
                  <p className="text-body-sm text-foreground-muted">No breaker events found.</p>
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="hover:bg-surface-elevated/30 transition-colors">
                  <td className="px-4 py-3 text-sm">
                    {new Date(item.checked_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <p className="font-medium">{item.provider_name}</p>
                    <p className="text-caption text-foreground-muted">{item.provider_slug}</p>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={eventVariant(item.event_type)}>
                      {eventLabel(item.event_type)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={item.trigger === 'manual' ? 'warning' : 'info'}>
                      {item.trigger.toUpperCase()}
                    </Badge>
                  </td>
                  <td className="text-foreground-muted px-4 py-3 text-sm">{detailsText(item)}</td>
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
