# 05 — Non-Functional Requirements

> **Document ID:** VOXORA-NFR-001  
> **Version:** 1.0.0  
> **Status:** Draft  
> **Owner:** Engineering  
> **Last Updated:** 2026-02-23

---

## 1. Requirement ID Convention

```
[CATEGORY]-NFR-[NUMBER]

Categories:
  PERF   — Performance
  SEC    — Security
  REL    — Reliability & Availability
  SCAL   — Scalability
  MAINT  — Maintainability
  USAB   — Usability
  COMP   — Compatibility
  DATA   — Data Management
```

---

## 2. PERF — Performance

| ID | Requirement | Target | Measurement |
|----|------------|--------|-------------|
| PERF-NFR-001 | Page load time (First Contentful Paint) | < 1.5 seconds | Lighthouse audit |
| PERF-NFR-002 | Largest Contentful Paint (LCP) | < 2.5 seconds | Lighthouse audit |
| PERF-NFR-003 | Cumulative Layout Shift (CLS) | < 0.1 | Lighthouse audit |
| PERF-NFR-004 | Time to Interactive (TTI) | < 3.0 seconds | Lighthouse audit |
| PERF-NFR-005 | TTS job submission response time (API) | < 500ms | API response timing |
| PERF-NFR-006 | TTS audio generation (end-to-end) | < 5 seconds (P50), < 10 seconds (P95) | Job completion time |
| PERF-NFR-007 | Database query response time | < 100ms (P95) | Supabase dashboard |
| PERF-NFR-008 | Signed URL generation time | < 50ms | API response timing |
| PERF-NFR-009 | Auth flow completion (sign-in to dashboard) | < 3 seconds | End-to-end timing |
| PERF-NFR-010 | Lighthouse performance score | > 90 | Lighthouse audit |
| PERF-NFR-011 | JavaScript bundle size (initial) | < 200 KB gzipped | Build output analysis |
| PERF-NFR-012 | Server Component rendering time | < 200ms | Vercel function duration |

---

## 3. SEC — Security

| ID | Requirement | Target | Implementation |
|----|------------|--------|---------------|
| SEC-NFR-001 | All API endpoints SHALL require valid JWT authentication | 100% coverage | Next.js middleware |
| SEC-NFR-002 | Row-Level Security (RLS) SHALL be enabled on ALL database tables | 100% tables | Supabase RLS policies |
| SEC-NFR-003 | All storage access SHALL use signed URLs (no public buckets) | 100% files | Supabase Storage config |
| SEC-NFR-004 | Session tokens SHALL be stored in HttpOnly, Secure, SameSite cookies | Enforced | Next.js cookie handling |
| SEC-NFR-005 | All TTS provider API keys SHALL be encrypted at rest | Enforced | Vercel encrypted env vars |
| SEC-NFR-006 | No provider keys SHALL be exposed to frontend/client code | Zero exposure | Server-side only access |
| SEC-NFR-007 | API rate limiting SHALL prevent abuse | 60 req/min per user, 20 req/min unauthenticated | Middleware counter |
| SEC-NFR-008 | TTS generation rate limiting | 10 generations/min per user | API route guard |
| SEC-NFR-009 | File upload validation SHALL reject all non-allowed types | Whitelist: MP3, WAV, M4A, JPG, PNG, WebP, MP4 | Server-side validation |
| SEC-NFR-010 | CSRF protection SHALL be enabled on all mutation endpoints | Enforced | SameSite cookies + origin check |
| SEC-NFR-011 | XSS prevention SHALL sanitize all user-generated content | Enforced | React auto-escaping + DOMPurify |
| SEC-NFR-012 | SQL injection SHALL be prevented via parameterized queries | Enforced | Supabase client SDK (parameterized) |
| SEC-NFR-013 | Content Security Policy (CSP) headers SHALL be configured | Enforced | Next.js security headers |
| SEC-NFR-014 | Dependency vulnerabilities SHALL be audited weekly | Zero critical/high CVEs | `npm audit` in CI |
| SEC-NFR-015 | Token abuse detection SHALL flag abnormal consumption patterns | Alert on > 3x average usage | Usage log analysis |

