# 08 - API Specification

> Document ID: VOXORA-API-001  
> Version: 2.0.0  
> Status: Active  
> Owner: Engineering  
> Last Updated: 2026-04-17  
> Scope: TTS-only production API

---

## 1. Overview

| Property | Value |
|----------|-------|
| Style | REST (JSON) |
| Base Path | /api |
| Auth | Supabase session cookies (primary) with server-side user validation |
| Rate Limits | 60 req/min general, 10 generation req/min |
| Versioning | Path versioning reserved for future (for example /api/v1) |

Archived non-TTS APIs are excluded from active contracts.

---

## 2. Authentication

Most routes require an authenticated Supabase session.

Browser flow (primary):

- `httpOnly` Supabase session cookies are issued by `/api/auth/firebase-exchange`.
- Session cookies are refreshed at the edge via `src/proxy.ts`.
- Route handlers verify identity with `supabase.auth.getUser()`.

Programmatic API clients may pass bearer tokens, but cookie-backed auth is the default web app contract.

Public routes:

- POST /api/auth/firebase-exchange
- POST /api/auth/refresh

---

## 3. Standard Response Format

### 3.1 Success

```json
{
  "success": true,
  "data": {},
  "meta": {
    "timestamp": "2026-04-06T10:30:00Z"
  }
}
```

### 3.2 Error

```json
{
  "success": false,
  "error": {
    "code": "INSUFFICIENT_TOKENS",
    "message": "Not enough tokens to complete this request"
  },
  "meta": {
    "timestamp": "2026-04-06T10:30:00Z"
  }
}
```

### 3.3 Pagination

```json
{
  "success": true,
  "data": [],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "total": 142,
    "totalPages": 8
  }
}
```

---

## 4. Error Codes

| HTTP | Code | Description |
|------|------|-------------|
| 400 | BAD_REQUEST | Invalid request body or parameters |
| 400 | INVALID_TEXT | Text input empty, too long, or invalid |
| 400 | INVALID_FORMAT | Unsupported audio format |
| 401 | UNAUTHORIZED | Missing or invalid auth token |
| 403 | FORBIDDEN | Authenticated but unauthorized action |
| 403 | SUBSCRIPTION_REQUIRED | No active subscription |
| 403 | INSUFFICIENT_TOKENS | Token balance too low |
| 404 | NOT_FOUND | Resource does not exist |
| 409 | ALREADY_EXISTS | Duplicate resource |
| 409 | PROTECTED_FILE | File is protected by active job/profile safety rules |
| 422 | VALIDATION_ERROR | Request shape or business validation failed |
| 422 | RANGE_TOO_LARGE | Requested analytics range exceeds allowed maximum |
| 429 | RATE_LIMITED | Too many requests |
| 500 | INTERNAL_ERROR | Unexpected server error |
| 502 | PROVIDER_ERROR | Provider returned an error |
| 503 | ALL_PROVIDERS_DOWN | No healthy provider available |

---

## 5. Endpoint Reference

### 5.1 Authentication

#### POST /api/auth/firebase-exchange

Exchange Firebase ID token for a Supabase session.

Auth: Public  
Rate: 10 req/min

Request:

```json
{
  "idToken": "eyJhbGciOi..."
}
```

Response (200):

```json
{
  "success": true,
  "data": {
    "session": {
      "access_token": "eyJhbGciOi...",
      "refresh_token": "abc123...",
      "expires_in": 3600,
      "token_type": "bearer"
    },
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "display_name": "User Name",
      "role": "user"
    }
  }
}
```

#### POST /api/auth/refresh

Refresh an expired session.

Auth: Refresh token  
Rate: 10 req/min

#### POST /api/auth/logout

Invalidate current session.

Auth: Bearer token  
Rate: 10 req/min

---

### 5.2 Profile

#### GET /api/profile

Get current user profile.

Auth: Bearer token  
Role: User, Admin

