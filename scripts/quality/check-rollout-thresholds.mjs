#!/usr/bin/env node

const stage = process.env.ROLLOUT_STAGE ?? 'unknown';

const thresholdErrorRate = toNumber('ERROR_RATE_THRESHOLD_PCT', 2);
const thresholdLatencyP95 = toNumber('P95_LATENCY_THRESHOLD_MS', 2500);
const thresholdGenerationFailure = toNumber('GENERATION_FAILURE_THRESHOLD_PCT', 1);

const observedFromEnv = readObservedFromEnv();

let observed = observedFromEnv;
if (!observed) {
  observed = await readObservedFromEndpoint();
}

if (!observed) {
  console.error('[FAIL] No rollout metrics available. Provide OBSERVED_* env vars or metrics endpoint.');
  process.exit(1);
}

const checks = [
  {
    metric: 'error_rate_pct',
    observed: observed.errorRatePct,
    threshold: thresholdErrorRate,
    unit: '%',
  },
  {
    metric: 'p95_latency_ms',
    observed: observed.p95LatencyMs,
    threshold: thresholdLatencyP95,
    unit: 'ms',
  },
  {
    metric: 'generation_failure_pct',
    observed: observed.generationFailurePct,
    threshold: thresholdGenerationFailure,
    unit: '%',
  },
];

console.log(`\n[rollout] Stage ${stage}`);
console.log('[rollout] Threshold evaluation:');
for (const check of checks) {
  console.log(
    ` - ${check.metric}: observed=${check.observed}${check.unit}, threshold<=${check.threshold}${check.unit}`,
  );
}

const failures = checks.filter((check) => check.observed > check.threshold);

if (failures.length > 0) {
  console.error('\n[ROLLBACK] Threshold breach detected.');
  for (const failure of failures) {
    console.error(
      ` - ${failure.metric} breached: observed ${failure.observed}${failure.unit} > ${failure.threshold}${failure.unit}`,
    );
  }
  process.exit(1);
}

console.log('\n[PASS] Rollout thresholds are healthy. Continue to next stage.');

function toNumber(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    console.error(`[FAIL] ${name} must be a finite number. Received: ${raw}`);
    process.exit(1);
  }
  return parsed;
}

function readObservedFromEnv() {
  const observedErrorRate = process.env.OBSERVED_ERROR_RATE_PCT;
  const observedLatency = process.env.OBSERVED_P95_LATENCY_MS;
  const observedGenerationFailure = process.env.OBSERVED_GENERATION_FAILURE_PCT;

  if (!observedErrorRate || !observedLatency || !observedGenerationFailure) {
    return null;
  }

  return {
    errorRatePct: toNumber('OBSERVED_ERROR_RATE_PCT', NaN),
    p95LatencyMs: toNumber('OBSERVED_P95_LATENCY_MS', NaN),
    generationFailurePct: toNumber('OBSERVED_GENERATION_FAILURE_PCT', NaN),
  };
}

async function readObservedFromEndpoint() {
  const baseUrl = process.env.APP_BASE_URL;
  const metricsPath = process.env.ROLLOUT_METRICS_PATH ?? '/api/health/rollout';

  if (!baseUrl) {
    return null;
  }

  const url = new URL(metricsPath, baseUrl).toString();
  const headers = {};
  if (process.env.METRICS_BEARER_TOKEN) {
    headers.Authorization = `Bearer ${process.env.METRICS_BEARER_TOKEN}`;
  }

  try {
    const response = await fetch(url, { headers });
    if (!response.ok) {
      console.error(`[FAIL] Metrics endpoint returned ${response.status} for ${url}`);
      return null;
    }

    const payload = await response.json();

    const errorRatePct = toMetricNumber(payload.error_rate_pct, 'error_rate_pct');
    const p95LatencyMs = toMetricNumber(payload.p95_latency_ms, 'p95_latency_ms');
    const generationFailurePct = toMetricNumber(
      payload.generation_failure_pct,
      'generation_failure_pct',
    );

    if (
      errorRatePct === null ||
      p95LatencyMs === null ||
      generationFailurePct === null
    ) {
      return null;
    }

    return {
      errorRatePct,
      p95LatencyMs,
      generationFailurePct,
    };
  } catch (error) {
    console.error(`[FAIL] Unable to fetch rollout metrics from ${url}:`, error);
    return null;
  }
}

function toMetricNumber(value, key) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    console.error(`[FAIL] Metrics payload missing numeric field: ${key}`);
    return null;
  }
  return value;
}
