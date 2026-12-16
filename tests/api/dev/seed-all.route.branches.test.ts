/**
 * Seed de développement : rôles normalisés, upserts et refus en production.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const collections = vi.hoisted(() => {
  const updateOne = vi.fn(async (filter: Record<string, unknown>) => {
    if (filter['email'] === 'zero@test.fr' || filter['name'] === 'Zero') {
      return { upsertedCount: 0, modifiedCount: 0 };
    }
    if (filter['website'] === 'https://mod.test') return { upsertedCount: 0, modifiedCount: 1 };
    return { upsertedCount: 1, modifiedCount: 0 };
  });
  return { updateOne, dbConnect: vi.fn(async () => undefined) };
});

vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() }),
}));
vi.mock('@/lib/mongodb', () => ({
  default: collections.dbConnect,
  getCollection: async () => ({ updateOne: collections.updateOne }),
}));
vi.mock('@/mocks', () => ({
  MOCK_USERS: [
    { email: 'vide@test.fr', name: 'Vide' },
    {
      email: 'complet@test.fr',
      name: 'Complet',
      roles: ['ADMIN', '{PROVIDER:sante}', 'INCONNU', 'CSM'],
      status: 'PENDING',
      recommended: true,
      apiGeo: ['SN'],
      password: 'secret',
      emailVerified: true,
      images: ['a.png'],
      avatar: { image: 'avatar.png' },
      marketingConsent: true,
      kycConsent: true,
      company: 'Diaspo',
      phone: '0600',
    },
    { email: 'zero@test.fr', name: 'Zero', roles: [], image: 'photo.png' },
  ],
  MOCK_PARTNERS: [
    { name: 'A', website: 'https://a.test', services: ['s'], logo: 'l', description: 'd', category: 'c', location: 'Dakar', established: 2020 },
    { name: 'Zero', website: 'https://mod.test', services: 'pas-une-liste' },
  ],
  MOCK_SPECIALITIES: [
    { name: 'Cardio', group: 'HEALTH' },
    { name: 'Droit', type: 'LEGAL' },
    { name: 'Zero' },
  ],
  MOCK_APPOINTMENTS: [{ reservationNumber: 'R-1', requesterId: 'u', status: 'PENDING' }],
  MOCK_INVOICES: [
    { invoiceNumber: 'F-1', customerId: 'c', amount: 10 },
    { invoiceNumber: 'F-2', userId: 'u', customerId: 'c' },
  ],
}));

import { POST } from '@/app/api/dev/seed/all/route';

function post(requestId?: string) {
  const headers = new Headers();
  if (requestId) headers.set('x-request-id', requestId);
  return POST(new NextRequest('http://localhost/api/dev/seed/all', { method: 'POST', headers }));
}

describe('POST /api/dev/seed/all', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('refuse le seed en production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const res = await post('req-1');
    expect(res.status).toBe(403);
    expect(collections.dbConnect).not.toHaveBeenCalled();
  });

  it('insère les jeux mockés et compte les écritures utiles', async () => {
    const res = await post();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.users).toBe(2);
    expect(body.partners).toBe(2);
    expect(body.specialities).toBe(2);
    expect(body.bookings).toBe(1);
    expect(body.invoices).toBe(2);

    const users = collections.updateOne.mock.calls
      .map((call) => (call as unknown as [unknown, { $set: Record<string, unknown> }])[1].$set)
      .filter((doc) => typeof doc['email'] === 'string');
    expect(users[0]?.['roles']).toEqual(['CUSTOMER']);
    expect(users[0]?.['status']).toBe('ACTIVE');
    expect(users[0]?.['password']).toBe('password123');
    expect(users[1]?.['roles']).toEqual(['ADMIN', 'PROVIDER', 'CSM']);
    expect(users[1]?.['avatar']).toBe('avatar.png');
    expect(users[2]?.['avatar']).toBe('photo.png');
    expect(users[2]?.['roles']).toEqual(['CUSTOMER']);
  });

  it('répond 500 si la base refuse la connexion', async () => {
    collections.dbConnect.mockRejectedValueOnce(new Error('mongo'));
    const res = await post('req-2');
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('Seeding failed');
  });
});
