# 14 — Glossary

> **Document ID:** VOXORA-GLOSS-001  
> **Version:** 1.0.0  
> **Status:** Draft  
> **Owner:** Engineering  
> **Last Updated:** 2026-02-23

---

## Domain Terms

| Term | Definition |
|------|-----------|
| **Voxora** | The TTS platform product name. |
| **Generation** | A single request to convert text into audio. Each generation consumes tokens. |
| **Token** | The unit of consumption. 1 token = 4 characters of input text. Calculated as `CEIL(char_count / 4)`. |
| **Token Balance** | The number of tokens remaining in a user's current billing cycle. |
| **Pre-Deduction** | Tokens are deducted before the generation request is sent to the provider. Refunded on failure. |
| **Billing Cycle** | Monthly period (anchored to subscription start day) after which token balance resets. No rollover. |
| **Plan** | A subscription tier. Currently: **Basic** (2,000 PKR / 10K tokens) and **Premium** (5,600 PKR / 30K tokens). |
| **TTS Job** | A persisted generation record used for status tracking, history, and retries. |
| **Provider Fallback** | Automatic retry with another provider when the first provider fails. |
| **Signed URL** | A time-limited, pre-authenticated URL for accessing a private file in Supabase Storage. Default: 1 hour. |

---

## Technical Terms

| Term | Definition |
|------|-----------|
| **Provider** | An external TTS API service (e.g., ElevenLabs, OpenAI TTS, Google Cloud TTS) that performs the actual speech synthesis. |
| **Provider Plugin** | A TypeScript class implementing the `ITTSProvider` interface — the adapter between Voxora and a specific TTS API. |
| **Provider Router** | The component that selects which provider handles a request based on capability, quality tier, circuit state, priority, and weight. |
| **Orchestrator** | The core service coordinating token deduction → provider routing → generation → storage → response. |
| **Circuit Breaker** | A resilience pattern that stops routing to a failing provider. States: **Closed** (normal), **Open** (blocking), **Half-Open** (testing recovery). |
| **Quality Tier** | Provider routing filter: `standard` (Basic plan) or `high` (Premium plan). |
| **Weight** | An integer (0–100+) determining a provider's traffic share within the same priority level. |
| **Priority** | An integer determining fallback order. Lower = tried first (1 = primary, 2 = secondary, etc.). |
| **Health Check** | A lightweight API call to a provider to verify it is reachable and responsive. |
| **RLS** | Row-Level Security — Supabase/PostgreSQL feature that restricts which rows a user can access based on policies. |
| **JWT** | JSON Web Token — the access token format used by Supabase Auth for API authentication. |
| **RBAC** | Role-Based Access Control — authorization model. Voxora uses 2 roles: User and Admin. |
| **Idempotency Key** | A unique identifier sent with a request to prevent duplicate processing (e.g., double token deduction). |
| **Async Job Pattern** | Submit a generation request → receive a job ID → poll (or subscribe via Realtime) for status updates → download result when complete. Required because Vercel functions timeout at 10 seconds. |
| **Edge Function** | Supabase serverless function running on Deno. Used sparingly; most logic runs in Next.js API routes. |
| **Cron Job** | A scheduled task. Vercel Hobby allows 2 cron jobs: keep-alive (daily) and cleanup (daily). |
| **Seed Data** | Initial data inserted into the database: plan definitions, default provider configs, test users (dev only). |
| **Migration** | A versioned SQL file that modifies the database schema. Managed by Supabase CLI. |

---

## Abbreviations

| Abbreviation | Full Form |
|-------------|-----------|
| **TTS** | Text-to-Speech |
| **API** | Application Programming Interface |
| **JWT** | JSON Web Token |
| **RLS** | Row-Level Security |
| **RBAC** | Role-Based Access Control |
| **CRUD** | Create, Read, Update, Delete |
| **CORS** | Cross-Origin Resource Sharing |
| **CSP** | Content Security Policy |
| **SSR** | Server-Side Rendering |
| **RSC** | React Server Components |
| **FCP** | First Contentful Paint |
| **LCP** | Largest Contentful Paint |
| **CLS** | Cumulative Layout Shift |
| **WCAG** | Web Content Accessibility Guidelines |
| **CI/CD** | Continuous Integration / Continuous Deployment |
| **E2E** | End-to-End (testing) |
| **MSW** | Mock Service Worker |
| **PKR** | Pakistani Rupee |
| **MAU** | Monthly Active Users |
| **P50/P95** | 50th / 95th percentile (latency measurement) |
| **DoD** | Definition of Done |
| **SDLC** | Software Development Life Cycle |
| **NFR** | Non-Functional Requirement |
| **FR** | Functional Requirement |
| **ERD** | Entity Relationship Diagram |
| **UUID** | Universally Unique Identifier |
| **SSML** | Speech Synthesis Markup Language |
| **MIME** | Multipurpose Internet Mail Extensions |
| **DNS** | Domain Name System |
| **TLS** | Transport Layer Security |
| **XSS** | Cross-Site Scripting |
| **CSRF** | Cross-Site Request Forgery |
| **DoS** | Denial of Service |
| **STRIDE** | Spoofing, Tampering, Repudiation, Information Disclosure, Denial of Service, Elevation of Privilege |

---

## Document References

| Document | Relevance |
|----------|-----------|
| [01 — Master Vision](./01-MASTER-VISION.md) | Business terms and product vision |
| [02 — System Architecture](./02-SYSTEM-ARCHITECTURE.md) | Technical architecture terms |
| [10 — Provider Integration Guide](./10-PROVIDER-INTEGRATION-GUIDE.md) | Provider-specific terminology |
