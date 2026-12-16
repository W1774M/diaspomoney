/**
 * Branches encore ouvertes de GET/PUT/DELETE /api/users/[id].
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const USER = '507f1f77bcf86cd799439011';
const CREATED = '2026-01-01T00:00:00.000Z';
const UPDATED = '2026-01-02T00:00:00.000Z';

type Profile = {
  email?: string;
  createdAt?: Date;
  updatedAt?: Date;
};

const h = vi.hoisted(() => {
  const findOne = vi.fn(
    async (
      _filter: Record<string, unknown>,
      _options: Record<string, unknown>,
    ): Promise<Record<string, unknown> | null> => null,
  );
  return {
    auth: vi.fn(async (): Promise<unknown> => ({ user: { id: USER, roles: ['ADMIN'] } })),
    getProfile: vi.fn(async (_id: string): Promise<Profile> => ({
      email: 'ada@test.fr',
      createdAt: new Date(CREATED),
      updatedAt: new Date(UPDATED),
    })),
    updateProfile: vi.fn(async (_id: string, _data: Record<string, unknown>): Promise<Profile> => ({
      email: 'ada@test.fr',
      createdAt: new Date(CREATED),
      updatedAt: new Date(UPDATED),
    })),
    getAuthorizationContext: vi.fn(async (_id: string) => ({ roles: ['ADMIN'] as string[] })),
    deleteAccount: vi.fn(async (_id: string) => undefined),
    getCollection: vi.fn(async (_name: string) => ({
      findOne: (filter: Record<string, unknown>, options: Record<string, unknown>) =>
        findOne(filter, options),
    })),
    findOne,
  };
});

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/mongodb', () => ({
  getCollection: (name: string) => h.getCollection(name),
}));
vi.mock('@/services/user/user.service', () => ({
  userService: {
    getUserProfile: (id: string) => h.getProfile(id),
    updateUserProfile: (id: string, data: Record<string, unknown>) => h.updateProfile(id, data),
    getAuthorizationContext: (id: string) => h.getAuthorizationContext(id),
    deleteUserAccount: (id: string) => h.deleteAccount(id),
  },
}));

import { DELETE, GET, PUT } from '@/app/api/users/[id]/route';

const methods = ['GET', 'PUT', 'DELETE'] as const;
type Method = (typeof methods)[number];

function buildRequest(method: string, options?: { body?: unknown; requestId?: string }) {
  const headers = new Headers();
  if (options?.requestId) headers.set('x-request-id', options.requestId);
  const init: { method: string; headers: Headers; body?: string } = { method, headers };
  if (options && 'body' in options) {
    headers.set('content-type', 'application/json');
    const body = options.body;
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  return new NextRequest('http://localhost/api/users/x', init);
}

function paramsOf(id: unknown, nullParams = false) {
  if (nullParams) return { params: null as never };
  return { params: { id: id as string } };
}

function call(method: Method, id: unknown, options?: { body?: unknown; requestId?: string; nullParams?: boolean }) {
  const request = buildRequest(method, options);
  const params = paramsOf(id, options?.nullParams === true);
  if (method === 'GET') return GET(request, params);
  if (method === 'PUT') return PUT(request, params);
  return DELETE(request, params);
}

function saved(): Record<string, unknown> {
  const data = h.updateProfile.mock.calls.at(-1)?.[1];
  if (!data) throw new Error('profil non mis à jour');
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: USER, roles: ['ADMIN'] } });
  h.getProfile.mockResolvedValue({
    email: 'ada@test.fr',
    createdAt: new Date(CREATED),
    updatedAt: new Date(UPDATED),
  });
  h.updateProfile.mockResolvedValue({
    email: 'ada@test.fr',
    createdAt: new Date(CREATED),
    updatedAt: new Date(UPDATED),
  });
  h.getAuthorizationContext.mockResolvedValue({ roles: ['ADMIN'] });
  h.deleteAccount.mockResolvedValue(undefined);
  h.findOne.mockResolvedValue(null);
});

describe.each(methods)('%s /api/users/[id] — garde et identifiant', (method) => {
  it.each([
    ['session absente', null],
    ['sans utilisateur', {}],
    ['sans identifiant', { user: {} }],
    ['identifiant vide', { user: { id: '' } }],
  ])('répond 401 si %s', async (_label, session) => {
    h.auth.mockResolvedValue(session);
    const res =
      method === 'PUT'
        ? await call(method, USER, { body: { firstName: 'Ada' } })
        : await call(method, USER);
    expect(res.status).toBe(401);
  });

  it.each([
    ['vide', ''],
    ['null', 'null'],
    ['undefined', 'undefined'],
    ['blanc', '   '],
    ['non hexadécimal', 'xyz'],
    ['numérique', 12],
  ])('répond 400 si l’id est %s', async (_label, id) => {
    const res = await call(method, id);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('ID utilisateur invalide');
    expect(h.getProfile).not.toHaveBeenCalled();
    expect(h.updateProfile).not.toHaveBeenCalled();
    expect(h.deleteAccount).not.toHaveBeenCalled();
  });

  it('répond 400 si les paramètres sont nuls', async () => {
    const res = await call(method, USER, { nullParams: true });
    expect(res.status).toBe(400);
  });

  it('répond 500 si l’authentification jette avant la lecture des paramètres', async () => {
    h.auth.mockRejectedValue(new Error('auth down'));
    const res = await call(method, USER, { nullParams: true });
    expect(res.status).toBe(500);
  });
});

describe('GET /api/users/[id]', () => {
  it('renvoie les dates ISO et lit l’identifiant de requête', async () => {
    const res = await call('GET', USER, { requestId: 'req-get' });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.user.email).toBe('ada@test.fr');
    expect(body.user.createdAt).toBe(CREATED);
    expect(body.user.updatedAt).toBe(UPDATED);
    expect(h.getAuthorizationContext).not.toHaveBeenCalled();
  });

  it('fabrique les dates manquantes', async () => {
    h.getProfile.mockResolvedValueOnce({ email: 'ada@test.fr' });
    const body = await (await call('GET', USER)).json();
    expect(body.user.createdAt).toEqual(expect.any(String));
    expect(body.user.updatedAt).toEqual(expect.any(String));
    expect(body.user.createdAt).not.toBe(CREATED);
  });

  it('répond 500 si la lecture échoue', async () => {
    h.getProfile.mockRejectedValueOnce(new Error('panne'));
    const res = await call('GET', USER);
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("Erreur lors de la récupération de l'utilisateur");
  });
});

describe('PUT /api/users/[id]', () => {
  it('recopie les champs renseignés, y compris les valeurs fausses ou vides', async () => {
    const res = await call('PUT', USER, {
      requestId: 'req-put',
      body: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        phone: '',
        company: 'Acme',
        address: '1 rue',
        roles: ['PROVIDER'],
        status: 'ACTIVE',
        specialty: 'cardio',
        recommended: false,
        clientNotes: '',
        preferences: { language: 'fr' },
      },
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.message).toBe('Utilisateur mis à jour avec succès');
    expect(body.user.createdAt).toBe(CREATED);
    expect(body.user.updatedAt).toBe(UPDATED);
    expect(saved()).toMatchObject({
      firstName: 'Ada',
      lastName: 'Lovelace',
      phone: '',
      company: 'Acme',
      address: '1 rue',
      roles: ['PROVIDER'],
      status: 'ACTIVE',
      specialty: 'cardio',
      recommended: false,
      clientNotes: '',
      preferences: { language: 'fr' },
    });
    expect(saved()['name']).toBeUndefined();
    expect(saved()['providerInfo']).toBeUndefined();
    expect(h.getCollection).not.toHaveBeenCalled();
  });

  it('découpe un nom complet', async () => {
    const res = await call('PUT', USER, { body: { name: 'Ada Marie Curie' } });
    expect(res.status).toBe(200);
    expect(saved()['firstName']).toBe('Ada');
    expect(saved()['lastName']).toBe('Marie Curie');
  });

  it('reprend le nom de famille fourni quand le nom n’a qu’un mot', async () => {
    const res = await call('PUT', USER, { body: { name: 'Ada', lastName: 'Byron' } });
    expect(res.status).toBe(200);
    expect(saved()['firstName']).toBe('Ada');
    expect(saved()['lastName']).toBe('Byron');
  });

  it('reprend le prénom fourni quand le nom commence par un blanc', async () => {
    const res = await call('PUT', USER, { body: { name: ' Lovelace', firstName: 'Grace' } });
    expect(res.status).toBe(200);
    expect(saved()['firstName']).toBe('Grace');
    expect(saved()['lastName']).toBe('Lovelace');
  });

  it('fabrique les dates manquantes de la réponse', async () => {
    h.updateProfile.mockResolvedValueOnce({ email: 'ada@test.fr' });
    const body = await (await call('PUT', USER, { body: { firstName: 'Ada' } })).json();
    expect(body.user.createdAt).toEqual(expect.any(String));
    expect(body.user.createdAt).not.toBe(CREATED);
    expect(body.user.updatedAt).toEqual(expect.any(String));
  });

  it('fusionne le providerInfo avec celui déjà en base', async () => {
    h.findOne.mockResolvedValueOnce({ providerInfo: { slug: 'clinique', type: 'INSTITUTION' } });
    const res = await call('PUT', USER, { body: { providerInfo: { type: 'INDIVIDUAL' } } });
    expect(res.status).toBe(200);
    expect(h.getCollection).toHaveBeenCalledWith('users');
    expect(h.findOne).toHaveBeenCalledWith(
      expect.anything(),
      { projection: { providerInfo: 1 } },
    );
    expect(saved()['providerInfo']).toMatchObject({ slug: 'clinique', type: 'INDIVIDUAL' });
  });

  it('part d’un providerInfo vide si le compte n’a pas de document', async () => {
    h.findOne.mockResolvedValueOnce(null);
    const res = await call('PUT', USER, { body: { providerInfo: { type: 'INDIVIDUAL' } } });
    expect(res.status).toBe(200);
    expect(saved()['providerInfo']).toMatchObject({ type: 'INDIVIDUAL' });
  });

  it('répond 500 si le corps JSON est nul', async () => {
    const res = await call('PUT', USER, { body: null });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("Erreur lors de la mise à jour de l'utilisateur");
    expect(h.updateProfile).not.toHaveBeenCalled();
  });

  it('répond 500 si le JSON est illisible', async () => {
    const res = await call('PUT', USER, { body: '{' });
    expect(res.status).toBe(500);
  });

  it('répond 404 si le compte à modifier est introuvable', async () => {
    h.updateProfile.mockRejectedValueOnce(new Error('Utilisateur non trouvé'));
    const res = await call('PUT', USER, { body: { firstName: 'Ada' } });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('Utilisateur non trouvé');
  });

  it('répond 500 si la mise à jour échoue autrement', async () => {
    h.updateProfile.mockRejectedValueOnce(new Error('panne'));
    const res = await call('PUT', USER, { body: { firstName: 'Ada' } });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("Erreur lors de la mise à jour de l'utilisateur");
  });
});

describe('DELETE /api/users/[id]', () => {
  it('laisse un admin anonymiser le compte', async () => {
    const res = await call('DELETE', USER, { requestId: 'req-del' });
    expect(res.status).toBe(200);
    expect((await res.json()).message).toBe(
      'Utilisateur supprimé avec succès (anonymisé conformément au RGPD)',
    );
    expect(h.deleteAccount).toHaveBeenCalledWith(USER);
  });

  it('laisse un super administrateur supprimer', async () => {
    h.getAuthorizationContext.mockResolvedValueOnce({ roles: ['SUPERADMIN'] });
    const res = await call('DELETE', USER);
    expect(res.status).toBe(200);
    expect(h.deleteAccount).toHaveBeenCalledWith(USER);
  });

  it('refuse un client', async () => {
    h.getAuthorizationContext.mockResolvedValueOnce({ roles: ['CUSTOMER'] });
    const res = await call('DELETE', USER);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('administrateurs');
    expect(h.deleteAccount).not.toHaveBeenCalled();
  });

  it('répond 404 si le compte est déjà absent', async () => {
    h.deleteAccount.mockRejectedValueOnce(new Error('Utilisateur non trouvé'));
    const res = await call('DELETE', USER);
    expect(res.status).toBe(404);
  });

  it('répond 500 si la suppression échoue autrement', async () => {
    h.deleteAccount.mockRejectedValueOnce(new Error('panne'));
    const res = await call('DELETE', USER);
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("Erreur lors de la suppression de l'utilisateur");
  });
});
