/**
 * Branches de GET/PUT /api/users/me : session, champs, préférences, providerInfo.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ROLES } from '@/lib/constants';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  findByEmail: vi.fn(async (_email: string) => null as Record<string, unknown> | null),
  updateOne: vi.fn(
    async (_filter: Record<string, unknown>, _update: Record<string, unknown>) => ({
      matchedCount: 1,
    }),
  ),
  invalidateAppCache: vi.fn(async (_scope: string) => undefined),
  usePassthrough: false,
  passthrough: null as unknown,
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/cache/redis', () => ({
  invalidateAppCache: (scope: string) => h.invalidateAppCache(scope),
}));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({
    findByEmail: (email: string) => h.findByEmail(email),
  }),
}));
vi.mock('@/lib/mongodb', () => ({
  getMongoClient: async () => ({
    db: () => ({
      collection: (_name: string) => ({
        updateOne: (filter: Record<string, unknown>, update: Record<string, unknown>) =>
          h.updateOne(filter, update),
      }),
    }),
  }),
}));
vi.mock('@/lib/mappers/user.mapper', () => ({
  mapUserToResponse: (doc: Record<string, unknown>) => ({
    id: doc['id'] ?? doc['email'],
    email: doc['email'],
  }),
}));
vi.mock('@/lib/api/error-handler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/error-handler')>();
  return {
    ...actual,
    validateBody: ((body: unknown, schema: unknown) => {
      if (h.usePassthrough) return h.passthrough;
      return actual.validateBody(body, schema as Parameters<typeof actual.validateBody>[1]);
    }) as typeof actual.validateBody,
  };
});

import { GET, PUT } from '@/app/api/users/me/route';

const user = {
  email: 'user@test.fr',
  roles: [ROLES.CUSTOMER],
  firstName: 'Ada',
  lastName: 'Lovelace',
};

function put(body: Record<string, unknown>) {
  return PUT(
    new NextRequest('http://localhost:3000/api/users/me', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

function get() {
  return GET(new NextRequest('http://localhost:3000/api/users/me'));
}

function savedSet(): Record<string, unknown> {
  const update = h.updateOne.mock.calls.at(-1)?.[1];
  return (update?.['$set'] ?? {}) as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.usePassthrough = false;
  h.passthrough = null;
  h.auth.mockResolvedValue({ user: { email: 'User@Test.fr' } });
  h.findByEmail.mockResolvedValue({ ...user });
  h.updateOne.mockResolvedValue({ matchedCount: 1 });
});

describe('GET /api/users/me', () => {
  it.each([
    ['session nulle', null],
    ['sans utilisateur', {}],
    ['sans email', { user: {} }],
    ['email vide', { user: { email: '' } }],
  ])('répond 401 si %s', async (_label, session) => {
    h.auth.mockResolvedValue(session);
    const res = await get();
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Non autorisé');
    expect(h.findByEmail).not.toHaveBeenCalled();
  });

  it('renvoie le profil mappé', async () => {
    const res = await get();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(h.findByEmail).toHaveBeenCalledWith('User@Test.fr');
    expect(body.user).toEqual({ id: 'user@test.fr', email: 'user@test.fr' });
  });

  it('répond 404 si le compte n’existe pas', async () => {
    h.findByEmail.mockResolvedValueOnce(null);
    const res = await get();
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('Ressource non trouvée');
  });
});

describe('PUT /api/users/me — session et champs', () => {
  it.each([
    ['session nulle', null],
    ['sans utilisateur', {}],
    ['sans email', { user: {} }],
    ['email vide', { user: { email: '' } }],
  ])('répond 401 si %s', async (_label, session) => {
    h.auth.mockResolvedValue(session);
    const res = await put({});
    expect(res.status).toBe(401);
    expect(h.updateOne).not.toHaveBeenCalled();
  });

  it('n’écrit que updatedAt quand le corps est vide', async () => {
    const res = await put({});
    expect(res.status).toBe(200);
    const set = savedSet();
    expect(set['updatedAt']).toBeInstanceOf(Date);
    expect(set['name']).toBeUndefined();
    expect(set['preferences']).toBeUndefined();
    expect(set['providerInfo']).toBeUndefined();
    expect(h.updateOne).toHaveBeenCalledWith({ email: 'user@test.fr' }, expect.any(Object));
    expect(h.invalidateAppCache).toHaveBeenCalledWith('UserRepository');
  });

  it('recopie les champs renseignés, après trim', async () => {
    const res = await put({
      name: '  Ada Lovelace  ',
      firstName: ' Ada ',
      lastName: ' Lovelace ',
      phone: '  +33  ',
      company: ' Analytical ',
      address: ' 1 rue  ',
      dateOfBirth: '1990-01-02',
      countryOfResidence: ' FR ',
      targetCountry: ' SN ',
      targetCity: ' Dakar ',
      monthlyBudget: ' 500 ',
      marketingConsent: true,
      kycConsent: true,
      specialty: ' Maths ',
    });
    expect(res.status).toBe(200);
    const set = savedSet();
    expect(set['name']).toBe('Ada Lovelace');
    expect(set['firstName']).toBe('Ada');
    expect(set['lastName']).toBe('Lovelace');
    expect(set['phone']).toBe('+33');
    expect(set['company']).toBe('Analytical');
    expect(set['address']).toBe('1 rue');
    expect(set['dateOfBirth']).toEqual(new Date('1990-01-02'));
    expect(set['countryOfResidence']).toBe('FR');
    expect(set['targetCountry']).toBe('SN');
    expect(set['targetCity']).toBe('Dakar');
    expect(set['monthlyBudget']).toBe('500');
    expect(set['marketingConsent']).toBe(true);
    expect(set['kycConsent']).toBe(true);
    expect(set['specialty']).toBe('Maths');
    expect((await res.json()).user.email).toBe('user@test.fr');
  });

  it('ramène les chaînes vides à null et les consentements à false', async () => {
    const res = await put({
      name: '   ',
      firstName: '',
      lastName: '  ',
      phone: '',
      company: ' ',
      address: '',
      dateOfBirth: '',
      countryOfResidence: ' ',
      targetCountry: '',
      targetCity: '  ',
      monthlyBudget: '',
      marketingConsent: false,
      kycConsent: false,
      specialty: ' ',
    });
    expect(res.status).toBe(200);
    const set = savedSet();
    for (const key of [
      'name',
      'firstName',
      'lastName',
      'phone',
      'company',
      'address',
      'dateOfBirth',
      'countryOfResidence',
      'targetCountry',
      'targetCity',
      'monthlyBudget',
      'specialty',
    ]) {
      expect(set[key]).toBeNull();
    }
    expect(set['marketingConsent']).toBe(false);
    expect(set['kycConsent']).toBe(false);
  });

  it('tolère des chaînes nulles hors schéma (chaînage optionnel)', async () => {
    h.usePassthrough = true;
    h.passthrough = {
      name: null,
      firstName: null,
      lastName: null,
      phone: null,
      company: null,
      address: null,
      dateOfBirth: null,
      countryOfResidence: null,
      targetCountry: null,
      targetCity: null,
      monthlyBudget: null,
      specialty: null,
    };
    const res = await put({});
    expect(res.status).toBe(200);
    const set = savedSet();
    expect(set['name']).toBeNull();
    expect(set['firstName']).toBeNull();
    expect(set['specialty']).toBeNull();
    expect(set['dateOfBirth']).toBeNull();
  });

  it('répond 404 si le compte à mettre à jour est introuvable', async () => {
    h.findByEmail.mockResolvedValueOnce(null);
    const res = await put({ name: 'Ada' });
    expect(res.status).toBe(404);
    expect(h.updateOne).not.toHaveBeenCalled();
  });

  it('répond 404 si Mongo ne matche aucune ligne', async () => {
    h.updateOne.mockResolvedValueOnce({ matchedCount: 0 });
    const res = await put({ name: 'Ada' });
    expect(res.status).toBe(404);
    expect(h.invalidateAppCache).toHaveBeenCalledWith('UserRepository');
  });

  it('répond 404 si le profil disparaît après l’écriture', async () => {
    h.findByEmail.mockResolvedValueOnce({ ...user }).mockResolvedValueOnce(null);
    const res = await put({ name: 'Ada' });
    expect(res.status).toBe(404);
  });
});

describe('PUT /api/users/me — préférences', () => {
  it('enregistre des préférences complètes', async () => {
    const res = await put({
      preferences: {
        language: 'en',
        timezone: 'Africa/Dakar',
        notifications: true,
        emailNotifications: true,
        smsNotifications: true,
        notificationEmailByType: { BOOKING: true, MESSAGE: false },
      },
    });
    expect(res.status).toBe(200);
    expect(savedSet()['preferences']).toEqual({
      language: 'en',
      timezone: 'Africa/Dakar',
      notifications: true,
      emailNotifications: true,
      smsNotifications: true,
      notificationEmailByType: { BOOKING: true, MESSAGE: false },
    });
  });

  it('applique les valeurs par défaut quand les préférences sont vides ou fausses', async () => {
    const res = await put({
      preferences: {
        language: '',
        timezone: '',
        notifications: false,
        emailNotifications: false,
        smsNotifications: false,
      },
    });
    expect(res.status).toBe(200);
    const prefs = savedSet()['preferences'] as Record<string, unknown>;
    expect(prefs['language']).toBe('fr');
    expect(prefs['timezone']).toBe('Europe/Paris');
    expect(prefs['notifications']).toBe(false);
    expect(prefs['emailNotifications']).toBe(false);
    expect(prefs['smsNotifications']).toBe(false);
    expect(prefs).not.toHaveProperty('notificationEmailByType');
  });
});

describe('PUT /api/users/me — providerInfo', () => {
  it.each([
    ['prestataire', [ROLES.PROVIDER], 200],
    ['admin', [ROLES.ADMIN], 200],
    ['superadmin', [ROLES.SUPERADMIN], 200],
    ['client', [ROLES.CUSTOMER], 403],
    ['sans rôle', undefined, 403],
    ['rôles vides', [] as string[], 403],
  ])('%s : statut %s', async (_label, roles, status) => {
    const existing: Record<string, unknown> = { email: 'user@test.fr' };
    if (roles !== undefined) existing['roles'] = roles;
    h.findByEmail.mockResolvedValue(existing);
    const res = await put({ providerInfo: { description: 'Après' } });
    expect(res.status).toBe(status);
    if (status === 200) {
      expect(savedSet()['providerInfo']).toEqual(expect.objectContaining({ description: 'Après' }));
    } else {
      expect(h.updateOne).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['objet', { isVerified: true, description: 'Avant' }, true],
    ['tableau', ['x'], false],
    ['chaîne', 'texte', false],
    ['nul', null, false],
  ])('providerInfo existant %s', async (_label, providerInfo, keepVerified) => {
    h.findByEmail.mockResolvedValue({
      email: 'user@test.fr',
      roles: [ROLES.PROVIDER],
      providerInfo,
    });
    const res = await put({ providerInfo: { description: 'Après', isVerified: false } });
    expect(res.status).toBe(200);
    const saved = savedSet()['providerInfo'] as Record<string, unknown>;
    expect(saved['description']).toBe('Après');
    expect(saved['isVerified']).toBe(keepVerified);
  });
});