#### PATCH /api/profile

Update profile attributes.

Auth: Bearer token  
Role: User, Admin

Request:

```json
{
  "display_name": "New Name",
  "avatar_url": "https://..."
}
```

---

### 5.3 Plans and Subscriptions

#### GET /api/plans

List active subscription plans.

Auth: Bearer token  
Role: User, Admin

#### POST /api/subscriptions

Create or switch subscription.

Auth: Bearer token  
Role: User, Admin

Request:

```json
{
  "plan_slug": "basic"
}
```

#### GET /api/subscriptions/current

Get current subscription details.

Auth: Bearer token  
Role: User, Admin

#### GET /api/subscriptions/usage

Get token usage history.

Auth: Bearer token  
Role: User, Admin

Parameters:

- page
- pageSize
- type (default: tts)

---

### 5.4 Text-to-Speech

#### POST /api/tts/generate

Submit TTS generation request.

Auth: Bearer token  
Role: User, Admin  
Rate: 10 generation req/min

Request:

```json
{
  "text": "Hello, welcome to Voxora.",
  "format": "mp3"
}
```

Response (202):

```json
{
  "success": true,
  "data": {
    "job_id": "uuid",
    "status": "pending",
    "tokens_deducted": 7,
    "estimated_wait_sec": 5,
    "poll_url": "/api/tts/status/uuid"
  }
}
```

Token calculation:

```
tokens = CEIL(character_count / 4)
```

#### GET /api/tts/status/:jobId

Poll job status.

Auth: Bearer token  
Role: User, Admin

Response (completed):

```json
{
  "success": true,
  "data": {
    "job_id": "uuid",
    "status": "completed",
    "audio": {
      "id": "uuid",
      "download_url": "https://...signed-url...",
      "format": "mp3",
      "duration_sec": 3.2,
      "file_size_bytes": 51200,
      "expires_at": "2026-04-06T10:00:00Z"
    },
    "usage": {
      "tokens_consumed": 7,
      "provider_used": "elevenlabs",
      "latency_ms": 2100
    }
  }
}
```

#### GET /api/tts/history

Get generation history.

Auth: Bearer token  
Role: User, Admin

Parameters:

- page
- pageSize

---

### 5.5 Files

#### GET /api/files

List user's generated audio files.

Auth: Bearer token  
Role: User, Admin

Parameters:

- type (audio)
- page
- pageSize

#### GET /api/files/:id/download

Get signed download URL for audio file.

Auth: Bearer token  
Role: User (own files), Admin (any)

Response (200):

```json
{
  "success": true,
  "data": {
    "download_url": "https://...signed-url...",
    "expires_in_sec": 3600
  }
}
```

#### DELETE /api/files/:id

Delete file record before automatic expiry.

Auth: Bearer token  
Role: User (own files), Admin (any)

---

### 5.6 Admin - User Management

#### GET /api/admin

Admin API index and route discovery metadata.

Auth: Bearer token  
Role: Admin only

Response (200):

```json
{
  "success": true,
  "data": {
    "namespace": "admin",
    "version": "v1",
    "routes": {
      "overview": "/api/admin/overview",
      "users": "/api/admin/users",
      "providers": "/api/admin/providers",
      "plans": "/api/admin/plans"
    }
  }
}
```

#### GET /api/admin/users

List users with filters.

Auth: Bearer token  
Role: Admin only

#### PATCH /api/admin/users/:id

Update user role or status.

Auth: Bearer token  
Role: Admin only

#### PATCH /api/admin/users/:id/tokens

Adjust user token balance.

Auth: Bearer token  
Role: Admin only

---

### 5.7 Admin - Provider Management

#### GET /api/admin/providers

List provider configurations with health.

Auth: Bearer token  
Role: Admin only

#### PATCH /api/admin/providers/:id

Update provider config.

Auth: Bearer token  
Role: Admin only

