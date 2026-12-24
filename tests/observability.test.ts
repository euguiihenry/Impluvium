import { beforeEach, describe, expect, it } from 'vitest';
import {
  getMetricsSummary,
  getObservabilitySnapshot,
  recordError,
  recordMetric,
  resetObservability,
  sanitizeTags,
} from '../src/lib/observability';

describe('observability (metrics, redaction & bounded buffers)', () => {
  beforeEach(() => {
    resetObservability();
  });

  it('redacts sensitive keys in tags (Security by Design)', () => {
    const clean = sanitizeTags({
      domain: 'tasks.json',
      accessToken: 'secret-abc',
      userEmail: 'user@example.com',
      authorization: 'Bearer xyz',
      status: 200,
    });
    expect(clean).toEqual({
      domain: 'tasks.json',
      accessToken: '[REDACTED]',
      userEmail: '[REDACTED]',
      authorization: '[REDACTED]',
      status: 200,
    });
  });

  it('computes accurate min, p50, p95, and max summaries', () => {
    for (const v of [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]) {
      recordMetric('drive.read', v, 'ms', { domain: 'tasks.json' });
    }
    const summary = getMetricsSummary('drive.read');
    expect(summary).toEqual({
      count: 10,
      min: 10,
      p50: 50,
      p95: 100,
      max: 100,
    });
  });

  it('bounds metric and error ring buffers to prevent memory leaks', () => {
    for (let i = 0; i < 250; i += 1) {
      recordMetric('drive.index', i, 'ms');
    }
    for (let i = 0; i < 130; i += 1) {
      recordError('drive.read', new Error(`err-${i}`), { token: 'should-redact' });
    }
    const snap = getObservabilitySnapshot();
    expect(snap.metricsCount).toBe(200);
    expect(snap.errorsCount).toBe(100);
    expect(snap.recentErrors[snap.recentErrors.length - 1].tags?.token).toBe('[REDACTED]');
  });

  it('ignores non-finite metric values safely', () => {
    recordMetric('web_vital.lcp', Number.NaN, 'ms');
    recordMetric('web_vital.lcp', Number.POSITIVE_INFINITY, 'ms');
    expect(getMetricsSummary('web_vital.lcp')).toBeNull();
  });
});
