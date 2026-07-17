'use client';

import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { MonitoringAlertItem } from '@/types/monitoring';

interface AlertFeedProps {
  activeAlerts: MonitoringAlertItem[];
  historyAlerts: MonitoringAlertItem[];
  isUpdating?: boolean;
  onAcknowledge: (alertId: string, note?: string) => Promise<void> | void;
  onResolve: (alertId: string, note?: string) => Promise<void> | void;
}

function severityVariant(severity: MonitoringAlertItem['severity']) {
  return severity === 'critical' ? ('error' as const) : ('warning' as const);
}

function statusVariant(status: MonitoringAlertItem['status']) {
  if (status === 'active') return 'error' as const;
  if (status === 'acknowledged') return 'warning' as const;
  return 'success' as const;
}

function formatMetricValue(value: number, unit: string) {
  return `${value.toFixed(2)} ${unit}`;
}

export function AlertFeed({
  activeAlerts,
  historyAlerts,
  isUpdating = false,
  onAcknowledge,
  onResolve,
}: AlertFeedProps) {
  const [notes, setNotes] = useState<Record<string, string>>({});

  const noteFor = (id: string) => {
    const note = notes[id]?.trim();
    return note && note.length > 0 ? note : undefined;
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card padding="none" className="overflow-hidden">
        <div className="border-border bg-surface-elevated/40 border-b p-4">
          <h3 className="text-h4">Active Alerts</h3>
          <p className="text-caption text-foreground-muted mt-1">
            Open incidents requiring acknowledgement or resolution.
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
                  Severity
                </th>
                <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                  Alert
                </th>
                <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                  Value
                </th>
                <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                  Status
                </th>
                <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {activeAlerts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center">
                    <p className="text-body-sm text-foreground-muted">No active alerts.</p>
                  </td>
                </tr>
              ) : (
                activeAlerts.map((alert) => (
                  <tr key={alert.id} className="hover:bg-surface-elevated/30 transition-colors">
                    <td className="px-4 py-3 text-sm">
                      {new Date(alert.triggered_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={severityVariant(alert.severity)}>{alert.severity}</Badge>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <p className="font-medium">{alert.component}</p>
                      <p className="text-foreground-muted text-xs">{alert.metric}</p>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <p>{formatMetricValue(alert.current_value, alert.unit)}</p>
                      <p className="text-foreground-muted text-xs">
                        threshold {alert.threshold.toFixed(2)} {alert.unit}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariant(alert.status)}>{alert.status}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex min-w-48 flex-col gap-2">
                        <input
                          type="text"
                          value={notes[alert.id] ?? ''}
                          onChange={(event) =>
                            setNotes((current) => ({
                              ...current,
                              [alert.id]: event.target.value,
                            }))
                          }
                          placeholder="Optional note"
                          className="border-border bg-surface-card h-8 rounded-md border px-2 text-xs"
                        />
                        <div className="flex gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isUpdating || alert.status !== 'active'}
                            onClick={() => void onAcknowledge(alert.id, noteFor(alert.id))}
                          >
                            Acknowledge
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={isUpdating}
                            onClick={() => void onResolve(alert.id, noteFor(alert.id))}
                          >
                            Resolve
                          </Button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card padding="none" className="overflow-hidden">
        <div className="border-border bg-surface-elevated/40 border-b p-4">
          <h3 className="text-h4">Alert History</h3>
          <p className="text-caption text-foreground-muted mt-1">
            Recently resolved incidents and historical audit trail.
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
                  Severity
                </th>
                <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                  Status
                </th>
                <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                  Alert
                </th>
                <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                  Note
                </th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {historyAlerts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center">
                    <p className="text-body-sm text-foreground-muted">No resolved alerts yet.</p>
                  </td>
                </tr>
              ) : (
                historyAlerts.map((alert) => (
                  <tr key={alert.id} className="hover:bg-surface-elevated/30 transition-colors">
                    <td className="px-4 py-3 text-sm">
                      {new Date(alert.triggered_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={severityVariant(alert.severity)}>{alert.severity}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariant(alert.status)}>{alert.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <p className="font-medium">{alert.component}</p>
                      <p className="text-foreground-muted text-xs">{alert.metric}</p>
                    </td>
                    <td className="text-foreground-muted px-4 py-3 text-sm">
                      {alert.note ?? '--'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
