/**
 * Branches restantes de POST /api/auth/register.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  register: vi.fn(async (_data?: unknown, _ctx?: unknown) => ({
    user: { id: 'u1', email: 'new@example.com' },
    accessToken: 'a',
    refreshToken: 'r',
    expiresIn: 3600,
  })),
  recordMetric: vi.fn((_metric?: unknown) => undefined),
  getPublicBaseUrl: vi.fn((_request?: unknown) => 'https://app.test'),
}));

vi.mock('@/services/auth/auth.service', () => ({
  authService: {
    register: (data: unknown, ctx: unknown) => h.register(data, ctx),
  },
}));
vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: {
    recordMetric: (metric: unknown) => h.recordMetric(metric),
  },
}));
vi.mock('@/lib/api/public-url', () => ({
  getPublicBaseUrl: (request: unknown) => h.getPublicBaseUrl(request),
}));
vi.mock('@/lib/logger', () => ({
  childLogger: (_ctx?: unknown) => ({
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  }),
}));
vi.mock('@/lib/api/error-handler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/error-handler')>();
  return {
    ...actual,
    validateBody: <T>(body: T) => body,
  };
});

import { POST } from '@/app/api/auth/register/route';

function post(body: Record<string, unknown>, headers?: Record<string, string>) {
  return POST(
    new NextRequest('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    }),
  );
}

const baseBody = {
  email: ' New@Example.com ',
  password: 'Password123!',
  firstName: ' Ada ',
  lastName: ' Lovelace ',
  termsAccepted: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  h.register.mockResolvedValue({
    user: { id: 'u1', email: 'new@example.com' },
    accessToken: 'a',
    refreshToken: 'r',
    expiresIn: 3600,
  });
});

describe('POST /api/auth/register — branches', () => {
  it('mappe les doublons via codes et message par défaut', async () => {
    h.register.mockRejectedValueOnce({
      isDuplicate: true,
      code: 11000,
      errorCode: 'DUPLICATE_EMAIL',
    });
    const byFlag = await post(baseBody);
    expect(byFlag.status).toBe(409);
    expect((await byFlag.json()).error).toBe('Un compte avec cet email existe déjà');

    h.register.mockRejectedValueOnce({ error: 'email already exists in store' });
    const byError = await post(baseBody);
    expect(byError.status).toBe(409);
    expect((await byError.json()).error).toMatch(/already exists/i);

    h.register.mockRejectedValueOnce({ code: 11001, message: 'dup key' });
    const byCode = await post(baseBody);
    expect(byCode.status).toBe(409);
    expect((await byCode.json()).error).toBe('Un compte avec cet email existe déjà');
  });

  it('relance une erreur non-doublon', async () => {
    h.register.mockRejectedValueOnce(new Error('smtp down'));
    const res = await post(baseBody);
    expect(res.status).toBe(500);
  });

  it('enregistre les métriques sans pays ni téléphone', async () => {
    const res = await post({
      ...baseBody,
      countryOfResidence: '  ',
      phone: undefined,
      marketingConsent: true,
      oauth: { provider: 'google' },
    });
    expect(res.status).toBe(201);
    expect(h.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'auth_registrations_successful',
        labels: { country: '', has_phone: 'false' },
      }),
    );
  });

  it('marque has_phone true et lit x-real-ip', async () => {
    const res = await post(
      {
        ...baseBody,
        phone: ' 0600000000 ',
        countryOfResidence: 'SN',
      },
      { 'x-real-ip': '10.0.0.9', 'user-agent': 'vitest' },
    );
    expect(res.status).toBe(201);
    expect(h.register).toHaveBeenCalledWith(
      expect.objectContaining({ phone: '0600000000', country: 'SN' }),
      expect.objectContaining({ ipAddress: '10.0.0.9', userAgent: 'vitest' }),
    );
    expect(h.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: { country: 'SN', has_phone: 'true' },
      }),
    );
  });
});
