# 11 — Security Design

> **Document ID:** VOXORA-SEC-001  
> **Version:** 1.0.0  
> **Status:** Draft  
> **Owner:** Engineering  
> **Last Updated:** 2026-04-17

---

## 1. Security Overview

| Objective | Approach |
|-----------|----------|
| Authentication | Firebase Google OAuth → Supabase session (JWT) |
| Authorization | 3-layer RBAC enforced at DB (RLS), Edge Proxy, UI |
| Data Protection | Supabase managed encryption at rest, TLS in transit |
| API Security | Rate limiting, CORS, CSP headers, input validation |
| Storage Security | Signed URLs only, time-limited access, no public buckets |
| Provider Security | API keys in env vars (Vercel encrypted), never exposed client-side |
| Token Integrity | Atomic DB transactions, immutable ledger |

---

## 2. Authentication Flow

### 2.1 Firebase → Supabase Token Exchange

1. Client signs in with Google via Firebase Auth.
2. Client receives a Firebase ID token.
3. Client sends `POST /api/auth/firebase-exchange` with `{ idToken }`.
4. API route exchanges the token with Supabase using `supabase.auth.signInWithIdToken(...)`.
5. API returns session tokens (`access_token`, `refresh_token`, `expires_in`).
6. Client calls `supabase.auth.setSession(...)` with returned tokens.
7. Supabase helpers persist auth via `httpOnly` cookies; `src/proxy.ts` refreshes/validates session on navigation.
8. Subsequent app and API requests authenticate via the Supabase cookie-backed session.

### 2.2 Session Management

| Property | Value |
|----------|-------|
| Token Type | Supabase JWT |
| Access Token Lifetime | 1 hour |
| Refresh Token Lifetime | 7 days |
| Storage | `httpOnly`, `Secure`, `SameSite=Lax` cookie |
| Refresh | Auto-refresh via Supabase client (silent) |
| Logout | Clear cookie + `supabase.auth.signOut()` |

### 2.3 Session Cookie Configuration

```typescript
// Set via Next.js proxy or API route
const cookieOptions = {
  name: 'sb-session',
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 7 * 24 * 60 * 60, // 7 days
};
```

---

## 3. Authorization

### 3.1 Three-Layer Enforcement

| Layer | Technology | Purpose |
|-------|------------|---------|
| **Layer 1: Database** | Supabase RLS | Prevents data access at the SQL level |
| **Layer 2: Edge Proxy** | Next.js proxy | Blocks unauthorized route access |
| **Layer 3: UI** | React conditional rendering | Hides unauthorized elements |

See [06 — Role Authority Matrix](./06-ROLE-AUTHORITY-MATRIX.md) for complete permission definitions.

### 3.2 Edge Authorization

```typescript
// src/proxy.ts — simplified pattern
export async function proxy(request: NextRequest) {
  const { supabase, response, user } = await updateSession(request);
  const { pathname } = request.nextUrl;

  if (isPublicRoute(pathname)) {
    return response;
  }

  if (!user) {
    return isApiRoute(pathname)
      ? NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED' } }, { status: 401 })
      : NextResponse.redirect(new URL('/login', request.url));
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, status')
    .eq('id', user.id)
    .single();

  if (profile?.status !== 'active') {
    return isApiRoute(pathname)
      ? NextResponse.json({ success: false, error: { code: 'ACCOUNT_DISABLED' } }, { status: 403 })
      : NextResponse.redirect(new URL('/suspended', request.url));
  }

  if (isAdminRoute(pathname) && profile?.role !== 'admin') {
    return isApiRoute(pathname)
      ? NextResponse.json({ success: false, error: { code: 'FORBIDDEN' } }, { status: 403 })
      : NextResponse.redirect(new URL('/dashboard', request.url));
  }

  return response;
}
```

### 3.3 API Route Authorization

```typescript
// src/lib/auth/api-guard.ts — route handler helper
export async function requireAuth(): Promise<AuthResult> {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return unauthorizedResponse;

  const profile = await resolveProfile(user.id);
  if (!profile || profile.status !== 'active') return forbiddenResponse;

  return {
    user: { id: user.id, email: user.email ?? '', role: profile.role, displayName: profile.display_name },
    profile,
    error: null,
  };
}

export async function requireAdmin(): Promise<AuthResult> {
  const auth = await requireAuth();
  if (auth.error) return auth;
  if (auth.user.role !== 'admin') return forbiddenResponse;
  return auth;
}
```

---

## 4. Row-Level Security (RLS)

### 4.1 Policy Pattern

