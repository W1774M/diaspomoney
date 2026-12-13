// @vitest-environment node
/**
 * Monitoring avancé : seuils d'alerte, filtres, statistiques, middleware HTTP
 * et suivi des transactions.
 */
import * as Sentry from '@sentry/nextjs';
import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  MonitoringManager,
  monitorActiveUsers,
  monitoringManager,
  monitoringMiddleware,
  monitorTransaction,
  recordBusinessMetric,
} from '@/lib/monitoring/advanced-monitoring';

const metric = (name: string, value: number) => ({
  name,
  value,
  timestamp: new Date(),
  type: 'gauge' as const,
});

describe('MonitoringManager', () => {
  beforeEach(() => {
    vi.mocked(Sentry.captureMessage).mockClear();
  });

  it('déclenche une alerte au-delà de chaque seuil, et seulement là', () => {
    const m = new MonitoringManager();
    m.recordMetric(metric('error_rate', 0.001));
    m.recordMetric(metric('response_time', 0.2));
    m.recordMetric(metric('transaction_success_rate', 0.99));
    m.recordMetric(metric('other', 1000));
    expect(m.getAlerts()).toHaveLength(0);

    m.recordMetric(metric('error_rate', 0.05));
    m.recordMetric(metric('response_time', 2));
    m.recordMetric(metric('transaction_success_rate', 0.5));

    expect(m.getAlerts().map((a) => [a.metric, a.severity])).toEqual([
      ['error_rate', 'critical'],
      ['response_time', 'high'],
      ['transaction_success_rate', 'critical'],
    ]);
    expect(m.getAlerts()[0]?.message).toBe("Taux d'erreur élevé: 5.00%");
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      'Latence élevée: 2ms',
      expect.objectContaining({ level: 'warning' }),
    );
  });

  it('filtre les alertes, les résout et compte les métriques', () => {
    const m = new MonitoringManager();
    m.recordMetric(metric('error_rate', 0.5));
    m.recordMetric(metric('response_time', 9));
    const critical = m.getAlerts('critical')[0];
    expect(critical).toBeDefined();

    m.resolveAlert(critical?.id ?? '');
    m.resolveAlert('inconnue');
    expect(m.getAlerts(undefined, true)).toHaveLength(1);
    expect(m.getAlerts('high', false)).toHaveLength(1);

    expect(m.getMetrics('error_rate')).toHaveLength(1);
    expect(m.getMetrics('absente')).toEqual([]);
    expect(m.getMetrics()).toHaveLength(2);
    expect(m.getStats()).toEqual({ totalMetrics: 2, totalAlerts: 2, activeAlerts: 1, criticalAlerts: 0 });
  });

  it('ne garde que les 1000 dernières valeurs d’une métrique', () => {
    const m = new MonitoringManager();
    for (let i = 0; i < 1001; i++) m.recordMetric(metric('hits', i));
    const kept = m.getMetrics('hits');
    expect(kept).toHaveLength(1000);
    expect(kept[0]?.value).toBe(1);
  });
});

describe('fonctions de suivi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mesure une requête HTTP et compte les erreurs', () => {
    const before = monitoringManager.getMetrics('http_errors_total').length;
    vi.spyOn(Date, 'now').mockReturnValueOnce(1_000).mockReturnValueOnce(1_250);

    const finish = monitoringMiddleware(new NextRequest('https://diaspomoney.fr/api/bookings', { method: 'POST' }));
    const res = finish(NextResponse.json({ error: 'x' }, { status: 503 }));

    expect(res.headers.get('X-Response-Time')).toBe('250');
    expect(res.headers.get('X-Request-ID')).toMatch(/^[0-9a-f-]{36}$/);
    const errors = monitoringManager.getMetrics('http_errors_total');
    expect(errors).toHaveLength(before + 1);
    expect(errors.at(-1)?.labels).toEqual({ method: 'POST', path: '/api/bookings', status: '503' });

    const ok = monitoringMiddleware(new NextRequest('https://diaspomoney.fr/'))(NextResponse.next());
    expect(ok.status).toBe(200);
    expect(monitoringManager.getMetrics('http_errors_total')).toHaveLength(before + 1);
  });

  it('suit les transactions, le revenu et le taux de succès', () => {
    monitorTransaction('t1', 120, 'EUR', 'completed');
    monitorTransaction('t2', 80, 'EUR', 'failed');

    expect(monitoringManager.getMetrics('revenue_total').at(-1)).toMatchObject({
      value: 120,
      labels: { currency: 'EUR', transaction_id: 't1' },
    });
    const rate = monitoringManager.getMetrics('transaction_success_rate').at(-1)?.value ?? 1;
    expect(rate).toBeGreaterThan(0);
    expect(rate).toBeLessThan(1);
  });

  it('compte les utilisateurs actifs et les métriques business', () => {
    monitorActiveUsers('u1', 'login');
    recordBusinessMetric('signups', 3);
    expect(monitoringManager.getMetrics('active_users_total').at(-1)?.labels).toEqual({
      user_id: 'u1',
      action: 'login',
    });
    expect(monitoringManager.getMetrics('signups').at(-1)).toMatchObject({ value: 3, type: 'counter', labels: {} });
  });
});
