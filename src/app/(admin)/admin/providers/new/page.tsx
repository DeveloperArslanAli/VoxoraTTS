'use client';

import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Server } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';

type QualityTier = 'standard' | 'high';

type FieldKey =
  | 'name'
  | 'slug'
  | 'weight'
  | 'priority'
  | 'cost_per_token'
  | 'api_endpoint'
  | 'timeout_ms'
  | 'capabilities.tts'
  | 'capabilities.supportedFormats'
  | 'capabilities.maxCharacters'
  | 'capabilities.estimatedLatencyMs'
  | 'config.cost.maxPerRequest'
  | 'config.cost.dailyCap'
  | 'config.cost.alertThreshold'
  | 'config.failover.maxConsecutiveFailures'
  | 'config.failover.cooldownSeconds'
  | 'config.circuitBreaker.failureThreshold'
  | 'config.circuitBreaker.cooldownPeriodMs'
  | 'config.circuitBreaker.halfOpenMaxAttempts'
  | 'config.circuitBreaker.monitorWindow';

type FieldErrors = Partial<Record<FieldKey, string>>;

type ProviderCreateValues = {
  name: string;
  slug: string;
  enabled: boolean;
  weight: number;
  priority: number;
  quality_tier: QualityTier;
  cost_per_token: number;
  api_endpoint: string;
  timeout_ms: number;
  capabilities: {
    tts: boolean;
    voiceCloning: boolean;
    styleSynthesis: boolean;
    supportedFormats: {
      mp3: boolean;
      wav: boolean;
    };
    maxCharacters: number;
    estimatedLatencyMs: number;
  };
  config: {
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
    circuitBreaker: {
      failureThreshold: number;
      cooldownPeriodMs: number;
      halfOpenMaxAttempts: number;
      monitorWindow: number;
    };
  };
};

const PROVIDER_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const INITIAL_VALUES: ProviderCreateValues = {
  name: '',
  slug: '',
  enabled: true,
  weight: 100,
  priority: 10,
  quality_tier: 'standard',
  cost_per_token: 1,
  api_endpoint: '',
  timeout_ms: 8000,
  capabilities: {
    tts: true,
    voiceCloning: false,
    styleSynthesis: false,
    supportedFormats: {
      mp3: true,
      wav: false,
    },
    maxCharacters: 5000,
    estimatedLatencyMs: 1000,
  },
  config: {
    cost: {
      maxPerRequest: 0.05,
      dailyCap: 10,
      alertThreshold: 0.8,
    },
    failover: {
      maxConsecutiveFailures: 5,
      cooldownSeconds: 30,
      autoRecovery: true,
    },
    circuitBreaker: {
      failureThreshold: 5,
      cooldownPeriodMs: 30000,
      halfOpenMaxAttempts: 2,
      monitorWindow: 60000,
    },
  },
};

function parseNumberInput(value: string, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed;
}

function parseIntegerInput(value: string, fallback: number) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed;
}

function sanitizeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function normalizeApiEndpoint(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    parsed.hash = '';
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return trimmed;
  }
}

function collectSupportedFormats(values: ProviderCreateValues) {
  const formats: Array<'mp3' | 'wav'> = [];
  if (values.capabilities.supportedFormats.mp3) formats.push('mp3');
  if (values.capabilities.supportedFormats.wav) formats.push('wav');
  return formats;
}

