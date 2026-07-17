#!/usr/bin/env node

import { createSign } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const cwd = process.cwd();
const envLocalPath = path.join(cwd, '.env.local');

const PLACEHOLDER_SNIPPETS = ['your-', 'example', 'replace-me', 'change-me', '<', '>'];
const DEFAULT_API_URL = 'https://texttospeech.googleapis.com/v1';
const DEFAULT_LANGUAGE_CODE = 'en-US';
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const DEFAULT_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';

const args = new Set(process.argv.slice(2));
const validateOnly = args.has('--validate-only');

function parseEnv(content) {
  const values = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eq = line.indexOf('=');
    if (eq <= 0) continue;

    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    values[key] = value;
  }

  return values;
}

function isPlaceholderValue(value) {
  const normalized = String(value ?? '')
    .trim()
    .toLowerCase();
  if (!normalized) return true;
  return PLACEHOLDER_SNIPPETS.some((snippet) => normalized.includes(snippet));
}

function normalizePrivateKey(value) {
  return String(value ?? '').replace(/\\n/g, '\n').trim();
}

function normalizeAllowlist(raw) {
  return new Set(
    String(raw ?? '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean),
  );
}

function validateApiUrl(rawApiUrl, allowlistRaw) {
  let parsed;
  try {
    parsed = new URL(rawApiUrl);
  } catch {
    throw new Error('TTS_GCP_API_URL must be a valid URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('TTS_GCP_API_URL must use HTTPS.');
  }

  const defaultAllowlist = new Set(['texttospeech.googleapis.com']);
  const customAllowlist = normalizeAllowlist(allowlistRaw);
  const effectiveAllowlist = customAllowlist.size > 0 ? customAllowlist : defaultAllowlist;

  if (!effectiveAllowlist.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `TTS_GCP_API_URL host "${parsed.hostname}" is not allowlisted. ` +
        'Set TTS_GCP_ENDPOINT_ALLOWLIST if needed.',
    );
  }

  return parsed.toString().replace(/\/+$/, '');
}

function parseGcpConfig(env) {
  const clientEmail = String(env.TTS_GCP_CLIENT_EMAIL ?? '').trim();
  if (!clientEmail) {
    throw new Error('TTS_GCP_CLIENT_EMAIL is required.');
  }

  if (isPlaceholderValue(clientEmail)) {
    throw new Error('TTS_GCP_CLIENT_EMAIL appears to be a placeholder value.');
  }

  const privateKeyRaw = String(env.TTS_GCP_PRIVATE_KEY ?? '').trim();
  if (!privateKeyRaw) {
    throw new Error('TTS_GCP_PRIVATE_KEY is required.');
  }

  if (isPlaceholderValue(privateKeyRaw)) {
    throw new Error('TTS_GCP_PRIVATE_KEY appears to be a placeholder value.');
  }

  const privateKey = normalizePrivateKey(privateKeyRaw);
  if (!privateKey.includes('BEGIN PRIVATE KEY') || !privateKey.includes('END PRIVATE KEY')) {
    throw new Error('TTS_GCP_PRIVATE_KEY must be a valid PEM private key.');
  }

  const apiUrl = validateApiUrl(
    String(env.TTS_GCP_API_URL ?? DEFAULT_API_URL).trim(),
    env.TTS_GCP_ENDPOINT_ALLOWLIST,
  );

  const tokenUriRaw = String(env.TTS_GCP_TOKEN_URI ?? DEFAULT_TOKEN_URI).trim();
  let tokenUri;
  try {
    tokenUri = new URL(tokenUriRaw);
  } catch {
    throw new Error('TTS_GCP_TOKEN_URI must be a valid URL.');
  }

  if (tokenUri.protocol !== 'https:') {
    throw new Error('TTS_GCP_TOKEN_URI must use HTTPS.');
  }

  const scope = String(env.TTS_GCP_SCOPE ?? DEFAULT_SCOPE).trim();
  if (!scope) {
    throw new Error('TTS_GCP_SCOPE must not be empty.');
  }

  const languageCode = String(env.TTS_GCP_LANGUAGE_CODE ?? DEFAULT_LANGUAGE_CODE).trim();
  if (!languageCode) {
    throw new Error('TTS_GCP_LANGUAGE_CODE must not be empty.');
  }

  const rawTimeout = Number(env.TTS_GCP_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);
  if (!Number.isFinite(rawTimeout) || rawTimeout < 1000 || rawTimeout > 60000) {
    throw new Error('TTS_GCP_TIMEOUT_MS must be a number between 1000 and 60000.');
  }

  const voiceName = String(env.TTS_GCP_VOICE_NAME ?? '').trim();

  return {
    clientEmail,
    privateKey,
    tokenUri: tokenUri.toString(),
    scope,
    apiUrl,
    languageCode,
    voiceName,
    timeoutMs: Math.floor(rawTimeout),
  };
}

function toBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function createJwtAssertion(config) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = {
    alg: 'RS256',
    typ: 'JWT',
  };

  const payload = {
    iss: config.clientEmail,
    scope: config.scope,
    aud: config.tokenUri,
    iat: nowSec,
    exp: nowSec + 3600,
  };

  const unsigned = `${toBase64Url(JSON.stringify(header))}.${toBase64Url(JSON.stringify(payload))}`;

  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();

  const signature = signer.sign(config.privateKey);
  return `${unsigned}.${toBase64Url(signature)}`;
}

