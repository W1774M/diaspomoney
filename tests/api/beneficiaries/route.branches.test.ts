/**
 * Branches restantes de GET/POST /api/beneficiaries.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import * as errorHandler from '@/lib/api/error-handler';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  findByEmail: vi.fn(),
  findUsersWithFilters: vi.fn(),
  getBeneficiaries: vi.fn(),
  createBeneficiary: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({
    findByEmail: (email: string) => h.findByEmail(email),
    findUsersWithFilters: (filter: Record<string, unknown>, options: Record<string, unknown>) =>
      h.findUsersWithFilters(filter, options),
  }),
}));
vi.mock('@/facades', () => ({
  beneficiaryFacade: {
    getBeneficiaries: (userId: string) => h.getBeneficiaries(userId),
    createBeneficiary: (userId: string, data: Record<string, unknown>) => h.createBeneficiary(userId, data),
  },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { GET, POST } from '@/app/api/beneficiaries/route';

const createdAt = new Date('2024-01-01T00:00:00.000Z');

function authed(email = 'owner@example.com') {
  h.auth.mockResolvedValue({ user: { email } } as never);
}

function owner(user: Record<string, unknown> | null) {
  h.findByEmail.mockImplementation(async (email: string) => {
    if (email === 'owner@example.com') return user;
    if (email === 'known@example.com') return { id: 'acc-1' };
    return null;
  });
}

function get() {
  return GET(new NextRequest('http://localhost/api/beneficiaries'));
}

function post(body: unknown) {
  return POST(
    new NextRequest('http://localhost/api/beneficiaries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

const location = { address: ' 1 rue ', city: ' Dakar ', country: ' SN ', postalCode: ' 12000 ' };

describe('GET /api/beneficiaries — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authed();
    owner({ id: 'user-1' });
    h.getBeneficiaries.mockResolvedValue([]);
    h.findUsersWithFilters.mockImplementation(async (filter: Record<string, unknown>) => {
      const phone = filter['phone'];
      if (phone === '+221') return { data: [{ id: 'phone-user' }] };
      if (phone === '+000') return { data: [] };
      if (phone === '+missing') return {};
      return { data: [] };
    });
  });

  it('refuse sans email ou sans compte', async () => {
    h.auth.mockResolvedValue(null as never);
    expect((await get()).status).toBe(401);
    h.auth.mockResolvedValue({ user: {} } as never);
    expect((await get()).status).toBe(401);
    authed();
    owner(null);
    expect((await get()).status).toBe(404);
  });

  it('résout l’identifiant via id, _id ou une chaîne vide', async () => {
    await get();
    expect(h.getBeneficiaries).toHaveBeenCalledWith('user-1');

    owner({ _id: { toString: () => 'oid-user' } });
    await get();
    expect(h.getBeneficiaries).toHaveBeenLastCalledWith('oid-user');

    owner({});
    await get();
    expect(h.getBeneficiaries).toHaveBeenLastCalledWith('');
  });

  it('marque le compte, le statut et les dates de chaque bénéficiaire', async () => {
    owner({ id: 'user-1' });
    h.getBeneficiaries.mockResolvedValue([
      {
        id: 'b1',
        firstName: 'Awa',
        lastName: 'Diop',
        email: 'known@example.com',
        phone: '+111',
        relationship: 'CHILD',
        isActive: true,
        createdAt,
        updatedAt: createdAt,
      },
      {
        id: 'b2',
        firstName: 'Ben',
        lastName: 'Sow',
        email: 'unknown@example.com',
        phone: '+221',
        relationship: 'PARENT',
        isActive: false,
        createdAt,
        updatedAt: createdAt,
      },
      {
        _id: { toString: () => 'b3' },
        firstName: 'Cam',
        lastName: 'Fall',
        phone: '+000',
        relationship: 'OTHER',
        isActive: true,
      },
      {
        firstName: 'Dio',
        lastName: 'Ba',
        relationship: 'FRIEND',
        isActive: false,
      },
      {
        id: 'b5',
        firstName: 'Eve',
        lastName: 'Ndour',
        email: 'unknown2@example.com',
        phone: '+missing',
        relationship: 'SPOUSE',
        isActive: true,
        createdAt,
        updatedAt: createdAt,
      },
    ]);

    const body = await (await get()).json();
    const rows = body.data as Array<Record<string, unknown>>;
    expect(rows.map((row) => row['hasAccount'])).toEqual([true, true, false, false, false]);
    expect(rows.map((row) => row['status'])).toEqual(['active', 'inactive', 'active', 'inactive', 'active']);
    expect(rows[0]?.['email']).toBe('known@example.com');
    expect(rows[2]?.['email']).toBe('');
    expect(rows[2]?.['id']).toBe('b3');
    expect(rows[2]?.['createdAt']).toEqual(expect.any(String));
    expect(rows[3]?.['phone']).toBe('');
    expect(rows[0]?.['createdAt']).toBe(createdAt.toISOString());

    const phones = h.findUsersWithFilters.mock.calls.map((call) => {
      const filter = call[0] as Record<string, unknown> | undefined;
      return filter?.['phone'];
    });
    expect(phones).toContain('+221');
    expect(phones).not.toContain('+111');
  });
});

describe('POST /api/beneficiaries — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authed();
    owner({ id: 'user-1' });
    h.findUsersWithFilters.mockResolvedValue({ data: [] });
    h.createBeneficiary.mockResolvedValue({
      success: true,
      beneficiary: {
        id: 'ben-1',
        firstName: 'Jane',
        lastName: 'Doe',
        relationship: 'CHILD',
        isActive: true,
        createdAt,
        updatedAt: createdAt,
        location: { address: '1 rue', city: 'Dakar', country: 'SN', postalCode: '12000' },
      },
    });
  });

  it('crée avec champs optionnels, compte lié et repli d’identifiant', async () => {
    const res = await post({
      firstName: ' Jane ',
      lastName: ' Doe ',
      relationship: 'CHILD',
      email: 'jane@example.com',
      phone: ' +221770000000 ',
      location,
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(h.createBeneficiary).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        firstName: 'Jane',
        lastName: 'Doe',
        email: 'jane@example.com',
        phone: '+221770000000',
        sendEmail: true,
        sendNotification: true,
        location: { address: '1 rue', city: 'Dakar', country: 'SN', postalCode: '12000' },
      }),
    );
    expect(body.data.location.postalCode).toBe('12000');
    expect(body.message).toBe('Bénéficiaire créé avec succès');

    h.createBeneficiary.mockResolvedValueOnce({
      success: true,
      beneficiary: {
        id: 'ben-2',
        firstName: 'Jane',
        lastName: 'Doe',
        email: 'known@example.com',
        phone: '+221',
        relationship: 'CHILD',
        isActive: true,
        createdAt: '2024-05-01T00:00:00.000Z',
        updatedAt: createdAt,
        location: { city: 'Dakar' },
      },
    });
    h.findUsersWithFilters.mockResolvedValue({ data: [{ id: 'should-not-matter' }] });
    const linked = await (await post({
      firstName: 'Jane',
      lastName: 'Doe',
      relationship: 'CHILD',
      email: 'known@example.com',
      phone: '+221',
      location: { address: '1 rue', city: 'Dakar', country: 'SN', postalCode: '   ' },
    })).json();
    expect(linked.data.hasAccount).toBe(true);
    expect(linked.data.createdAt).toBe('2024-05-01T00:00:00.000Z');
    expect(linked.data.location.address).toBe('');
    expect(linked.data.location.postalCode).toBeUndefined();
    const created = h.createBeneficiary.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(created).not.toHaveProperty('postalCode');
    expect((created['location'] as Record<string, unknown>)).not.toHaveProperty('postalCode');

    owner({ _id: { toString: () => 'oid-user' } });
    h.createBeneficiary.mockResolvedValueOnce({
      success: true,
      beneficiary: {
        _id: { toString: () => 'ben-3' },
        firstName: 'Jo',
        lastName: 'Ba',
        phone: '+221',
        relationship: 'OTHER',
        isActive: false,
        createdAt: 1700000000000,
        location: { address: 'A', city: 'B', country: 'SN', postalCode: '99000' },
      },
    });
    h.findUsersWithFilters.mockResolvedValue({ data: [{ id: 'phone-user' }] });
    const fallback = await (await post({
      firstName: 'Jo',
      lastName: 'Ba',
      relationship: 'OTHER',
      phone: '+221',
      location: { address: 'A', city: 'B', country: 'SN' },
    })).json();
    expect(h.createBeneficiary).toHaveBeenLastCalledWith('oid-user', expect.any(Object));
    expect(fallback.data.id).toBe('ben-3');
    expect(fallback.data.hasAccount).toBe(true);
    expect(fallback.data.status).toBe('inactive');
    expect(fallback.data.email).toBe('');
    expect(fallback.data.location.postalCode).toBe('99000');
    expect(fallback.data.createdAt).toEqual(expect.any(String));
    expect(fallback.data.updatedAt).toEqual(expect.any(String));

    owner({});
    h.findByEmail.mockImplementation(async (email: string) => (email === 'owner@example.com' ? {} : null));
    h.createBeneficiary.mockResolvedValueOnce({
      success: true,
      beneficiary: {
        id: 'ben-4',
        firstName: 'Nu',
        lastName: 'Ll',
        relationship: 'FRIEND',
        isActive: true,
        updatedAt: '2024-06-01T00:00:00.000Z',
      },
    });
    const emptyId = await (await post({
      firstName: 'Nu',
      lastName: 'Ll',
      relationship: 'FRIEND',
      email: '',
      location: { address: 'A', city: 'B', country: 'SN' },
    })).json();
    expect(h.createBeneficiary).toHaveBeenLastCalledWith('', expect.any(Object));
    const payload = h.createBeneficiary.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(payload['sendEmail']).toBe(false);
    expect(payload).not.toHaveProperty('email');
    expect(payload).not.toHaveProperty('phone');
    expect(emptyId.data.updatedAt).toBe('2024-06-01T00:00:00.000Z');
    expect(emptyId.data.location.country).toBe('');
  });

  it('propage les refus d’auth, d’utilisateur, de localisation et de façade', async () => {
    h.auth.mockResolvedValue(null as never);
    expect((await post({ firstName: 'A', lastName: 'B', relationship: 'OTHER', location })).status).toBe(401);

    authed();
    owner(null);
    expect((await post({
      firstName: 'A',
      lastName: 'B',
      relationship: 'OTHER',
      location: { address: 'A', city: 'B', country: 'SN' },
    })).status).toBe(404);

    owner({ id: 'user-1' });
    const spy = vi.spyOn(errorHandler, 'validateBody').mockReturnValue({
      firstName: 'A',
      lastName: 'B',
      relationship: 'OTHER',
    } as never);
    const missingLocation = await post({ firstName: 'A', lastName: 'B', relationship: 'OTHER' });
    expect((await missingLocation.json()).error).toBe('La localisation est requise');
    spy.mockRestore();

    h.createBeneficiary.mockResolvedValueOnce({ success: false });
    const noMessage = await post({
      firstName: 'A',
      lastName: 'B',
      relationship: 'OTHER',
      location: { address: 'A', city: 'B', country: 'SN' },
    });
    expect((await noMessage.json()).error).toBe('Erreur lors de la création du bénéficiaire');

    h.createBeneficiary.mockResolvedValueOnce({ success: false, error: 'Nom pris' });
    expect((await (await post({
      firstName: 'A',
      lastName: 'B',
      relationship: 'OTHER',
      location: { address: 'A', city: 'B', country: 'SN' },
    })).json()).error).toBe('Nom pris');

    h.createBeneficiary.mockResolvedValueOnce({ success: true });
    expect((await (await post({
      firstName: 'A',
      lastName: 'B',
      relationship: 'OTHER',
      location: { address: 'A', city: 'B', country: 'SN' },
    })).json()).error).toBe('Erreur lors de la création du bénéficiaire');
  });
});
