/**
 * Branches restantes de GET/POST /api/monitoring/metrics.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Metric = {
  name: string;
  value: number;
  labels?: Record<string, string> | undefined;
};
type Alert = { severity: string; resolved: boolean };

const h = vi.hoisted(() => ({
  getMetrics: vi.fn((): Metric[] => []),
  getAlerts: vi.fn((): Alert[] => []),
  recordMetric: vi.fn((_metric?: unknown) => undefined),
}));

vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: {
    getMetrics: () => h.getMetrics(),
    getAlerts: () => h.getAlerts(),
    recordMetric: (metric: unknown) => h.recordMetric(metric),
  },
}));

import { GET, POST } from '@/app/api/monitoring/metrics/route';

beforeEach(() => {
  vi.clearAllMocks();
  h.getMetrics.mockReturnValue([]);
  h.getAlerts.mockReturnValue([]);
});

describe('/api/monitoring/metrics — branches', () => {
  it('GET formate les métriques sans labels', async () => {
    h.getMetrics.mockReturnValue([
      { name: 'http_request_duration', value: 0.2 },
      { name: 'http_errors', value: 2 },
      { name: 'transaction_ok', value: 1 },
      { name: 'revenue_total', value: 9 },
      { name: 'active_users_now', value: 4 },
    ]);
    h.getAlerts.mockReturnValue([
      { severity: 'medium', resolved: false },
      { severity: 'low', resolved: false },
    ]);

    const res = await GET(
      new NextRequest('http://localhost/api/monitoring/metrics', {
        headers: { authorization: 'Bearer token' },
      }),
    );
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(text).toMatch(/diaspomoney_http_request_duration_seconds\{\} 0\.2/);
    expect(text).toMatch(/diaspomoney_http_errors_total\{\} 2/);
    expect(text).toMatch(/diaspomoney_transaction_ok\{\} 1/);
    expect(text).toMatch(/diaspomoney_revenue_total\{\} 9/);
    expect(text).toMatch(/diaspomoney_active_users_now\{\} 4/);
    expect(text).toMatch(/diaspomoney_medium_alerts_total 1/);
    expect(text).toMatch(/diaspomoney_low_alerts_total 1/);
  });

  it('GET répond 500 si getMetrics échoue', async () => {
    h.getMetrics.mockImplementation(() => {
      throw new Error('metrics down');
    });
    const res = await GET(new NextRequest('http://localhost/api/monitoring/metrics'));
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('Internal Server Error');
  });

  it('POST répond 500 si le corps JSON est illisible', async () => {
    const res = await POST(
      new NextRequest('http://localhost/api/monitoring/metrics', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{',
      }),
    );
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('Internal Server Error');
  });
});
