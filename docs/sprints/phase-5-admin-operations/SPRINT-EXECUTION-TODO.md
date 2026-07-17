# Phase 5 Sprint Execution TODO Tracker

## Execution Rules

- Complete exactly one sprint at a time.
- Do not start the next sprint until all validation gates pass for the current sprint.
- Use this file as the canonical checklist before moving to the next sprint.

## Validation Gates (Required Per Sprint)

- `npm run verify:docs`
- `npm run verify:security`
- `npm run verify:workspace`
- `npm run type-check`
- `npm run lint`
- `npm run test:ci`
- `npm run build`

## Sprint Sequence

- [x] S5.01 — Admin Layout & Auth (completed)
- [x] S5.02 — User Management (completed)
- [x] S5.03 — Provider Dashboard (completed)
- [x] S5.04 — Provider Configuration (completed)
- [x] S5.05 — Circuit Breaker Controls (completed)
- [x] S5.06 — Subscription Plan Editor (completed)
- [x] S5.07 — Token Analytics (completed)
- [x] S5.08 — Usage Analytics (completed)
- [x] S5.09 — Storage Management (completed)
- [x] S5.10 — Operational Monitoring (completed)
- [x] S5.11 — Phase 5 Integration & QA (completed)

## S5.01 Completion Record

- [x] Admin layout wired to dedicated admin sidebar/header
- [x] Admin route skeleton created for all planned S5 routes
- [x] Admin overview API implemented (`GET /api/admin/overview`)
- [x] Admin overview page implemented with live summary/quick stats/activity
- [x] Validation gates passed for S5.01

## Next Sprint Start Checklist (S5.02)

- [x] Confirm S5.01 changes are committed and pushed
- [x] Create S5.02 execution todo list from sprint deliverables
- [x] Keep all S5.01 validation gates green while implementing S5.02

## S5.02 Completion Record

- [x] Admin users list API implemented with search/filter/sort/pagination
- [x] Admin user detail API implemented with role/status update actions
- [x] Self-lockout protections implemented (no self-demote/self-disable)
- [x] Disabled-user middleware block and suspended page implemented
- [x] Admin audit trail migration added for role/status changes
- [x] Validation gates passed for S5.02

## Next Sprint Start Checklist (S5.03)

- [x] Confirm S5.02 changes are committed and pushed
- [x] Create S5.03 execution todo list from sprint deliverables
- [x] Keep all S5.02 validation gates green while implementing S5.03

## S5.03 Completion Record

- [x] Admin provider list page implemented with live health indicators
- [x] Admin provider detail page implemented with 24h/7d/30d metrics
- [x] Latency, success-rate, and usage-volume charts implemented with Recharts
- [x] Provider health history table implemented with filters and pagination
- [x] Provider admin APIs implemented (`GET /api/admin/providers`, `GET /api/admin/providers/[id]`, `GET/POST /api/admin/providers/[id]/health`)
- [x] Provider RBAC and safety tests added
- [x] Validation gates passed for S5.03

## Next Sprint Start Checklist (S5.04)

- [x] Confirm S5.03 changes are committed and pushed
- [x] Create S5.04 execution todo list from sprint deliverables
- [x] Keep all S5.03 validation gates green while implementing S5.04

## S5.04 Completion Record

- [x] Admin provider configuration page implemented with save/revert workflow
- [x] Provider enable/disable, weight, and priority controls implemented
- [x] Cost and failover runtime settings implemented per provider
- [x] Provider config API implemented (`GET/PUT /api/admin/providers/config`)
- [x] Provider config validation and normalization implemented
- [x] Provider config RBAC/validation tests added
- [x] Provider config migration added for JSON runtime settings and audit action
- [x] Validation gates passed for S5.04

## Next Sprint Start Checklist (S5.05)

- [x] Confirm S5.04 changes are committed and pushed
- [x] Create S5.05 execution todo list from sprint deliverables
- [x] Keep all S5.04 validation gates green while implementing S5.05

## S5.05 Completion Record

- [x] Circuit breaker controls page implemented with auto-refresh and state diagram
- [x] Manual open/close/reset override controls implemented with safety rails
- [x] Last-available-provider protection implemented for force-open action
- [x] Circuit breaker threshold config API + UI editor implemented and persisted
- [x] Breaker event history table implemented with provider/event/trigger/date filters
- [x] Circuit breaker admin APIs implemented (`GET /api/admin/circuit-breaker`, `GET/PATCH /api/admin/circuit-breaker/[providerId]`, `POST /api/admin/circuit-breaker/[providerId]/override`)
- [x] Circuit breaker RBAC/validation tests added
- [x] Provider health event metadata migration added
- [x] Validation gates passed for S5.05

## Next Sprint Start Checklist (S5.06)

- [x] Confirm S5.05 changes are committed and pushed
- [x] Create S5.06 execution todo list from sprint deliverables
- [x] Keep all S5.05 validation gates green while implementing S5.06

## S5.06 Completion Record

- [x] Admin plans page implemented with plan cards, subscriber counts, and revenue estimates
- [x] Plan editor implemented for pricing, token allotments, limits, and feature toggles
- [x] Change preview workflow implemented with old/new diff and subscriber impact note
- [x] Admin plans APIs implemented (`GET /api/admin/plans`, `GET/PUT /api/admin/plans/[id]`)
- [x] Basic/Premium invariant validation implemented for limits and throughput controls
- [x] Admin plan update audit trail implemented with rollback on audit failure
- [x] Admin plans RBAC/validation test coverage added
- [x] Plan audit action migration and DB type updates added
- [x] Validation gates passed for S5.06

