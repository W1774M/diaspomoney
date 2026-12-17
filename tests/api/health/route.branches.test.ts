// @vitest-environment node
/**
 * Branches encore ouvertes de GET /api/health.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => {
  const pingDb = vi.fn(async () => ({}));
  const connection = {
    readyState: 1,
    host: 'localhost',
    name: 'diaspo',
    db: { admin: () => ({ ping: () => pingDb() }) },
  };
  return {
    pingDb,
    connection,
    pingRedis: vi.fn(async () => true),
    getMetrics: vi.fn((): unknown => []),
    getStats: vi.fn(() => ({ activeAlerts: 0 })),
    getAlerts: vi.fn((_severity?: unknown, _active?: unknown): unknown => []),
    fetchImpl: vi.fn(async (_input: unknown, _init?: unknown) => ({ ok: true, status: 200 })),
  };
});

vi.mock('mongoose', () => ({
  default: { connection: h.connection },
}));
vi.mock('@/lib/redis/redis-client', () => ({
  getRedisClient: () => ({ ping: () => h.pingRedis() }),
}));
vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: {
    getMetrics: () => h.getMetrics(),
    getStats: () => h.getStats(),
    getAlerts: (severity?: string, active?: boolean) => h.getAlerts(severity, active),
  },
}));

import { GET } from '@/app/api/health/route';

function call(withHeaders: boolean) {
  if (withHeaders) {
    return GET(
      new NextRequest('http://localhost/api/health', {
        headers: { 'x-request-id': 'req-health' },
      }),
    );
  }
  return GET(new NextRequest('http://localhost/api/health'));
}

const metrics = [
  { name: 'http_errors_total', value: 2 },
  { name: 'http_requests_total', value: 10 },
  { name: 'http_request_duration', value: 0.4 },
];

beforeEach(() => {
  vi.clearAllMocks();
  h.connection.readyState = 1;
  h.connection.db = { admin: () => ({ ping: () => h.pingDb() }) };
  h.pingDb.mockResolvedValue({});
  h.pingRedis.mockResolvedValue(true);
  h.getMetrics.mockReturnValue([]);
  h.getStats.mockReturnValue({ activeAlerts: 0 });
  h.getAlerts.mockReturnValue([]);
  h.fetchImpl.mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal('fetch', (input: unknown, init?: unknown) => h.fetchImpl(input, init));
  vi.stubEnv('REDIS_HOST', '127.0.0.1');
  vi.stubEnv('REDIS_PORT', '6379');
  vi.stubEnv('CDN_BASE_URL', 'https://cdn.test');
  vi.stubEnv('npm_package_version', '');
});

describe('branches restantes /api/health', () => {
  it('encaisse des métriques nulles, Redis muet et un CDN en erreur', async () => {
    h.getMetrics.mockReturnValue(null);
    h.getAlerts.mockReturnValue(null);
    h.pingRedis.mockResolvedValue(false);
    h.fetchImpl.mockRejectedValueOnce(new Error('cdn down'));

    const response = await call(true);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.version).toBe('1.0.0');
    expect(body.services.redis.status).toBe('disconnected');
    expect(body.services.cdn.status).toBe('error');
    expect(body.metrics.totalRequests).toBe(0);
  });

  it('calcule le taux d’erreur et une alerte critique', async () => {
    h.getMetrics.mockReturnValue(metrics);
    const degraded = await call(false);
    const degradedBody = await degraded.json();
    expect(degraded.status).toBe(200);
    expect(degradedBody.status).toBe('degraded');
    expect(degradedBody.metrics.errorRate).toBeCloseTo(0.2);

    h.getAlerts.mockReturnValue([
      {
        id: 'c1',
        severity: 'critical',
        message: 'base',
        timestamp: new Date('2026-04-01T00:00:00.000Z'),
      },
    ]);
    const unhealthy = await call(true);
    const body = await unhealthy.json();
    expect(unhealthy.status).toBe(503);
    expect(body.status).toBe('unhealthy');
    expect(body.alerts).toHaveLength(1);
  });

  it('remonte les pannes de base, Redis et du contrôle lui-même', async () => {
    h.pingDb.mockRejectedValueOnce(new Error('ping'));
    const errored = await call(false);
    const erroredBody = await errored.json();
    expect(errored.status).toBe(503);
    expect(erroredBody.services.database.status).toBe('error');
    expect(erroredBody.services.database.error).toBe('ping');

    h.pingDb.mockRejectedValueOnce('down');
    const unknownDb = await call(true);
    expect((await unknownDb.json()).services.database.error).toBe('Unknown error');

    h.pingRedis.mockRejectedValueOnce(new Error('redis'));
    const redis = await call(false);
    expect((await redis.json()).services.redis.status).toBe('error');

    h.fetchImpl.mockRejectedValueOnce('cdn');
    const cdn = await call(true);
    expect((await cdn.json()).services.cdn.error).toBe('Unknown error');

    h.getMetrics.mockImplementationOnce(() => {
      throw new Error('metrics');
    });
    const failed = await call(false);
    expect(failed.status).toBe(503);
    expect((await failed.json()).error).toBe('metrics');

    h.getStats.mockImplementationOnce(() => {
      throw 'stats';
    });
    const unknown = await call(true);
    expect((await unknown.json()).error).toBe('Unknown error');
  });
});
