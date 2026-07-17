# 03 - SDLC Plan

> Document ID: VOXORA-SDLC-001  
> Version: 2.2.9  
> Status: Active  
> Owner: Project Management  
> Last Updated: 2026-04-19  
> Methodology: Agile Scrum (1-week sprints)

---

## 1. Planning Decision

The production plan has been formally pivoted to TTS-only delivery.

Archived non-TTS streams are retained only as historical artifacts and are no longer active delivery tracks.

---

## 2. Delivery Model

| Property | Value |
|----------|-------|
| Methodology | Agile Scrum |
| Sprint Duration | 1 week (5 working days) |
| Active Delivery Phases | 4 (Phases 1, 2, 5, 6) |
| Archived Streams | Historical only |
| Active Sprint Artifacts | 45 (S1.01-S1.11, S2.01-S2.12, S5.01-S5.11, S6.01-S6.11) |
| Team Model | Solo developer / small team |
| Review Cadence | End of each sprint |

---

## 3. Phase Portfolio Status

| Phase | Scope | Sprint Range | Status | Notes |
|-------|-------|--------------|--------|-------|
| Phase 1 | Foundation | S1.01-S1.11 | Complete | Base platform, auth, data, and deployment foundations |
| Phase 2 | Core TTS | S2.01-S2.12 | In Progress | Includes pivot sprint S2.12 for TTS-only enforcement |
| Phase 3 | Archived Stream A | S3.01-S3.11 | Archived | Historical reference only |
| Phase 4 | Video Generation | S4.01-S4.11 | Skipped/Removed | Not part of active plan and removed from sprint execution artifacts |
| Phase 5 | Admin and Operations (TTS) | S5.01-S5.11 | Complete | Delivered admin operations, analytics, and governance baselines |
| Phase 6 | Polish and Launch (TTS) | S6.01-S6.11 | In Progress | S6.01-S6.10 completed baseline/handoff; S6.11 active |

---

## 4. Active Execution Now (S6.11)

Current sprint: [S6.11 - Launch & Post-Launch](./sprints/phase-6-polish-launch/S6.11-launch-post-launch.md)

### 4.1 Sprint Objectives

- Execute controlled production launch and validate real-time system health
- Operate launch-day incident response and fast hot-fix workflows with evidence
- Capture post-launch metrics and user feedback for immediate iteration planning
- Preserve TTS-only scope guarantees throughout launch and post-launch operations
- Execute complete advanced verification and validation before merge/deploy

### 4.2 Definition of Done for S6.11 Start

- S6.10 baseline pre-launch handoff is documented, traceable, and linked from central docs
- S6.11 scope, dependencies, and quality gates are aligned in central documentation
- Existing validation stack remains green before launch execution changes
- Local and CI validation packs continue to include route-runtime verification in addition to static checks

### 4.3 Advanced Verification and Validation Command Pack

```bash
npm run verify:docs
npm run verify:security
npm run verify:workspace
npm run type-check
npm run lint
npm run test:ci
npm run build
npm run verify:routes
```

---

## 5. Active Roadmap by Phase

## 5.1 Phase 1 - Foundation (Complete)

Outcome: secure auth, project structure, data model baseline, deployment pipeline.

Exit criteria met:

- Core auth and guarded routes implemented
- Database migrations and seed workflows established
- Environment and deployment process standardized

## 5.2 Phase 2 - Core TTS (In Progress)

Outcome: reliable text-to-speech generation and tokenized delivery.

Priority backlog (remaining):

- Hardening for generation edge cases and retries
- Observability for provider routing outcomes
- UX clarity for token consumption and queue expectations

## 5.3 Phase 5 - Admin and Operations (Complete)

Outcome: operational control plane for TTS-only production.

Delivered capabilities:

- Plan management and entitlement governance
- Usage and cost analytics for TTS workloads
- Provider health dashboards and operational runbooks

## 5.4 Phase 6 - Polish and Launch (In Progress)

Outcome: production readiness and launch confidence.

Completed to date:

- S6.01 unit-testing readiness closure
- S6.02 integration test suite implementation and validation
- S6.03 E2E baseline implementation and CI verification
- S6.04 performance baseline implementation and handoff into security hardening
- S6.05 security hardening baseline implementation and handoff into error handling polish
- S6.06 error-handling baseline implementation and handoff into accessibility and i18n
- S6.07 accessibility and i18n baseline implementation and handoff into marketing pages
- S6.08 marketing-pages baseline implementation and handoff into documentation and onboarding
- S6.09 documentation/onboarding baseline implementation and handoff into pre-launch checklist
- S6.10 pre-launch checklist baseline implementation and handoff into launch and post-launch

Next capabilities:

- Launch and post-launch operations with production-safe regressions
- Post-launch stabilization and backlog triage under TTS-only guardrails
- Transition from sprint execution to sustained operations cadence

---

## 6. Archived Streams Policy

Archived streams are excluded from active planning and implementation.

Current policy:

- Phase 3 artifacts remain as historical references.
- Phase 4 video-generation sprint artifacts are removed from active sprint documentation.

Rules:

- Do not schedule new work in archived-stream directories
- Mark related backlog items as archived or deferred
- Keep remaining historical docs read-only except for archive annotations
- Reject new runtime PR scope that reintroduces archived non-TTS endpoints, hooks, or services

---

## 7. Risk Management (TTS Scope)

| Risk | Probability | Impact | Mitigation |
|------|-------------|--------|------------|
| Provider outage | Medium | High | Circuit breaker + fallback routing |
| Latency spikes at peak times | Medium | Medium | Async queue tuning and provider health weighting |
| Token accounting mismatch | Low | High | Atomic deduction/refund and audit logs |
| Scope creep reintroduces archived features | Medium | Medium | Enforce TTS-only acceptance gate in sprint planning |

---

## 8. Global Definition of Done

Every active sprint deliverable must satisfy:

- TypeScript strict-mode compliant code
- No undocumented `any` usage
- Migration-backed schema changes
- User-facing errors are actionable and safe
- Mobile and desktop responsiveness validated
- Updated docs for any behavior or policy change

---

## 9. Document References

- [01 - Master Vision](./01-MASTER-VISION.md)
- [02 - System Architecture](./02-SYSTEM-ARCHITECTURE.md)
- [04 - Functional Requirements](./04-FUNCTIONAL-REQUIREMENTS.md)