## Next Sprint Start Checklist (S5.07)

- [x] Confirm S5.06 changes are committed and pushed
- [x] Create S5.07 execution todo list from sprint deliverables
- [x] Keep all S5.06 validation gates green while implementing S5.07

## S5.07 Completion Record

- [x] Token analytics admin page implemented with date presets, custom range, and granularity controls
- [x] Token consumption chart, plan usage chart, and hourly heatmap components implemented
- [x] Per-user usage table implemented with filters, sorting, pagination, and top-consumer highlighting
- [x] Aggregate trend summary implemented (MoM growth, projection, utilization, margin)
- [x] Admin token analytics APIs implemented (`GET /api/admin/analytics/tokens`, `GET /api/admin/analytics/tokens/users`)
- [x] Admin token analytics RBAC and validation tests added
- [x] API specification updated for token analytics endpoints
- [x] Validation gates passed for S5.07

## Next Sprint Start Checklist (S5.08)

- [x] Confirm S5.07 changes are committed and pushed
- [x] Create S5.08 execution todo list from sprint deliverables
- [x] Keep all S5.07 validation gates green while implementing S5.08

## S5.08 Completion Record

- [x] Usage analytics page implemented with tabbed Overview/Voices/Styles/Features views
- [x] Generation trend, status donut, plan comparison, and peak heatmap dashboards implemented
- [x] Voice and style popularity analytics with week-over-week trend signals implemented
- [x] TTS pipeline metrics implemented (duration, queue wait, failure rate, queue depth, throughput)
- [x] Feature adoption metrics and cumulative adoption trend implemented
- [x] Usage analytics APIs implemented (`GET /api/admin/analytics/usage`, `GET /api/admin/analytics/usage/voices`)
- [x] Usage analytics RBAC/validation tests added
- [x] API specification and sprint docs updated for S5.08
- [x] Validation gates passed for S5.08

## Next Sprint Start Checklist (S5.09)

- [x] Confirm S5.08 changes are committed and pushed
- [x] Create S5.09 execution todo list from sprint deliverables
- [x] Keep all S5.08 validation gates green while implementing S5.09

## S5.09 Completion Record

- [x] Storage dashboard page implemented with per-bucket usage cards, pressure thresholds, and 30-day trend chart
- [x] Retention policy editor implemented with persistence-backed controls and premium retention toggles
- [x] Storage cleanup service implemented with preview/execute flows and emergency tmp cleanup mode
- [x] Cleanup safeguards added for active jobs and active voice profile sample files
- [x] File browser implemented with bucket tabs, search/filter/sort/pagination, preview/download/delete actions
- [x] Storage admin APIs implemented (`GET /api/admin/storage`, `GET/DELETE /api/admin/storage/[bucket]`, `GET/POST /api/admin/storage/[bucket]/cleanup`, `GET/PUT /api/admin/storage/retention`)
- [x] Storage retention policy migration and DB typing updates added
- [x] Storage API RBAC/validation test coverage added
- [x] API specification and sprint docs updated for S5.09
- [x] Validation gates passed for S5.09

## Next Sprint Start Checklist (S5.10)

- [x] Confirm S5.09 changes are committed and pushed
- [x] Create S5.10 execution todo list from sprint deliverables
- [x] Keep all S5.09 validation gates green while implementing S5.10

## S5.10 Completion Record

- [x] Monitoring dashboard page implemented with overall status, component health cards, check-all action, and auto-refresh
- [x] Latency metrics cards and multi-series latency timeline implemented
- [x] Error-rate cards, stacked error timeline, and recent errors table implemented
- [x] Alert rules editor implemented with persisted threshold/severity/operator updates
- [x] Alert feed implemented with active/history views and acknowledge/resolve actions
- [x] Monitoring admin APIs implemented (`GET/POST /api/admin/monitoring/health`, `GET /api/admin/monitoring/metrics`, `GET/POST /api/admin/monitoring/alerts`, `GET/PUT /api/admin/monitoring/alerts/config`)
- [x] Monitoring persistence migration and DB/type updates added (`monitoring_health_checks`, `monitoring_alert_rules`, `monitoring_alerts`)
- [x] Monitoring RBAC/validation API tests added
- [x] API specification and sprint docs updated for S5.10
- [x] Validation gates passed for S5.10

## Next Sprint Start Checklist (S5.11)

- [x] Confirm S5.10 changes are committed and pushed
- [x] Create S5.11 execution todo list from sprint deliverables
- [x] Keep all S5.10 validation gates green while implementing S5.11

## S5.11 Completion Record

- [x] Admin permission integration tests added (page/API enforcement + exhaustive route guard assertion)
- [x] User management integration tests added (pagination/search/filter + role update + self-lockout prevention)
- [x] Provider and circuit-breaker integration tests added (health checks, weight normalization, override history)
- [x] Analytics integration tests added (token summaries, per-user filters/pagination, usage summary accuracy)
- [x] Storage and monitoring integration tests added (retention updates, cleanup safeguards, alert rule/action flows)
- [x] Phase 1-3 regression e2e-style suites added for route and proxy invariants
- [x] Validation gates passed for S5.11

## Next Sprint Start Checklist (S6.01)

- [ ] Confirm S5.11 changes are committed and pushed
- [ ] Create S6.01 execution todo list from sprint deliverables
- [ ] Keep all S5.11 validation gates green while implementing S6.01
