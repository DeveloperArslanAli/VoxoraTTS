export interface GcpTtsEnvConfig {
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
  scope: string;
  apiUrl: string;
  languageCode: string;
  voiceName?: string;
  timeoutMs: number;
}

const DEFAULT_API_URL = 'https://texttospeech.googleapis.com/v1';
const DEFAULT_LANGUAGE_CODE = 'en-US';
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const DEFAULT_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';

const PLACEHOLDER_SNIPPETS = ['your-', 'example', 'replace-me', 'change-me', '<', '>'];

function normalizeAllowlist(raw: string | undefined): Set<string> {
  const hosts = (raw ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return new Set(hosts);
}

export function isPlaceholderValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return true;
  return PLACEHOLDER_SNIPPETS.some((snippet) => normalized.includes(snippet));
}

export function normalizePrivateKey(value: string): string {
  return value.replace(/\\n/g, '\n').trim();
}

export function validateGcpTtsApiUrl(apiUrl: string, allowlistRaw?: string): string {
  let parsed: URL;
  try {
    parsed = new URL(apiUrl);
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
        'Set TTS_GCP_ENDPOINT_ALLOWLIST if you need a trusted custom host.',
    );
  }

  return parsed.toString().replace(/\/+$/, '');
}

export function parseGcpTtsEnv(env: Record<string, string | undefined>): GcpTtsEnvConfig {
  const clientEmail = (env.TTS_GCP_CLIENT_EMAIL ?? '').trim();
  if (!clientEmail) {
    throw new Error('TTS_GCP_CLIENT_EMAIL is required.');
  }

  if (isPlaceholderValue(clientEmail)) {
    throw new Error('TTS_GCP_CLIENT_EMAIL appears to be a placeholder value.');
  }

  const privateKeyRaw = (env.TTS_GCP_PRIVATE_KEY ?? '').trim();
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

  const rawApiUrl = (env.TTS_GCP_API_URL ?? DEFAULT_API_URL).trim();
  const apiUrl = validateGcpTtsApiUrl(rawApiUrl, env.TTS_GCP_ENDPOINT_ALLOWLIST);

  const tokenUri = (env.TTS_GCP_TOKEN_URI ?? DEFAULT_TOKEN_URI).trim();
  let parsedTokenUri: URL;
  try {
    parsedTokenUri = new URL(tokenUri);
  } catch {
    throw new Error('TTS_GCP_TOKEN_URI must be a valid URL.');
  }

  if (parsedTokenUri.protocol !== 'https:') {
    throw new Error('TTS_GCP_TOKEN_URI must use HTTPS.');
  }

  const scope = (env.TTS_GCP_SCOPE ?? DEFAULT_SCOPE).trim();
  if (!scope) {
    throw new Error('TTS_GCP_SCOPE must not be empty.');
  }

  const languageCode = (env.TTS_GCP_LANGUAGE_CODE ?? DEFAULT_LANGUAGE_CODE).trim();
  if (!languageCode) {
    throw new Error('TTS_GCP_LANGUAGE_CODE must not be empty.');
  }

  const rawTimeout = Number(env.TTS_GCP_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);
  if (!Number.isFinite(rawTimeout) || rawTimeout < 1000 || rawTimeout > 60000) {
    throw new Error('TTS_GCP_TIMEOUT_MS must be a number between 1000 and 60000.');
  }

  const voiceName = (env.TTS_GCP_VOICE_NAME ?? '').trim();

  return {
    clientEmail,
    privateKey,
    tokenUri: parsedTokenUri.toString(),
    scope,
    apiUrl,
    languageCode,
    voiceName: voiceName || undefined,
    timeoutMs: Math.floor(rawTimeout),
  };
}
