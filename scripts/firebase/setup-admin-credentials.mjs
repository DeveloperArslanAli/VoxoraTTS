#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const cwd = process.cwd();
const serviceAccountArg = process.argv[2];

if (!serviceAccountArg) {
  console.error('Usage: npm run firebase:admin:setup -- <path-to-service-account.json>');
  process.exit(1);
}

const serviceAccountPath = path.isAbsolute(serviceAccountArg)
  ? serviceAccountArg
  : path.resolve(cwd, serviceAccountArg);

if (!fs.existsSync(serviceAccountPath)) {
  console.error(`[FAIL] Service account file not found: ${serviceAccountPath}`);
  process.exit(1);
}

let serviceAccountRaw = '';
try {
  serviceAccountRaw = fs.readFileSync(serviceAccountPath, 'utf8');
} catch (error) {
  console.error('[FAIL] Unable to read service account JSON file.');
  console.error(error);
  process.exit(1);
}

let serviceAccount = null;
try {
  serviceAccount = JSON.parse(serviceAccountRaw);
} catch (error) {
  console.error('[FAIL] Service account file is not valid JSON.');
  console.error(error);
  process.exit(1);
}

const projectId = typeof serviceAccount?.project_id === 'string' ? serviceAccount.project_id.trim() : '';
const clientEmail =
  typeof serviceAccount?.client_email === 'string' ? serviceAccount.client_email.trim() : '';
const privateKey = typeof serviceAccount?.private_key === 'string' ? serviceAccount.private_key : '';

const missingInJson = [
  projectId ? null : 'project_id',
  clientEmail ? null : 'client_email',
  privateKey ? null : 'private_key',
].filter(Boolean);

if (missingInJson.length > 0) {
  console.error(
    `[FAIL] Service account JSON is missing required key(s): ${missingInJson.join(', ')}`,
  );
  process.exit(1);
}

const envLocalPath = path.join(cwd, '.env.local');
const envExamplePath = path.join(cwd, '.env.example');

let envContent = '';
if (fs.existsSync(envLocalPath)) {
  envContent = fs.readFileSync(envLocalPath, 'utf8');
} else if (fs.existsSync(envExamplePath)) {
  envContent = fs.readFileSync(envExamplePath, 'utf8');
  console.log('[INFO] .env.local was missing. Bootstrapping from .env.example.');
} else {
  envContent = '';
  console.log('[INFO] .env.local and .env.example were both missing. Creating a minimal .env.local.');
}

function upsertEnv(content, key, value) {
  const line = `${key}=${value}`;
  const regex = new RegExp(`^${key}=.*$`, 'm');

  if (regex.test(content)) {
    return content.replace(regex, line);
  }

  const separator = content.length > 0 && !content.endsWith('\n') ? '\n' : '';
  return `${content}${separator}${line}\n`;
}

const escapedPrivateKey = `"${privateKey.replace(/\\r?\\n/g, '\\\\n').replace(/"/g, '\\"')}"`;

let nextEnv = envContent;
nextEnv = upsertEnv(nextEnv, 'FIREBASE_PROJECT_ID', projectId);
nextEnv = upsertEnv(nextEnv, 'FIREBASE_CLIENT_EMAIL', clientEmail);
nextEnv = upsertEnv(nextEnv, 'FIREBASE_PRIVATE_KEY', escapedPrivateKey);

// Keep the client-side project/auth domain in sync with the service account project.
nextEnv = upsertEnv(nextEnv, 'NEXT_PUBLIC_FIREBASE_PROJECT_ID', projectId);
nextEnv = upsertEnv(nextEnv, 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN', `${projectId}.firebaseapp.com`);

try {
  fs.writeFileSync(envLocalPath, nextEnv, 'utf8');
} catch (error) {
  console.error('[FAIL] Unable to write .env.local.');
  console.error(error);
  process.exit(1);
}

console.log('[PASS] Firebase Admin credentials were written to .env.local.');
console.log('');
console.log('Next steps:');
console.log('1) Set NEXT_PUBLIC_FIREBASE_API_KEY in .env.local (from Firebase Web App config).');
console.log('2) Set NEXT_PUBLIC_FIREBASE_APP_ID in .env.local (from Firebase Web App config).');
console.log('3) Ensure localhost is listed under Firebase Auth -> Authorized domains.');
console.log('4) Run: npm run firebase:verify');