---

## 4. REL — Reliability & Availability

| ID | Requirement | Target | Implementation |
|----|------------|--------|---------------|
| REL-NFR-001 | Platform uptime | > 99.5% monthly | Vercel + Supabase SLA |
| REL-NFR-002 | TTS generation success rate | > 98% | Provider redundancy |
| REL-NFR-003 | Zero data loss on token transactions | 100% atomicity | PostgreSQL transactions |
| REL-NFR-004 | Circuit breaker SHALL activate within 10 failed requests | < 10 failures to trip | Circuit breaker config |
| REL-NFR-005 | Provider failover SHALL complete within 2 seconds | < 2s latency added | Fallback routing |
| REL-NFR-006 | Database auto-pause recovery SHALL not exceed 30 seconds | < 30s cold start | Keep-alive cron mitigation |
| REL-NFR-007 | Failed TTS generations SHALL auto-refund tokens within 5 seconds | < 5s refund | Atomic transaction with rollback |
| REL-NFR-008 | System SHALL gracefully degrade when approaching resource limits | Graceful | Warning thresholds + feature gates |
| REL-NFR-009 | Cron jobs SHALL execute within their scheduled window | ± 5 minutes | Vercel cron monitoring |
| REL-NFR-010 | Error responses SHALL never expose internal stack traces to users | Zero leaks | Standardized error handler |

---

## 5. SCAL — Scalability

| ID | Requirement | Target | Implementation |
|----|------------|--------|---------------|
| SCAL-NFR-001 | System SHALL support up to 1,000 MAU on free tier | 1,000 MAU | Architecture design |
| SCAL-NFR-002 | System SHALL support 50 concurrent TTS generations | 50 concurrent | Async job queue |
| SCAL-NFR-003 | Database SHALL stay within 500 MB limit via data lifecycle management | < 500 MB | 30-day retention + cleanup cron |
| SCAL-NFR-004 | Storage SHALL stay within 1 GB limit via automated cleanup | < 1 GB | Daily cleanup cron |
| SCAL-NFR-005 | API routes SHALL be stateless (no server-side session state) | Stateless | JWT-based auth |
| SCAL-NFR-006 | System SHALL define clear upgrade triggers for paid tiers | Documented | Monitoring + alerts |
| SCAL-NFR-007 | Database schema SHALL support horizontal partitioning (future) | Ready | Created_at partitioning design |
| SCAL-NFR-008 | All external API calls SHALL include timeout handling | 8s timeout | Provider wrapper |

---

## 6. MAINT — Maintainability

| ID | Requirement | Target | Implementation |
|----|------------|--------|---------------|
| MAINT-NFR-001 | TypeScript strict mode SHALL be enabled | `strict: true` | tsconfig.json |
| MAINT-NFR-002 | No `any` types without documented justification | Zero untyped | ESLint rule |
| MAINT-NFR-003 | All database changes SHALL be version-controlled migrations | 100% migration coverage | Supabase migrations |
| MAINT-NFR-004 | Code SHALL follow consistent formatting | Enforced | Prettier + ESLint |
| MAINT-NFR-005 | All environment variables SHALL be documented in `.env.example` | 100% documented | Review checklist |
| MAINT-NFR-006 | Provider plugins SHALL implement standard interface contract | Interface compliance | TypeScript interface |
| MAINT-NFR-007 | Error handling SHALL use consistent error types and codes | Standardized | Error class hierarchy |
| MAINT-NFR-008 | Component library SHALL use consistent naming convention | PascalCase components | ESLint naming rules |
| MAINT-NFR-009 | Test coverage on core business logic | > 80% | Jest + coverage report |
| MAINT-NFR-010 | README SHALL document setup, development, and deployment steps | Updated per sprint | Review checklist |

---

## 7. USAB — Usability