Every table has RLS enabled. Policies follow this naming convention:

```
{table}_{role}_{operation}
```

### 4.2 Core Policies

#### profiles

```sql
-- Users read own profile
CREATE POLICY profiles_user_select ON profiles
  FOR SELECT USING (auth.uid() = id);

-- Users update own profile (cannot change role or status)
CREATE POLICY profiles_user_update ON profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = (SELECT role FROM profiles WHERE id = auth.uid())
    AND status = (SELECT status FROM profiles WHERE id = auth.uid())
  );

-- Admins read all profiles
CREATE POLICY profiles_admin_select ON profiles
  FOR SELECT USING (public.is_admin());

-- Admins update any profile
CREATE POLICY profiles_admin_update ON profiles
  FOR UPDATE USING (public.is_admin());
```

#### subscriptions

```sql
-- Users read own subscription
CREATE POLICY subscriptions_user_select ON subscriptions
  FOR SELECT USING (auth.uid() = user_id);

-- Admins read/update all subscriptions
CREATE POLICY subscriptions_admin_all ON subscriptions
  FOR ALL USING (public.is_admin());
```

#### tts_jobs

```sql
-- Users can read and create their own jobs
CREATE POLICY tts_jobs_user_select ON tts_jobs
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY tts_jobs_user_insert ON tts_jobs
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Users can update only their own pending/in-progress jobs
CREATE POLICY tts_jobs_user_update ON tts_jobs
  FOR UPDATE USING (auth.uid() = user_id);

-- Admins can read and manage all jobs
CREATE POLICY tts_jobs_admin_all ON tts_jobs
  FOR ALL USING (public.is_admin());
```

#### provider_config / provider_health

```sql
-- Admins only
CREATE POLICY provider_config_admin ON provider_config
  FOR ALL USING (public.is_admin());

CREATE POLICY provider_health_admin ON provider_health
  FOR SELECT USING (public.is_admin());
```

`public.is_admin()` is implemented as a `SECURITY DEFINER` helper and requires both `role = 'admin'` and `status = 'active'`.

---

## 5. Rate Limiting

### 5.1 Limits

| Scope | Limit | Window | Identifier |
|-------|-------|--------|------------|
| General API | 60 requests | 1 minute | User ID |
| TTS Generation | 10 requests | 1 minute | User ID |
| Job Status Polling | 30 requests | 1 minute | User ID |
| Auth Exchange | 10 requests | 1 minute | IP address |
| Admin Endpoints | 120 requests | 1 minute | User ID |

### 5.2 Implementation

Since Vercel free tier lacks built-in rate limiting and we have no Redis, implement via Supabase:

```typescript
// lib/rate-limit.ts — Database-backed rate limiter
async function checkRateLimit(
  userId: string,
  scope: string,
  limit: number,
  windowSec: number
): Promise<{ allowed: boolean; remaining: number; resetAt: Date }> {
  const windowStart = new Date(Date.now() - windowSec * 1000);

  // Count recent requests for this user+scope
  const { count } = await supabase
    .from('usage_logs')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', windowStart.toISOString());

  const remaining = Math.max(0, limit - (count ?? 0));
  const allowed = remaining > 0;

  return { allowed, remaining, resetAt: new Date(Date.now() + windowSec * 1000) };
}
```

### 5.3 Response Headers

```
X-RateLimit-Limit: 60
X-RateLimit-Remaining: 45
X-RateLimit-Reset: 1706000000
Retry-After: 30        (only when rate limited)
```

---

## 6. Input Validation

### 6.1 Text Input

| Rule | Constraint |
|------|-----------|
| Min length | 1 character |
| Max length | 5,000 characters |
| Encoding | UTF-8 only |
| Sanitization | Strip HTML tags, control characters |
| Injection prevention | Parameterized queries (Supabase SDK handles this) |

### 6.2 File Upload

| Rule | Constraint |
|------|-----------|
| Active scope | No end-user media upload endpoints in TTS-only runtime |
| Operational uploads | Admin-only configuration import (if enabled) |
| Validation | Enforce MIME, size, and schema checks at route boundary |
| Filename | Sanitized, auto-generated UUID-based names |

### 6.3 Schema Validation

Use Zod for request body validation on all API routes:

```typescript
import { z } from 'zod';

const ttsGenerateSchema = z.object({
  text: z.string().min(1).max(5000).transform(sanitizeHtml),
  format: z.enum(['mp3', 'wav']).default('mp3'),
  language: z.string().max(20).default('en-US'),
  voice_id: z.string().max(100).nullable().default(null),
});
```