#### GET /api/admin/providers/:id/health-check

Read current provider health status via compatibility alias.

Auth: Bearer token  
Role: Admin only

#### POST /api/admin/providers/:id/health-check

Trigger provider health check.

Auth: Bearer token  
Role: Admin only

#### POST /api/admin/providers/:id/circuit-reset

Reset provider circuit breaker state.

Auth: Bearer token  
Role: Admin only

---

### 5.8 Admin - Subscription Plans

#### GET /api/admin/plans

List all plans (active and inactive) with:

- plan configuration (price, tokens, limits, features)
- active subscriber count per plan
- estimated monthly revenue per plan

Auth: Bearer token  
Role: Admin only

#### GET /api/admin/plans/:id

Fetch a single plan and its current subscriber impact metrics.

Auth: Bearer token  
Role: Admin only

#### PUT /api/admin/plans/:id

Update plan configuration fields:

- `price_pkr`
- `monthly_tokens`
- `max_voice_profiles`
- feature settings in `plans.features` JSONB

Validation and safety rules:

- price must be positive
- token allotment must be in 1000 increments
- Basic plan limits must remain `<=` Premium plan limits
- plan updates are audit logged with admin identity

Auth: Bearer token  
Role: Admin only

---

### 5.9 Admin - Analytics

#### GET /api/admin/analytics/overview

Fetch dashboard summary metrics.

Auth: Bearer token  
Role: Admin only

Response excerpt:

```json
{
  "success": true,
  "data": {
    "users": { "total": 120, "active": 95 },
    "subscriptions": { "basic": 60, "premium": 35 },
    "tokens": { "total_consumed": 850000 },
    "generations": {
      "total": 12500,
      "by_type": { "tts": 12500 },
      "success_rate": 97.2
    },
    "providers": { "active": 3, "offline": 1 },
    "storage": { "used_mb": 320, "budget_mb": 1024 }
  }
}
```

#### GET /api/admin/analytics/usage

Fetch usage analytics aggregate metrics for a period.

Auth: Bearer token  
Role: Admin only

Query parameters:

- `from` (ISO date, optional)
- `to` (ISO date, optional)
- `granularity` (`day` | `hour`, optional, default `day`)
- `tab` (`overview` | `voices` | `styles` | `features`, optional)

Response includes:

- generation summary (total, standard, clone, styled, active jobs)
- generation series by selected bucket (day/hour)
- status distribution from `tts_jobs`
- plan comparison and provider distribution
- pipeline metrics (duration, queue wait, failure rate, queue depth)
- 7×24 heatmap and peak-day hourly pattern
- feature adoption rates and cumulative adoption trend

#### GET /api/admin/analytics/usage/voices

Fetch popularity rankings for voices and style presets.

Auth: Bearer token  
Role: Admin only

Query parameters:

- `from` (ISO date, optional)
- `to` (ISO date, optional)

Response includes:

- top 10 system voices with current-week vs previous-week trend
- top 10 clone voices with current-week vs previous-week trend
- style preset popularity with weekly trend comparison

#### GET /api/admin/analytics/providers

Provider performance metrics.

Auth: Bearer token  
Role: Admin only

#### GET /api/admin/analytics/tokens

Fetch token analytics aggregate metrics for a period.

Auth: Bearer token  
Role: Admin only

Query parameters:

- `from` (ISO date, optional)
- `to` (ISO date, optional)
- `granularity` (`day` | `hour`, optional, default `day`)

Response includes:

- summary stats (consumption, utilization, month-over-month, projected month)
- time series breakdown by generation type and plan
- hourly heatmap cells
- plan utilization summary
- provider cost and margin estimates

#### GET /api/admin/analytics/tokens/users

Fetch per-user token utilization table for the selected period.

Auth: Bearer token  
Role: Admin only

Query parameters:

