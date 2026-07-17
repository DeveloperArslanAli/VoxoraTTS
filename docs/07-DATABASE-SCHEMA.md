# 07 - Database Schema

> Document ID: VOXORA-DB-001  
> Version: 2.0.0  
> Status: Active  
> Owner: Engineering  
> Last Updated: 2026-04-06  
> Scope: TTS-only production data model

---

## 1. Overview

| Property | Value |
|----------|-------|
| Database | Supabase PostgreSQL 15 |
| Budget | 500 MB (free tier target) |
| Schema | public (application tables) + auth (Supabase-managed) |
| Data access pattern | Supabase client SDK + typed server services |
| Migration approach | Supabase SQL migrations under source control |
| Row-Level Security | Enabled on all active application tables |

Active schema is optimized for:

1. Authentication and profile management
2. Subscription and token accounting
3. TTS generation logging and audio delivery
4. Provider configuration and health monitoring

Legacy tables from archived streams may still exist physically but are not part of active product scope.

---

## 2. Active Entity Relationship Summary

```
auth.users (Supabase)
  -> profiles (1:1)
profiles
  -> subscriptions (1:1 active)
profiles
  -> usage_logs (1:N)
profiles
  -> credit_transactions (1:N)
usage_logs
  -> audio_files (1:N or 1:1 depending on output policy)
plans
  -> subscriptions (1:N)
provider_config
  -> provider_health (1:N snapshots)
profiles
  -> storage_retention_policies (1:N updates via updated_by)
```

---

## 3. Active Table Definitions

### 3.1 profiles

Extends auth.users with application-level identity and authorization attributes.

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| id | UUID | No | - | PK, FK to auth.users.id |
| display_name | VARCHAR(100) | Yes | NULL | User-facing name |
| avatar_url | TEXT | Yes | NULL | Avatar URL |
| role | role_enum | No | user | user or admin |
| status | status_enum | No | active | active or disabled |
| created_at | TIMESTAMPTZ | No | NOW() | Creation timestamp |
| updated_at | TIMESTAMPTZ | No | NOW() | Update timestamp |

RLS:

- User can read and update own row
- Admin can read and update all rows

---

### 3.2 plans

Subscription catalog.

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| id | UUID | No | gen_random_uuid() | PK |
| name | VARCHAR(50) | No | - | Display name |
| slug | VARCHAR(30) | No | - | Unique plan key |
| price_pkr | INTEGER | No | - | Monthly price |
| monthly_tokens | INTEGER | No | - | Monthly token allotment |
| provider_quality | VARCHAR(20) | No | standard | standard or high |
| queue_priority | VARCHAR(20) | No | normal | normal or priority |
| features | JSONB | No | '{}' | Extensible feature flags |
| is_active | BOOLEAN | No | TRUE | Plan availability |
| created_at | TIMESTAMPTZ | No | NOW() | Creation timestamp |
| updated_at | TIMESTAMPTZ | No | NOW() | Update timestamp |

RLS:

- Authenticated users can read plans
- Admin can update plans

---

### 3.3 subscriptions

Current subscription state per user.

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| id | UUID | No | gen_random_uuid() | PK |
| user_id | UUID | No | - | FK to profiles.id (unique) |
| plan_id | UUID | No | - | FK to plans.id |
| token_balance | INTEGER | No | - | Remaining tokens |
| tokens_used | INTEGER | No | 0 | Tokens consumed in cycle |
| billing_cycle_day | INTEGER | No | - | 1-28 |
| status | sub_status_enum | No | active | active, paused, cancelled, expired |
| started_at | TIMESTAMPTZ | No | NOW() | Start timestamp |
| expires_at | TIMESTAMPTZ | Yes | NULL | Expiry timestamp |
| created_at | TIMESTAMPTZ | No | NOW() | Creation timestamp |
| updated_at | TIMESTAMPTZ | No | NOW() | Update timestamp |

RLS:

- User can read own subscription
- Admin can read and update all subscriptions

---

### 3.4 credit_transactions

