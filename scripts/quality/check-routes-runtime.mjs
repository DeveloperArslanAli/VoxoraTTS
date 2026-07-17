#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..');

const appRoot = path.join(repoRoot, 'src', 'app');
const apiRoot = path.join(appRoot, 'api');

const port = process.env.ROUTE_VERIFY_PORT ?? '4010';
const baseUrl = `http://127.0.0.1:${port}`;

const apiPublicPrefixes = ['/api/auth', '/api/cron', '/api/health'];

const allowedApiStatuses = new Set([200, 201, 202, 204, 400, 401, 403, 404, 405, 409, 410, 422, 429]);
const allowedPageStatuses = new Set([200, 302, 303, 307, 308]);
const expectedProtectedStatuses = new Set([401, 403]);

const methodPriority = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'];

const hardFailures = [];
const warnings = [];

function toPosixPath(inputPath) {
  return inputPath.replace(/\\/g, '/');
}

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

function stripRouteGroups(routePath) {
  return routePath
    .split('/')
    .filter((segment) => segment.length > 0 && !/^\(.*\)$/.test(segment))
    .join('/');
}

function routePathFromFile(filePath, routeFileName) {
  const relativePath = toPosixPath(path.relative(appRoot, filePath));
  const withoutSuffix = relativePath.slice(0, -routeFileName.length - 1); // remove /route.ts or /page.tsx
  const withoutGroups = stripRouteGroups(withoutSuffix);
  return withoutGroups ? `/${withoutGroups}` : '/';
}

function materializeDynamicSegments(routePath) {
  const replacements = {
    providerId: 'mock-provider',
    bucket: 'tmp',
    id: '11111111-1111-1111-1111-111111111111',
  };

  return routePath.replace(/\[(\.\.\.)?([^\]]+)\]/g, (_, _isCatchAll, paramName) => {
    const key = String(paramName).trim();
    return replacements[key] ?? 'sample';
  });
}

function getHttpMethods(routeFilePath) {
  const source = fs.readFileSync(routeFilePath, 'utf8');
  const methodMatches = [...source.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s*\(/g)];
  const discovered = Array.from(new Set(methodMatches.map((match) => match[1])));

  if (discovered.length === 0) {
    return [];
  }

  return methodPriority.filter((method) => discovered.includes(method));
}

function classifyApiRoute(routePath) {
  if (apiPublicPrefixes.some((prefix) => routePath.startsWith(prefix))) {
    return 'public';
  }
  return 'protected';
}

function needsJsonBody(method) {
  return method === 'POST' || method === 'PUT' || method === 'PATCH';
}

async function requestWithTimeout(url, init, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal, redirect: 'manual' });
  } finally {
    clearTimeout(timeout);
  }
}

async function waitForServerReady() {
  const startedAt = Date.now();
  const maxWaitMs = 45000;
  let lastError = null;

  while (Date.now() - startedAt < maxWaitMs) {
    try {
      const probe = await requestWithTimeout(`${baseUrl}/api/health`, { method: 'GET' }, 3000);
      if (probe.status < 500) {
        return;
      }
      lastError = new Error(`Probe returned status ${probe.status}`);
    } catch (error) {
      lastError = error;
    }

    await delay(500);
  }

  throw lastError ?? new Error('Timed out waiting for Next.js server startup');
}

function makeApiRequestInit(method) {
  const headers = {
    Accept: 'application/json',
  };

  if (needsJsonBody(method)) {
    headers['Content-Type'] = 'application/json';
  }

  return {
    method,
    headers,
    body: needsJsonBody(method) ? JSON.stringify({}) : undefined,
  };
}

function formatElapsed(ms) {
  return `${ms.toFixed(1)}ms`;
}

function collectApiRoutes() {
  const routeFiles = walk(apiRoot).filter((file) => file.endsWith(path.join('route.ts')));

  return routeFiles.map((filePath) => {
    const rawPath = routePathFromFile(filePath, 'route.ts');
    const routePath = materializeDynamicSegments(rawPath);
    const methods = getHttpMethods(filePath);

    return {
      kind: 'api',
      filePath,
      rawPath,
      routePath,
      methods,
      isDynamic: rawPath.includes('['),
      classification: classifyApiRoute(rawPath),
    };
  });
}

function collectPageRoutes() {
  const pageFiles = walk(appRoot)
    .filter((file) => file.endsWith(path.join('page.tsx')))
    .filter((file) => !toPosixPath(file).includes('/api/'));

  return pageFiles.map((filePath) => {
    const rawPath = routePathFromFile(filePath, 'page.tsx');
    const routePath = materializeDynamicSegments(rawPath);

    return {
      kind: 'page',
      filePath,
      rawPath,
      routePath,
      methods: ['GET'],
      isDynamic: rawPath.includes('['),
      classification: 'page',
    };
  });
}

function pushFailure(target, message) {
  hardFailures.push({ target, message });
}

function pushWarning(target, message) {
  warnings.push({ target, message });
}

