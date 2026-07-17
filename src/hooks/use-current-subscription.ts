'use client';

import { useCallback, useEffect, useState } from 'react';

import type { CurrentSubscription } from '@/types/subscription';

interface CurrentSubscriptionApiResponse {
  success: boolean;
  data: CurrentSubscription | null;
  error?: { code: string; message: string };
}

interface UseCurrentSubscriptionResult {
  subscription: CurrentSubscription | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useCurrentSubscription(): UseCurrentSubscriptionResult {
  const [subscription, setSubscription] = useState<CurrentSubscription | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setError(null);

      const response = await fetch('/api/subscriptions/current', {
        method: 'GET',
        cache: 'no-store',
      });

      const json: CurrentSubscriptionApiResponse = await response.json();

      if (!response.ok || !json.success) {
        throw new Error(json.error?.message ?? 'Failed to load current subscription.');
      }

      setSubscription(json.data);
    } catch (fetchError) {
      const message =
        fetchError instanceof Error ? fetchError.message : 'Failed to load current subscription.';
      setError(message);
      setSubscription(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return {
    subscription,
    isLoading,
    error,
    refresh,
  };
}