function validateProvider(values: ProviderCreateValues): FieldErrors {
  const errors: FieldErrors = {};

  const trimmedName = values.name.trim();
  if (!trimmedName) {
    errors.name = 'Provider name is required.';
  } else if (trimmedName.length > 100) {
    errors.name = 'Name is too long.';
  }

  const trimmedSlug = values.slug.trim();
  if (!trimmedSlug) {
    errors.slug = 'Provider slug is required.';
  } else if (trimmedSlug.length > 50) {
    errors.slug = 'Provider slug is too long.';
  } else if (!PROVIDER_SLUG_REGEX.test(trimmedSlug)) {
    errors.slug = 'Provider slug must use lowercase letters, numbers, and hyphens.';
  }

  if (!Number.isInteger(values.weight) || values.weight < 0 || values.weight > 1000) {
    errors.weight = 'Weight must be an integer between 0 and 1000.';
  }

  if (values.enabled && values.weight <= 0) {
    errors.weight = 'Enabled providers must have a weight greater than 0.';
  }

  if (!Number.isInteger(values.priority) || values.priority < 0 || values.priority > 1000) {
    errors.priority = 'Priority must be an integer between 0 and 1000.';
  }

  if (values.cost_per_token < 0 || values.cost_per_token > 1000) {
    errors.cost_per_token = 'Cost per token must be between 0 and 1000.';
  }

  if (
    !Number.isInteger(values.timeout_ms) ||
    values.timeout_ms < 1000 ||
    values.timeout_ms > 60000
  ) {
    errors.timeout_ms = 'Timeout must be between 1000 and 60000 ms.';
  }

  const endpoint = values.api_endpoint.trim();
  if (endpoint) {
    try {
      const parsed = new URL(endpoint);
      if (parsed.protocol !== 'https:') {
        errors.api_endpoint = 'Provider API endpoint must use HTTPS.';
      }
    } catch {
      errors.api_endpoint = 'Provider API endpoint must be a valid URL.';
    }
  }

  if (values.enabled && !values.capabilities.tts) {
    errors['capabilities.tts'] = 'Enabled providers must support TTS.';
  }

  const selectedFormats = collectSupportedFormats(values);
  if (selectedFormats.length === 0) {
    errors['capabilities.supportedFormats'] = 'At least one output format is required.';
  }

  if (
    !Number.isInteger(values.capabilities.maxCharacters) ||
    values.capabilities.maxCharacters < 1 ||
    values.capabilities.maxCharacters > 100000
  ) {
    errors['capabilities.maxCharacters'] = 'Max characters must be between 1 and 100000.';
  }

  if (
    !Number.isInteger(values.capabilities.estimatedLatencyMs) ||
    values.capabilities.estimatedLatencyMs < 1 ||
    values.capabilities.estimatedLatencyMs > 120000
  ) {
    errors['capabilities.estimatedLatencyMs'] =
      'Estimated latency must be between 1 and 120000 ms.';
  }

  if (values.config.cost.maxPerRequest < 0) {
    errors['config.cost.maxPerRequest'] = 'Max cost per request must be non-negative.';
  }

  if (values.config.cost.dailyCap < 0) {
    errors['config.cost.dailyCap'] = 'Daily cap must be non-negative.';
  }

  if (values.config.cost.alertThreshold < 0 || values.config.cost.alertThreshold > 1) {
    errors['config.cost.alertThreshold'] = 'Alert threshold must be between 0 and 1.';
  }

  if (
    !Number.isInteger(values.config.failover.maxConsecutiveFailures) ||
    values.config.failover.maxConsecutiveFailures < 1 ||
    values.config.failover.maxConsecutiveFailures > 20
  ) {
    errors['config.failover.maxConsecutiveFailures'] =
      'Max consecutive failures must be between 1 and 20.';
  }

  if (
    !Number.isInteger(values.config.failover.cooldownSeconds) ||
    values.config.failover.cooldownSeconds < 10 ||
    values.config.failover.cooldownSeconds > 300
  ) {
    errors['config.failover.cooldownSeconds'] = 'Cooldown must be between 10 and 300 seconds.';
  }

  if (
    !Number.isInteger(values.config.circuitBreaker.failureThreshold) ||
    values.config.circuitBreaker.failureThreshold < 1 ||
    values.config.circuitBreaker.failureThreshold > 20
  ) {
    errors['config.circuitBreaker.failureThreshold'] =
      'Failure threshold must be between 1 and 20.';
  }

  if (
    !Number.isInteger(values.config.circuitBreaker.cooldownPeriodMs) ||
    values.config.circuitBreaker.cooldownPeriodMs < 10000 ||
    values.config.circuitBreaker.cooldownPeriodMs > 300000
  ) {
    errors['config.circuitBreaker.cooldownPeriodMs'] =
      'Cooldown period must be between 10000 and 300000 ms.';
  }

  if (
    !Number.isInteger(values.config.circuitBreaker.halfOpenMaxAttempts) ||
    values.config.circuitBreaker.halfOpenMaxAttempts < 1 ||
    values.config.circuitBreaker.halfOpenMaxAttempts > 5
  ) {
    errors['config.circuitBreaker.halfOpenMaxAttempts'] =
      'Half-open max attempts must be between 1 and 5.';
  }

  if (
    !Number.isInteger(values.config.circuitBreaker.monitorWindow) ||
    values.config.circuitBreaker.monitorWindow < 30000 ||
    values.config.circuitBreaker.monitorWindow > 600000
  ) {
    errors['config.circuitBreaker.monitorWindow'] =
      'Monitor window must be between 30000 and 600000 ms.';
  }

  return errors;
}