async function getAccessToken(config) {
  const assertion = createJwtAssertion(config);
  const formBody = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const response = await fetch(config.tokenUri, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: formBody,
    signal: AbortSignal.timeout(config.timeoutMs),
  });

  if (!response.ok) {
    const body = await response.text();
    const snippet = body.slice(0, 240).replace(/\s+/g, ' ').trim();
    throw new Error(
      `OAuth token request failed (HTTP ${response.status}). ` +
        `Response: ${snippet || 'empty body'}`,
    );
  }

  const payload = await response.json();
  const accessToken = payload?.access_token;
  if (!accessToken || typeof accessToken !== 'string') {
    throw new Error('OAuth token response did not include access_token.');
  }

  return accessToken;
}

function redact(value) {
  const text = String(value ?? '');
  if (text.length <= 8) return '***';
  return `${text.slice(0, 4)}...${text.slice(-4)}`;
}

async function verifyConnectivity(config) {
  const accessToken = await getAccessToken(config);
  const endpoint = `${config.apiUrl}/voices?languageCode=${encodeURIComponent(config.languageCode)}`;

  const response = await fetch(endpoint, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    signal: AbortSignal.timeout(config.timeoutMs),
  });

  if (!response.ok) {
    const body = await response.text();
    const snippet = body.slice(0, 240).replace(/\s+/g, ' ').trim();
    throw new Error(
      `GCP Text-to-Speech API rejected credentials (HTTP ${response.status}). ` +
        `Response: ${snippet || 'empty body'}`,
    );
  }

  const payload = await response.json();
  if (!payload || !Array.isArray(payload.voices)) {
    throw new Error('GCP Text-to-Speech API response did not contain a voices array.');
  }

  return payload.voices.length;
}

if (!fs.existsSync(envLocalPath)) {
  console.error('[FAIL] .env.local not found. Copy .env.example to .env.local first.');
  process.exit(1);
}

const envText = fs.readFileSync(envLocalPath, 'utf8');
const fileEnv = parseEnv(envText);
const env = { ...fileEnv, ...process.env };

let config;
try {
  config = parseGcpConfig(env);
} catch (error) {
  console.error('\n[FAIL] GCP TTS env validation failed:');
  console.error(` - ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

console.log('[PASS] GCP TTS env validation passed.');
console.log(` - API URL: ${config.apiUrl}`);
console.log(` - Token URI: ${config.tokenUri}`);
console.log(` - Language: ${config.languageCode}`);
if (config.voiceName) {
  console.log(` - Voice: ${config.voiceName}`);
}
console.log(` - Service account: ${redact(config.clientEmail)}`);

if (validateOnly) {
  console.log('\n[PASS] Validation-only mode complete (connectivity probe skipped).');
  process.exit(0);
}

try {
  const voiceCount = await verifyConnectivity(config);
  console.log(`\n[PASS] GCP Text-to-Speech connectivity verified (voices returned: ${voiceCount}).`);
} catch (error) {
  console.error('\n[FAIL] GCP Text-to-Speech connectivity verification failed:');
  console.error(` - ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
