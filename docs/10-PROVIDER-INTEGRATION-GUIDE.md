# 10 - Provider Integration Guide

> Document ID: VOXORA-PROV-001  
> Version: 2.0.0  
> Status: Active  
> Owner: Engineering  
> Last Updated: 2026-04-18  
> Scope: TTS-only provider orchestration

---

## 1. Overview

Voxora uses a provider-agnostic architecture for Text-to-Speech generation.

All provider integrations must conform to one stable contract so that:

- providers can be swapped without changing business logic,
- fallback can happen automatically when a provider is degraded,
- cost and latency can be measured consistently across providers.

### 1.1 Design Principles

| Principle | Description |
|-----------|-------------|
| Interface Contract | Every provider implements the same TypeScript interface |
| No Vendor Lock-In | Provider-specific code is isolated in adapters |
| Runtime Control | Providers can be enabled/disabled from admin settings |
| Resilience First | Circuit breaker + fallback protect generation reliability |
| Cost Visibility | Token usage and provider metadata are logged per job |

---

## 2. Provider Interface Contract

```typescript
export interface ITTSProvider {
  /** Stable provider slug (matches provider_config.slug) */
  readonly slug: string;

  /** Human-readable provider name */
  readonly name: string;

  /** Provider capability metadata */
  readonly capabilities: ProviderCapabilities;

  /**
   * Generate speech from text input.
   */
  generateSpeech(request: TTSRequest): Promise<TTSResponse>;

  /**
   * Validate provider reachability and account readiness.
   */
  healthCheck(): Promise<HealthCheckResult>;
}

export interface ProviderCapabilities {
  tts: boolean;
  supportedFormats: ('mp3' | 'wav')[];
  supportedLanguages: string[];
  maxCharacters: number;
  estimatedLatencyMs: number;
}

export interface TTSRequest {
  text: string;
  format: 'mp3' | 'wav';
  language?: string;
  voiceId?: string;
  qualityTier: 'standard' | 'high';
}

export interface TTSResponse {
  audio: Buffer;
  format: 'mp3' | 'wav';
  durationSec: number;
  sampleRate: number;
  providerRequestId?: string;
  metadata: Record<string, unknown>;
}

export interface HealthCheckResult {
  healthy: boolean;
  latencyMs: number;
  message?: string;
}
```

---

## 3. Provider Configuration

Providers are configured through environment secrets and persisted operational settings in `provider_config`.

### 3.1 Environment Variables

Provider bootstrap is environment-driven. Adapters are discovered and registered automatically when their API key env variables are present.

| Variable | Required | Purpose | Default |
|----------|----------|---------|---------|
| `TTS_PRIMARY_API_KEY` | Yes (to enable primary) | OpenAI TTS API key | N/A |
| `TTS_PRIMARY_API_URL` | No | Primary provider base URL | `https://api.openai.com/v1` |
| `TTS_PRIMARY_MODEL_STANDARD` | No | Standard quality model | `tts-1` |
| `TTS_PRIMARY_MODEL_HIGH` | No | High quality model | `tts-1-hd` |
| `TTS_PRIMARY_DEFAULT_VOICE` | No | Default primary voice ID | `alloy` |
| `TTS_BACKUP_API_KEY` | Yes (to enable backup) | ElevenLabs API key | N/A |
| `TTS_BACKUP_API_URL` | No | Backup provider base URL | `https://api.elevenlabs.io/v1` |
| `TTS_BACKUP_MODEL_STANDARD` | No | Standard quality model | `eleven_multilingual_v2` |
| `TTS_BACKUP_MODEL_HIGH` | No | High quality model | `eleven_turbo_v2_5` |
| `TTS_BACKUP_DEFAULT_VOICE` | No | Default backup voice ID | `pNInz6obpgDQGcFmaJgB` |
| `TTS_PROVIDER_ENDPOINT_ALLOWLIST` | No | Comma-separated host allowlist override | Provider defaults |

### 3.2 Database Configuration (`provider_config`)

| slug | name | enabled | weight | priority | quality_tier | capabilities |
|------|------|---------|--------|----------|--------------|-------------|
| `openai-tts` | OpenAI TTS | true | 100 | 1 | high | `{"tts":true}` |
| `elevenlabs-tts` | ElevenLabs TTS | true | 80 | 2 | standard | `{"tts":true}` |

