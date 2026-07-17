/**
 * GCP TTS Provider Configuration
 *
 * Loads Google Cloud Text-to-Speech configuration using OAuth2
 * service-account credentials.
 */

const DEFAULT_API_URL = 'https://texttospeech.googleapis.com/v1';
const DEFAULT_LANGUAGE_CODE = 'en-US';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const DEFAULT_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';

export interface GcpProviderConfig {
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
  scope: string;
  apiUrl: string;
  languageCode: string;
  defaultVoice?: string;
  timeoutMs: number;
  maxRetries: number;
}

function normalizePrivateKey(value: string): string {
  return value.replace(/\\n/g, '\n').trim();
}

function normalizeAllowlist(raw: string | undefined): Set<string> {
  const hosts = (raw ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return new Set(hosts);
}

function validateGcpApiUrl(rawApiUrl: string, allowlistRaw: string | undefined): string {
  const parsedUrl = new URL(rawApiUrl.trim());
  if (parsedUrl.protocol !== 'https:') {
    throw new Error('TTS_GCP_API_URL must use HTTPS.');
  }

  const defaultAllowlist = new Set(['texttospeech.googleapis.com']);
  const customAllowlist = normalizeAllowlist(allowlistRaw);
  const effectiveAllowlist = customAllowlist.size > 0 ? customAllowlist : defaultAllowlist;

  const host = parsedUrl.hostname.toLowerCase();
  if (!effectiveAllowlist.has(host)) {
    throw new Error(`TTS_GCP_API_URL host "${host}" is not allowlisted.`);
  }

  parsedUrl.hash = '';
  return parsedUrl.toString().replace(/\/+$/, '');
}

export function loadGcpConfig(): GcpProviderConfig {
  const clientEmail = (process.env.TTS_GCP_CLIENT_EMAIL ?? '').trim();
  const privateKeyRaw = (process.env.TTS_GCP_PRIVATE_KEY ?? '').trim();

  if (!clientEmail && process.env.NODE_ENV === 'production') {
    throw new Error('TTS_GCP_CLIENT_EMAIL is required in production.');
  }

  if (!privateKeyRaw && process.env.NODE_ENV === 'production') {
    throw new Error('TTS_GCP_PRIVATE_KEY is required in production.');
  }

  const privateKey = normalizePrivateKey(privateKeyRaw);
  if (
    privateKey &&
    (!privateKey.includes('BEGIN PRIVATE KEY') || !privateKey.includes('END PRIVATE KEY'))
  ) {
    throw new Error('TTS_GCP_PRIVATE_KEY must be a valid PEM private key.');
  }

  const apiUrl = validateGcpApiUrl(
    process.env.TTS_GCP_API_URL ?? DEFAULT_API_URL,
    process.env.TTS_GCP_ENDPOINT_ALLOWLIST,
  );

  const tokenUri = (process.env.TTS_GCP_TOKEN_URI ?? DEFAULT_TOKEN_URI).trim();
  const parsedTokenUri = new URL(tokenUri);
  if (parsedTokenUri.protocol !== 'https:') {
    throw new Error('TTS_GCP_TOKEN_URI must use HTTPS.');
  }

  const languageCode = (process.env.TTS_GCP_LANGUAGE_CODE ?? DEFAULT_LANGUAGE_CODE).trim();
  if (!languageCode) {
    throw new Error('TTS_GCP_LANGUAGE_CODE must not be empty.');
  }

  const scope = (process.env.TTS_GCP_SCOPE ?? DEFAULT_SCOPE).trim();
  if (!scope) {
    throw new Error('TTS_GCP_SCOPE must not be empty.');
  }

  const defaultVoice = (process.env.TTS_GCP_VOICE_NAME ?? '').trim();
  const timeoutMs = Number(process.env.TTS_GCP_TIMEOUT_MS) || 8000;
  const maxRetries = Number(process.env.TTS_GCP_MAX_RETRIES) || 2;

  return {
    clientEmail,
    privateKey,
    tokenUri: parsedTokenUri.toString(),
    scope,
    apiUrl,
    languageCode,
    defaultVoice: defaultVoice || undefined,
    timeoutMs,
    maxRetries,
  };
}
