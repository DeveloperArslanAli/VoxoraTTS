#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..');
const apiRoot = path.join(repoRoot, 'src', 'app', 'api');

const PUBLIC_API_PREFIXES = ['/api/auth', '/api/cron', '/api/health'];
const ADMIN_API_PREFIXES = ['/api/admin'];

function walk(dirPath) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const absolutePath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(absolutePath));
      continue;
    }

    files.push(absolutePath);
  }

  return files;
}

function toPosixPath(value) {
  return value.replace(/\\/g, '/');
}

function toRoutePath(relativePath) {
  // Example: src/app/api/tts/jobs/[id]/route.ts -> /api/tts/jobs/:id
  const normalized = relativePath
    .replace(/^src\/app\//, '')
    .replace(/\/route\.ts$/, '')
    .replace(/\[([^\]]+)\]/g, ':$1');

  return `/${normalized}`;
}

function expectedGuardForRoute(routePath) {
  if (PUBLIC_API_PREFIXES.some((prefix) => routePath === prefix || routePath.startsWith(`${prefix}/`))) {
    return 'public';
  }

  if (ADMIN_API_PREFIXES.some((prefix) => routePath === prefix || routePath.startsWith(`${prefix}/`))) {
    return 'admin';
  }

  return 'user';
}

function checkRouteGuard(relativePath, content) {
  const routePath = toRoutePath(relativePath);
  const expected = expectedGuardForRoute(routePath);

  const hasRequireAdmin = content.includes('requireAdmin(');
  const hasRequireAuth = content.includes('requireAuth(');
  const usesLegacyAuthImport = /from\s+['"]@\/lib\/auth['"]/.test(content);

  // Allow route files that explicitly delegate handlers to another route module.
  const delegatesToAnotherRoute = /from\s+['"](?:@\/app\/api\/|\.\.\/|\.\/).+\/route['"]/.test(
    content,
  );

  const failures = [];

  if (expected === 'admin' && !hasRequireAdmin && !delegatesToAnotherRoute) {
    failures.push('missing requireAdmin() for admin route');
  }

  if (
    expected === 'user' &&
    !hasRequireAuth &&
    !hasRequireAdmin &&
    !delegatesToAnotherRoute
  ) {
    failures.push('missing requireAuth() for protected user route');
  }

  if (expected === 'public' && hasRequireAdmin) {
    failures.push('public route should not require admin');
  }

  if (usesLegacyAuthImport) {
    failures.push('uses legacy auth barrel import; prefer @/lib/auth/api-guard');
  }

  return {
    routePath,
    expected,
    hasRequireAuth,
    hasRequireAdmin,
    delegatesToAnotherRoute,
    failures,
    relativePath,
  };
}

if (!fs.existsSync(apiRoot)) {
  console.error('[FAIL] API root not found:', toPosixPath(path.relative(repoRoot, apiRoot)));
  process.exit(1);
}

const routeFiles = walk(apiRoot).filter((filePath) => /[\\/]route\.ts$/.test(filePath));
const results = routeFiles
  .map((filePath) => {
    const relativePath = toPosixPath(path.relative(repoRoot, filePath));
    const content = fs.readFileSync(filePath, 'utf8');
    return checkRouteGuard(relativePath, content);
  })
  .sort((a, b) => a.routePath.localeCompare(b.routePath));

const failures = results.filter((result) => result.failures.length > 0);

console.log('API Route Guard Inventory');
console.log('-------------------------');
for (const result of results) {
  const marker = result.failures.length > 0 ? '[FAIL]' : '[PASS]';
  console.log(
    `${marker} ${result.routePath} (${result.expected})` +
      ` auth=${result.hasRequireAuth ? 'Y' : 'N'}` +
      ` admin=${result.hasRequireAdmin ? 'Y' : 'N'}` +
      ` delegated=${result.delegatesToAnotherRoute ? 'Y' : 'N'}`,
  );
}

if (failures.length > 0) {
  console.error('\n[FAIL] API route guard coverage check failed:');
  for (const failure of failures) {
    for (const reason of failure.failures) {
      console.error(` - ${failure.routePath} (${failure.relativePath}): ${reason}`);
    }
  }
  process.exit(1);
}

console.log(`\n[PASS] API route guard coverage passed for ${results.length} routes.`);
