// @vitest-environment node
/**
 * Branches encore ouvertes de PUT/DELETE /api/beneficiaries/[id].
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const BEN_ID = '507f1f77bcf86cd799439011';
const USER_ID = '507f1f77bcf86cd799439099';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({ user: { email: 'client@example.com' } })),
  findByEmail: vi.fn(async (_email: string) => ({ id: USER_ID, email: 'client@example.com' }) as Record<string, unknown> | null),
  updateBeneficiary: vi.fn(
    async (_userId: string, _id: string, _data: Record<string, unknown>) => ({
      success: true,
      beneficiary: {
        id: BEN_ID,
        firstName: 'Awa',
        lastName: 'Diallo',
        email: 'awa@example.com',
        phone: '+221',
        relationship: 'CHILD',
        isActive: true,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      },
    }),
  ),
  deleteBeneficiary: vi.fn(async (_userId: string, _id: string) => ({ success: true })),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({
    findByEmail: (email: string) => h.findByEmail(email),
  }),
}));
vi.mock('@/facades', () => ({
  beneficiaryFacade: {
    updateBeneficiary: (userId: string, id: string, data: Record<string, unknown>) =>
      h.updateBeneficiary(userId, id, data),
    deleteBeneficiary: (userId: string, id: string) => h.deleteBeneficiary(userId, id),
  },
}));

import { DELETE, PUT } from '@/app/api/beneficiaries/[id]/route';

function put(body: unknown, id: string, withHeaders: boolean) {
  const payload = JSON.stringify(body);
  const init = withHeaders
    ? { method: 'PUT', headers: { 'content-type': 'application/json' }, body: payload }
    : { method: 'PUT', body: payload };
  return PUT(new NextRequest(`http://localhost/api/beneficiaries/${id}`, init), {
    params: { id },
  });
}

function del(id: string, withHeaders: boolean) {
  const request = withHeaders
    ? new NextRequest(`http://localhost/api/beneficiaries/${id}`, {
        method: 'DELETE',
        headers: { 'x-request-id': 'req-ben' },
      })
    : new NextRequest(`http://localhost/api/beneficiaries/${id}`, { method: 'DELETE' });
  return DELETE(request, { params: Promise.resolve({ id }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { email: 'client@example.com' } });
  h.findByEmail.mockResolvedValue({ id: USER_ID, email: 'client@example.com' });
  h.updateBeneficiary.mockResolvedValue({
    success: true,
    beneficiary: {
      id: BEN_ID,
      firstName: 'Awa',
      lastName: 'Diallo',
      email: 'awa@example.com',
      phone: '+221',
      relationship: 'CHILD',
      isActive: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    },
  });
  h.deleteBeneficiary.mockResolvedValue({ success: true });
});

describe('branches restantes /api/beneficiaries/[id]', () => {
  it('vide l’e-mail, le téléphone, et mappe un bénéficiaire incomplet', async () => {
    h.findByEmail.mockResolvedValueOnce({ email: 'client@example.com' });
    h.updateBeneficiary.mockResolvedValueOnce({
      success: true,
      beneficiary: {
        _id: { toString: () => BEN_ID },
        firstName: 'Awa',
        lastName: 'Diallo',
        relationship: 'CHILD',
        isActive: false,
      },
    } as never);

    const response = await put({ email: '', phone: '   ', firstName: 'Awa' }, BEN_ID, true);
    const body = await response.json();

    expect(response.status).toBe(200);
    const sent = h.updateBeneficiary.mock.calls[0]?.[2] as Record<string, unknown>;
    expect(sent['firstName']).toBe('Awa');
    expect(sent['email']).toBeUndefined();
    expect(sent['phone']).toBeUndefined();
    expect(body.beneficiary).toMatchObject({
      id: BEN_ID,
      email: '',
      phone: '',
      status: 'inactive',
    });
    expect(body.beneficiary.createdAt).toEqual(expect.any(String));
  });

  it('signale une mise à jour sans bénéficiaire ni motif', async () => {
    h.updateBeneficiary.mockResolvedValueOnce({ success: false } as never);
    const failed = await put({ email: 'awa@example.com' }, BEN_ID, false);
    expect(failed.status).toBe(400);
    expect((await failed.json()).error).toMatch(/mise à jour/);

    h.updateBeneficiary.mockResolvedValueOnce({ success: true } as never);
    const empty = await put({ phone: '' }, BEN_ID, true);
    expect(empty.status).toBe(400);
  });

  it('supprime selon les formes d’identifiant et le motif par défaut', async () => {
    const missingId = await del('', false);
    expect(missingId.status).toBe(400);

    h.findByEmail.mockResolvedValueOnce(null);
    expect((await del(BEN_ID, true)).status).toBe(404);

    h.findByEmail.mockResolvedValueOnce({ _id: { toString: () => USER_ID } });
    expect((await del(BEN_ID, false)).status).toBe(200);
    expect(h.deleteBeneficiary).toHaveBeenCalledWith(USER_ID, BEN_ID);

    h.findByEmail.mockResolvedValueOnce({ email: 'client@example.com' });
    h.deleteBeneficiary.mockResolvedValueOnce({ success: false });
    const failed = await del(BEN_ID, true);
    expect(failed.status).toBe(400);
    expect((await failed.json()).error).toMatch(/suppression/);
    expect(h.deleteBeneficiary).toHaveBeenLastCalledWith('', BEN_ID);
  });
});
