/**
 * Candidature prestataire du compte connecté : lecture et envoi des pièces.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';

const USER = '507f1f77bcf86cd799439011';

const doubles = vi.hoisted(() => {
  const auth = vi.fn();
  const insertOne = vi.fn();
  const updateOne = vi.fn();
  const next = vi.fn();
  const applications = {
    find: vi.fn(() => ({
      sort: () => ({ limit: () => ({ next }) }),
    })),
    updateOne,
    insertOne,
  };
  const files = { insertOne: vi.fn() };
  const getMongoClient = vi.fn(async () => ({
    db: () => ({
      collection: (name: string) => (name === 'provider_application_files' ? files : applications),
    }),
  }));
  return { auth, insertOne, updateOne, next, files, getMongoClient };
});

vi.mock('@/auth', () => ({ auth: doubles.auth }));
vi.mock('@/lib/mongodb', () => ({ getMongoClient: doubles.getMongoClient }));

import { GET, POST } from '@/app/api/provider-applications/route';

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
]);

function session(email?: string, name?: string) {
  doubles.auth.mockResolvedValue({
    user: {
      id: USER,
      roles: ['CUSTOMER'],
      ...(email !== undefined ? { email } : {}),
      ...(name !== undefined ? { name } : {}),
    },
  });
}

function post(form: FormData) {
  return POST(
    new NextRequest('http://localhost/api/provider-applications', {
      method: 'POST',
      body: form,
    }),
  );
}

describe('Candidature prestataire', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session('Ada@test.fr', 'Ada');
    doubles.next.mockResolvedValue(null);
    doubles.files.insertOne.mockResolvedValue({ insertedId: new ObjectId() });
    doubles.insertOne.mockResolvedValue({ insertedId: new ObjectId() });
    doubles.updateOne.mockResolvedValue({ matchedCount: 1 });
  });

  it('refuse une session absente', async () => {
    doubles.auth.mockResolvedValue(null);
    const got = await GET(new NextRequest('http://localhost/api/provider-applications'));
    expect(got.status).toBe(401);
    const posted = await post(new FormData());
    expect(posted.status).toBe(401);
  });

  it('renvoie la candidature ou null, avec ou sans e-mail', async () => {
    doubles.next.mockResolvedValueOnce({
      _id: new ObjectId(),
      name: 'Ada',
      email: 'ada@test.fr',
      status: 'contacted',
      source: 'csm',
      csmName: 'Fatou',
      providerUserId: 'p1',
      note: 'ok',
      documents: [{ kind: 'identity', fileId: 'f1', fileName: 'id.pdf', contentType: 'application/pdf' }],
      submittedAt: new Date('2026-01-01'),
      updatedAt: 'pas-une-date',
    });
    const found = await GET(new NextRequest('http://localhost/api/provider-applications'));
    expect(found.status).toBe(200);
    const body = await found.json();
    expect(body.application.status).toBe('contacted');
    expect(body.application.source).toBe('csm');
    expect(body.application.proposedBy).toBe('Fatou');
    expect(found.headers.get('Cache-Control')).toBe('no-store');

    session();
    doubles.next.mockResolvedValueOnce(null);
    const empty = await GET(new NextRequest('http://localhost/api/provider-applications'));
    expect((await empty.json()).application).toBeNull();
  });

  it('rejette un corps illisible, un fichier vide, trop lourd, inconnu ou sans identité', async () => {
    const plain = new NextRequest('http://localhost/api/provider-applications', {
      method: 'POST',
      body: 'texte',
      headers: { 'content-type': 'text/plain' },
    });
    expect((await POST(plain)).status).toBe(400);

    const empty = new FormData();
    empty.append('identity', new File([], 'vide.pdf'));
    empty.append('address', 'pas-un-fichier');
    expect((await post(empty)).status).toBe(400);

    const heavy = new FormData();
    heavy.append('identity', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'gros.pdf'));
    const heavyRes = await post(heavy);
    expect(heavyRes.status).toBe(400);
    expect((await heavyRes.json()).error).toMatch(/5 Mo/);

    const bad = new FormData();
    bad.append('identity', new File([new Uint8Array([1, 2, 3])], 'note.txt'));
    const badRes = await post(bad);
    expect(badRes.status).toBe(400);
    expect((await badRes.json()).error).toMatch(/format/i);

    const skillsOnly = new FormData();
    skillsOnly.append('skills', new File([PDF], 'cert.pdf'));
    expect((await post(skillsOnly)).status).toBe(400);
    expect(doubles.files.insertOne).not.toHaveBeenCalled();
  });

  it('crée une candidature avec les quatre pièces, ou met à jour la précédente', async () => {
    const form = new FormData();
    form.append('identity', new File([PDF], '@@@'));
    form.append('address', new File([JPEG], 'domicile.jpg'));
    form.append('skills', new File([PNG], 'certificat (1).png'));
    form.append('insurance', new File([WEBP], 'assurance.webp'));

    const created = await post(form);
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.documents).toHaveLength(4);
    expect(createdBody.documents[0].fileName).toBe('document');
    expect(createdBody.documents[0].label).toMatch(/identité/);
    expect(doubles.insertOne).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'ada@test.fr', status: 'new', source: 'roadmap' }),
    );

    const existingId = new ObjectId();
    doubles.next.mockResolvedValue({ _id: existingId });
    session('ada@test.fr');
    const again = new FormData();
    again.append('identity', new File([PDF], 'id.pdf'));
    const updated = await post(again);
    expect(updated.status).toBe(201);
    expect(doubles.updateOne).toHaveBeenCalledWith(
      { _id: existingId },
      expect.objectContaining({
        $set: expect.objectContaining({ status: 'new', userId: USER }),
      }),
    );
  });

  it('conserve le statut déjà porté par la candidature', async () => {
    doubles.next.mockResolvedValue({ _id: new ObjectId(), status: 'rejected' });
    const form = new FormData();
    form.append('identity', new File([PDF], 'id.pdf'));
    expect((await post(form)).status).toBe(201);
    expect(doubles.updateOne).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        $set: expect.objectContaining({ status: 'rejected' }),
      }),
    );
    expect(doubles.insertOne).not.toHaveBeenCalled();
  });
});
