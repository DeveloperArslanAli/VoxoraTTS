# 06 - Role Authority Matrix

> Document ID: VOXORA-RAM-001  
> Version: 2.0.0  
> Status: Active  
> Owner: Product and Engineering  
> Last Updated: 2026-04-17  
> Scope: TTS-only production access model

---

## 1. Overview

Voxora uses a two-role RBAC model for active production scope:

1. User
2. Admin

Access is enforced at three layers:

1. Database layer (Supabase RLS)
2. Middleware/API layer (Next.js route and handler guards)
3. UI layer (role-aware rendering)

Archived non-TTS feature tracks are not part of active permission design.

---

## 2. Role Definitions

| Role | Code | Description | Assignment |
|------|------|-------------|------------|
| User | user | Standard platform user with access to TTS generation and self-service account functions | Default on first sign-in |
| Admin | admin | Platform operator with user, plan, provider, and analytics management permissions | Manually assigned by an existing Admin or auto-promoted via configured admin email allowlist |

### 2.1 Role Hierarchy

```
Admin
  |
  |-- All User permissions
  |-- User management
  |-- Provider configuration
  |-- Subscription plan control
  |-- Analytics and operational dashboards

User
  |
  |-- TTS generation
  |-- Profile management
  |-- Usage and token history
  |-- Audio download and replay
```

---

## 3. Permission Matrix

### 3.1 Core User Features

| Permission | User | Admin |
|-----------|------|-------|
| Sign in via Google OAuth | Yes | Yes |
| View own profile | Yes | Yes |
| Edit own profile | Yes | Yes |
| View own token balance | Yes | Yes |
| View own usage history | Yes | Yes |
| Generate TTS from text | Yes | Yes |
| Poll own TTS job status | Yes | Yes |
| Download generated audio | Yes | Yes |
| Delete own generated audio entries | Yes | Yes |

### 3.2 Admin Features

| Permission | User | Admin |
|-----------|------|-------|
| Access admin dashboard | No | Yes |
| View all users | No | Yes |
| Search and filter users | No | Yes |
| Change user role | No | Yes |
| Enable or disable user accounts | No | Yes |
| View provider health dashboard | No | Yes |
| Configure provider routing weights | No | Yes |
| Enable or disable providers | No | Yes |
| Override circuit breaker state | No | Yes |
| Edit subscription plan token settings | No | Yes |
| View platform usage analytics | No | Yes |
| View storage bucket usage dashboard | No | Yes |
| Edit storage retention policies | No | Yes |
| Trigger manual cleanup operation | No | Yes |

---

## 4. Enforcement Layers

### 4.1 Layer 1 - Database (Supabase RLS)

| Table | User Policy | Admin Policy |
|-------|------------|--------------|
| profiles | SELECT and UPDATE own row only | SELECT and UPDATE all rows |
| subscriptions | SELECT own row only | SELECT and UPDATE all rows |
| usage_logs | SELECT own rows only | SELECT all rows |
| audio_files | SELECT own rows only | SELECT all rows |
| provider_config | No direct access | SELECT and UPDATE all rows |
| provider_health | No direct access | SELECT all rows |
| storage_retention_policies | No direct access | SELECT and UPDATE all rows |
| plans | SELECT all rows | SELECT and UPDATE all rows |
| credit_transactions | SELECT own rows only | SELECT all rows |

### 4.2 Layer 2 - Middleware and API Guards

| Route Pattern | Required Role | Unauthorized Action |
|---------------|---------------|---------------------|
| / | Public | Allow |
| /login | Public | Allow |
| /dashboard/* | User or Admin | Redirect to /login |
| /generate/* | User or Admin | Redirect to /login |
| /history/* | User or Admin | Redirect to /login |
| /settings/* | User or Admin | Redirect to /login |
| /admin/* | Admin only | Redirect to /dashboard |
| /api/auth/* | Public | 401 only for malformed requests |
| /api/tts/* | User or Admin | 401 Unauthorized |
| /api/subscriptions/* | User or Admin | 401 Unauthorized |
| /api/profile/* | User or Admin | 401 Unauthorized |
| /api/admin/* | Admin only | 403 Forbidden |

### 4.3 Layer 3 - UI Controls

| UI Element | User | Admin |
|-----------|------|-------|
| Sidebar: Dashboard | Visible | Visible |
| Sidebar: Generate | Visible | Visible |
| Sidebar: History | Visible | Visible |
| Sidebar: Admin tools | Hidden | Visible |
| Header: Token balance | Visible | Visible |
| Header: Admin badge | Hidden | Visible |

---

## 5. Role Assignment and Lifecycle

### 5.1 Initial Assignment

| Event | Action |
|-------|--------|
| First Google sign-in | Create profiles record with role user |
| First admin bootstrap | Manual update in secure admin workflow |

### 5.2 Role Changes

| Action | Allowed Actor | Notes |
|--------|---------------|-------|
| Promote user to admin | Admin | Logged audit event required |
| Demote admin to user | Admin | Cannot remove last active admin |
| Self-promotion | Not allowed | Blocked by RLS and API validation |

### 5.3 Account Status

| Status | Effect |
|--------|--------|
| active | Full access per role |
| disabled | Sign-in blocked, sessions invalidated, API access denied |

---

## 6. API Authorization Matrix

| Endpoint | Method | User | Admin |
|----------|--------|------|-------|
| POST /api/auth/firebase-exchange | POST | Yes | Yes |
| POST /api/auth/refresh | POST | Yes | Yes |
| POST /api/auth/logout | POST | Yes | Yes |
| GET /api/profile | GET | Own profile | Any profile via admin filters |
| PATCH /api/profile | PATCH | Own profile | Own profile |
| GET /api/subscriptions/current | GET | Own subscription | Any subscription via admin routes |
| GET /api/subscriptions/usage | GET | Own usage | Any usage via admin routes |
| POST /api/tts/generate | POST | Yes | Yes |
| GET /api/tts/status/:id | GET | Own jobs | Any job |
| GET /api/tts/history | GET | Own history | Any history via admin routes |
| GET /api/admin/users | GET | No | Yes |
| PATCH /api/admin/users/:id | PATCH | No | Yes |
| GET /api/admin/providers | GET | No | Yes |
| PATCH /api/admin/providers/:id | PATCH | No | Yes |
| GET /api/admin/analytics/* | GET | No | Yes |
| GET /api/admin/storage | GET | No | Yes |
| GET /api/admin/storage/:bucket | GET | No | Yes |
| DELETE /api/admin/storage/:bucket | DELETE | No | Yes |
| GET /api/admin/storage/:bucket/cleanup | GET | No | Yes |
| POST /api/admin/storage/:bucket/cleanup | POST | No | Yes |
| GET /api/admin/storage/retention | GET | No | Yes |
| PUT /api/admin/storage/retention | PUT | No | Yes |

---

## 7. Future Role Expansion (Optional)

Future role additions remain possible (for example, team roles), but no expansion is currently planned in the active TTS-only scope.

---

## 8. Document References

| Document | Relevance |
|----------|-----------|
| [02 - System Architecture](./02-SYSTEM-ARCHITECTURE.md) | Where RBAC is enforced in runtime layers |
| [04 - Functional Requirements](./04-FUNCTIONAL-REQUIREMENTS.md) | Feature scope tied to permissions |
| [07 - Database Schema](./07-DATABASE-SCHEMA.md) | RLS foundations and role fields |
| [08 - API Specification](./08-API-SPECIFICATION.md) | Per-endpoint authorization rules |
| [11 - Security Design](./11-SECURITY-DESIGN.md) | Security policy implementation details |
