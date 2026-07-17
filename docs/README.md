# Voxora TTS Platform - Documentation Suite

> Version: 2.0.0  
> Status: Active  
> Last Updated: 2026-04-19  
> Scope: TTS-only production roadmap

---

## Scope Notice

This documentation set now follows a TTS-only product strategy.

Archived from active roadmap:

- Non-TTS feature streams retained only for historical traceability

Historical artifacts for those streams remain in the repository for traceability.

Phase 4 video-generation sprint artifacts have been removed from active sprint planning.

Execution gate:

- Active runtime code must not reintroduce archived non-TTS routes, hooks, or services.

---

## Documentation Index

| # | Document | Description | Status |
|---|----------|-------------|--------|
| 01 | [Master Vision](./01-MASTER-VISION.md) | Product vision, business model, goals, success metrics | Active |
| 02 | [System Architecture](./02-SYSTEM-ARCHITECTURE.md) | High-level architecture, component design, infrastructure | Active |
| 03 | [SDLC Plan](./03-SDLC-PLAN.md) | TTS-only roadmap, active phases, archived streams | Active |
| 04 | [Functional Requirements](./04-FUNCTIONAL-REQUIREMENTS.md) | Functional contracts and requirement IDs | Active |
| 05 | [Non-Functional Requirements](./05-NON-FUNCTIONAL-REQUIREMENTS.md) | Performance, security, scalability, reliability targets | Active |
| 06 | [Role Authority Matrix](./06-ROLE-AUTHORITY-MATRIX.md) | RBAC tiers, permissions, enforcement strategy | Active |
| 07 | [Database Schema](./07-DATABASE-SCHEMA.md) | ERD, tables, policies, migration strategy | Active |
| 08 | [API Specification](./08-API-SPECIFICATION.md) | Endpoint contracts, request/response models, errors | Active |
| 09 | [UI/UX Specification](./09-UI-UX-SPECIFICATION.md) | Design system and interaction specifications | Active |
| 10 | [Provider Integration Guide](./10-PROVIDER-INTEGRATION-GUIDE.md) | Provider contracts, routing, fallback strategy | Active |
| 11 | [Security Design](./11-SECURITY-DESIGN.md) | Auth flow, RLS, rate limiting, threat model | Active |
| 12 | [Testing Strategy](./12-TESTING-STRATEGY.md) | Validation layers, quality gates, and coverage strategy | Active |
| 13 | [Deployment Guide](./13-DEPLOYMENT-GUIDE.md) | Vercel, Supabase, Firebase setup and delivery flow | Active |
| 14 | [Glossary](./14-GLOSSARY.md) | Domain terminology and abbreviations | Active |
| 15 | [Production Readiness Gate](./15-PRODUCTION-READINESS-GATE.md) | Release gate, security checks, and operational readiness | Active |

---

## Sprint Documentation

Sprint docs are organized by phase under `sprints/`.

| Phase | Folder | Status |
|-------|--------|--------|
| 1 | [phase-1-foundation](./sprints/phase-1-foundation/) | Active (Completed) |
| 2 | [phase-2-core-tts](./sprints/phase-2-core-tts/) | Active (In Progress) |
| 3 | phase-3-archive | Archived |
| 5 | [phase-5-admin-operations](./sprints/phase-5-admin-operations/) | Active (Completed) |
| 6 | [phase-6-polish-launch](./sprints/phase-6-polish-launch/) | Active (In Progress) |

Active sprint entry point:

- [Sprint Index](./sprints/README.md)
- [S6.11 - Launch & Post-Launch](./sprints/phase-6-polish-launch/S6.11-launch-post-launch.md)
- [Phase 6 Sprint Execution Tracker](./sprints/phase-6-polish-launch/SPRINT-EXECUTION-TODO.md)

---

## Admin Credentials (Dev/Stage)

Voxora does not store a static admin password. Admin access uses Google OAuth identity plus RBAC role assignment.

1. Sign in once via `/login` using the Google account that should become admin.
2. Promote that account:

```bash
npm run admin:grant -- your-google-email@example.com
```

Alternative flag form:

```bash
npm run admin:grant -- --email your-google-email@example.com
```

If npm flag forwarding fails in your shell:

```bash
node scripts/admin/grant-admin.mjs --email your-google-email@example.com
```

Credentials model:

- Login method: Google OAuth
- Username/Email: promoted Google account email
- Password: Google-managed (not stored in Voxora)

Primary references:

- [Deployment Guide - Admin Bootstrap Credentials](./13-DEPLOYMENT-GUIDE.md#34-admin-bootstrap-credentials-devstage)
- [Project README - Admin Credentials](../README.md#admin-credentials-dev)

Verification quick checks:

- Run focused login/admin RBAC tests: `npm run test:admin:rbac`
- Run admin guard checks: `npm run verify:security`
- Admin route reference: [API Specification - Admin Sections](./08-API-SPECIFICATION.md)

---

## Architecture Principles

- Keep platform scope focused on TTS outcomes
- Preserve provider independence through clear adapter contracts
- Prefer operational reliability over feature breadth
- Keep costs predictable with tokenized usage and plan governance
- Maintain production safety through validation and observability