- `from`, `to` (ISO date, optional)
- `plan` (`all` | `basic` | `premium`)
- `usage` (`all` | `high` | `low`)
- `sort` (`user` | `plan` | `allocated` | `consumed` | `remaining` | `utilization`)
- `order` (`asc` | `desc`)
- `page` (default `1`)
- `limit` (default `25`)
- `search` (optional)

---

### 5.10 Admin - Storage Management

#### GET /api/admin/storage

Fetch storage dashboard aggregate data for all managed buckets.

Auth: Bearer token  
Role: Admin only

Response includes:

- usage summary for `audio`, `voices`, and `tmp` buckets (size, limits, pressure percentage, file counts)
- total storage usage and combined limit
- 30-day daily trend (`audio_size_mb`, `voices_size_mb`, `tmp_size_mb`, `total_size_mb`)
- active retention policy set

#### GET /api/admin/storage/:bucket

Fetch paginated file browser data for a selected storage bucket.

Auth: Bearer token  
Role: Admin only

Path parameters:

- `bucket` (`audio` | `voices` | `tmp`)

Query parameters:

- `page` (default `1`)
- `limit` (default `50`, max `100`)
- `search` (filename/path contains, optional)
- `user` (owner user id, optional)
- `file_type` (extension/format filter, optional)
- `from`, `to` (date range filters, optional)
- `sort` (`name` | `size` | `created` | `user`)
- `order` (`asc` | `desc`)

Response includes:

- file rows with owner metadata, signed preview/download URLs, and derived expiry
- pagination metadata (`has_next`, `has_prev`, `total_pages`, `total_items`)

#### DELETE /api/admin/storage/:bucket

Delete a single file from the selected bucket.

Auth: Bearer token  
Role: Admin only

Path parameters:

- `bucket` (`audio` | `voices` | `tmp`)

Request body:

```json
{
  "path": "user-id/job-id/output.mp3"
}
```

Safety rules:

- blocks deletion when file belongs to user with active `tts_jobs`
- blocks deletion for active `voice_profiles.sample_storage_path`

#### GET /api/admin/storage/:bucket/cleanup

Preview cleanup eligibility for a bucket without deleting files.

Auth: Bearer token  
Role: Admin only

Path parameters:

- `bucket` (`audio` | `voices` | `tmp`)

Query parameters:

- `emergency` (`true` | `false`, optional)

Response includes:

- eligible/protected counts and sizes
- candidate list with reason codes (`retention_age`, `size_limit`, `orphan_voice_file`, `emergency`)

#### POST /api/admin/storage/:bucket/cleanup

Execute cleanup for the selected bucket.

Auth: Bearer token  
Role: Admin only

Path parameters:

- `bucket` (`audio` | `voices` | `tmp`)

Request body:

```json
{
  "emergency": false
}
```

Notes:

- `emergency=true` is only valid for `tmp` bucket
- cleanup executes in batched deletes (50 paths per storage request)

#### GET /api/admin/storage/retention

Fetch current retention policies for all storage buckets.

Auth: Bearer token  
Role: Admin only

#### PUT /api/admin/storage/retention

Update retention policies for all storage buckets.

Auth: Bearer token  
Role: Admin only

Request body:

```json
{
  "policies": [
    {
      "bucket": "audio",
      "max_age_days": 30,
      "max_size_mb": 400,
      "auto_cleanup": true,
      "cleanup_schedule": "daily",
      "protect_premium": true
    },
    {
      "bucket": "voices",
      "max_age_days": 0,
      "max_size_mb": 150,
      "auto_cleanup": false,
      "cleanup_schedule": "manual",
      "protect_premium": false
    },
    {
      "bucket": "tmp",
      "max_age_days": 1,
      "max_size_mb": 100,
      "auto_cleanup": true,
      "cleanup_schedule": "hourly",
      "protect_premium": false
    }
  ]
}
```

Validation rules:

- exactly 3 policies required
- policy set must include unique buckets `audio`, `voices`, and `tmp`
- age and size constraints enforced server-side

