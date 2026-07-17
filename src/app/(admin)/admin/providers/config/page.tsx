'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Loader2, Save, Undo2 } from 'lucide-react';

import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ProviderToggle } from '@/components/admin/provider-toggle';
import { WeightSlider } from '@/components/admin/weight-slider';
import { PriorityOrder } from '@/components/admin/priority-order';
import { FailoverConfig } from '@/components/admin/failover-config';
import { WeightDistributionChart } from '@/components/admin/weight-distribution-chart';

type ProviderRuntimeConfig = {
  cost: {
    maxPerRequest: number;
    dailyCap: number;
    alertThreshold: number;
  };
  failover: {
    maxConsecutiveFailures: number;
    cooldownSeconds: number;
    autoRecovery: boolean;
  };
};

type ProviderConfigItem = {
  id: string;
  name: string;
  slug: string;
  enabled: boolean;
  weight: number;
  priority: number;
  quality_tier: string;
  cost_per_token: number;
  timeout_ms: number;
  api_endpoint: string | null;
  config: ProviderRuntimeConfig;
  updated_at: string;
};

interface ConfigApiResponse {
  providers: ProviderConfigItem[];
}

function cloneProviders(providers: ProviderConfigItem[]) {
  return providers.map((provider) => ({
    ...provider,
    config: {
      cost: { ...provider.config.cost },
      failover: { ...provider.config.failover },
    },
  }));
}

