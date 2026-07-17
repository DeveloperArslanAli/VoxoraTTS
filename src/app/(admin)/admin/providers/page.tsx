'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, RefreshCw, Server } from 'lucide-react';
import Link from 'next/link';

import { useToast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ProviderCard, type ProviderSummaryItem } from '@/components/admin/provider-card';
import { useAdminRealtimeRefresh } from '@/hooks/use-admin-realtime-refresh';

interface ProvidersApiResponse {
  providers: ProviderSummaryItem[];
  generated_at: string;
}

export default function AdminProvidersPage() {
  const { toast } = useToast();

  const [providers, setProviders] = useState<ProviderSummaryItem[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkingProviderId, setCheckingProviderId] = useState<string | null>(null);
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);

  const fetchProviders = useCallback(async () => {
    try {
      setIsLoading((prev) => (providers.length === 0 ? true : prev));

      const response = await fetch('/api/admin/providers', {
        method: 'GET',
        cache: 'no-store',
      });
      const body = await response.json();

      if (!response.ok || !body.success) {
        throw new Error(body?.error?.message ?? 'Failed to load providers.');
      }

      const payload = body.data as ProvidersApiResponse;
      setProviders(payload.providers ?? []);
      setGeneratedAt(payload.generated_at ?? null);
      setError(null);
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : 'Failed to load providers.');
    } finally {
      setIsLoading(false);
    }
  }, [providers.length]);

  useEffect(() => {
    void fetchProviders();

    const timer = window.setInterval(() => {
      void fetchProviders();
    }, 30_000);

    return () => window.clearInterval(timer);
  }, [fetchProviders]);

  useAdminRealtimeRefresh({
    tables: ['provider_config', 'provider_health', 'provider_health_logs'],
    onChange: fetchProviders,
    debounceMs: 500,
  });

  const runCheckNow = useCallback(
    async (providerId: string) => {
      setCheckingProviderId(providerId);
      try {
        const response = await fetch(`/api/admin/providers/${providerId}/health`, {
          method: 'POST',
          cache: 'no-store',
        });
        const body = await response.json();

        if (!response.ok || !body.success) {
          throw new Error(body?.error?.message ?? 'Failed to run health check.');
        }

        await fetchProviders();
      } catch (checkError) {
        setError(checkError instanceof Error ? checkError.message : 'Failed to run health check.');
      } finally {
        setCheckingProviderId(null);
      }
    },
    [fetchProviders],
  );

  const runTestConnection = useCallback(
    async (providerId: string) => {
      const provider = providers.find((item) => item.id === providerId);
      if (!provider) return;

      setTestingProviderId(providerId);
      try {
        const mode = provider.api_endpoint ? 'probe' : 'adapter';

        const response = await fetch(`/api/admin/providers/${providerId}/test-connection`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            mode,
            timeout_ms: 5000,
            persist_result: true,
          }),
        });

        const body = await response.json();
        if (!response.ok || !body.success) {
          throw new Error(body?.error?.message ?? 'Failed to test provider connection.');
        }

        const testResult = body?.data?.check as
          | {
              healthy: boolean;
              latency_ms: number;
              message: string | null;
            }
          | undefined;

        const title = testResult?.healthy
          ? `${provider.name} connection healthy`
          : `${provider.name} connection failed`;

        const description =
          testResult?.message ??
          (typeof testResult?.latency_ms === 'number'
            ? `Latency ${testResult.latency_ms} ms`
            : undefined);

        toast({
          title,
          description,
          variant: testResult?.healthy ? 'success' : 'error',
        });

        await fetchProviders();
        setError(null);
      } catch (connectionError) {
        const message =
          connectionError instanceof Error
            ? connectionError.message
            : 'Failed to test provider connection.';
        setError(message);
        toast({
          title: 'Provider connection test failed',
          description: message,
          variant: 'error',
        });
      } finally {
        setTestingProviderId(null);
      }
    },
    [fetchProviders, providers, toast],
  );

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 mb-1">Provider Dashboard</h1>
          <p className="text-body-sm text-foreground-muted">
            Real-time health, latency, success rates, and circuit states for configured providers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void fetchProviders()}
            disabled={isLoading}
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>

          <Link href="/admin/providers/new">
            <Button variant="primary" size="sm">
              <Plus className="h-4 w-4" />
              Create Provider
            </Button>
          </Link>

          <Link
            href="/admin/providers/config"
            className="text-body-sm text-foreground-muted hover:text-foreground inline-flex items-center gap-1.5 font-medium"
          >
            Configure Providers
          </Link>
        </div>
      </div>

      <Card className="mb-4 p-4">
        <div className="text-caption text-foreground-muted inline-flex items-center gap-1.5">
          <Server className="h-3.5 w-3.5" />
          {generatedAt
            ? `Last updated: ${new Date(generatedAt).toLocaleString()} · Live updates enabled (30s fallback refresh)`
            : 'Waiting for first provider update...'}
        </div>
      </Card>

      {error ? (
        <Card className="mb-4 border-red-500/30 bg-red-500/5 p-4">
          <p className="text-body-sm text-red-700">{error}</p>
        </Card>
      ) : null}

      {isLoading && providers.length === 0 ? (
        <Card className="p-6">
          <div className="text-foreground-muted inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading provider status...
          </div>
        </Card>
      ) : providers.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-body-sm text-foreground-muted">No providers found.</p>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {providers.map((provider) => (
            <ProviderCard
              key={provider.id}
              provider={provider}
              onCheckNow={runCheckNow}
              onTestConnection={runTestConnection}
              isChecking={checkingProviderId === provider.id}
              isTestingConnection={testingProviderId === provider.id}
            />
          ))}
        </div>
      )}
    </>
  );
}
