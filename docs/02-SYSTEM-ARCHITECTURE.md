# 02 - System Architecture

> Document ID: VOXORA-SA-001  
> Version: 2.0.0  
> Status: Active  
> Owner: Engineering Team  
> Last Updated: 2026-04-06  
> Scope: TTS-only production architecture

---

## 1. Architecture Overview

Voxora uses a serverless-first modular monolith built on Next.js App Router.

All active runtime architecture is focused on:

1. Text-to-Speech request handling
2. Subscription and token governance
3. Provider orchestration and fallback
4. Audio delivery and lifecycle management
5. Admin operations and observability

Archived non-TTS streams are excluded from active runtime design.

### 1.1 Architecture Style Decision

| Option | Pros | Cons | Decision |
|--------|------|------|----------|
| Microservices | Independent scaling, team isolation | More infrastructure and operational overhead | Rejected |
| Modular monolith | Single deployment, strong boundaries, lower cost | Requires module discipline | Selected |
| Function-per-feature only | High elasticity | Fragmented orchestration and shared-state complexity | Partial |

---

## 2. High-Level Architecture

```
+--------------------------------------------------------+
|                       CLIENT LAYER                     |
|  Web App (desktop/mobile) + Admin UI                  |
+------------------------------+-------------------------+
                               |
+------------------------------v-------------------------+
|                  EDGE AND ROUTING LAYER               |
|  Next.js middleware: auth, RBAC, baseline rate limit  |
+------------------------------+-------------------------+
                               |
+------------------------------v-------------------------+
|                  APPLICATION LAYER (Next.js)          |
|  - Server Components (dashboard, generate, admin)     |
|  - API routes (/api/auth, /api/tts, /api/admin, etc.) |
|  - Server actions (mutations and orchestration calls)  |
+------------------------------+-------------------------+
                               |
+------------------------------v-------------------------+
|                       SERVICE LAYER                    |
|  - Token service (deduct/refund/reset)                |
|  - TTS orchestrator                                   |
|  - Provider router (health, fallback, cost-aware)     |
|  - Storage service (signed URLs, retention cleanup)   |
+------------------------------+-------------------------+
                               |
+------------------------------v-------------------------+
|                        DATA LAYER                      |
|  Supabase PostgreSQL + Supabase Storage + Realtime    |
|  Firebase OAuth for sign-in token exchange            |
+--------------------------------------------------------+
```

---

## 3. Component Specifications

### 3.1 API Gateway and Middleware

| Responsibility | Implementation |
|----------------|---------------|
| Authentication check | Validate Supabase session/JWT |
| Role enforcement | Route and endpoint-level checks for user/admin |
| Rate limiting | Baseline per-user/per-IP request guardrails |
| Validation | Zod-based schema validation at route boundaries |

### 3.2 Authentication Service

| Property | Value |
|----------|-------|
| Identity provider | Google OAuth via Firebase |
| Session authority | Supabase auth session |
| Token storage | HttpOnly secure cookies |
| Access token lifetime | 1 hour |
| Refresh policy | Rolling refresh with secure token rotation |
| Role source | profiles.role in PostgreSQL |

### 3.3 Subscription and Token Service

| Responsibility | Detail |
|----------------|--------|
| Token calculation | tokens = ceil(character_count / 4) |
| Pre-deduction | Deduct before provider call |
| Refund handling | Automatic refund on generation failure |
| Atomicity | DB transactions and locked writes |
| Plan routing | Premium can prefer high-quality provider tiers |
| Monthly reset | Scheduled reset based on billing cycle |

Token flow:

```
Request -> Calculate token cost -> Validate balance -> Deduct -> Generate
                                                   |
                                               Failure?
                                                   |
                                                 Yes -> Refund
```

### 3.4 TTS Orchestrator

The orchestrator is provider-agnostic and operates in a single active mode: standard TTS.

| Responsibility | Detail |
|----------------|--------|
| Plan validation | Verify active subscription and allowed usage |
| Request normalization | Validate and normalize text, format, and metadata |
| Provider selection | Choose provider by quality tier, health, latency, and cost |
| Fallback execution | Retry with fallback provider when primary fails |
| Output normalization | Return consistent job and audio metadata |
| Usage logging | Persist success/failure, latency, and token usage |

Decision flow:

```
Incoming request
  -> Validate plan and limits
  -> Select best healthy provider
  -> Execute generation
     -> Success: persist usage + return signed URL
     -> Failure: fallback provider
         -> Success: persist usage + return signed URL
         -> Failure: refund + error
```

### 3.5 Provider Router