function normalizeWeights(providers: Array<{ id: string; enabled: boolean; weight: number }>) {
  const normalized = new Map<string, number>();

  const enabledProviders = providers.filter((provider) => provider.enabled);
  if (enabledProviders.length === 0) {
    for (const provider of providers) {
      normalized.set(provider.id, 0);
    }
    return normalized;
  }

  const total = enabledProviders.reduce((sum, provider) => sum + provider.weight, 0);
  if (total <= 0) {
    const firstEnabledId = enabledProviders[0]?.id;
    for (const provider of providers) {
      normalized.set(provider.id, provider.id === firstEnabledId ? 100 : 0);
    }
    return normalized;
  }

  const rows = enabledProviders.map((provider, index) => {
    const raw = (provider.weight / total) * 100;
    const base = Math.floor(raw);
    return {
      id: provider.id,
      base,
      remainder: raw - base,
      index,
    };
  });

  const baseTotal = rows.reduce((sum, row) => sum + row.base, 0);
  let remaining = 100 - baseTotal;

  rows.sort((a, b) => {
    if (b.remainder === a.remainder) return a.index - b.index;
    return b.remainder - a.remainder;
  });

  for (const row of rows) {
    normalized.set(row.id, row.base + (remaining > 0 ? 1 : 0));
    if (remaining > 0) remaining -= 1;
  }

  for (const provider of providers) {
    if (!provider.enabled) normalized.set(provider.id, 0);
  }

  return normalized;
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export default function AdminProviderConfigPage() {
  const [providers, setProviders] = useState<ProviderConfigItem[]>([]);
  const [initialProviders, setInitialProviders] = useState<ProviderConfigItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fetchConfig = useCallback(async () => {
    try {
      setIsLoading(true);

      const response = await fetch('/api/admin/providers/config', {
        method: 'GET',
        cache: 'no-store',
      });
      const body = await response.json();

      if (!response.ok || !body.success) {
        throw new Error(body?.error?.message ?? 'Failed to load provider configuration.');
      }

      const payload = body.data as ConfigApiResponse;
      const ordered = [...(payload.providers ?? [])].sort((a, b) => a.priority - b.priority);
      setProviders(cloneProviders(ordered));
      setInitialProviders(cloneProviders(ordered));
      setError(null);
      setSuccess(null);
    } catch (fetchError) {
      setError(
        fetchError instanceof Error ? fetchError.message : 'Failed to load provider configuration.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchConfig();
  }, [fetchConfig]);

  const normalizedWeights = useMemo(() => normalizeWeights(providers), [providers]);

  const distributionRows = useMemo(
    () =>
      providers.map((provider) => ({
        name: provider.name,
        slug: provider.slug,
        enabled: provider.enabled,
        weight: normalizedWeights.get(provider.id) ?? 0,
      })),
    [normalizedWeights, providers],
  );

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(providers) !== JSON.stringify(initialProviders),
    [initialProviders, providers],
  );

  const updateProvider = useCallback(
    (id: string, updater: (current: ProviderConfigItem) => ProviderConfigItem) => {
      setProviders((current) =>
        current.map((provider) => (provider.id === id ? updater(provider) : provider)),
      );
      setSuccess(null);
    },
    [],
  );

  const moveProvider = useCallback((id: string, direction: 'up' | 'down') => {
    setProviders((current) => {
      const index = current.findIndex((provider) => provider.id === id);
      if (index < 0) return current;

      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= current.length) return current;

      const next = [...current];
      const [moved] = next.splice(index, 1);
      if (!moved) return current;
      next.splice(targetIndex, 0, moved);

      return next.map((provider, itemIndex) => ({
        ...provider,
        priority: itemIndex,
      }));
    });
    setSuccess(null);
  }, []);

  const toggleProvider = useCallback(
    (providerId: string, nextEnabled: boolean) => {
      const currentProvider = providers.find((provider) => provider.id === providerId);
      if (!currentProvider) return;

      if (!nextEnabled && currentProvider.enabled) {
        const enabledProviders = providers.filter((provider) => provider.enabled);
        if (enabledProviders.length <= 1) {
          setError('At least one provider must stay enabled.');
          return;
        }

        const primaryEnabled = [...enabledProviders].sort((a, b) => a.priority - b.priority)[0];
        if (primaryEnabled?.id === providerId) {
          const confirmed = window.confirm(
            'You are disabling the current primary provider. Routing will switch to backups. Continue?',
          );
          if (!confirmed) return;
        }
      }

      updateProvider(providerId, (provider) => ({
        ...provider,
        enabled: nextEnabled,
        weight: nextEnabled ? provider.weight : 0,
      }));
      setError(null);
    },
    [providers, updateProvider],
  );

  const revertChanges = useCallback(() => {
    setProviders(cloneProviders(initialProviders));
    setError(null);
    setSuccess(null);
  }, [initialProviders]);

  const saveChanges = useCallback(async () => {
    setIsSaving(true);
    try {
      const payload = {
        providers: providers.map((provider, index) => ({
          id: provider.id,
          enabled: provider.enabled,
          weight: normalizedWeights.get(provider.id) ?? 0,
          priority: index,
          config: provider.config,
        })),
      };

      const response = await fetch('/api/admin/providers/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const body = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body?.error?.message ?? 'Failed to save provider configuration.');
      }

      const payloadData = body.data as ConfigApiResponse;
      const ordered = [...(payloadData.providers ?? [])].sort((a, b) => a.priority - b.priority);

      setProviders(cloneProviders(ordered));
      setInitialProviders(cloneProviders(ordered));
      setError(null);
      setSuccess('Provider configuration saved and applied.');
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : 'Failed to save provider configuration.',
      );
      setSuccess(null);
    } finally {
      setIsSaving(false);
    }
  }, [normalizedWeights, providers]);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 mb-1">Provider Configuration</h1>
          <p className="text-body-sm text-foreground-muted">
            Tune routing weights, priority order, and failover controls with immediate effect.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={revertChanges}
            disabled={isLoading || isSaving || !hasUnsavedChanges}
          >
            <Undo2 className="h-4 w-4" />
            Revert
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void saveChanges()}
            disabled={isLoading || isSaving || !hasUnsavedChanges}
          >
            <Save className="h-4 w-4" />
            Save Changes
          </Button>
          <Link
            href="/admin/providers"
            className="text-body-sm text-foreground-muted hover:text-foreground inline-flex items-center gap-1.5 font-medium"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
        </div>
      </div>

      {error ? (
        <Card className="mb-4 border-red-500/30 bg-red-500/5 p-4">
          <p className="text-body-sm text-red-700">{error}</p>
        </Card>
      ) : null}

      {success ? (
        <Card className="mb-4 border-emerald-500/30 bg-emerald-500/5 p-4">
          <p className="text-body-sm text-emerald-700">{success}</p>
        </Card>
      ) : null}

      {isLoading ? (
        <Card className="p-6">
          <div className="text-foreground-muted inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading provider configuration...
          </div>
        </Card>
      ) : (
        <>
          <div className="mb-4">
            <WeightDistributionChart data={distributionRows} />
          </div>

          <div className="space-y-4">
            {providers.map((provider, index) => {
              const enabledCount = providers.filter((item) => item.enabled).length;
              const warning =
                !provider.enabled && enabledCount === 1
                  ? 'Only one provider is currently enabled.'
                  : null;

              return (
                <Card key={provider.id} className="p-5">
                  <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-h4">{provider.name}</h2>
                      <p className="text-caption text-foreground-muted">{provider.slug}</p>
                    </div>
                    <p className="text-caption text-foreground-muted">
                      Quality: {provider.quality_tier} · Cost/token: {provider.cost_per_token}
                    </p>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <ProviderToggle
                      enabled={provider.enabled}
                      warning={warning}
                      onToggle={(next) => toggleProvider(provider.id, next)}
                    />

                    <PriorityOrder
                      priority={provider.priority}
                      isFirst={index === 0}
                      isLast={index === providers.length - 1}
                      onMoveUp={() => moveProvider(provider.id, 'up')}
                      onMoveDown={() => moveProvider(provider.id, 'down')}
                    />

                    <div className="lg:col-span-2">
                      <WeightSlider
                        value={provider.weight}
                        normalizedValue={normalizedWeights.get(provider.id) ?? 0}
                        disabled={!provider.enabled}
                        onChange={(nextWeight) =>
                          updateProvider(provider.id, (current) => ({
                            ...current,
                            weight: nextWeight,
                          }))
                        }
                      />
                    </div>

                    <div className="space-y-3 lg:col-span-2">
                      <p className="text-body-sm font-medium">Cost Thresholds</p>
                      <div className="grid gap-3 md:grid-cols-3">
                        <label className="space-y-1">
                          <span className="text-caption text-foreground-muted">
                            Max Cost / Request
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={provider.config.cost.maxPerRequest}
                            onChange={(event) =>
                              updateProvider(provider.id, (current) => ({
                                ...current,
                                config: {
                                  ...current.config,
                                  cost: {
                                    ...current.config.cost,
                                    maxPerRequest: clamp(Number(event.target.value), 0, 1000),
                                  },
                                },
                              }))
                            }
                            className="border-border bg-surface-card h-10 w-full rounded-md border px-3 text-sm"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="text-caption text-foreground-muted">Daily Cap</span>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={provider.config.cost.dailyCap}
                            onChange={(event) =>
                              updateProvider(provider.id, (current) => ({
                                ...current,
                                config: {
                                  ...current.config,
                                  cost: {
                                    ...current.config.cost,
                                    dailyCap: clamp(Number(event.target.value), 0, 100000),
                                  },
                                },
                              }))
                            }
                            className="border-border bg-surface-card h-10 w-full rounded-md border px-3 text-sm"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="text-caption text-foreground-muted">
                            Alert Threshold
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            max={1}
                            value={provider.config.cost.alertThreshold}
                            onChange={(event) =>
                              updateProvider(provider.id, (current) => ({
                                ...current,
                                config: {
                                  ...current.config,
                                  cost: {
                                    ...current.config.cost,
                                    alertThreshold: clamp(Number(event.target.value), 0, 1),
                                  },
                                },
                              }))
                            }
                            className="border-border bg-surface-card h-10 w-full rounded-md border px-3 text-sm"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="lg:col-span-2">
                      <FailoverConfig
                        value={provider.config.failover}
                        onChange={(nextFailover) =>
                          updateProvider(provider.id, (current) => ({
                            ...current,
                            config: {
                              ...current.config,
                              failover: nextFailover,
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
