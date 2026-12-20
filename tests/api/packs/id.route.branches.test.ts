/**
 * Branches restantes de PATCH/DELETE /api/packs/[id].
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ROLES } from '@/lib/constants';

const OID = '507f1f77bcf86cd799439011';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({
    user: { id: 'admin-1', roles: ['ADMIN'] },
  })),
  findOne: vi.fn(async (_filter?: unknown) => null as Record<string, unknown> | null),
  findById: vi.fn(async (_id?: string) => null as Record<string, unknown> | null),
  deleteOne: vi.fn(async (_filter?: unknown) => ({ deletedCount: 1 })),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/mongodb', () => ({ default: vi.fn(async () => undefined) }));
vi.mock('@/models/Pack', () => ({
  default: {
    findOne: (filter: unknown) => h.findOne(filter),
    findById: (id: string) => h.findById(id),
    deleteOne: (filter: unknown) => h.deleteOne(filter),
  },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: (_ctx?: unknown) => ({
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  }),
}));

import { DELETE, PATCH } from '@/app/api/packs/[id]/route';

function packDoc() {
  return {
    _id: 'oid1',
    id: 'pack-1',
    label: 'Essentiel',
    description: 'Base',
    category: 'HEALTH',
    serviceIds: ['svc-1'],
    isActive: true,
    save: vi.fn(async () => undefined),
  };
}

function patch(body: unknown, id = OID) {
  return PATCH(
    new NextRequest(`http://localhost/api/packs/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: { id } },
  );
}

function del(id = OID) {
  return DELETE(
    new NextRequest(`http://localhost/api/packs/${id}`, { method: 'DELETE' }),
    { params: { id } },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: 'admin-1', roles: [ROLES.ADMIN] } });
  h.findOne.mockResolvedValue(null);
  h.findById.mockResolvedValue(null);
  h.deleteOne.mockResolvedValue({ deletedCount: 1 });
});

describe('branches restantes /api/packs/[id]', () => {
  it('PATCH retrouve un ObjectId et met à jour tous les champs', async () => {
    const doc = packDoc();
    h.findById.mockResolvedValueOnce(doc);

    const res = await patch({
      label: 'Premium',
      description: 'Complet',
      category: 'EDUCATION',
      serviceIds: ['svc-2', 'svc-3'],
      isActive: false,
    });

    expect(res.status).toBe(200);
    expect(h.findOne).toHaveBeenCalledWith({ id: OID });
    expect(h.findById).toHaveBeenCalledWith(OID);
    expect(doc.label).toBe('Premium');
    expect(doc.description).toBe('Complet');
    expect(doc.category).toBe('EDUCATION');
    expect(doc.serviceIds).toEqual(['svc-2', 'svc-3']);
    expect(doc.isActive).toBe(false);
    expect(doc.save).toHaveBeenCalled();
  });

  it('PATCH traite rôles absents comme non-admin', async () => {
    h.auth.mockResolvedValueOnce({ user: { id: 'admin-1' } });
    const res = await patch({ label: 'Nouveau' }, 'custom-id');
    expect(res.status).toBe(403);
  });

  it('PATCH 404 si custom id et ObjectId invalide', async () => {
    const res = await patch({ label: 'Nouveau' }, 'not-an-object-id');
    expect(res.status).toBe(404);
    expect(h.findById).not.toHaveBeenCalled();
  });

  it('DELETE refuse sans session et sans rôle admin', async () => {
    h.auth.mockResolvedValueOnce(null);
    expect((await del()).status).toBe(401);

    h.auth.mockResolvedValueOnce({ user: { id: 'u1' } });
    expect((await del()).status).toBe(403);

    h.auth.mockResolvedValueOnce({ user: { id: 'u1', roles: [ROLES.PROVIDER] } });
    expect((await del()).status).toBe(403);
  });

  it('DELETE retrouve via ObjectId puis supprime', async () => {
    const doc = packDoc();
    h.findById.mockResolvedValueOnce(doc);
    const res = await del(OID);
    expect(res.status).toBe(200);
    expect(h.deleteOne).toHaveBeenCalledWith({ _id: 'oid1' });
  });
});