Immutable token ledger.

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| id | UUID | No | gen_random_uuid() | PK |
| user_id | UUID | No | - | FK to profiles.id |
| type | txn_type_enum | No | - | deduction, refund, monthly_reset, manual_adjustment |
| amount | INTEGER | No | - | Positive credit or negative debit |
| balance_after | INTEGER | No | - | Balance after transaction |
| reference_id | UUID | Yes | NULL | Related usage log or operation id |
| description | TEXT | Yes | NULL | Human-readable reason |
| created_at | TIMESTAMPTZ | No | NOW() | Timestamp |

RLS:

- User can read own rows
- Admin can read all rows
- Insert allowed through server-side trusted operations only

---

### 3.5 usage_logs

Generation audit records for active TTS requests.

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| id | UUID | No | gen_random_uuid() | PK |
| user_id | UUID | No | - | FK to profiles.id |
| type | gen_type_enum | No | tts | Active value is tts |
| tokens_consumed | INTEGER | No | - | Tokens used |
| provider_used | VARCHAR(50) | Yes | NULL | Provider slug |
| latency_ms | INTEGER | Yes | NULL | End-to-end latency |
| status | gen_status_enum | No | pending | pending, processing, completed, failed |
| input_chars | INTEGER | No | - | Input character count |
| output_format | VARCHAR(10) | Yes | NULL | mp3 or wav |
| error_message | TEXT | Yes | NULL | Error detail if failed |
| metadata | JSONB | Yes | '{}' | Extended context |
| created_at | TIMESTAMPTZ | No | NOW() | Timestamp |

RLS:

- User can read own rows
- Admin can read all rows
- Insert from trusted server paths only

---

### 3.6 audio_files

Generated audio artifacts and retention metadata.

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| id | UUID | No | gen_random_uuid() | PK |
| user_id | UUID | No | - | FK to profiles.id |
| usage_log_id | UUID | No | - | FK to usage_logs.id |
| storage_path | TEXT | No | - | Object storage path |
| format | VARCHAR(10) | No | - | mp3 or wav |
| duration_sec | REAL | Yes | NULL | Duration in seconds |
| file_size_bytes | INTEGER | Yes | NULL | Object size |
| expires_at | TIMESTAMPTZ | No | - | Retention expiry |
| created_at | TIMESTAMPTZ | No | NOW() | Creation timestamp |

RLS:

- User can read own rows
- Admin can read all rows

---

### 3.7 provider_config

Provider routing and operational configuration.

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| id | UUID | No | gen_random_uuid() | PK |
| name | VARCHAR(100) | No | - | Provider name |
| slug | VARCHAR(50) | No | - | Unique key |
| enabled | BOOLEAN | No | TRUE | Routing flag |
| weight | INTEGER | No | 100 | Weighted routing factor |
| priority | INTEGER | No | 1 | Fallback order |
| quality_tier | VARCHAR(20) | No | standard | standard or high |
| cost_per_token | REAL | No | 0.0 | Internal cost model |
| api_endpoint | TEXT | Yes | NULL | Endpoint reference |
| capabilities | JSONB | No | '{"tts":true}' | Active capabilities |
| timeout_ms | INTEGER | No | 8000 | Provider timeout |
| created_at | TIMESTAMPTZ | No | NOW() | Creation timestamp |
| updated_at | TIMESTAMPTZ | No | NOW() | Update timestamp |

RLS:

- No direct user access
- Admin can read and update

---

### 3.8 provider_health

Provider health snapshots and circuit-breaker telemetry.

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| id | UUID | No | gen_random_uuid() | PK |
| provider_id | UUID | No | - | FK to provider_config.id |
| status | health_status_enum | No | - | healthy, degraded, unhealthy, offline |
| latency_ms | INTEGER | Yes | NULL | Average latency |
| success_rate | REAL | Yes | NULL | Success percentage |
| failure_count | INTEGER | No | 0 | Consecutive failures |
| circuit_state | circuit_enum | No | closed | closed, open, half_open |
| last_checked_at | TIMESTAMPTZ | Yes | NULL | Last health check |
| last_failure_at | TIMESTAMPTZ | Yes | NULL | Last failure timestamp |
| metadata | JSONB | Yes | '{}' | Extended health data |
| created_at | TIMESTAMPTZ | No | NOW() | Snapshot timestamp |

