# Voxora - AI Text-to-Speech Platform

Subscription-based AI Text-to-Speech platform focused on reliable, high-quality speech generation.

## Product Scope (TTS-Only)

The production roadmap is now strictly TTS-only.

Active capabilities:

1. Text-to-Speech generation from user text input
2. Multi-provider routing with fallback and resilience
3. Token-based billing and subscription plans
4. Audio playback, download, and usage history

Archived from active roadmap:

- Voice cloning
- Style synthesis controls
- Video generation pipeline

## Tech Stack

| Component | Choice |
|-----------|--------|
| Framework | Next.js (App Router) |
| Language | TypeScript (strict mode) |
| Database | Supabase PostgreSQL |
| Auth | Firebase Google OAuth -> Supabase session |
| Storage | Supabase Storage |
| Hosting | Vercel |
| Styling | Tailwind CSS |

## Getting Started

### Prerequisites

- Node.js 18.17+ (LTS recommended)
- npm 9+
- Git

### Setup

```bash
# 1. Clone the repository
git clone <your-repo-url>
cd TTS

# 2. Install dependencies
npm install

# 3. Copy environment variables
cp .env.example .env.local
# Then edit .env.local with your credentials

# 3.1 Verify Supabase credentials are real and valid
npm run supabase:verify

# 4. Start development server
npm run dev
```

Open http://localhost:3000 to access the app.

### Provider Onboarding (Env-Only)

TTS providers are auto-detected from server environment variables at runtime.

1. Set `TTS_PRIMARY_API_KEY` to enable OpenAI TTS.
2. Set `TTS_BACKUP_API_KEY` to enable ElevenLabs fallback.
3. Restart the server/runtime after env changes.

No code changes are required for provider bootstrap when credentials are valid.

Optional provider tuning variables:

- `TTS_PRIMARY_API_URL`, `TTS_PRIMARY_MODEL_STANDARD`, `TTS_PRIMARY_MODEL_HIGH`, `TTS_PRIMARY_DEFAULT_VOICE`
- `TTS_BACKUP_API_URL`, `TTS_BACKUP_MODEL_STANDARD`, `TTS_BACKUP_MODEL_HIGH`, `TTS_BACKUP_DEFAULT_VOICE`
- `TTS_PROVIDER_ENDPOINT_ALLOWLIST` for trusted custom provider hosts

### Admin Credentials (Dev)

This project uses Google OAuth for login, so there is no built-in static admin username/password.

1. Sign in once at `/login` with your Google account to create the auth user/profile.
2. Promote that account to admin:

```bash
npm run admin:grant -- your-google-email@example.com
```

Alternative flag form:

```bash
npm run admin:grant -- --email your-google-email@example.com
```

If npm argument forwarding fails in your shell:

```bash
node scripts/admin/grant-admin.mjs --email your-google-email@example.com
```

After running the command, your admin credentials are:

- Login method: Google OAuth
- Email: your Google account email
- Password: N/A (managed by Google)

### Admin Routes (Core)

Admin pages:

- `/admin`
- `/admin/users`
- `/admin/providers`
- `/admin/plans`
- `/admin/storage`
- `/admin/monitoring`

Admin APIs:

- `/api/admin`
- `/api/admin/users`
- `/api/admin/users/:id/tokens`
- `/api/admin/providers`
- `/api/admin/providers/:id`
- `/api/admin/plans`
- `/api/admin/analytics/*`

### Advanced Admin RBAC Verification

Run focused login + admin RBAC tests:

```bash
npm run test:admin:rbac
```

Run security guard verification:

```bash
npm run verify:security
```

### Firebase Login Quick Fix

If login shows `Firebase: Error (auth/internal-error)`:

1. Import Firebase Admin service account credentials:

```bash
npm run firebase:admin:setup -- path/to/service-account.json
```

2. Ensure these values are set in `.env.local` from Firebase Web App config:

- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_APP_ID`

3. Verify Firebase credentials:

```bash
npm run firebase:verify
```

4. In Firebase Console -> Authentication -> Settings, add `localhost` to Authorized domains.

### Available Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Production build |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm run lint:fix` | Auto-fix lint issues |
| `npm run type-check` | TypeScript type checking |
| `npm run format` | Format code with Prettier |
| `npm run format:check` | Check formatting |
| `npm run validate` | Run type-check + lint + format check |
| `npm run verify:docs` | Validate markdown file links and heading anchors |
| `npm run verify:security` | Validate RBAC/security invariants and required env variables |
| `npm run verify:workspace` | Enforce TTS-only workspace organization rules |
| `npm run verify:routes` | Validate runtime route handler coverage and policy alignment |
| `npm run admin:grant -- <email>` | Promote an existing signed-in user to admin role (`role=admin`, `status=active`) |
| `npm run firebase:verify` | Validate Firebase client/admin credential variables in .env.local |
| `npm run firebase:admin:setup -- <service-account.json>` | Import Firebase Admin credentials into .env.local |
| `npm run supabase:verify` | Validate Supabase credential variables and live API connectivity |
| `npm run verify:prod` | Run full production readiness gate (docs, security, workspace, type, lint, test, build, route-runtime checks) |
| `npm run verify:prod:fast` | Run production gate without build step |
| `npm run test` | Run unit tests (Vitest) |
| `npm run test:integration` | Run Sprint S6.02 integration suites (`src/__tests__/integration`) |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Run tests with coverage report |
| `npm run test:ci` | Run tests for CI |

### Production Readiness Gate

Before any production deployment, run:

```bash
npm run verify:prod
```

This command enforces documentation integrity, RBAC/security baselines, workspace hygiene, static checks, tests, production build integrity, and route-runtime verification.

### Sprint S6.02 Integration Harness

Integration scaffolding for Phase 6 Sprint 2 is located under:

- `src/test/integration/` (seed fixtures, setup context, helpers)
- `src/__tests__/integration/` (auth, tts-generation, subscription, tts-jobs-lifecycle, admin)

Run only Sprint S6.02 suites with:

```bash
npm run test:integration
```

## Project Structure

```text
src/
|-- app/
|   |-- (auth)/           # Auth route group
|   |-- (dashboard)/      # Protected dashboard routes
|   |-- (admin)/          # Admin route group
|   |-- api/
|   |   |-- auth/         # Authentication endpoints
|   |   |-- tts/          # TTS generation endpoints
|   |   |-- audio/        # Audio retrieval/playback endpoints
|   |   |-- tokens/       # Token and usage endpoints
|   |   |-- subscriptions/# Subscription management
|   |   |-- plans/        # Plan metadata endpoints
|   |   |-- profile/      # User profile endpoints
|   |   |-- cron/         # Scheduled maintenance endpoints
|   |   `-- admin/        # Admin-only endpoints
|   |-- layout.tsx        # Root layout
|   |-- page.tsx          # Landing page
|   `-- globals.css       # Design system tokens
|-- components/
|   |-- ui/               # Base UI components
|   |-- layout/           # Shell, sidebar, navbar
|   `-- features/         # Feature-specific components
|-- lib/
|   |-- supabase/         # Supabase clients
|   |-- firebase/         # Firebase client
|   |-- providers/        # TTS provider adapters
|   |-- services/         # Business logic services
|   `-- utils/            # Shared utilities
|-- types/                # Global TypeScript types
|-- hooks/                # Custom React hooks
`-- config/               # Application constants and routes
```

## Documentation

Project documentation is in the `docs/` directory.

- Main index: [docs/README.md](docs/README.md)
- Vision: [docs/01-MASTER-VISION.md](docs/01-MASTER-VISION.md)
- SDLC plan: [docs/03-SDLC-PLAN.md](docs/03-SDLC-PLAN.md)
- Sprint index: [docs/sprints/README.md](docs/sprints/README.md)

## License

Proprietary - All rights reserved.
