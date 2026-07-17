# 04 - Functional Requirements

> Document ID: VOXORA-FR-001  
> Version: 2.0.0  
> Status: Active  
> Owner: Product and Engineering  
> Last Updated: 2026-04-06  
> Scope: TTS-only production delivery

---

## 1. Requirement ID Convention

```
[MODULE]-FR-[NUMBER]

Active modules:
  AUTH  - Authentication and Authorization
  SUB   - Subscription and Token Management
  TTS   - Text-to-Speech Generation
  STORE - Storage and File Management
  ADMIN - Admin Panel and Operations
  UI    - User Interface and Experience
```

Priority levels:

- P0: Must Have
- P1: Should Have
- P2: Nice to Have
- P3: Future

Archived tracks:

- Non-TTS streams retained only for historical traceability

These streams are historical only and are not part of active production requirements.

---

## 2. AUTH - Authentication and Authorization

### 2.1 Requirements

| ID | Requirement | Priority | Phase | Sprint |
|----|-------------|----------|-------|--------|
| AUTH-FR-001 | System SHALL support Google OAuth sign-in via Firebase Authentication | P0 | 1 | S1.05 |
| AUTH-FR-002 | System SHALL exchange Firebase ID token for a Supabase session (JWT + refresh token) | P0 | 1 | S1.06 |
| AUTH-FR-003 | System SHALL store session in HttpOnly cookies (not localStorage) | P0 | 1 | S1.06 |
| AUTH-FR-004 | System SHALL automatically refresh expired access tokens using refresh tokens | P0 | 1 | S1.06 |
| AUTH-FR-005 | System SHALL redirect unauthenticated users to login for protected routes | P0 | 1 | S1.07 |
| AUTH-FR-006 | System SHALL enforce role-based access control (User, Admin) at middleware level | P0 | 1 | S1.07 |
| AUTH-FR-007 | System SHALL create a profiles record on first sign-in with default role user | P0 | 1 | S1.06 |
| AUTH-FR-008 | System SHALL display user avatar and display name from Google profile | P1 | 1 | S1.08 |
| AUTH-FR-009 | System SHALL support sign-out with session invalidation and cookie clearing | P0 | 1 | S1.06 |
| AUTH-FR-010 | System SHALL support account status checks (active or disabled) before protected actions | P1 | 5 | S5.02 |

---

## 3. SUB - Subscription and Token Management

### 3.1 Requirements

| ID | Requirement | Priority | Phase | Sprint |
|----|-------------|----------|-------|--------|
| SUB-FR-001 | System SHALL define two subscription plans: Basic (10,000 tokens, 2000 PKR/mo) and Premium (30,000 tokens, 5600 PKR/mo) | P0 | 2 | S2.01 |
| SUB-FR-002 | System SHALL track each user's active subscription plan and status | P0 | 2 | S2.01 |
| SUB-FR-003 | System SHALL calculate token cost as tokens = ceil(character_count / 4) | P0 | 2 | S2.02 |
| SUB-FR-004 | System SHALL deduct tokens before sending request to TTS provider (pre-deduction) | P0 | 2 | S2.02 |
| SUB-FR-005 | System SHALL reject requests when token balance is insufficient (HTTP 402) | P0 | 2 | S2.02 |
| SUB-FR-006 | System SHALL refund tokens if TTS processing fails after deduction | P0 | 2 | S2.02 |
| SUB-FR-007 | System SHALL perform token operations as atomic database transactions | P0 | 2 | S2.02 |
| SUB-FR-008 | System SHALL display current token balance prominently in dashboard UI | P0 | 2 | S2.03 |
| SUB-FR-009 | System SHALL show token consumption history with timestamps and details | P1 | 2 | S2.03 |
| SUB-FR-010 | System SHALL reset token balances monthly on billing cycle date | P0 | 2 | S2.02 |
| SUB-FR-011 | System SHALL display estimated token cost before generation (preview) | P1 | 2 | S2.09 |
| SUB-FR-012 | System SHALL warn users when token balance falls below 10 percent of plan allotment | P2 | 2 | S2.03 |
| SUB-FR-013 | System SHALL route Premium users to high-quality providers | P0 | 2 | S2.06 |
| SUB-FR-014 | System SHALL give Premium users priority queue access | P1 | 2 | S2.07 |

### 3.2 Token Calculation Examples

