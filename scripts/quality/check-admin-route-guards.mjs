#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..');
const adminApiRoot = path.join(repoRoot, 'src', 'app', 'api', 'admin');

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

const failures = [];

if (!fs.existsSync(adminApiRoot)) {
  console.error('[FAIL] Admin API root not found:', adminApiRoot);
  process.exit(1);
}

const routeFiles = walk(adminApiRoot).filter((filePath) => /[\\/]route\.ts$/.test(filePath));

for (const routeFile of routeFiles) {
  const content = fs.readFileSync(routeFile, 'utf8');
  const relativePath = toPosixPath(path.relative(repoRoot, routeFile));

  const hasRequireAdmin = content.includes('requireAdmin(');
  const hasRequireAuth = content.includes('requireAuth(');
  const delegatesToAdminHandler =
    /from\s+['"]@\/app\/api\/admin\/.+\/route['"]/.test(content) ||
    /from\s+['"]\.\.\/.+\/route['"]/.test(content);

  if (!hasRequireAdmin && !delegatesToAdminHandler) {
    failures.push(`${relativePath} does not enforce requireAdmin() or delegate to guarded admin handler.`);
    continue;
  }

  if (hasRequireAuth && !hasRequireAdmin && !delegatesToAdminHandler) {
    failures.push(`${relativePath} uses requireAuth() without admin-specific guarding.`);
  }
}

if (failures.length > 0) {
  console.error('\n[FAIL] Admin route guard verification failed:');
  for (const failure of failures) {
    console.error(` - ${failure}`);
  }
  process.exit(1);
}

console.log('[PASS] Admin route guard verification passed.');
