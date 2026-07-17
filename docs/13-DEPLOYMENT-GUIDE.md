# 13 — Deployment Guide

> **Document ID:** VOXORA-DEPLOY-001  
> **Version:** 1.0.0  
> **Status:** Draft  
> **Owner:** Engineering / DevOps  
> **Last Updated:** 2026-02-23

---

## 1. Infrastructure Overview

| Service | Provider | Plan | Purpose |
|---------|----------|------|---------|
| **Hosting** | Vercel | Hobby (Free) | Next.js app, API routes, cron jobs |
| **Database** | Supabase | Free | PostgreSQL, Auth, Storage, Realtime |
| **OAuth** | Firebase | Spark (Free) | Google sign-in only |
| **DNS** | Vercel | Included | Custom domain (optional) |
| **CI/CD** | GitHub Actions | Free (2000 min/month) | Lint, test, build, deploy |

### Free-Tier Limits

| Resource | Limit | Mitigation |
|----------|-------|-----------|
| Vercel Bandwidth | 100 GB/month | Audio served via Supabase Storage signed URLs |
| Vercel Function Timeout | 10 seconds | Async TTS pattern (submit → poll → deliver) |
| Vercel Cron Jobs | 2 slots | Slot 1: keep-alive, Slot 2: cleanup |
| Supabase DB | 500 MB | Data retention policies (30/90 day) |
| Supabase Storage | 1 GB | File expiry + cleanup cron |
| Supabase Edge Functions | 500K invocations/month | Route through Next.js API, not Edge Functions |
| Supabase Realtime | 200 connections | Sufficient for 1000 MAU |
| Supabase Auto-Pause | After 1 week inactivity | Daily keep-alive cron prevents pause |
| Firebase Auth | Unlimited (Google) | No limit concerns |

---

## 2. Supabase Setup

### 2.1 Project Creation