| Sub-component | Responsibility |
|--------------|----------------|
| Health monitor | Tracks provider availability and latency |
| Circuit breaker | Stops sending traffic to unstable providers |
| Weighted selector | Balances quality, reliability, and cost |
| Fallback resolver | Chooses secondary provider on failure |

Circuit breaker states:

- Closed: normal traffic
- Open: traffic blocked to provider
- Half-open: limited probe traffic for recovery

### 3.6 Provider Plugin Interface

All active providers implement a common contract:

```typescript
interface TTSProvider {
  generateSpeech(input: GenerateSpeechInput): Promise<AudioOutput>
  healthCheck(): Promise<HealthStatus>
  getCapabilities(): ProviderCapabilities
  getCostPerToken(): number
}
```

### 3.7 Storage Architecture

| Storage Type | Content | Location | Retention |
|-------------|---------|----------|-----------|
| Audio files | Generated speech outputs | Supabase Storage /audio/ | 30 days |
| Temporary files | Processing intermediates | Supabase Storage /tmp/ | 24 hours |
| Usage metadata | Generation records | PostgreSQL usage_logs | 90 days (policy controlled) |

Access pattern:

- No public buckets
- Signed URLs only
- Time-limited download links
- Automated cleanup via scheduled jobs

---

## 4. Data Flow Architecture

### 4.1 End-to-End TTS Generation Flow

```
User submits text
  -> API route receives request
  -> Middleware validates auth/RBAC/rate limits
  -> Token service calculates and deducts
  -> Orchestrator selects provider
  -> Provider generates audio
     -> Success: store audio, create signed URL, log usage
     -> Failure: fallback provider, else refund and return error
```

### 4.2 Job Status and Client Updates

Status options:

- pending
- processing
- completed
- failed

Client update patterns:

1. Polling via GET status endpoint
2. Realtime subscription on usage_logs updates

---

## 5. Infrastructure Architecture

### 5.1 Deployment Topology

| Layer | Platform |
|-------|----------|
| App runtime | Vercel |
| Database | Supabase PostgreSQL |
| Object storage | Supabase Storage |
| Realtime | Supabase Realtime |
| Identity provider | Firebase OAuth |

### 5.2 Runtime Constraints

| Constraint | Value |
|------------|-------|
| Serverless timeout target | Under platform limit (use async/job model for long work) |
| Cost guardrail | Free-tier first architecture with explicit monitoring |
| Reliability objective | >98 percent successful generations |
| Security baseline | JWT auth, RBAC, RLS, signed URL access |

### 5.3 Scheduled Jobs

| Job | Frequency | Purpose |
|-----|-----------|---------|
| Keep-alive | Daily | Prevent cold inactivity impact |
| Cleanup | Daily | Delete expired audio files and old log rows |
| Billing reset | Daily scheduler check | Apply monthly token reset where due |

---

## 6. Observability and Operations

### 6.1 Monitoring Signals

| Signal | Source | Usage |
|--------|--------|-------|
| Success rate | usage_logs | Reliability tracking |
| Provider latency | provider_health | Routing decisions |
| Error distribution | API logs + usage_logs | Incident triage |
| Token anomalies | credit_transactions | Abuse and billing checks |

### 6.2 Operational Playbooks

| Scenario | Response |
|----------|----------|
| Primary provider degradation | Open circuit and shift to fallback |
| Elevated failure rate | Reduce traffic, run health checks, notify admin |
| Token mismatch reports | Reconcile via transaction ledger |
| Storage pressure | Trigger cleanup and retention enforcement |

---

## 7. Security Architecture Summary

| Control | Location |
|---------|----------|
| Auth verification | Middleware and API routes |
| Authorization | Role checks plus RLS |
| Data isolation | Supabase RLS policies |
| Sensitive data protection | Server-side secrets, no client secret exposure |
| File access | Signed URLs with short expiry |

---

## 8. Document References

| Document | Relevance |
|----------|-----------|
| [03 - SDLC Plan](./03-SDLC-PLAN.md) | Delivery sequencing and phase execution |
| [04 - Functional Requirements](./04-FUNCTIONAL-REQUIREMENTS.md) | Feature requirements implemented by this architecture |
| [06 - Role Authority Matrix](./06-ROLE-AUTHORITY-MATRIX.md) | RBAC model used by middleware and APIs |
| [07 - Database Schema](./07-DATABASE-SCHEMA.md) | Persistence model used by runtime services |
| [08 - API Specification](./08-API-SPECIFICATION.md) | HTTP contracts exposed by architecture |
| [11 - Security Design](./11-SECURITY-DESIGN.md) | Security controls and threat mitigation details |
