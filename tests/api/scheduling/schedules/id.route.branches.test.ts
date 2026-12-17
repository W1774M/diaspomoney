// @vitest-environment node
/**
 * Branches encore ouvertes de GET/PUT/DELETE /api/scheduling/schedules/[id].
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const provider = { id: 'user123', email: 'p@example.com', name: 'Doc' };

const h = vi.hoisted(() => ({
  requireProvider: vi.fn(async () => provider),
  getSchedule: vi.fn(async (_provider: typeof provider, _id: string) => ({ id: 'sched_1' })),
  updateSchedule: vi.fn(
    async (_provider: typeof provider, _id: string, _data: Record<string, unknown>) => ({
      id: 'sched_1',
    }),
  ),
  deleteSchedule: vi.fn(async (_provider: typeof provider, _id: string) => ({
    id: 'sched_1',
    deleted: true,
  })),
}));

vi.mock('@/lib/coss/require-provider-for-schedules', () => ({
  requireProviderForSchedules: () => h.requireProvider(),
}));
vi.mock('@/lib/coss/provider-schedules', () => ({
  getProviderSchedule: (current: typeof provider, id: string) => h.getSchedule(current, id),
  updateProviderSchedule: (current: typeof provider, id: string, data: Record<string, unknown>) =>
    h.updateSchedule(current, id, data),
  deleteProviderSchedule: (current: typeof provider, id: string) => h.deleteSchedule(current, id),
}));

import { DELETE, GET, PUT } from '@/app/api/scheduling/schedules/[id]/route';

function request(method: string, id: string, body?: unknown, withHeaders = false) {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  if (withHeaders) {
    const headers = new Headers({ 'x-request-id': 'req-sched' });
    if (payload !== undefined) headers.set('content-type', 'application/json');
    const init: { method: string; headers: Headers; body?: string } = { method, headers };
    if (payload !== undefined) init.body = payload;
    return new NextRequest(`http://localhost/api/scheduling/schedules/${id}`, init);
  }
  const init: { method: string; body?: string } = { method };
  if (payload !== undefined) init.body = payload;
  return new NextRequest(`http://localhost/api/scheduling/schedules/${id}`, init);
}

function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.requireProvider.mockResolvedValue(provider);
  h.getSchedule.mockResolvedValue({ id: 'sched_1' });
  h.updateSchedule.mockResolvedValue({ id: 'sched_1' });
  h.deleteSchedule.mockResolvedValue({ id: 'sched_1', deleted: true });
});

describe('branches restantes /api/scheduling/schedules/[id]', () => {
  it('refuse un identifiant vide', async () => {
    expect((await GET(request('GET', '', undefined, true), params(''))).status).toBe(400);
    expect((await PUT(request('PUT', '', { timeZone: 'UTC' }, false), params(''))).status).toBe(400);
    expect((await DELETE(request('DELETE', ''), params(''))).status).toBe(400);
  });

  it('propage une erreur qui n’est pas une Error, introuvable, ou autre', async () => {
    for (const reason of ['oops', new Error('planning introuvable'), new Error('timeout')]) {
      h.getSchedule.mockRejectedValueOnce(reason);
      const response = await GET(request('GET', 'sched_1', undefined, false), params('sched_1'));
      expect(response.status).toBe(reason instanceof Error && /introuvable/i.test(reason.message) ? 404 : 500);
    }
  });

  it('met à jour fuseau et défaut sans nom ni exception', async () => {
    const response = await PUT(
      request(
        'PUT',
        'sched_1',
        { timeZone: 'Africa/Dakar', isDefault: false },
        true,
      ),
      params('sched_1'),
    );
    expect(response.status).toBe(200);
    const payload = h.updateSchedule.mock.calls[0]?.[2] as Record<string, unknown>;
    expect(payload['timeZone']).toBe('Africa/Dakar');
    expect(payload['isDefault']).toBe(false);
    expect(payload).not.toHaveProperty('name');
    expect(payload).not.toHaveProperty('overrides');

    for (const reason of ['oops', new Error('not found'), new Error('timeout')]) {
      h.updateSchedule.mockRejectedValueOnce(reason);
      const failed = await PUT(
        request('PUT', 'sched_1', { rules: [] }, false),
        params('sched_1'),
      );
      expect(failed.status).toBe(reason instanceof Error && /not found/i.test(reason.message) ? 404 : 500);
    }
  });

  it('supprime : introuvable, erreur brute, erreur quelconque', async () => {
    h.deleteSchedule.mockRejectedValueOnce(new Error('schedule introuvable'));
    expect((await DELETE(request('DELETE', 'sched_1', undefined, true), params('sched_1'))).status).toBe(404);

    h.deleteSchedule.mockRejectedValueOnce('oops');
    expect((await DELETE(request('DELETE', 'sched_1'), params('sched_1'))).status).toBe(500);

    h.deleteSchedule.mockRejectedValueOnce(new Error('locked'));
    expect((await DELETE(request('DELETE', 'sched_2', undefined, true), params('sched_2'))).status).toBe(500);
  });
});