RLS:

- No direct user access
- Admin can read

---

### 3.9 storage_retention_policies

Admin-configurable retention and cleanup rules for storage buckets.

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| bucket | VARCHAR(20) | No | - | PK (`audio`, `voices`, `tmp`) |
| max_age_days | INTEGER | No | - | Maximum retention age in days (0 for while active) |
| max_size_mb | INTEGER | No | - | Soft size cap for cleanup pressure |
| auto_cleanup | BOOLEAN | No | TRUE | Allow scheduled cleanup automation |
| cleanup_schedule | VARCHAR(20) | No | daily | hourly, daily, weekly, manual |
| protect_premium | BOOLEAN | No | FALSE | Double retention threshold for premium users |
| updated_by | UUID | Yes | NULL | FK to profiles.id (admin editor) |
| updated_at | TIMESTAMPTZ | No | NOW() | Last update timestamp |

RLS:

- No direct user access
- Admin can read and update

---

## 4. Active Enum Types

```sql
CREATE TYPE role_enum AS ENUM ('user', 'admin');
CREATE TYPE status_enum AS ENUM ('active', 'disabled');
CREATE TYPE sub_status_enum AS ENUM ('active', 'paused', 'cancelled', 'expired');
CREATE TYPE txn_type_enum AS ENUM ('deduction', 'refund', 'monthly_reset', 'manual_adjustment');
CREATE TYPE gen_type_enum AS ENUM ('tts');
CREATE TYPE gen_status_enum AS ENUM ('pending', 'processing', 'completed', 'failed');
CREATE TYPE health_status_enum AS ENUM ('healthy', 'degraded', 'unhealthy', 'offline');
CREATE TYPE circuit_enum AS ENUM ('closed', 'open', 'half_open');
```

Note: Existing deployed environments may still contain legacy enum values from archived streams; active services must emit only tts.

---

## 5. Core Database Functions

### 5.1 deduct_tokens

Purpose:

- Atomically validate balance
- Deduct tokens
- Log transaction entry

### 5.2 refund_tokens

Purpose:

- Restore tokens after failed generation
- Write compensating ledger entry

### 5.3 reset_monthly_tokens

Purpose:

- Refill user balance from plan monthly_tokens
- Reset cycle usage metrics
- Write monthly reset ledger entries

---

## 6. Storage and Growth Estimates

| Table | Monthly Growth (estimate) | Notes |
|-------|---------------------------|-------|
| profiles | Low | User growth bound |
| subscriptions | Low | One active row per user |
| credit_transactions | Medium to high | Depends on generation volume |
| usage_logs | High | Primary operational history |
| audio_files | High | Retention-controlled |
| provider_health | Medium | Health sample cadence dependent |
| storage_retention_policies | Low | Three policy rows, admin-maintained |

Retention policies are mandatory to stay within free-tier budget targets.

---

## 7. Migration Strategy

| Migration Area | Active Phase | Purpose |
|----------------|-------------|---------|
| Core enums and auth-profile bridge | Phase 1 | Base identity and role model |
| Plans and subscriptions | Phase 2 | Monetization and token model |
| Usage logs and audio files | Phase 2 | Generation tracking and delivery |
| Provider config and health | Phase 2 | Routing reliability |
| Storage retention policy controls | Phase 5 | Admin lifecycle and cleanup governance |

Legacy migrations for archived streams are retained for historical traceability but excluded from active delivery planning.

---

## 8. Document References

| Document | Relevance |
|----------|-----------|
| [02 - System Architecture](./02-SYSTEM-ARCHITECTURE.md) | Runtime architecture supported by this schema |
| [04 - Functional Requirements](./04-FUNCTIONAL-REQUIREMENTS.md) | Features requiring persistence |
| [06 - Role Authority Matrix](./06-ROLE-AUTHORITY-MATRIX.md) | RLS and authorization requirements |
| [08 - API Specification](./08-API-SPECIFICATION.md) | Endpoints operating on this data model |
