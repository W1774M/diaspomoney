/**
 * Branches restantes de GET/PUT/DELETE /api/availabilities/[id].
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  findByEmail: vi.fn(),
  findById: vi.fn(),
  update: vi.fn(),
  deleteRule: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({
    findByEmail: (email: string) => h.findByEmail(email),
  }),
  getAvailabilityRuleRepository: () => ({
    findById: (id: string) => h.findById(id),
    update: (id: string, data: Record<string, unknown>) => h.update(id, data),
    delete: (id: string) => h.deleteRule(id),
  }),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

import { DELETE, GET, PUT } from '@/app/api/availabilities/[id]/route';

const rule = { id: 'r1', userId: 'user-1', name: 'Semaine', type: 'weekly' };

function authed(email: string | null = 'a@b.c') {
  if (email === null) {
    h.auth.mockResolvedValue({ user: {} } as never);
    return;
  }
  h.auth.mockResolvedValue({ user: { email } } as never);
}

function get(id = 'r1') {
  return GET(new NextRequest(`http://localhost/api/availabilities/${id}`), { params: { id } });
}

function put(body: unknown, id = 'r1') {
  return PUT(
    new NextRequest(`http://localhost/api/availabilities/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: { id } },
  );
}

function del(id = 'r1') {
  return DELETE(new NextRequest(`http://localhost/api/availabilities/${id}`, { method: 'DELETE' }), {
    params: { id },
  });
}

describe('/api/availabilities/[id] — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authed();
    h.findByEmail.mockResolvedValue({ id: 'user-1' });
    h.findById.mockResolvedValue(rule);
    h.update.mockResolvedValue({ ...rule, name: 'Nouveau' });
    h.deleteRule.mockResolvedValue(true);
  });

  it('refuse l’anonyme, le compte absent, la règle absente ou celle d’un autre', async () => {
    h.auth.mockResolvedValue(null as never);
    expect((await get()).status).toBe(401);
    expect((await put({ name: 'N' })).status).toBe(401);
    expect((await del()).status).toBe(401);

    authed(null);
    expect((await get()).status).toBe(401);
    expect((await put({})).status).toBe(401);
    expect((await del()).status).toBe(401);

    authed();
    h.findByEmail.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
    expect((await put({ name: 'N' })).status).toBe(404);
    expect((await del()).status).toBe(404);

    h.findByEmail.mockResolvedValue({ id: 'user-1' });
    h.findById.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
    expect((await put({ name: 'N' })).status).toBe(404);
    expect((await del()).status).toBe(404);

    h.findById.mockResolvedValue({ ...rule, userId: 'other' });
    expect((await get()).status).toBe(403);
    expect((await put({ name: 'N' })).status).toBe(403);
    expect((await del()).status).toBe(403);
  });

  it('lit, met à jour tous les champs ou aucun, et supprime', async () => {
    expect((await (await get()).json()).data.id).toBe('r1');

    const full = await put({
      name: 'Garde',
      type: 'weekly',
      isActive: false,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      timeSlots: [{ dayOfWeek: 1, startTime: '09:00', endTime: '12:00' }],
      timezone: 'Africa/Dakar',
    });
    expect(full.status).toBe(200);
    expect(h.update).toHaveBeenCalledWith(
      'r1',
      expect.objectContaining({
        name: 'Garde',
        type: 'weekly',
        isActive: false,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        timezone: 'Africa/Dakar',
      }),
    );

    h.update.mockClear();
    expect((await put({})).status).toBe(200);
    expect(h.update).toHaveBeenCalledWith('r1', {});

    const removed = await del();
    expect((await removed.json()).success).toBe(true);
  });

  it('résout l’utilisateur par _id ou par une chaîne vide, et un résultat vide', async () => {
    h.findByEmail.mockResolvedValue({ _id: { toString: () => 'oid-user' } });
    h.findById.mockResolvedValue({ ...rule, userId: 'oid-user' });
    expect((await get()).status).toBe(200);
    expect((await put({ name: 'N' })).status).toBe(200);
    expect((await del()).status).toBe(200);

    h.findByEmail.mockResolvedValue({});
    h.findById.mockResolvedValue({ ...rule, userId: '' });
    expect((await get()).status).toBe(200);
    expect((await put({ name: 'N' })).status).toBe(200);
    expect((await del()).status).toBe(200);

    h.update.mockResolvedValue(null);
    expect((await put({ name: 'N' })).status).toBe(404);
    h.deleteRule.mockResolvedValue(false);
    expect((await del()).status).toBe(404);
  });
});
