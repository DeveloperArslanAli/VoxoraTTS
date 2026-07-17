# Voxora TTS - Project Draft

## 1. Executive Summary

Voxora is a production-oriented AI Text-to-Speech platform with a strict TTS-only roadmap. The product delivers token-based speech generation, subscription billing, provider failover, and admin operations for reliability, analytics, and platform governance.

Current active phase is centered on Admin Operations hardening while keeping TTS generation, token accounting, and operational safety stable under a strict quality gate.

## 2. Product Scope

### In Scope (Active)

- Text-to-Speech generation from text input
- Token-based consumption and subscription plans
- Multi-provider routing with fallback and circuit breaker protection
- Audio history, retrieval, and signed-download flow
- Admin operations (users, providers, plans, analytics, storage, monitoring)

### Out of Active Scope (Archived)

- Voice cloning
- Style synthesis controls
- Video generation pipeline

## 3. Architecture Overview

Voxora is a modular monolith on Next.js App Router:

1. Client/UI layer (App Router pages and components)
2. API layer (`src/app/api/**`)
3. Service/orchestrator layer (`src/lib/services`, `src/lib/orchestrator`, `src/lib/providers`)
4. Data layer (Supabase PostgreSQL + Storage + Realtime)

Auth model:

- Firebase Google OAuth on client
- Session exchange to Supabase-backed auth
- RBAC enforcement at middleware, API guard, and data-access boundaries

## 4. Key Codebase Domains

### App and Routes

- `src/app/(dashboard)` user surfaces
- `src/app/(admin)` admin shell and pages
- `src/app/api` auth, tts, tokens, subscriptions, profile, plans, cron, admin

### Business Logic

- `src/lib/orchestrator` request orchestration and provider selection
- `src/lib/providers` provider contracts, registry, fallback logic, circuit breaker
- `src/lib/services` token deduction/refund, job handling, storage, monitoring helpers

### Security and Access

- `src/proxy.ts` edge auth/routing controls
- `src/lib/auth/api-guard.ts` `requireAuth` / `requireAdmin` checks
- `src/config/routes.ts` route policy definitions

### Data and Schema

- `supabase/migrations/*` schema evolution and functions
- `src/types/database.ts` generated/maintained DB typing
- `supabase/seed.sql` baseline seed data

## 5. Core Runtime Flows

### Auth Flow

1. User signs in with Google OAuth
2. Session/token exchange to Supabase session context
3. Protected routes resolved through proxy and API guards

### TTS Flow

1. User submits generation request
2. Plan and balance validation
3. Token pre-deduction
4. Provider execution with fallback and breaker-aware logic
5. Storage upload and signed access URL
6. Usage logging and refund-on-failure handling

### Admin Flow

1. Guarded access to admin shell and admin APIs
2. User/provider/plan updates with safety constraints
3. Monitoring and analytics views for operational decisions

## 6. API Surface (High-Level)

- Public/system: `/api/health`, selected auth endpoints
- Authenticated user: `/api/tts/*`, `/api/tokens/*`, `/api/subscriptions/*`, `/api/profile`, `/api/plans`
- Admin-only: `/api/admin/*` (overview, users, providers, analytics, monitoring, storage, plans, circuit-breaker)
- Scheduled ops: `/api/cron/*`

## 7. Quality and Release Controls

Primary commands:

- `npm run type-check`
- `npm run lint`
- `npm run build`
- `npm run verify:docs`
- `npm run verify:security`
- `npm run verify:workspace`
- `npm run verify:routes`
- `npm run verify:prod`

Release expectation: `verify:prod` must pass before production push/deploy decisions.

## 8. Current Delivery Status (Draft)

- TTS-only strategic scope is actively enforced
- Admin operation hardening is significantly advanced
- Production readiness gates are integrated and operational
- Documentation set is comprehensive and sprint-structured

## 9. Risks and Follow-Up Focus

- Keep legacy/archived artifacts from re-entering runtime paths
- Maintain deterministic auth behavior on protected routes under rate limiting
- Expand end-to-end coverage for admin workflows and cron idempotency behavior
- Continue tracking realtime publication/table alignment for admin live refresh

## 10. Immediate Next Steps

1. Keep `verify:prod` green on each merge
2. Complete remaining phase-5 admin acceptance/UAT evidence capture
3. Tighten operational observability around cron and provider health anomalies
4. Finalize release sign-off artifacts with command logs and checklist evidence