| Input | Characters | Token Cost | Formula |
|-------|-----------:|-----------:|---------|
| Hello | 5 | 2 | ceil(5 / 4) |
| Generate this speech please | 27 | 7 | ceil(27 / 4) |
| 500-word paragraph | 2,500 | 625 | ceil(2500 / 4) |
| Full article | 10,000 | 2,500 | ceil(10000 / 4) |

### 3.3 Plan Feature Matrix

| Feature | Basic | Premium |
|---------|-------|---------|
| Text-to-Speech generation | Standard quality | High quality |
| Output format | MP3 and WAV | MP3 and WAV |
| Provider routing | Standard providers | Premium providers |
| Queue priority | Normal | Priority |
| Processing speed | Standard | Accelerated |

---

## 4. TTS - Text-to-Speech Generation

### 4.1 Requirements

| ID | Requirement | Priority | Phase | Sprint |
|----|-------------|----------|-------|--------|
| TTS-FR-001 | System SHALL accept text input (1-10,000 characters) and generate natural AI speech | P0 | 2 | S2.09 |
| TTS-FR-002 | System SHALL support multiple TTS providers via modular plugin architecture | P0 | 2 | S2.04 |
| TTS-FR-003 | System SHALL require providers to implement the contract generateSpeech and healthCheck | P0 | 2 | S2.04 |
| TTS-FR-004 | System SHALL route requests to optimal provider based on plan tier, provider health, latency, and cost | P0 | 2 | S2.06 |
| TTS-FR-005 | System SHALL process long TTS requests asynchronously with status tracking | P0 | 2 | S2.07 |
| TTS-FR-006 | System SHALL return audio output in MP3 format by default with optional WAV | P0 | 2 | S2.08 |
| TTS-FR-007 | System SHALL deliver audio via time-limited signed URLs | P0 | 2 | S2.08 |
| TTS-FR-008 | System SHALL provide embedded audio playback in generation and history surfaces | P0 | 2 | S2.09 |
| TTS-FR-009 | System SHALL support download of generated audio files | P0 | 2 | S2.09 |
| TTS-FR-010 | System SHALL maintain generation history with replay and re-download | P1 | 2 | S2.09 |
| TTS-FR-011 | System SHALL handle provider failures via automatic fallback routing | P0 | 2 | S2.10 |
| TTS-FR-012 | System SHALL apply circuit breaker protection to avoid cascading provider failures | P0 | 2 | S2.10 |
| TTS-FR-013 | System SHALL vary audio quality by subscription plan | P0 | 2 | S2.06 |
| TTS-FR-014 | System SHALL log every generation with user ID, tokens consumed, provider used, latency, and status | P0 | 2 | S2.07 |

### 4.2 TTS Input Specification

| Field | Type | Required | Constraints |
|-------|------|----------|-------------|
| text | string | Yes | 1-10,000 characters |
| format | enum | No | mp3 (default) or wav |

### 4.3 TTS Output Specification

| Field | Type | Description |
|-------|------|-------------|
| jobId | UUID | Unique job identifier |
| status | enum | pending, processing, completed, failed |
| audioUrl | string | Signed URL when completed |
| durationSec | number | Audio duration in seconds |
| tokensConsumed | number | Tokens deducted for generation |
| provider | string | Provider used |
| createdAt | timestamp | Job creation time |

---

## 5. STORE - Storage and File Management

### 5.1 Requirements

| ID | Requirement | Priority | Phase | Sprint |
|----|-------------|----------|-------|--------|
| STORE-FR-001 | System SHALL store generated audio in Supabase Storage bucket audio | P0 | 2 | S2.08 |
| STORE-FR-002 | System SHALL access all files via signed URLs only | P0 | 2 | S2.08 |
| STORE-FR-003 | System SHALL expire signed URLs after 1 hour | P0 | 2 | S2.08 |
| STORE-FR-004 | System SHALL enforce 30-day default retention for generated audio files | P0 | 2 | S2.08 |
| STORE-FR-005 | System SHALL provide file metadata tracking (size, type, created, expires) | P1 | 2 | S2.08 |
| STORE-FR-006 | System SHALL enforce storage budget guardrails for free-tier limits | P0 | 2 | S2.08 |
| STORE-FR-007 | System SHALL run automated cleanup via scheduled cron jobs | P0 | 2 | S2.08 |

### 5.2 Storage Budget Allocation

| Bucket | Allocation | Retention |
|--------|-----------:|-----------|
| audio | 400 MB | 30 days |
| tmp | 100 MB | 24 hours |
| reserve | 500 MB | operational headroom |
| Total | 1,000 MB | - |