---

## 7. HTTP Security Headers

Applied via `next.config.js` security headers:

```typescript
const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://apis.google.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' https://*.googleusercontent.com data:",
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.googleapis.com",
      "frame-src https://accounts.google.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-XSS-Protection', value: '1; mode=block' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=31536000; includeSubDomains',
  },
];
```

---

## 8. CORS Configuration

```typescript
// next.config.js
const corsHeaders = {
  'Access-Control-Allow-Origin': process.env.NEXT_PUBLIC_APP_URL,
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Requested-With',
  'Access-Control-Max-Age': '86400',
};
```

No wildcard origins. Only the deployed app URL is allowed.

---

## 9. Storage Security

### 9.1 Bucket Policies

All Supabase Storage buckets are **private** (no public access).

| Bucket | Access |
|--------|--------|
| `audio` | Owner read via signed URL; admin read all |
| `tmp` | Server-side only; cleaned by cron |

### 9.2 Signed URLs

```typescript
// Generate a time-limited signed URL
const { data } = await supabase.storage
  .from('audio')
  .createSignedUrl(path, 3600); // 1 hour expiry
```

| Property | Value |
|----------|-------|
| Default Expiry | 1 hour |
| Max Expiry | 24 hours |
| Scope | Single file per URL |
| No Reuse | New URL per download request |

---

## 10. Provider API Key Security

| Rule | Implementation |
|------|---------------|
| Storage | Vercel environment variables (encrypted at rest) |
| Access | Server-side only (`process.env.PROVIDER_*`) |
| Client Exposure | **NEVER** — no `NEXT_PUBLIC_` prefix for provider keys |
| Rotation | Manual rotation via Vercel dashboard; document rotation procedure |
| Logging | API keys redacted from all log output |

---

## 11. Token Abuse Prevention

| Threat | Mitigation |
|--------|-----------|
| Token balance manipulation | Atomic DB transactions (PostgreSQL `FOR UPDATE` lock) |
| Replay attacks | Idempotency keys on generation requests |
| Race condition (double-spend) | `FOR UPDATE` row-level lock on subscription during deduction |
| Fraudulent refund | Refunds only triggered by server on verified failure |
| Account sharing | Rate limits per user; anomaly detection (future) |
| Automated abuse | CAPTCHA on auth (future); rate limits; IP tracking |

---

## 12. Threat Model (STRIDE)

| Threat | Category | Impact | Likelihood | Mitigation |
|--------|----------|--------|------------|-----------|
| Stolen JWT | Spoofing | High | Medium | Short expiry (1h), httpOnly cookies, refresh rotation |
| SQL injection | Tampering | Critical | Low | Parameterized queries (Supabase SDK), RLS |
| Token balance tampering | Tampering | High | Low | Server-side only operations, atomic transactions |
| Credential leak in logs | Info Disclosure | High | Medium | Redact all secrets from logs |
| DoS via TTS generation | Denial of Service | Medium | High | Rate limits, pre-deduction, circuit breaker |
| Admin privilege escalation | Elevation | Critical | Low | RLS prevents self-promotion, role column locked |
| XSS via display name | Tampering | Medium | Medium | Input sanitization, CSP, React auto-escaping |
| File upload malware | Tampering | High | Medium | MIME validation, magic byte check, no execution |

---

## 13. Security Checklist (Per Sprint)

- [ ] All new API routes validate input with Zod schema
- [ ] All new API routes require authentication (or explicitly exempt)
- [ ] All new DB tables have RLS enabled with policies
- [ ] No secrets in client-side code or `NEXT_PUBLIC_` env vars
- [ ] File uploads validate MIME type by magic bytes
- [ ] New dependencies audited (`npm audit`)
- [ ] Security headers tested on new pages
- [ ] Error messages do not leak internal details

---

## 14. Document References

| Document | Relevance |
|----------|-----------|
| [05 — Non-Functional Requirements](./05-NON-FUNCTIONAL-REQUIREMENTS.md) | Security NFRs (SEC-01 through SEC-15) |
| [06 — Role Authority Matrix](./06-ROLE-AUTHORITY-MATRIX.md) | RBAC and enforcement layers |
| [07 — Database Schema](./07-DATABASE-SCHEMA.md) | RLS-enabled tables |
| [08 — API Specification](./08-API-SPECIFICATION.md) | Endpoints requiring security |
| [10 — Provider Integration Guide](./10-PROVIDER-INTEGRATION-GUIDE.md) | Provider key management |
