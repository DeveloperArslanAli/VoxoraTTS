# 01 - Master Vision

> Document ID: VOXORA-MV-001  
> Version: 2.0.0  
> Status: Active  
> Owner: Product Team  
> Last Updated: 2026-04-05

---

## 1. Executive Summary

Voxora is a subscription-based AI Text-to-Speech platform.

The product strategy is now explicitly TTS-only. All roadmap, execution, and release planning focus on high-quality speech generation, resilient provider routing, and clear token-based monetization.

Active capabilities:

1. Text-to-Speech generation
2. Multi-provider fallback and reliability controls
3. Token accounting and plan-based entitlements
4. Audio delivery, playback, download, and usage tracking

Archived from active production scope:

- Non-TTS feature streams retained only for historical traceability

---

## 2. Product Vision Statement

"Deliver dependable, affordable, production-grade AI speech generation through a focused Text-to-Speech platform that is fast to use, simple to understand, and reliable under real-world load."

### 2.1 Vision Pillars

| Pillar | Description |
|--------|-------------|
| Focus | Keep product scope limited to TTS outcomes that customers use daily |
| Quality | Route requests to best-available provider by plan and health state |
| Reliability | Prevent provider outages from becoming customer downtime |
| Transparency | Make token consumption and subscription limits easy to understand |
| Operational Simplicity | Favor maintainable architecture over feature sprawl |

---

## 3. Business Model

### 3.1 Subscription Plans

| Feature | Basic | Premium |
|---------|-------|---------|
| Price | 2,000 PKR / month | 5,600 PKR / month |
| Monthly Tokens | 10,000 | 30,000 |
| TTS Generation | Yes | Yes |
| Provider Quality | Standard | High |
| Queue Priority | Normal | Priority |
| Processing Speed | Standard | Accelerated |

### 3.2 Token Economy

| Metric | Value |
|--------|-------|
| Token Unit | 1 token = 4 characters |
| Billing Model | Pre-deduction before generation |
| Insufficient Balance | Request rejected with clear error |
| Monthly Reset | Tokens reset at billing cycle start |
| Rollover | No rollover between months |

### 3.3 Revenue Focus (Year 1)

| Metric | Target |
|--------|--------|
| Basic Subscribers | 500 |
| Premium Subscribers | 150 |
| Monthly Recurring Revenue | PKR 1,840,000 |
| Churn | Less than 5% monthly |

---

## 4. Target Users

### 4.1 Primary Personas

| Persona | Need |
|---------|------|
| Content Creator | Fast, repeatable voice generation for podcasts, ads, and narration |
| Small Business | Audio ads, product explainers, IVR narration |
| Educator | Learning material narration and accessibility audio |
| Developer | Reliable API-ready TTS workflow for products |

### 4.2 User Roles

| Role | Capabilities |
|------|--------------|
| User | Generate speech, manage profile, monitor usage, download audio |
| Admin | Manage plans, monitor provider health, handle support operations |

---

## 5. Strategic Goals

### 5.1 Short-Term (0-3 Months)

| Goal | Success Metric |
|------|----------------|
| Complete TTS-only product pivot | No active UI/routes expose non-TTS features |
| Stabilize generation pipeline | >98% successful generation requests |
| Improve customer clarity | Support tickets related to plan confusion reduced by 40% |

### 5.2 Medium-Term (3-9 Months)

| Goal | Success Metric |
|------|----------------|
| Scale reliable throughput | Maintain p95 TTS completion under 5s for supported lengths |
| Strengthen resilience | Automated fallback handles primary provider failures |
| Expand paid adoption | Reach 1,000 active paid users |

### 5.3 Long-Term (9-18 Months)

| Goal | Success Metric |
|------|----------------|
| Launch external TTS API | Documented and production-supported API tier |
| Improve cost efficiency | Reduce per-request provider cost by 25% |
| Add enterprise controls | Enterprise account controls adopted by first B2B customer |

---

## 6. Core Product Principles

| Principle | Description |
|-----------|-------------|
| Scope Discipline | New roadmap work must directly improve TTS outcomes |
| Provider Independence | Provider adapters stay replaceable without core rewrites |
| Operational Safety | Health checks, circuit breaker behavior, and fallback are mandatory |
| User Trust | Costs and failures must be explicit and understandable |
| Continuous Delivery | Small weekly increments with measurable acceptance criteria |

---

## 7. Technology Strategy

| Component | Choice | Rationale |
|-----------|--------|-----------|
| Framework | Next.js App Router | Unified frontend and API deployment |
| Database | Supabase PostgreSQL | Relational integrity with RLS and low ops overhead |
| Auth | Firebase OAuth + Supabase session | Familiar auth flow with secure backend sessioning |
| Storage | Supabase Storage | Signed URL model for secure audio delivery |
| Hosting | Vercel | Fast deployment and managed runtime |
| Styling | Tailwind CSS | Consistent design system implementation |

---

## 8. Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Provider outage or degraded quality | High | Automatic fallback and provider health scoring |
| Token abuse patterns | High | Rate limiting, abuse detection, and quota enforcement |
| Free-tier infrastructure limits | Medium | Usage monitoring and upgrade thresholds |
| Scope creep returns | Medium | Enforce TTS-only acceptance gate in planning reviews |

---

## 9. Success Metrics (KPIs)

| Category | Metric | Target |
|----------|--------|--------|
| Reliability | Successful TTS generation rate | >98% |
| Performance | p95 generation latency | <5s |
| Product | Monthly active generating users | >1,000 |
| Revenue | MRR | PKR 500,000+ in growth stage |
| Retention | Monthly churn | <5% |
| Cost | Average provider cost per request | Downward trend quarter over quarter |

---

## 10. Related Documents

- [02 - System Architecture](./02-SYSTEM-ARCHITECTURE.md)
- [03 - SDLC Plan](./03-SDLC-PLAN.md)
- [04 - Functional Requirements](./04-FUNCTIONAL-REQUIREMENTS.md)