| ID | Requirement | Target | Implementation |
|----|------------|--------|---------------|
| USAB-NFR-001 | New user SHALL complete first TTS generation within 3 minutes of sign-in | < 3 min | Onboarding flow |
| USAB-NFR-002 | All loading states SHALL show skeleton/spinner (no blank screens) | 100% coverage | Suspense boundaries |
| USAB-NFR-003 | Error messages SHALL be human-readable (no error codes shown to user) | Human-readable | Error message mapping |
| USAB-NFR-004 | Token balance SHALL be visible at all times when generating content | Always visible | Dashboard layout |
| USAB-NFR-005 | Mobile experience SHALL be fully functional (not just responsive layout) | Functional | Touch-optimized UI |
| USAB-NFR-006 | WCAG 2.1 AA accessibility compliance | Compliant | Axe audit + manual testing |
| USAB-NFR-007 | Color contrast ratio SHALL meet AA standard (4.5:1 for normal text) | ≥ 4.5:1 | Design system validation |
| USAB-NFR-008 | All interactive elements SHALL be keyboard navigable | Tab-order defined | Focus management |

---

## 8. COMP — Compatibility

| ID | Requirement | Target | Testing |
|----|------------|--------|---------|
| COMP-NFR-001 | System SHALL support Chrome (latest 2 versions) | Tested | Cross-browser testing |
| COMP-NFR-002 | System SHALL support Firefox (latest 2 versions) | Tested | Cross-browser testing |
| COMP-NFR-003 | System SHALL support Safari (latest 2 versions) | Tested | Cross-browser testing |
| COMP-NFR-004 | System SHALL support Edge (latest 2 versions) | Tested | Cross-browser testing |
| COMP-NFR-005 | System SHALL support mobile browsers (iOS Safari, Android Chrome) | Tested | Device testing |
| COMP-NFR-006 | System SHALL support viewport widths from 320px to 2560px | Responsive | Responsive testing |
| COMP-NFR-007 | Audio playback SHALL work on all supported browsers | HTML5 Audio API | Cross-browser testing |

---

## 9. DATA — Data Management

| ID | Requirement | Target | Implementation |
|----|------------|--------|---------------|
| DATA-NFR-001 | Audio file retention | 30 days default | Automated cleanup cron |
| DATA-NFR-002 | Temporary processing file retention | 24 hours default | Automated cleanup cron |
| DATA-NFR-003 | Usage logs retention | 90 days | Partitioned cleanup |
| DATA-NFR-004 | Audio metadata retention | 90 days default | Scheduled log retention policy |
| DATA-NFR-005 | User data export capability | On request | Admin function |
| DATA-NFR-006 | Database backup strategy | Supabase managed backups | Free tier: daily (7-day retention) |
| DATA-NFR-007 | Data integrity on concurrent token operations | SERIALIZABLE isolation | PostgreSQL transaction |
| DATA-NFR-008 | Storage file integrity verification | Hash-based check | Upload verification |

---

## 10. NFR Summary Matrix

| Category | Count | Critical (P0) | Important (P1) | Nice-to-Have (P2) |
|----------|-------|---------------|----------------|-------------------|
| Performance | 12 | 6 | 4 | 2 |
| Security | 15 | 10 | 4 | 1 |
| Reliability | 10 | 7 | 3 | 0 |
| Scalability | 8 | 5 | 3 | 0 |
| Maintainability | 10 | 5 | 5 | 0 |
| Usability | 8 | 3 | 4 | 1 |
| Compatibility | 7 | 4 | 3 | 0 |
| Data Management | 8 | 5 | 3 | 0 |
| **TOTAL** | **78** | **45** | **29** | **4** |

---

## 11. Document References

| Document | Relevance |
|----------|-----------|
| [02 — System Architecture](./02-SYSTEM-ARCHITECTURE.md) | Architecture enabling these NFRs |
| [04 — Functional Requirements](./04-FUNCTIONAL-REQUIREMENTS.md) | Features these NFRs apply to |
| [11 — Security Design](./11-SECURITY-DESIGN.md) | Detailed security implementation |
| [03 - SDLC Plan](./03-SDLC-PLAN.md) | Delivery quality gates and verification workflow |
