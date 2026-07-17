const DEFAULT_PROVIDER_ENDPOINT_ALLOWLIST = ['api.openai.com', 'api.elevenlabs.io'];

interface ValidateProviderApiUrlOptions {
  providerSlug: string;
  defaultHosts?: string[];
}

function parseHostList(raw: string | undefined): string[] {
  if (!raw) return [];

  return raw
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

function resolveAllowlist(defaultHosts: string[]): Set<string> {
  const configuredHosts = parseHostList(process.env.TTS_PROVIDER_ENDPOINT_ALLOWLIST);
  const hostsToUse = configuredHosts.length > 0 ? configuredHosts : defaultHosts;
  return new Set(hostsToUse);
}

export function validateProviderApiUrl(
  rawUrl: string,
  options: ValidateProviderApiUrlOptions,
): string {
  const input = rawUrl.trim();

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(input);
  } catch {
    throw new Error(`[${options.providerSlug}] Invalid provider API URL: ${input}`);
  }

  if (parsedUrl.protocol !== 'https:') {
    throw new Error(`[${options.providerSlug}] Provider API URL must use HTTPS.`);
  }

  const allowlist = resolveAllowlist(options.defaultHosts ?? DEFAULT_PROVIDER_ENDPOINT_ALLOWLIST);
  const host = parsedUrl.hostname.toLowerCase();

  if (!allowlist.has(host)) {
    throw new Error(`[${options.providerSlug}] Provider API host "${host}" is not allowlisted.`);
  }

  parsedUrl.hash = '';
  return parsedUrl.toString().replace(/\/+$/, '');
}