---

## 6. ADMIN - Admin Panel and Operations

### 6.1 Requirements

| ID | Requirement | Priority | Phase | Sprint |
|----|-------------|----------|-------|--------|
| ADMIN-FR-001 | System SHALL provide an admin dashboard accessible only to Admin role users | P0 | 5 | S5.01 |
| ADMIN-FR-002 | System SHALL allow admins to view, search, and filter all registered users | P0 | 5 | S5.02 |
| ADMIN-FR-003 | System SHALL allow admins to change user roles (User or Admin) | P0 | 5 | S5.02 |
| ADMIN-FR-004 | System SHALL allow admins to enable or disable user accounts | P0 | 5 | S5.02 |
| ADMIN-FR-005 | System SHALL display TTS provider health status (latency, success rate, availability) | P0 | 5 | S5.03 |
| ADMIN-FR-006 | System SHALL allow admins to configure provider routing weights | P0 | 5 | S5.04 |
| ADMIN-FR-007 | System SHALL allow admins to enable or disable individual providers | P0 | 5 | S5.04 |
| ADMIN-FR-008 | System SHALL allow admins to manually override circuit breaker state | P1 | 5 | S5.05 |
| ADMIN-FR-009 | System SHALL allow admins to modify subscription token allotments and pricing | P1 | 5 | S5.06 |
| ADMIN-FR-010 | System SHALL display token consumption analytics (per-user and aggregate) | P1 | 5 | S5.07 |
| ADMIN-FR-011 | System SHALL display generation analytics and peak usage periods for TTS workloads | P1 | 5 | S5.08 |
| ADMIN-FR-012 | System SHALL display storage usage and retention policy settings | P1 | 5 | S5.09 |
| ADMIN-FR-013 | System SHALL allow admins to trigger manual storage cleanup | P2 | 5 | S5.09 |
| ADMIN-FR-014 | System SHALL display operational health metrics (error rates, latency, uptime) | P1 | 5 | S5.10 |

---

## 7. UI - User Interface and Experience

### 7.1 Requirements

| ID | Requirement | Priority | Phase | Sprint |
|----|-------------|----------|-------|--------|
| UI-FR-001 | System SHALL render a responsive layout for desktop and mobile | P0 | 1 | S1.08 |
| UI-FR-002 | System SHALL maintain a consistent product theme and design token system | P0 | 1 | S1.02 |
| UI-FR-003 | System SHALL use approved typography system for headings and body text | P0 | 1 | S1.02 |
| UI-FR-004 | System SHALL provide clear loading states during async operations | P0 | 2 | S2.09 |
| UI-FR-005 | System SHALL provide toast notifications for success, error, and warning events | P0 | 2 | S2.09 |
| UI-FR-006 | System SHALL implement keyboard accessibility for interactive components | P1 | 6 | S6.07 |
| UI-FR-007 | System SHALL satisfy WCAG 2.1 AA accessibility targets | P1 | 6 | S6.07 |
| UI-FR-008 | System SHALL provide a product landing page with TTS value proposition and pricing | P1 | 6 | S6.08 |

---

## 8. Traceability Matrix

| Requirement Group | Count | Active Phase | Priority Breakdown |
|-------------------|------:|--------------|--------------------|
| AUTH | 10 | Phase 1 and 5 | P0: 8, P1: 2 |
| SUB | 14 | Phase 2 | P0: 9, P1: 4, P2: 1 |
| TTS | 14 | Phase 2 | P0: 11, P1: 1, P2: 0 |
| STORE | 7 | Phase 2 | P0: 6, P1: 1 |
| ADMIN | 14 | Phase 5 | P0: 7, P1: 6, P2: 1 |
| UI | 8 | Phase 1, 2, and 6 | P0: 5, P1: 3 |
| TOTAL | 67 | Active phases only | P0: 46, P1: 17, P2: 4 |

---

## 9. Document References

| Document | Relevance |
|----------|-----------|
| [02 - System Architecture](./02-SYSTEM-ARCHITECTURE.md) | Technical implementation strategy |
| [03 - SDLC Plan](./03-SDLC-PLAN.md) | Active sprint and phase assignments |
| [05 - Non-Functional Requirements](./05-NON-FUNCTIONAL-REQUIREMENTS.md) | Quality attributes |
| [07 - Database Schema](./07-DATABASE-SCHEMA.md) | Data model support |
| [08 - API Specification](./08-API-SPECIFICATION.md) | API contracts for in-scope features |
