import { ObjectId } from 'mongodb';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ROLES } from '@/lib/constants';
import { getDatabase } from '@/lib/mongodb';

const { mockAuth } = vi.hoisted(() => ({ mockAuth: vi.fn() }));

vi.mock('@/auth', () => ({ auth: mockAuth }));

import { GET, POST } from '@/app/api/institution/directory/route';
import { DELETE } from '@/app/api/institution/directory/[id]/route';

async function seedInstitution(category?: string) {
  const _id = new ObjectId();
  await (await getDatabase()).collection('users').insertOne({
    _id,
    email: `${_id.toString()}@test.fr`,
    name: 'Clinique',
    roles: [ROLES.PROVIDER],
    status: 'ACTIVE',
    providerInfo: { type: 'INSTITUTION', ...(category ? { category } : {}) },
  });
  mockAuth.mockResolvedValue({ user: { id: _id.toString(), roles: [ROLES.PROVIDER] } });
  return _id.toString();
}

describe('annuaire institution', () => {
  beforeEach(() => {
    mockAuth.mockResolvedValue(null);
  });

  it('refuse un visiteur et un client', async () => {
    const denied = await GET(new NextRequest('http://localhost/api/institution/directory?section=doctors'));
    expect(denied.status).toBe(401);

    const clientId = new ObjectId();
    await (await getDatabase()).collection('users').insertOne({
      _id: clientId,
      email: 'client@test.fr',
      name: 'Client',
      roles: [ROLES.CUSTOMER],
      status: 'ACTIVE',
    });
    mockAuth.mockResolvedValue({ user: { id: clientId.toString(), roles: [ROLES.CUSTOMER] } });
    const forbidden = await GET(new NextRequest('http://localhost/api/institution/directory?section=doctors'));
    expect(forbidden.status).toBe(403);
  });

  it('enregistre un médecin pour une institution santé et le retire', async () => {
    const institutionId = await seedInstitution('HEALTH');

    const created = await POST(new NextRequest('http://localhost/api/institution/directory', {
      method: 'POST',
      body: JSON.stringify({ section: 'doctors', name: '  Awa Diallo  ', note: 'Cardiologie' }),
      headers: { 'content-type': 'application/json' },
    }));
    expect(created.status).toBe(200);
    const createdBody = await created.json();
    expect(createdBody.entry.name).toBe('Awa Diallo');
    expect(createdBody.entry.note).toBe('Cardiologie');

    const listed = await GET(new NextRequest('http://localhost/api/institution/directory?section=doctors'));
    const listedBody = await listed.json();
    expect(listedBody.entries).toEqual([
      expect.objectContaining({ id: createdBody.entry.id, name: 'Awa Diallo' }),
    ]);

    const other = new ObjectId();
    await (await getDatabase()).collection('users').insertOne({
      _id: other,
      email: 'autre@test.fr',
      name: 'Autre',
      roles: [ROLES.PROVIDER],
      status: 'ACTIVE',
      providerInfo: { type: 'INSTITUTION', category: 'HEALTH' },
    });
    mockAuth.mockResolvedValue({ user: { id: other.toString(), roles: [ROLES.PROVIDER] } });
    const hidden = await GET(new NextRequest('http://localhost/api/institution/directory?section=doctors'));
    expect((await hidden.json()).entries).toEqual([]);

    mockAuth.mockResolvedValue({ user: { id: institutionId, roles: [ROLES.PROVIDER] } });
    const removed = await DELETE(
      new NextRequest(`http://localhost/api/institution/directory/${createdBody.entry.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: createdBody.entry.id }) },
    );
    expect(removed.status).toBe(200);
    const after = await GET(new NextRequest('http://localhost/api/institution/directory?section=doctors'));
    expect((await after.json()).entries).toEqual([]);
  });

  it('refuse une liste d’une autre catégorie et un nom vide', async () => {
    await seedInstitution('HEALTH');
    const wrong = await POST(new NextRequest('http://localhost/api/institution/directory', {
      method: 'POST',
      body: JSON.stringify({ section: 'teams', name: 'Équipe A' }),
      headers: { 'content-type': 'application/json' },
    }));
    expect(wrong.status).toBe(403);

    const empty = await POST(new NextRequest('http://localhost/api/institution/directory', {
      method: 'POST',
      body: JSON.stringify({ section: 'doctors', name: '   ' }),
      headers: { 'content-type': 'application/json' },
    }));
    expect(empty.status).toBe(400);
  });
});
