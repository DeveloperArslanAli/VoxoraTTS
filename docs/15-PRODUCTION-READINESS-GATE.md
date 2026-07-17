# 15 - Production Readiness Gate

> Document ID: VOXORA-READY-001
> Version: 1.2.0
> Status: Active
> Owner: Engineering
> Last Updated: 2026-04-19

---

## 1. Purpose

Define a single enforceable gate that must pass before any production deployment.

The gate standardizes:

- verification and validation,
- RBAC and security invariants,
- TTS-only scope protection,
- and workspace hygiene for enterprise operation.

---

## 2. Mandatory Release Command

```bash
npm run verify:prod
```

This command executes, in order:

1. `npm run verify:docs`
2. `npm run verify:security`
3. `npm run verify:workspace`
4. `npm run type-check`
5. `npm run lint`
6. `npm run test:ci`
7. `npm run build`
8. `npm run verify:routes`

Fast local variant (skip build):

```bash
npm run verify:prod:fast
```

---

## 3. Gate Controls

### 3.1 Documentation Integrity

`verify:docs` fails the gate when:

- a markdown link points to a missing file,
- or a markdown anchor does not exist in the target file.

### 3.2 RBAC and Security Baseline

`verify:security` fails the gate when:

- route policy constants are missing from `src/config/routes.ts`,
- proxy RBAC/TTS disable markers are missing from `src/proxy.ts`,
- API auth guard exports are missing from `src/lib/auth/api-guard.ts`,
- admin API route no longer enforces `requireAdmin`,
- security headers are missing from `next.config.ts`,
- required secrets are missing from `.env.example`.

`verify:security` currently runs:

- `scripts/quality/check-rbac-security.mjs`
- `scripts/quality/check-admin-route-guards.mjs`
- `scripts/quality/check-api-route-guards.mjs`

### 3.3 Workspace Hygiene

`verify:workspace` fails the gate when:

- archived video helper artifacts are present,
- required TTS-only runtime guardrail artifacts are missing,
- required production-readiness assets are missing,
- README reintroduces legacy voices/styles runtime structure.

### 3.4 Route Runtime Verification

`verify:routes` fails the gate when:

- active route files are missing explicit HTTP method exports,
- runtime route coverage drifts from the enforced route policy baseline.

---

## 4. Operational Policy

- `main` branch protection must require CI success.
- Production deploys are blocked unless `verify:prod` passes.
- Any failing gate check is a release blocker (no exceptions without documented sign-off).

---

## 5. Ownership Matrix

| Area | Primary Owner | Backup Owner |
|------|---------------|--------------|
| Security and RBAC invariants | Backend Lead | Platform Engineer |
| CI and deployment gate | Platform Engineer | Backend Lead |
| Documentation integrity | Tech Lead | QA Lead |
| Workspace hygiene and scope guard | Tech Lead | Product Engineer |

---

## 6. Rollback Rule

If a production issue occurs after a release:

1. Roll back to the last known-good deployment.
2. Open a post-incident report with failing invariant category.
3. Add or strengthen an automated gate check so the issue cannot recur.

---

## 7. References

- [03-SDLC-PLAN.md](./03-SDLC-PLAN.md)
- [05-NON-FUNCTIONAL-REQUIREMENTS.md](./05-NON-FUNCTIONAL-REQUIREMENTS.md)
- [06-ROLE-AUTHORITY-MATRIX.md](./06-ROLE-AUTHORITY-MATRIX.md)
- [11-SECURITY-DESIGN.md](./11-SECURITY-DESIGN.md)
- [13-DEPLOYMENT-GUIDE.md](./13-DEPLOYMENT-GUIDE.md)
