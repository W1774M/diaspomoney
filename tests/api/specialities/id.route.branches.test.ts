/**
 * Branches encore ouvertes de GET/PUT/DELETE /api/specialities/[id].
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const ID = '507f1f77bcf86cd799439011';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({ user: { id: 'admin-1', roles: ['ADMIN'] } })),
  getById: vi.fn(async (_id: string) => ({ id: _id, name: 'Cardio' }) as { id: string; name: string } | null),
  update: vi.fn(async (_id: string, data: Record<string, unknown>) => ({ id: _id, ...data })),
  remove: vi.fn(async (_id: string) => undefined),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/services/speciality/speciality.service', () => ({
  specialityService: {
    getSpecialityById: (id: string) => h.getById(id),
    updateSpeciality: (id: string, data: Record<string, unknown>) => h.update(id, data),
    deleteSpeciality: (id: string) => h.remove(id),
  },
}));

import { DELETE, GET, PUT } from '@/app/api/specialities/[id]/route';

const methods = ['GET', 'PUT', 'DELETE'] as const;
type Method = (typeof methods)[number];

function call(
  method: Method,
  id: unknown,
  options?: { body?: Record<string, unknown>; requestId?: string },
) {
  const headers = new Headers();
  if (options?.requestId) headers.set('x-request-id', options.requestId);
  const init: { method: string; headers: Headers; body?: string } = { method, headers };
  if (options && 'body' in options) {
    headers.set('content-type', 'application/json');
    init.body = JSON.stringify(options.body);
  }
  const request = new NextRequest('http://localhost/api/specialities/x', init);
  const params = { params: { id: id as string } };
  if (method === 'GET') return GET(request, params);
  if (method === 'PUT') return PUT(request, params);
  return DELETE(request, params);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: 'admin-1', roles: ['ADMIN'] } });
  h.getById.mockResolvedValue({ id: ID, name: 'Cardio' });
  h.update.mockResolvedValue({ id: ID, name: 'Cardio' } as never);
  h.remove.mockResolvedValue(undefined);
});

describe.each(methods)('%s /api/specialities/[id]', (method) => {
  it.each([
    ['session absente', null],
    ['sans utilisateur', {}],
    ['sans identifiant', { user: { roles: ['ADMIN'] } }],
    ['identifiant vide', { user: { id: '', roles: ['ADMIN'] } }],
  ])('répond 401 si %s', async (_label, session) => {
    h.auth.mockResolvedValue(session);
    const res = method === 'GET' ? await call(method, ID) : await call(method, ID, { body: {} });
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Non autorisé');
  });

  it.each([
    ['absent', undefined],
    ['vide', ''],
    ['invalide', 'bad'],
  ])('répond 400 si l’id est %s', async (_label, id) => {
    const res = method === 'GET' ? await call(method, id) : await call(method, id, { body: {} });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('ID de spécialité requis');
    expect(h.getById).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
  });
});

describe('GET /api/specialities/[id]', () => {
  it('renvoie la spécialité et lit l’identifiant de requête', async () => {
    const res = await call('GET', ID, { requestId: 'req-get' });
    expect(res.status).toBe(200);
    expect((await res.json()).speciality).toEqual({ id: ID, name: 'Cardio' });
  });

  it('répond 500 si la lecture échoue', async () => {
    h.getById.mockRejectedValueOnce(new Error('panne'));
    const res = await call('GET', ID);
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('Erreur lors de la récupération de la spécialité');
  });
});

describe('PUT /api/specialities/[id]', () => {
  it.each([
    ['rôles absents', { id: 'admin-1' }],
    ['rôles vides', { id: 'admin-1', roles: [] as string[] }],
    ['un client', { id: 'admin-1', roles: ['CUSTOMER'] }],
  ])('répond 403 pour %s', async (_label, user) => {
    h.auth.mockResolvedValue({ user });
    const res = await call('PUT', ID, { body: {} });
    expect(res.status).toBe(403);
    expect(h.update).not.toHaveBeenCalled();
  });

  it.each([[['ADMIN']], [['SUPERADMIN']], [['ADMIN', 'SUPERADMIN']]])(
    'autorise %j',
    async (roles) => {
      h.auth.mockResolvedValue({ user: { id: 'admin-1', roles } });
      const res = await call('PUT', ID, { body: {}, requestId: 'req-put' });
      expect(res.status).toBe(200);
      expect(h.update).toHaveBeenCalledWith(ID, {});
    },
  );

  it('mappe nom, description, catégorie et activité', async () => {
    h.update.mockResolvedValueOnce({ id: ID, name: 'Cardio' } as never);
    const res = await call('PUT', ID, {
      body: {
        name: 'Cardio',
        description: 'Soins du cœur',
        category: 'HEALTH',
        isActive: false,
      },
    });
    expect(res.status).toBe(200);
    expect((await res.json()).speciality).toMatchObject({ id: ID, name: 'Cardio' });
    expect(h.update).toHaveBeenCalledWith(ID, {
      name: 'Cardio',
      description: 'Soins du cœur',
      group: 'HEALTH',
      isActive: false,
    });
  });

  it('répond 404 si la spécialité est introuvable', async () => {
    h.update.mockRejectedValueOnce(new Error('Spécialité non trouvée'));
    const res = await call('PUT', ID, { body: { name: 'Cardio' } });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('Spécialité non trouvée');
  });

  it('répond 409 si le nom existe déjà', async () => {
    h.update.mockRejectedValueOnce(new Error('Ce nom existe déjà'));
    const res = await call('PUT', ID, { body: { name: 'Cardio' } });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('Ce nom existe déjà');
  });

  it('répond 500 pour une erreur Error quelconque', async () => {
    h.update.mockRejectedValueOnce(new Error('panne'));
    const res = await call('PUT', ID, { body: { name: 'Cardio' } });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('Erreur lors de la mise à jour de la spécialité');
  });

  it('répond 500 si l’erreur n’est pas une Error', async () => {
    h.update.mockRejectedValueOnce('panne' as never);
    const res = await call('PUT', ID, { body: { name: 'Cardio' } });
    expect(res.status).toBe(500);
  });
});

describe('DELETE /api/specialities/[id]', () => {
  it.each([
    ['rôles absents', { id: 'admin-1' }],
    ['rôles vides', { id: 'admin-1', roles: [] as string[] }],
    ['un client', { id: 'admin-1', roles: ['CUSTOMER'] }],
  ])('répond 403 pour %s', async (_label, user) => {
    h.auth.mockResolvedValue({ user });
    const res = await call('DELETE', ID);
    expect(res.status).toBe(403);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it.each([[['ADMIN']], [['SUPERADMIN']], [['CUSTOMER', 'SUPERADMIN']]])(
    'autorise %j',
    async (roles) => {
      h.auth.mockResolvedValue({ user: { id: 'admin-1', roles } });
      const res = await call('DELETE', ID, { requestId: 'req-del' });
      expect(res.status).toBe(200);
      expect((await res.json()).message).toBe('Spécialité supprimée avec succès');
      expect(h.remove).toHaveBeenCalledWith(ID);
    },
  );

  it('répond 404 si la spécialité est introuvable', async () => {
    h.remove.mockRejectedValueOnce(new Error('Spécialité non trouvée'));
    const res = await call('DELETE', ID);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('Spécialité non trouvée');
  });

  it('répond 500 pour une autre Error', async () => {
    h.remove.mockRejectedValueOnce(new Error('panne'));
    const res = await call('DELETE', ID);
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('Erreur lors de la suppression de la spécialité');
  });

  it('répond 500 si l’erreur n’est pas une Error', async () => {
    h.remove.mockRejectedValueOnce('panne' as never);
    const res = await call('DELETE', ID);
    expect(res.status).toBe(500);
  });
});