function readErrorMessage(body: unknown, fallbackMessage: string) {
  if (body && typeof body === 'object') {
    const error = (body as { error?: { message?: string } }).error;
    if (error && typeof error.message === 'string' && error.message.trim().length > 0) {
      return error.message;
    }
  }

  return fallbackMessage;
}

const REQUIRED_FIELDS: FieldKey[] = [
  'name',
  'slug',
  'weight',
  'priority',
  'cost_per_token',
  'api_endpoint',
  'timeout_ms',
  'capabilities.tts',
  'capabilities.supportedFormats',
  'capabilities.maxCharacters',
  'capabilities.estimatedLatencyMs',
  'config.cost.maxPerRequest',
  'config.cost.dailyCap',
  'config.cost.alertThreshold',
  'config.failover.maxConsecutiveFailures',
  'config.failover.cooldownSeconds',
  'config.circuitBreaker.failureThreshold',
  'config.circuitBreaker.cooldownPeriodMs',
  'config.circuitBreaker.halfOpenMaxAttempts',
  'config.circuitBreaker.monitorWindow',
];

export default function AdminCreateProviderPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [values, setValues] = useState<ProviderCreateValues>(INITIAL_VALUES);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const errors = useMemo(() => validateProvider(values), [values]);
  const hasErrors = useMemo(() => Object.keys(errors).length > 0, [errors]);

  const fieldError = useCallback(
    (field: FieldKey) => {
      if (!touched[field]) return undefined;
      return errors[field];
    },
    [errors, touched],
  );

  const markTouched = useCallback((field: FieldKey) => {
    setTouched((current) => ({ ...current, [field]: true }));
  }, []);

  const markAllTouched = useCallback(() => {
    const nextTouched: Partial<Record<FieldKey, boolean>> = {};
    for (const field of REQUIRED_FIELDS) {
      nextTouched[field] = true;
    }
    setTouched(nextTouched);
  }, []);

  const submitCreateProvider = useCallback(async () => {
    markAllTouched();
    if (hasErrors) {
      setFormError('Please resolve the validation errors before creating the provider.');
      return;
    }

    setIsCreating(true);
    try {
      const payload = {
        name: values.name.trim(),
        slug: values.slug.trim(),
        enabled: values.enabled,
        weight: values.weight,
        priority: values.priority,
        quality_tier: values.quality_tier,
        cost_per_token: values.cost_per_token,
        api_endpoint:
          values.api_endpoint.trim().length > 0 ? normalizeApiEndpoint(values.api_endpoint) : null,
        timeout_ms: values.timeout_ms,
        capabilities: {
          tts: values.capabilities.tts,
          voiceCloning: values.capabilities.voiceCloning,
          styleSynthesis: values.capabilities.styleSynthesis,
          supportedFormats: collectSupportedFormats(values),
          maxCharacters: values.capabilities.maxCharacters,
          estimatedLatencyMs: values.capabilities.estimatedLatencyMs,
        },
        config: {
          cost: {
            maxPerRequest: values.config.cost.maxPerRequest,
            dailyCap: values.config.cost.dailyCap,
            alertThreshold: values.config.cost.alertThreshold,
          },
          failover: {
            maxConsecutiveFailures: values.config.failover.maxConsecutiveFailures,
            cooldownSeconds: values.config.failover.cooldownSeconds,
            autoRecovery: values.config.failover.autoRecovery,
          },
          circuitBreaker: {
            failureThreshold: values.config.circuitBreaker.failureThreshold,
            cooldownPeriodMs: values.config.circuitBreaker.cooldownPeriodMs,
            halfOpenMaxAttempts: values.config.circuitBreaker.halfOpenMaxAttempts,
            monitorWindow: values.config.circuitBreaker.monitorWindow,
          },
        },
      };

      const response = await fetch('/api/admin/providers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const body = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(readErrorMessage(body, 'Failed to create provider.'));
      }

      const provider = body?.data?.provider as { id: string; name: string } | undefined;
      if (!provider?.id) {
        throw new Error('Provider was created but response payload is incomplete.');
      }

      setFormError(null);
      toast({
        title: 'Provider created',
        description: `${provider.name} is ready for connection testing.`,
        variant: 'success',
      });

      router.push(`/admin/providers/${provider.id}`);
    } catch (createError) {
      const message =
        createError instanceof Error ? createError.message : 'Failed to create provider.';
      setFormError(message);
      toast({
        title: 'Provider creation failed',
        description: message,
        variant: 'error',
      });
    } finally {
      setIsCreating(false);
    }
  }, [hasErrors, markAllTouched, router, toast, values]);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 mb-1">Create Provider</h1>
          <p className="text-body-sm text-foreground-muted">
            Add a new provider with core routing settings and advanced runtime controls.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/admin/providers"
            className="text-body-sm text-foreground-muted hover:text-foreground inline-flex items-center gap-1.5 font-medium"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Providers
          </Link>

          <Button
            variant="primary"
            size="sm"
            disabled={isCreating}
            onClick={() => void submitCreateProvider()}
          >
            {isCreating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Create Provider
          </Button>
        </div>
      </div>

      <Card className="mb-4 p-4">
        <div className="text-caption text-foreground-muted inline-flex items-center gap-1.5">
          <Server className="h-3.5 w-3.5" />
          Live validation is active. Required errors appear as you edit and blur fields.
        </div>
      </Card>

      {formError ? (
        <Card className="mb-4 border-red-500/30 bg-red-500/5 p-4">
          <p className="text-body-sm text-red-700">{formError}</p>
        </Card>
      ) : null}

      <Card className="space-y-6 p-5">
        <section className="space-y-4">
          <h2 className="text-h3">Core Settings</h2>

          <div className="grid gap-4 md:grid-cols-2">
            <Input
              label="Provider Name"
              value={values.name}
              onChange={(event) => {
                setValues((current) => ({ ...current, name: event.target.value }));
                setFormError(null);
              }}
              onBlur={() => markTouched('name')}
              error={fieldError('name')}
              maxLength={100}
              disabled={isCreating}
            />

            <Input
              label="Provider Slug"
              value={values.slug}
              onChange={(event) => {
                setValues((current) => ({ ...current, slug: sanitizeSlug(event.target.value) }));
                setFormError(null);
              }}
              onBlur={() => markTouched('slug')}
              error={fieldError('slug')}
              helperText="Lowercase letters, numbers, and hyphens only."
              maxLength={50}
              disabled={isCreating}
            />

            <label className="space-y-1.5">
              <span className="text-body-sm text-foreground font-semibold">Quality Tier</span>
              <select
                value={values.quality_tier}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    quality_tier: event.target.value === 'high' ? 'high' : 'standard',
                  }))
                }
                className="border-border bg-surface-card h-10 w-full rounded-md border px-3 text-sm"
                disabled={isCreating}
              >
                <option value="standard">Standard</option>
                <option value="high">High</option>
              </select>
            </label>

            <Input
              label="API Endpoint"
              value={values.api_endpoint}
              onChange={(event) => {
                setValues((current) => ({ ...current, api_endpoint: event.target.value }));
                setFormError(null);
              }}
              onBlur={() => {
                setValues((current) => ({
                  ...current,
                  api_endpoint: normalizeApiEndpoint(current.api_endpoint),
                }));
                markTouched('api_endpoint');
              }}
              error={fieldError('api_endpoint')}
              helperText="Optional. Must be HTTPS when provided."
              disabled={isCreating}
            />

            <Input
              label="Weight"
              type="number"
              value={values.weight}
              onChange={(event) => {
                setValues((current) => ({
                  ...current,
                  weight: parseIntegerInput(event.target.value, current.weight),
                }));
                setFormError(null);
              }}
              onBlur={() => markTouched('weight')}
              error={fieldError('weight')}
              disabled={isCreating}
            />

            <Input
              label="Priority"
              type="number"
              value={values.priority}
              onChange={(event) => {
                setValues((current) => ({
                  ...current,
                  priority: parseIntegerInput(event.target.value, current.priority),
                }));
                setFormError(null);
              }}
              onBlur={() => markTouched('priority')}
              error={fieldError('priority')}
              disabled={isCreating}
            />

            <Input
              label="Timeout (ms)"
              type="number"
              value={values.timeout_ms}
              onChange={(event) => {
                setValues((current) => ({
                  ...current,
                  timeout_ms: parseIntegerInput(event.target.value, current.timeout_ms),
                }));
                setFormError(null);
              }}
              onBlur={() => markTouched('timeout_ms')}
              error={fieldError('timeout_ms')}
              disabled={isCreating}
            />

            <Input
              label="Cost Per Token"
              type="number"
              step="0.01"
              value={values.cost_per_token}
              onChange={(event) => {
                setValues((current) => ({
                  ...current,
                  cost_per_token: parseNumberInput(event.target.value, current.cost_per_token),
                }));
                setFormError(null);
              }}
              onBlur={() => markTouched('cost_per_token')}
              error={fieldError('cost_per_token')}
              disabled={isCreating}
            />
          </div>

          <label className="text-body-sm text-foreground inline-flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              checked={values.enabled}
              onChange={(event) => {
                setValues((current) => ({ ...current, enabled: event.target.checked }));
                setFormError(null);
              }}
              className="h-4 w-4 rounded border"
              disabled={isCreating}
            />
            Enabled for routing
          </label>
        </section>

        <details className="border-border rounded-md border" open>
          <summary className="text-body-sm cursor-pointer px-4 py-3 font-semibold">
            Advanced: Capabilities
          </summary>

          <div className="space-y-4 border-t px-4 py-4">
            <div className="grid gap-3 md:grid-cols-2">
              <label className="text-body-sm text-foreground inline-flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={values.capabilities.tts}
                  onChange={(event) => {
                    setValues((current) => ({
                      ...current,
                      capabilities: { ...current.capabilities, tts: event.target.checked },
                    }));
                  }}
                  onBlur={() => markTouched('capabilities.tts')}
                  className="h-4 w-4 rounded border"
                  disabled={isCreating}
                />
                Supports TTS
              </label>

              <label className="text-body-sm text-foreground inline-flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={values.capabilities.voiceCloning}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      capabilities: {
                        ...current.capabilities,
                        voiceCloning: event.target.checked,
                      },
                    }))
                  }
                  className="h-4 w-4 rounded border"
                  disabled={isCreating}
                />
                Supports Voice Cloning
              </label>

              <label className="text-body-sm text-foreground inline-flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={values.capabilities.styleSynthesis}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      capabilities: {
                        ...current.capabilities,
                        styleSynthesis: event.target.checked,
                      },
                    }))
                  }
                  className="h-4 w-4 rounded border"
                  disabled={isCreating}
                />
                Supports Style Synthesis
              </label>
            </div>

            {fieldError('capabilities.tts') ? (
              <p className="text-caption text-error">{fieldError('capabilities.tts')}</p>
            ) : null}

            <div className="space-y-2">
              <p className="text-body-sm font-semibold">Supported Formats</p>
              <div className="flex items-center gap-4">
                <label className="text-body-sm inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={values.capabilities.supportedFormats.mp3}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        capabilities: {
                          ...current.capabilities,
                          supportedFormats: {
                            ...current.capabilities.supportedFormats,
                            mp3: event.target.checked,
                          },
                        },
                      }))
                    }
                    onBlur={() => markTouched('capabilities.supportedFormats')}
                    className="h-4 w-4 rounded border"
                    disabled={isCreating}
                  />
                  MP3
                </label>

                <label className="text-body-sm inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={values.capabilities.supportedFormats.wav}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        capabilities: {
                          ...current.capabilities,
                          supportedFormats: {
                            ...current.capabilities.supportedFormats,
                            wav: event.target.checked,
                          },
                        },
                      }))
                    }
                    onBlur={() => markTouched('capabilities.supportedFormats')}
                    className="h-4 w-4 rounded border"
                    disabled={isCreating}
                  />
                  WAV
                </label>
              </div>

              {fieldError('capabilities.supportedFormats') ? (
                <p className="text-caption text-error">
                  {fieldError('capabilities.supportedFormats')}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Input
                label="Max Characters"
                type="number"
                value={values.capabilities.maxCharacters}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    capabilities: {
                      ...current.capabilities,
                      maxCharacters: parseIntegerInput(
                        event.target.value,
                        current.capabilities.maxCharacters,
                      ),
                    },
                  }))
                }
                onBlur={() => markTouched('capabilities.maxCharacters')}
                error={fieldError('capabilities.maxCharacters')}
                disabled={isCreating}
              />

              <Input
                label="Estimated Latency (ms)"
                type="number"
                value={values.capabilities.estimatedLatencyMs}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    capabilities: {
                      ...current.capabilities,
                      estimatedLatencyMs: parseIntegerInput(
                        event.target.value,
                        current.capabilities.estimatedLatencyMs,
                      ),
                    },
                  }))
                }
                onBlur={() => markTouched('capabilities.estimatedLatencyMs')}
                error={fieldError('capabilities.estimatedLatencyMs')}
                disabled={isCreating}
              />
            </div>
          </div>
        </details>

        <details className="border-border rounded-md border" open>
          <summary className="text-body-sm cursor-pointer px-4 py-3 font-semibold">
            Advanced: Runtime Configuration
          </summary>

          <div className="space-y-5 border-t px-4 py-4">
            <div>
              <p className="text-body-sm mb-3 font-semibold">Cost Controls</p>
              <div className="grid gap-4 md:grid-cols-3">
                <Input
                  label="Max Cost / Request"
                  type="number"
                  step="0.01"
                  value={values.config.cost.maxPerRequest}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      config: {
                        ...current.config,
                        cost: {
                          ...current.config.cost,
                          maxPerRequest: parseNumberInput(
                            event.target.value,
                            current.config.cost.maxPerRequest,
                          ),
                        },
                      },
                    }))
                  }
                  onBlur={() => markTouched('config.cost.maxPerRequest')}
                  error={fieldError('config.cost.maxPerRequest')}
                  disabled={isCreating}
                />

                <Input
                  label="Daily Cap"
                  type="number"
                  step="0.01"
                  value={values.config.cost.dailyCap}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      config: {
                        ...current.config,
                        cost: {
                          ...current.config.cost,
                          dailyCap: parseNumberInput(
                            event.target.value,
                            current.config.cost.dailyCap,
                          ),
                        },
                      },
                    }))
                  }
                  onBlur={() => markTouched('config.cost.dailyCap')}
                  error={fieldError('config.cost.dailyCap')}
                  disabled={isCreating}
                />

                <Input
                  label="Alert Threshold"
                  type="number"
                  step="0.01"
                  value={values.config.cost.alertThreshold}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      config: {
                        ...current.config,
                        cost: {
                          ...current.config.cost,
                          alertThreshold: parseNumberInput(
                            event.target.value,
                            current.config.cost.alertThreshold,
                          ),
                        },
                      },
                    }))
                  }
                  onBlur={() => markTouched('config.cost.alertThreshold')}
                  error={fieldError('config.cost.alertThreshold')}
                  disabled={isCreating}
                />
              </div>
            </div>

            <div>
              <p className="text-body-sm mb-3 font-semibold">Failover Controls</p>
              <div className="grid gap-4 md:grid-cols-2">
                <Input
                  label="Max Consecutive Failures"
                  type="number"
                  value={values.config.failover.maxConsecutiveFailures}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      config: {
                        ...current.config,
                        failover: {
                          ...current.config.failover,
                          maxConsecutiveFailures: parseIntegerInput(
                            event.target.value,
                            current.config.failover.maxConsecutiveFailures,
                          ),
                        },
                      },
                    }))
                  }
                  onBlur={() => markTouched('config.failover.maxConsecutiveFailures')}
                  error={fieldError('config.failover.maxConsecutiveFailures')}
                  disabled={isCreating}
                />

                <Input
                  label="Cooldown Seconds"
                  type="number"
                  value={values.config.failover.cooldownSeconds}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      config: {
                        ...current.config,
                        failover: {
                          ...current.config.failover,
                          cooldownSeconds: parseIntegerInput(
                            event.target.value,
                            current.config.failover.cooldownSeconds,
                          ),
                        },
                      },
                    }))
                  }
                  onBlur={() => markTouched('config.failover.cooldownSeconds')}
                  error={fieldError('config.failover.cooldownSeconds')}
                  disabled={isCreating}
                />
              </div>

              <label className="text-body-sm mt-3 inline-flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={values.config.failover.autoRecovery}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      config: {
                        ...current.config,
                        failover: {
                          ...current.config.failover,
                          autoRecovery: event.target.checked,
                        },
                      },
                    }))
                  }
                  className="h-4 w-4 rounded border"
                  disabled={isCreating}
                />
                Auto recovery enabled
              </label>
            </div>

            <div>
              <p className="text-body-sm mb-3 font-semibold">Circuit Breaker</p>
              <div className="grid gap-4 md:grid-cols-2">
                <Input
                  label="Failure Threshold"
                  type="number"
                  value={values.config.circuitBreaker.failureThreshold}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      config: {
                        ...current.config,
                        circuitBreaker: {
                          ...current.config.circuitBreaker,
                          failureThreshold: parseIntegerInput(
                            event.target.value,
                            current.config.circuitBreaker.failureThreshold,
                          ),
                        },
                      },
                    }))
                  }
                  onBlur={() => markTouched('config.circuitBreaker.failureThreshold')}
                  error={fieldError('config.circuitBreaker.failureThreshold')}
                  disabled={isCreating}
                />

                <Input
                  label="Cooldown Period (ms)"
                  type="number"
                  value={values.config.circuitBreaker.cooldownPeriodMs}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      config: {
                        ...current.config,
                        circuitBreaker: {
                          ...current.config.circuitBreaker,
                          cooldownPeriodMs: parseIntegerInput(
                            event.target.value,
                            current.config.circuitBreaker.cooldownPeriodMs,
                          ),
                        },
                      },
                    }))
                  }
                  onBlur={() => markTouched('config.circuitBreaker.cooldownPeriodMs')}
                  error={fieldError('config.circuitBreaker.cooldownPeriodMs')}
                  disabled={isCreating}
                />

                <Input
                  label="Half-open Max Attempts"
                  type="number"
                  value={values.config.circuitBreaker.halfOpenMaxAttempts}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      config: {
                        ...current.config,
                        circuitBreaker: {
                          ...current.config.circuitBreaker,
                          halfOpenMaxAttempts: parseIntegerInput(
                            event.target.value,
                            current.config.circuitBreaker.halfOpenMaxAttempts,
                          ),
                        },
                      },
                    }))
                  }
                  onBlur={() => markTouched('config.circuitBreaker.halfOpenMaxAttempts')}
                  error={fieldError('config.circuitBreaker.halfOpenMaxAttempts')}
                  disabled={isCreating}
                />

                <Input
                  label="Monitor Window (ms)"
                  type="number"
                  value={values.config.circuitBreaker.monitorWindow}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      config: {
                        ...current.config,
                        circuitBreaker: {
                          ...current.config.circuitBreaker,
                          monitorWindow: parseIntegerInput(
                            event.target.value,
                            current.config.circuitBreaker.monitorWindow,
                          ),
                        },
                      },
                    }))
                  }
                  onBlur={() => markTouched('config.circuitBreaker.monitorWindow')}
                  error={fieldError('config.circuitBreaker.monitorWindow')}
                  disabled={isCreating}
                />
              </div>
            </div>
          </div>
        </details>

        <div className="flex items-center justify-end gap-2 border-t pt-4">
          <Button
            variant="ghost"
            onClick={() => router.push('/admin/providers')}
            disabled={isCreating}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void submitCreateProvider()}
            disabled={isCreating}
          >
            {isCreating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Create Provider
          </Button>
        </div>
      </Card>
    </>
  );
}
