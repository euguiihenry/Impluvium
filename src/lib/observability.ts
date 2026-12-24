/**
 * Lightweight client-side observability (SoC + Security by Design).
 * Keeps bounded in-memory ring buffers (never persisted to localStorage)
 * and automatically strips sensitive keys from all recorded payloads.
 */

import { track } from '@vercel/analytics';

export interface MetricSample {
  name: string;
  value: number;
  unit: 'ms' | 'score' | 'count';
  ts: number;
  tags?: Record<string, string | number | boolean>;
}

export interface ErrorEventRecord {
  source: string;
  message: string;
  ts: number;
  tags?: Record<string, string | number | boolean>;
}

export interface MetricsSummary {
  count: number;
  min: number;
  p50: number;
  p95: number;
  max: number;
}

const MAX_METRICS = 200;
const MAX_ERRORS = 100;
const SENSITIVE_KEY_RE = /token|secret|password|auth|cookie|email|key|credential|bearer/i;

const metricBuffer: MetricSample[] = [];
const errorBuffer: ErrorEventRecord[] = [];
let vitalsInitialized = false;

export function sanitizeTags(
  tags?: Record<string, unknown>
): Record<string, string | number | boolean> | undefined {
  if (!tags) return undefined;
  const clean: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(tags)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      clean[k] = '[REDACTED]';
      continue;
    }
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      clean[k] = typeof v === 'string' ? v.slice(0, 120) : v;
    }
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

export function recordMetric(
  name: string,
  value: number,
  unit: MetricSample['unit'] = 'ms',
  tags?: Record<string, unknown>
): void {
  if (!Number.isFinite(value)) return;
  metricBuffer.push({
    name,
    value: Math.round(value * 100) / 100,
    unit,
    ts: Date.now(),
    tags: sanitizeTags(tags),
  });
  if (metricBuffer.length > MAX_METRICS) {
    metricBuffer.splice(0, metricBuffer.length - MAX_METRICS);
  }
}

export function recordError(
  source: string,
  error: unknown,
  tags?: Record<string, unknown>
): void {
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Erro desconhecido';
  errorBuffer.push({
    source,
    message: rawMessage.slice(0, 240),
    ts: Date.now(),
    tags: sanitizeTags(tags),
  });
  if (errorBuffer.length > MAX_ERRORS) {
    errorBuffer.splice(0, errorBuffer.length - MAX_ERRORS);
  }
  if (typeof window !== 'undefined' && import.meta.env?.PROD) {
    try {
      const cleanTags = sanitizeTags(tags);
      track('app_error', {
        source: source.slice(0, 60),
        ...(cleanTags?.status !== undefined ? { status: cleanTags.status } : {}),
        ...(cleanTags?.domain !== undefined ? { domain: cleanTags.domain } : {}),
      });
    } catch {
      // Never throw from telemetry
    }
  }
}

export function getMetricsSummary(name: string): MetricsSummary | null {
  const values = metricBuffer
    .filter((m) => m.name === name)
    .map((m) => m.value)
    .sort((a, b) => a - b);
  if (values.length === 0) return null;
  const percentile = (p: number) => {
    const idx = Math.min(values.length - 1, Math.max(0, Math.ceil(values.length * p) - 1));
    return values[idx];
  };
  return {
    count: values.length,
    min: values[0],
    p50: percentile(0.5),
    p95: percentile(0.95),
    max: values[values.length - 1],
  };
}

export function getObservabilitySnapshot(): {
  metricsCount: number;
  errorsCount: number;
  recentMetrics: MetricSample[];
  recentErrors: ErrorEventRecord[];
  summaries: Record<string, MetricsSummary>;
} {
  const names = Array.from(new Set(metricBuffer.map((m) => m.name)));
  const summaries: Record<string, MetricsSummary> = {};
  for (const name of names) {
    const s = getMetricsSummary(name);
    if (s) summaries[name] = s;
  }
  return {
    metricsCount: metricBuffer.length,
    errorsCount: errorBuffer.length,
    recentMetrics: metricBuffer.slice(-25),
    recentErrors: errorBuffer.slice(-20),
    summaries,
  };
}

export function resetObservability(): void {
  metricBuffer.length = 0;
  errorBuffer.length = 0;
}

export function initWebVitalsObserver(): void {
  if (vitalsInitialized || typeof window === 'undefined') return;
  vitalsInitialized = true;

  // Read-only telemetry inspector for DevTools without exposing PII/secrets
  (window as unknown as Record<string, unknown>).__IMPLUVIUM_OBS__ = {
    snapshot: getObservabilitySnapshot,
    summary: getMetricsSummary,
  };

  try {
    const nav = performance.getEntriesByType?.('navigation')?.[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (nav && nav.responseStart > 0) {
      recordMetric('web_vital.ttfb', nav.responseStart - nav.requestStart, 'ms');
    }
  } catch {
    // Ignore unsupported navigation timing
  }

  if (typeof PerformanceObserver === 'undefined') return;

  try {
    const lcpObs = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) recordMetric('web_vital.lcp', last.startTime, 'ms');
    });
    lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {
    // Ignore unsupported entryType
  }

  try {
    let clsValue = 0;
    const clsObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<
        PerformanceEntry & { value?: number; hadRecentInput?: boolean }
      >) {
        if (!entry.hadRecentInput && typeof entry.value === 'number') {
          clsValue += entry.value;
        }
      }
      recordMetric('web_vital.cls', clsValue, 'score');
    });
    clsObs.observe({ type: 'layout-shift', buffered: true });
  } catch {
    // Ignore unsupported entryType
  }
}