1. Go to [supabase.com](https://supabase.com) → New Project
2. Select region closest to target users
3. Set a strong database password (store securely)
4. Note the project URL and anon key

### 2.2 Database Migrations

```bash
# Install Supabase CLI
npm install -g supabase

# Link to remote project
supabase link --project-ref <project-id>

# Apply all migrations
supabase db push

# Or reset (destructive — dev only)
supabase db reset
```

Migration files live in `supabase/migrations/` and run in alphabetical order.

### 2.3 Storage Buckets

Create via Supabase Dashboard or migration:

```sql
-- Create storage buckets (run once)
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('audio', 'audio', false),
  ('tmp', 'tmp', false);
```

### 2.4 Storage Policies

```sql
-- Users can read own audio files
CREATE POLICY audio_user_select ON storage.objects
  FOR SELECT USING (
    bucket_id = 'audio'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- Temporary files are server-managed only
CREATE POLICY tmp_service_role_only ON storage.objects
  FOR ALL USING (bucket_id = 'tmp' AND auth.role() = 'service_role');

-- Similar policies can be added for additional private buckets if needed
```

### 2.5 Enable Realtime

In Supabase Dashboard → Database → Replication:
- Enable Realtime for `usage_logs` table (for TTS job status)

### 2.6 Auth Configuration

In Supabase Dashboard → Authentication → Providers:
- Enable Google provider
- Set Google Client ID and Secret (from Firebase project)
- Or use Firebase token exchange pattern (see Security Design doc)

---

## 3. Firebase Setup

### 3.1 Project Creation

1. Go to [Firebase Console](https://console.firebase.google.com) → Add Project
2. Create project (Google Analytics optional — skip for simplicity)
3. Enable Authentication → Sign-in method → Google

### 3.2 Configuration

1. Go to Project Settings → General → Your Apps → Add Web App
2. Register app and copy config:

```typescript
// Firebase client config (safe for client-side)
const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project",
  // Only these 3 fields needed for auth-only usage
};
```

3. Go to Project Settings → Service Accounts → Generate New Private Key
4. Download JSON — used for server-side token verification

### 3.3 Environment Variables

```bash
# Client-side (NEXT_PUBLIC_ prefix)
NEXT_PUBLIC_FIREBASE_API_KEY=AIza...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your-project

# Server-side (Firebase Admin — for token verification)
FIREBASE_PROJECT_ID=your-project
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxx@your-project.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n..."
```

### 3.4 Admin Bootstrap Credentials (Dev/Stage)

Admin access uses Google OAuth identity plus RBAC role assignment.

There is no static admin password stored in this application.

1. Sign in once via `/login` with the Google account that should become admin.
2. Promote that account with the built-in admin script:

```bash
npm run admin:grant -- your-google-email@example.com
```

Alternative flag form:

```bash
npm run admin:grant -- --email your-google-email@example.com
```

If your shell mangles forwarded npm flags, run the script directly:

```bash
node scripts/admin/grant-admin.mjs --email your-google-email@example.com
```

Alternative (if you already have the Supabase user id):

```bash
npm run admin:grant -- --user-id <supabase-user-uuid>
```

Resulting admin credentials model:

- Login method: Google OAuth
- Username/Email: promoted Google account email
- Password: Managed by Google (not stored in Voxora)

---

## 4. Vercel Setup

### 4.1 Project Connection

1. Push code to GitHub repository
2. Go to [vercel.com](https://vercel.com) → Import Project → Select repo
3. Framework: Next.js (auto-detected)
4. Root Directory: `.` (default)
5. Build Command: `next build` (default)
6. Output Directory: `.next` (default)

### 4.2 Environment Variables

Set all env vars in Vercel Dashboard → Project Settings → Environment Variables:

| Variable | Scope | Description |
|----------|-------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Client | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client | Supabase anonymous key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server | Supabase service role key (admin access) |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Client | Firebase API key |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Client | Firebase auth domain |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Client | Firebase project ID |
| `FIREBASE_PROJECT_ID` | Server | Firebase Admin project ID |
| `FIREBASE_CLIENT_EMAIL` | Server | Firebase Admin client email |
| `FIREBASE_PRIVATE_KEY` | Server | Firebase Admin private key |
| `TTS_PRIMARY_API_KEY` | Server | Primary TTS provider key |
| `TTS_PRIMARY_API_URL` | Server | Primary TTS provider base URL |
| `TTS_PRIMARY_MODEL_STANDARD` | Server | Standard-quality primary model |
| `TTS_PRIMARY_MODEL_HIGH` | Server | High-quality primary model |
| `TTS_BACKUP_API_KEY` | Server | Backup TTS provider key |
| `TTS_BACKUP_API_URL` | Server | Backup TTS provider base URL |
| `TTS_BACKUP_MODEL_STANDARD` | Server | Standard-quality backup model |
| `TTS_BACKUP_MODEL_HIGH` | Server | High-quality backup model |
| `CRON_SECRET` | Server | Secret for cron job authentication |
| `NEXT_PUBLIC_APP_URL` | Client | Deployed app URL (for CORS) |

### 4.3 Cron Jobs

Configure in `vercel.json`:

```json
{
  "crons": [
    {
      "path": "/api/cron/keep-alive",
      "schedule": "0 6 * * *"
    },
    {
      "path": "/api/cron/cleanup",
      "schedule": "0 3 * * *"
    }
  ]
}
```

| Cron | Schedule | Purpose |
|------|----------|---------|
| Keep-Alive | Daily 06:00 UTC | Prevent Supabase auto-pause |
| Cleanup | Daily 03:00 UTC | Delete expired files, old logs, health records + monthly token reset check |

### 4.4 Deployment Hooks

- **Production:** Auto-deploys from `main` branch
- **Preview:** Auto-deploys from pull request branches
- **Rollback:** One-click in Vercel dashboard

### 4.5 Pre-Deployment Gate

Run this command before promoting any change to production:

```bash
npm run verify:prod
```

This command validates docs integrity, RBAC/security, TTS-only scope guards, static quality, tests, full production build integrity, and route-runtime coverage.

---

## 5. CI/CD Pipeline

### 5.1 GitHub Actions Workflow

```yaml
# .github/workflows/ci.yml
name: CI

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  production-readiness:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'
      - run: npm ci
      - run: npm run verify:prod
        env:
          NEXT_PUBLIC_SUPABASE_URL: https://placeholder.supabase.co
          NEXT_PUBLIC_SUPABASE_ANON_KEY: placeholder-anon-key
          SUPABASE_SERVICE_ROLE_KEY: placeholder-service-role-key
          NEXT_PUBLIC_FIREBASE_API_KEY: placeholder-api-key
          NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: placeholder.firebaseapp.com
          NEXT_PUBLIC_FIREBASE_PROJECT_ID: placeholder-project
          NEXT_PUBLIC_FIREBASE_APP_ID: placeholder-app-id
          NEXT_PUBLIC_APP_URL: https://placeholder.vercel.app
          TTS_PRIMARY_API_KEY: placeholder-primary-key
          TTS_BACKUP_API_KEY: placeholder-backup-key
          CRON_SECRET: placeholder-cron-secret
```

### 5.2 Branch Strategy

| Branch | Purpose | Deploy Target |
|--------|---------|---------------|
| `main` | Production | Vercel Production |
| `develop` | Integration | — (CI only) |
| `feature/*` | Feature work | Vercel Preview (on PR) |
| `hotfix/*` | Urgent fixes | PR → main → Production |

### 5.3 Release Process

1. Feature branches merge into `develop`
2. `develop` merges into `main` when sprint is complete
3. Vercel auto-deploys `main` to production
4. Tag release: `git tag v1.x.x && git push --tags`

---

## 6. Environment Matrix

| Variable | Local Dev | Preview | Production |
|----------|-----------|---------|------------|
| Supabase | Local (`supabase start`) | Staging project | Production project |
| Firebase | Dev project | Staging project | Production project |
| Providers | Mock (MSW) or dev keys | Dev keys | Production keys |
| CRON_SECRET | `dev-secret` | Random | Random (strong) |
| APP_URL | `http://localhost:3000` | Preview URL | `https://voxora.app` |

---

## 7. Local Development

### 7.1 Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| Node.js | 20 LTS | [nodejs.org](https://nodejs.org) |
| npm | 10+ | Included with Node.js |
| Supabase CLI | Latest | `npm install -g supabase` |
| Docker | Latest | Required by Supabase CLI |

### 7.2 Getting Started

```bash
# 1. Clone repository
git clone <repo-url>
cd voxora-tts

# 2. Install dependencies
npm install

# 3. Copy environment template
cp .env.example .env.local

# 4. Start local Supabase
supabase start
# Note the API URL and anon key from output

# 5. Apply migrations and seed data
supabase db reset

# 6. Update .env.local with local Supabase URLs

# 7. Start dev server
npm run dev

# 8. Open http://localhost:3000
```

### 7.3 `.env.example`

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<from supabase start>
SUPABASE_SERVICE_ROLE_KEY=<from supabase start>

# Firebase
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=

# TTS Providers
TTS_PRIMARY_API_KEY=
TTS_PRIMARY_API_URL=https://api.openai.com/v1
TTS_PRIMARY_MODEL_STANDARD=tts-1
TTS_PRIMARY_MODEL_HIGH=tts-1-hd
TTS_BACKUP_API_KEY=
TTS_BACKUP_API_URL=https://api.elevenlabs.io/v1
TTS_BACKUP_MODEL_STANDARD=eleven_monolingual_v1
TTS_BACKUP_MODEL_HIGH=eleven_multilingual_v2

# Cron
CRON_SECRET=dev-secret

# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

---

## 8. Monitoring (Production)

### 8.1 Vercel Analytics (Free Tier)

- Web Vitals (FCP, LCP, CLS, FID)
- Function invocation logs
- Error tracking in function logs

### 8.2 Supabase Dashboard

- Database size monitoring
- Storage usage monitoring
- Auth user metrics
- Realtime connection count
- API request logs

### 8.3 Application Logging

Use structured JSON logs in API routes:

```typescript
function log(level: 'info' | 'warn' | 'error', message: string, data?: object) {
  console.log(JSON.stringify({
    level,
    message,
    timestamp: new Date().toISOString(),
    ...data,
  }));
}
```

Viewable in Vercel → Project → Logs.

### 8.4 Alerts

| Trigger | Channel | Action |
|---------|---------|--------|
| Supabase nearing 500 MB DB | Email (Supabase) | Run cleanup, review retention |
| Supabase nearing 1 GB storage | Email (Supabase) | Run cleanup, reduce retention |
| Vercel function errors spike | Vercel Logs | Investigate, rollback if needed |
| Provider circuit open | Admin dashboard | Admin reviews, resets or disables |

---

## 9. Rollback Procedure

1. **Identify issue** via Vercel function logs or user reports
2. **Rollback deployment** in Vercel dashboard → Deployments → select previous → Promote
3. **If database migration issue:**
   - Apply rollback migration: `supabase migration new rollback_XXX`
   - Push: `supabase db push`
4. **Notify users** if service was impacted
5. **Post-mortem** documenting cause and prevention

---

## 10. Document References

| Document | Relevance |
|----------|-----------|
| [02 — System Architecture](./02-SYSTEM-ARCHITECTURE.md) | Infrastructure architecture |
| [11 — Security Design](./11-SECURITY-DESIGN.md) | Env var security, auth configuration |
| [05 - Non-Functional Requirements](./05-NON-FUNCTIONAL-REQUIREMENTS.md) | Performance and reliability verification targets |