---

### 5.11 Admin - Operational Monitoring

#### GET /api/admin/monitoring/health

Fetch current system-wide monitoring health snapshot.

Auth: Bearer token  
Role: Admin only

Response includes:

- overall status (`healthy` | `degraded` | `down`)
- component cards for database, auth, storage, provider primary/backup, and Vercel functions
- per-component latency, uptime (24h), status, and last checked timestamp

#### POST /api/admin/monitoring/health

Trigger immediate health checks for all monitored components.

Auth: Bearer token  
Role: Admin only

Response format matches `GET /api/admin/monitoring/health`.

#### GET /api/admin/monitoring/metrics

Fetch latency and error metrics for monitoring charts and KPI cards.

Auth: Bearer token  
Role: Admin only

Query parameters:

- `period` (`1h` | `24h` | `7d`, default `24h`)

Response includes:

- latency cards (`avg_api_response_ms_1h`, `tts_p50_ms`, `tts_p95_ms`, `db_p95_ms`)
- error-rate cards (`tts_failure_rate_1h/24h`, `api_5xx_rate_1h/24h`, `auth_failure_rate_24h`)
- latency timeline (5-minute buckets)
- stacked error timeline (TTS/Auth/Storage/Other)
- recent error table (latest 50)

#### GET /api/admin/monitoring/alerts

Fetch active and historical monitoring alerts.

Auth: Bearer token  
Role: Admin only

Response includes:

- active alerts (`active`, `acknowledged`)
- historical resolved alerts

#### POST /api/admin/monitoring/alerts

Apply an alert lifecycle action.

Auth: Bearer token  
Role: Admin only

Request body:

```json
{
  "alert_id": "uuid",
  "action": "acknowledge",
  "note": "optional note"
}
```

Actions:

- `acknowledge`
- `resolve`

#### GET /api/admin/monitoring/alerts/config

Fetch alert threshold rules.

Auth: Bearer token  
Role: Admin only

#### PUT /api/admin/monitoring/alerts/config

Update alert threshold rules.

Auth: Bearer token  
Role: Admin only

Request body:

```json
{
  "rules": [
    {
      "id": "uuid",
      "component": "tts_provider",
      "metric": "latency",
      "operator": ">",
      "threshold": 5000,
      "unit": "ms",
      "severity": "warning",
      "enabled": true
    }
  ]
}
```

---

### 5.12 Cron/Internal

These routes are protected by x-cron-secret header and used by scheduler.

#### POST /api/cron/keep-alive

Keep infrastructure warm.

#### POST /api/cron/cleanup

Run retention cleanup (expired files and old logs).

---

## 6. Realtime Subscriptions

Client apps may subscribe to status updates using Supabase Realtime.

| Channel | Table | Filter | Events |
|---------|-------|--------|--------|
| tts-jobs:{userId} | usage_logs | user_id=eq.{userId} | UPDATE |

```typescript
const channel = supabase
  .channel(`tts-jobs:${userId}`)
  .on('postgres_changes', {
    event: 'UPDATE',
    schema: 'public',
    table: 'usage_logs',
    filter: `user_id=eq.${userId}`
  }, (payload) => {
    if (payload.new.status === 'completed') {
      // Fetch audio file details
    }
  })
  .subscribe();
```

---

## 7. Document References

| Document | Relevance |
|----------|-----------|
| [04 - Functional Requirements](./04-FUNCTIONAL-REQUIREMENTS.md) | Product features this API implements |
| [06 - Role Authority Matrix](./06-ROLE-AUTHORITY-MATRIX.md) | Authorization rules per endpoint |
| [07 - Database Schema](./07-DATABASE-SCHEMA.md) | Data layer these APIs operate on |
| [10 - Provider Integration Guide](./10-PROVIDER-INTEGRATION-GUIDE.md) | Provider-specific integration details |