async function verifyApiRoute(route) {
  const method = route.methods[0];

  if (!method) {
    pushFailure(route.rawPath, 'Route does not export any HTTP method handler.');
    return;
  }

  const started = performance.now();
  let response;

  try {
    response = await requestWithTimeout(`${baseUrl}${route.routePath}`, makeApiRequestInit(method));
  } catch (error) {
    pushFailure(route.rawPath, `Request failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    return;
  }

  const elapsed = performance.now() - started;
  const status = response.status;

  const linePrefix = `${method.padEnd(6)} ${route.routePath.padEnd(48)} ${String(status).padEnd(4)} ${formatElapsed(elapsed)}`;
  console.log(linePrefix);

  if (status >= 500) {
    pushFailure(route.rawPath, `Returned server error status ${status}.`);
  }

  if (!allowedApiStatuses.has(status)) {
    pushFailure(route.rawPath, `Returned unexpected API status ${status}.`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      const payload = await response.clone().json();
      if (typeof payload !== 'object' || payload === null) {
        pushFailure(route.rawPath, 'JSON payload is not an object.');
      }
    } catch {
      pushFailure(route.rawPath, 'Declared JSON response could not be parsed.');
    }
  }

  if (route.classification === 'protected') {
    const deniedAsExpected = expectedProtectedStatuses.has(status);
    const acceptableButSuspicious = new Set([400, 404, 405, 409, 410, 422, 429]);

    if (!deniedAsExpected && !acceptableButSuspicious.has(status)) {
      pushFailure(route.rawPath, `Protected route returned ${status} for unauthenticated request.`);
    }

    if (!deniedAsExpected && acceptableButSuspicious.has(status)) {
      pushWarning(route.rawPath, `Protected route returned ${status} before explicit 401/403 guard.`);
    }
  }

  if (elapsed > 3000) {
    pushWarning(route.rawPath, `Slow response observed (${formatElapsed(elapsed)}).`);
  }
}

async function verifyPageRoute(route) {
  const started = performance.now();
  let response;

  try {
    response = await requestWithTimeout(`${baseUrl}${route.routePath}`, { method: 'GET' });
  } catch (error) {
    pushFailure(route.rawPath, `Request failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    return;
  }

  const elapsed = performance.now() - started;
  const status = response.status;

  const linePrefix = `${'GET'.padEnd(6)} ${route.routePath.padEnd(48)} ${String(status).padEnd(4)} ${formatElapsed(elapsed)}`;
  console.log(linePrefix);

  if (status >= 500) {
    pushFailure(route.rawPath, `Returned server error status ${status}.`);
  }

  if (!allowedPageStatuses.has(status)) {
    pushFailure(route.rawPath, `Returned unexpected page status ${status}.`);
  }

  if (elapsed > 3000) {
    pushWarning(route.rawPath, `Slow response observed (${formatElapsed(elapsed)}).`);
  }
}

function printSectionHeader(title) {
  console.log(`\n${title}`);
  console.log('-'.repeat(title.length));
}

async function main() {
  const apiRoutes = collectApiRoutes();
  const pageRoutes = collectPageRoutes();
  let isShuttingDown = false;

  const nextBinPath = path.join(repoRoot, 'node_modules', 'next', 'dist', 'bin', 'next');
  const serverProcess = spawn(process.execPath, [nextBinPath, 'start', '-p', String(port)], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });

  let startupOutput = '';
  const outputSink = (chunk) => {
    startupOutput += chunk.toString();
    if (startupOutput.length > 8000) {
      startupOutput = startupOutput.slice(-8000);
    }
  };

  serverProcess.stdout.on('data', outputSink);
  serverProcess.stderr.on('data', outputSink);

  const shutdown = () => {
    if (isShuttingDown) {
      return;
    }

    isShuttingDown = true;

    if (!serverProcess.killed) {
      serverProcess.kill('SIGTERM');
    }
  };

  process.on('exit', shutdown);
  process.on('SIGINT', () => {
    if (isShuttingDown) {
      return;
    }
    shutdown();
    process.exit(1);
  });
  process.on('SIGTERM', () => {
    if (isShuttingDown) {
      return;
    }
    shutdown();
    process.exit(1);
  });

  try {
    await waitForServerReady();
  } catch (error) {
    shutdown();
    console.error('\n[FAIL] Route runtime verification could not start server.');
    console.error(`Reason: ${error instanceof Error ? error.message : 'Unknown error'}`);
    if (startupOutput.trim()) {
      console.error('\nRecent server output:');
      console.error(startupOutput.trim());
    }
    process.exit(1);
  }

  printSectionHeader('API Routes Runtime Verification');
  for (const route of apiRoutes.sort((a, b) => a.routePath.localeCompare(b.routePath))) {
    await verifyApiRoute(route);
  }

  printSectionHeader('Page Routes Runtime Verification');
  for (const route of pageRoutes.sort((a, b) => a.routePath.localeCompare(b.routePath))) {
    await verifyPageRoute(route);
  }

  shutdown();

  if (warnings.length > 0) {
    console.log('\nWarnings');
    console.log('--------');
    for (const warning of warnings) {
      console.log(`- ${warning.target}: ${warning.message}`);
    }
  }

  if (hardFailures.length > 0) {
    console.error('\n[FAIL] Route runtime verification failed.');
    for (const failure of hardFailures) {
      console.error(`- ${failure.target}: ${failure.message}`);
    }
    process.exit(1);
  }

  console.log('\n[PASS] Route runtime verification passed.');
}

main().catch((error) => {
  console.error('\n[FAIL] Route runtime verification crashed.');
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