### 3.3 Bootstrap Behavior and Fallback

Bootstrap is executed at runtime through `bootstrapProviders()`.

1. If `TTS_PRIMARY_API_KEY` is set, `openai-tts` is initialized and registered.
2. If `TTS_BACKUP_API_KEY` is set, `elevenlabs-tts` is initialized and registered.
3. Missing key means adapter is skipped (not a runtime error).
4. Provider initialization failures are isolated and logged; other configured providers still register.
5. One startup log is emitted with configured/registered/skipped provider slugs only (no credential values).

This allows provider onboarding by environment update only, with no routing code changes.

---

## 4. Routing and Fallback

### 4.1 Request Flow

1. Validate request payload and user entitlement.
2. Calculate required tokens from input length.
3. Pre-deduct tokens in an atomic transaction.
4. Filter providers by:
   - `enabled = true`
   - compatible format/language
   - `quality_tier` constraints
   - circuit state not `open`
5. Sort providers by `priority ASC`, then weighted selection within same priority.
6. Execute `generateSpeech`.
7. On success:
   - store output metadata,
   - write usage log,
   - return signed URL payload.
8. On failure:
   - record failure in health telemetry,
   - fallback to next candidate,
   - if all fail, refund tokens and return provider-unavailable error.

### 4.2 Weighted Selection

When multiple candidates share the same priority, route traffic proportionally to configured weight.

Example:

- Provider A weight 100
- Provider B weight 80

Selection ratio:

- Provider A: $100 / (100 + 80) = 55.56\%$
- Provider B: $80 / (100 + 80) = 44.44\%$

---

## 5. Circuit Breaker Policy

Each provider has a per-slug circuit state:

- `closed`: normal routing.
- `open`: excluded from routing for cooldown period.
- `half-open`: limited probe traffic to test recovery.

### 5.1 Suggested Thresholds

| Setting | Default |
|---------|---------|
| Consecutive failure threshold | 5 |
| Open-state cooldown | 60 seconds |
| Half-open probe requests | 3 |
| Successes to close circuit | 3 |

---

## 6. Adapter Implementation Checklist

Every new provider adapter must include:

1. Contract implementation for `ITTSProvider`.
2. Provider-specific request mapping and response normalization.
3. Timeout and retry policy (bounded, no infinite retry).
4. Structured error mapping to platform error codes.
5. Health check endpoint validation.
6. Unit tests with provider SDK mocks.
7. Integration test in orchestrator fallback chain.

---

## 7. Error Mapping

| Provider Failure Type | Platform Error Code | User-Safe Message |
|-----------------------|---------------------|-------------------|
| Authentication failure | `PROVIDER_AUTH_FAILED` | Provider credentials invalid or expired |
| Rate limit exceeded | `PROVIDER_RATE_LIMITED` | Provider temporarily busy, retry shortly |
| Timeout | `PROVIDER_TIMEOUT` | Generation took too long |
| Unsupported voice/format | `PROVIDER_REQUEST_INVALID` | Selected options are not supported |
| Unknown upstream error | `PROVIDER_UNKNOWN_ERROR` | Provider unavailable, fallback attempted |

---

## 8. Observability and Operations

### 8.1 Required Metrics

- request count by provider slug
- success rate by provider slug
- p50/p95 latency by provider slug
- fallback invocation rate
- token consumption by plan tier

### 8.2 Alert Conditions

| Alert | Trigger |
|-------|---------|
| Provider degraded | Success rate < 95% for 5 minutes |
| High latency | p95 latency > 8 seconds for 5 minutes |
| Global risk | All enabled providers open circuit |

---

## 9. Security Requirements

- API keys are stored only in server-side environment variables.
- Provider credentials are never exposed to browser clients.
- Request/response logging must redact secrets and PII.
- Provider payloads must be validated before persistence.

For security controls, see [11 - Security Design](./11-SECURITY-DESIGN.md).

---

## 10. Related Documents

- [02 - System Architecture](./02-SYSTEM-ARCHITECTURE.md)
- [07 - Database Schema](./07-DATABASE-SCHEMA.md)
- [08 - API Specification](./08-API-SPECIFICATION.md)
- [11 - Security Design](./11-SECURITY-DESIGN.md)
- [13 - Deployment Guide](./13-DEPLOYMENT-GUIDE.md)
