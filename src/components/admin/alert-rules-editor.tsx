'use client';

import { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { AlertRule } from '@/types/monitoring';

interface AlertRulesEditorProps {
  rules: AlertRule[];
  isSaving?: boolean;
  onSave: (rules: AlertRule[]) => Promise<void> | void;
}

function componentLabel(component: AlertRule['component']) {
  if (component === 'database') return 'Database';
  if (component === 'auth') return 'Auth';
  if (component === 'storage_any') return 'Storage (Any)';
  if (component === 'tts_provider') return 'TTS Provider';
  if (component === 'api') return 'API';
  return 'Queue';
}

function metricLabel(metric: AlertRule['metric']) {
  if (metric === 'error_rate') return 'Error Rate';
  if (metric === 'queue_depth') return 'Queue Depth';
  if (metric === 'storage') return 'Storage';
  return 'Latency';
}

function signature(rules: AlertRule[]) {
  return rules
    .map(
      (rule) =>
        `${rule.id}:${rule.operator}:${rule.threshold}:${rule.unit}:${rule.severity}:${rule.enabled}`,
    )
    .join('|');
}

export function AlertRulesEditor({ rules, isSaving = false, onSave }: AlertRulesEditorProps) {
  const [draftRules, setDraftRules] = useState<AlertRule[]>(rules);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setDraftRules(rules);
  }, [rules]);

  const dirty = useMemo(() => signature(draftRules) !== signature(rules), [draftRules, rules]);

  const saving = isSaving || isSubmitting;

  const updateRule = (id: string, patch: Partial<AlertRule>) => {
    setDraftRules((current) =>
      current.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)),
    );
  };

  const handleSave = async () => {
    setIsSubmitting(true);
    try {
      await onSave(draftRules);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => setDraftRules(rules);

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-border bg-surface-elevated/40 flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div>
          <h3 className="text-h4">Alert Rules</h3>
          <p className="text-caption text-foreground-muted mt-1">
            Configure thresholds, operators, severity, and rule enablement.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={handleReset} disabled={!dirty || saving}>
            Reset
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleSave()}
            disabled={!dirty || saving}
          >
            <Save className="h-4 w-4" />
            Save Rules
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full">
          <thead className="bg-surface-elevated/20 border-border border-b">
            <tr>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Component
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Metric
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Operator
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Threshold
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Unit
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Severity
              </th>
              <th className="text-caption text-foreground-muted px-4 py-3 text-left font-semibold tracking-wider uppercase">
                Enabled
              </th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {draftRules.map((rule) => (
              <tr key={rule.id} className="hover:bg-surface-elevated/30 transition-colors">
                <td className="px-4 py-3 text-sm font-medium">{componentLabel(rule.component)}</td>
                <td className="px-4 py-3 text-sm">{metricLabel(rule.metric)}</td>
                <td className="px-4 py-3">
                  <select
                    value={rule.operator}
                    onChange={(event) =>
                      updateRule(rule.id, {
                        operator: event.target.value as AlertRule['operator'],
                      })
                    }
                    className="border-border bg-surface-card h-9 rounded-md border px-2 text-sm"
                  >
                    <option value=">">&gt;</option>
                    <option value=">=">&gt;=</option>
                    <option value="<">&lt;</option>
                  </select>
                </td>
                <td className="px-4 py-3">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={rule.threshold}
                    onChange={(event) =>
                      updateRule(rule.id, {
                        threshold: Number(event.target.value),
                      })
                    }
                    className="border-border bg-surface-card h-9 w-28 rounded-md border px-2 text-sm"
                  />
                </td>
                <td className="px-4 py-3">
                  <select
                    value={rule.unit}
                    onChange={(event) =>
                      updateRule(rule.id, {
                        unit: event.target.value as AlertRule['unit'],
                      })
                    }
                    className="border-border bg-surface-card h-9 rounded-md border px-2 text-sm"
                  >
                    <option value="ms">ms</option>
                    <option value="%">%</option>
                    <option value="MB">MB</option>
                    <option value="count">count</option>
                  </select>
                </td>
                <td className="px-4 py-3">
                  <select
                    value={rule.severity}
                    onChange={(event) =>
                      updateRule(rule.id, {
                        severity: event.target.value as AlertRule['severity'],
                      })
                    }
                    className="border-border bg-surface-card h-9 rounded-md border px-2 text-sm"
                  >
                    <option value="warning">Warning</option>
                    <option value="critical">Critical</option>
                  </select>
                </td>
                <td className="px-4 py-3">
                  <label className="inline-flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(event) =>
                        updateRule(rule.id, {
                          enabled: event.target.checked,
                        })
                      }
                      className="h-4 w-4"
                    />
                    {rule.enabled ? 'On' : 'Off'}
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
