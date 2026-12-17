// @vitest-environment node
/**
 * Branches de UserService sans Mongo : filtres, profils incomplets, mise à jour,
 * suppression, bénéficiaires, KYC et export.
 * Les décorateurs sont des pass-through : seul le corps des méthodes s'exécute.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserRole, UserStatus } from '@/lib/types/user.types';

const h = vi.hoisted(() => ({
  passThrough: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
  capture: vi.fn((..._args: unknown[]) => undefined),
  detect: vi.fn(async (..._args: unknown[]) => undefined),
  users: {
    findUsersWithFilters: vi.fn(async (..._args: unknown[]) => ({ data: [] as unknown[] })),
    findById: vi.fn(async (..._args: unknown[]) => null as unknown),
    update: vi.fn(async (..._args: unknown[]) => null as unknown),
  },
  beneficiaries: {
    findActiveByPayer: vi.fn(async (..._args: unknown[]) => ({ data: [] as unknown[] })),
    findByPayer: vi.fn(async (..._args: unknown[]) => ({ data: [] as unknown[] })),
    countByPayer: vi.fn(async (..._args: unknown[]) => 0),
    create: vi.fn(async (..._args: unknown[]) => ({ id: 'ben-1' })),
    deactivate: vi.fn(async (..._args: unknown[]) => true),
  },
  kyc: {
    findByUserId: vi.fn(async (..._args: unknown[]) => null as unknown),
    create: vi.fn(async (..._args: unknown[]) => ({ _id: 'kyc-1' })),
    delete: vi.fn(async (..._args: unknown[]) => undefined),
  },
  notes: {
    findAll: vi.fn(async (..._args: unknown[]) => [] as unknown[]),
    delete: vi.fn(async (..._args: unknown[]) => undefined),
  },
  tx: {
    findWithPagination: vi.fn(async (..._args: unknown[]) => ({ data: [] as unknown[] })),
  },
}));

vi.mock('@/lib/decorators/cache.decorator', () => ({
  Cacheable: h.passThrough,
  InvalidateCache: h.passThrough,
}));
vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/validate.decorator', () => ({ Validate: h.passThrough }));
vi.mock('@/lib/decorators/authorize.decorator', () => ({ Authorize: h.passThrough }));
vi.mock('@/lib/decorators/audit.decorator', () => ({ Audit: h.passThrough }));
vi.mock('@/lib/decorators/performance.decorator', () => ({ Performance: h.passThrough }));
vi.mock('@/lib/decorators/transaction.decorator', () => ({ Transaction: h.passThrough }));
vi.mock('@/repositories', () => ({
  getUserRepository: () => h.users,
  getBeneficiaryRepository: () => h.beneficiaries,
  getKYCRepository: () => h.kyc,
  getNotificationRepository: () => h.notes,
  getTransactionRepository: () => h.tx,
}));
vi.mock('@/lib/security/advanced-security', () => ({
  securityManager: { detectAnomalies: h.detect },
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: h.capture,
  captureMessage: vi.fn(),
  setUser: vi.fn(),
}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  childLogger: (..._args: unknown[]) => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

import { UserService, userService, type UserProfile } from '@/services/user/user.service';

const cree = new Date('2020-01-01T00:00:00.000Z');
const maj = new Date('2020-06-01T00:00:00.000Z');
const creeTexte = '2021-02-03T00:00:00.000Z';
const majTexte = '2021-03-04T00:00:00.000Z';
const servicesMixtes: unknown[] = [
  { id: 's1', name: 'Consult' },
  { name: 'SansId' },
  'string-service',
  {},
  { id: '', name: 'Nom' },
  { id: 0, name: 'Zero' },
];

const docs = {
  riche: {
    _id: { toString: () => 'id-riche' },
    email: 'riche@test.fr',
    firstName: 'Awa',
    lastName: 'Diallo',
    name: 'Awa Diallo',
    roles: ['PROVIDER'],
    status: 'ACTIVE',
    isEmailVerified: true,
    kycStatus: 'APPROVED',
    specialty: 'Généraliste',
    phone: '+237600000000',
    city: 'Douala',
    country: 'CM',
    company: 'Diaspo',
    address: 'Rue Joss',
    clientNotes: 'VIP',
    recommended: true,
    rating: 1,
    reviewCount: 1,
    specialties: ['ignoré'],
    services: ['ignoré'],
    selectedServices: ['a', 'b'],
    providerInfo: {
      rating: 4.5,
      reviewCount: 3,
      specialties: ['cardio'],
      services: servicesMixtes,
    },
    preferences: { language: 'en', timezone: 'Africa/Douala', notifications: false },
    createdAt: cree,
    updatedAt: maj,
  },
  repli: {
    id: 'id-repli',
    email: 'repli@test.fr',
    firstName: 'Awa',
    lastName: 'Diallo',
    status: 'INACTIVE',
    isEmailVerified: 'oui',
    emailVerified: false,
    kycStatus: null,
    specialty: 12,
    phone: 237,
    city: null,
    targetCity: 'Yaoundé',
    country: null,
    countryOfResidence: 'SN',
    company: 1,
    recommended: false,
    rating: 2,
    reviewCount: 4,
    specialties: ['dent'],
    services: ['svc'],
    selectedServices: 'a, b',
    providerInfo: {
      services: 'pas-un-tableau',
      specialties: 'nope',
      rating: 'haut',
      reviewCount: 'bas',
    },
    preferences: { language: '', timezone: '', notifications: true },
    createdAt: creeTexte,
    updatedAt: majTexte,
  },
  vide: {
    email: 'vide@test.fr',
    firstName: null,
    lastName: null,
    name: null,
    roles: null,
    isEmailVerified: 'non',
    emailVerified: 'non',
    kycStatus: null,
    providerInfo: null,
    preferences: null,
    selectedServices: 5,
    phone: 0,
    specialty: null,
    city: null,
    targetCity: null,
    country: null,
    countryOfResidence: null,
    createdAt: null,
    updatedAt: null,
  },
  partiel: {
    id: 'id-partiel',
    email: 'partiel@test.fr',
    name: 'Partiel Nom',
    status: 'ACTIVE',
    isEmailVerified: false,
    emailVerified: true,
    providerInfo: { rating: 4, reviewCount: 'beaucoup', specialties: 'ophtalmo' },
    rating: 9,
    reviewCount: 'non',
    specialties: 'dent',
    services: ['suivi'],
    specialty: '',
    phone: '',
    city: '',
    country: 0,
    countryOfResidence: 'FR',
    createdAt: cree,
  },
  sansInfo: {
    id: 'id-sans',
    email: 'sans@test.fr',
    firstName: 'Léa',
    lastName: 'Martin',
    roles: ['CSM'],
    status: 'SUSPENDED',
    rating: 1,
    reviewCount: 2,
    specialties: ['sage'],
    services: ['visite'],
    selectedServices: ['x'],
    kycStatus: 'REJECTED',
    emailVerified: true,
    preferences: 'texte',
    recommended: 'oui',
    targetCity: 'Dakar',
    countryOfResidence: 'SN',
    updatedAt: majTexte,
  },
} as const;

type Variante = keyof typeof docs;

type Attente = {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  roles: string[];
  kycStatus: string;
  rating: number;
  reviewCount: number;
  specialties: unknown;
  services: unknown;
  selectedServices: string[];
  isActive: boolean;
  isEmailVerified: boolean;
  avecProvider: boolean;
  status?: string;
  specialty?: string;
  phone?: string;
  city?: string;
  country?: string;
  createdAt?: Date;
  updatedAt?: Date;
};

const ATTENTES: Record<Variante, Attente> = {
  riche: {
    id: 'id-riche',
    firstName: 'Awa',
    lastName: 'Diallo',
    name: 'Awa Diallo',
    roles: ['PROVIDER'],
    kycStatus: 'APPROVED',
    rating: 4.5,
    reviewCount: 3,
    specialties: ['cardio'],
    services: servicesMixtes,
    selectedServices: ['a', 'b'],
    isActive: true,
    isEmailVerified: true,
    avecProvider: true,
    status: 'ACTIVE',
    specialty: 'Généraliste',
    phone: '+237600000000',
    city: 'Douala',
    country: 'CM',
    createdAt: cree,
    updatedAt: maj,
  },
  repli: {
    id: 'id-repli',
    firstName: 'Awa',
    lastName: 'Diallo',
    name: 'Awa Diallo',
    roles: [],
    kycStatus: 'PENDING',
    rating: 2,
    reviewCount: 4,
    specialties: ['dent'],
    services: ['svc'],
    selectedServices: ['a', 'b'],
    isActive: false,
    isEmailVerified: false,
    avecProvider: true,
    status: 'INACTIVE',
    city: 'Yaoundé',
    country: 'SN',
    createdAt: new Date(creeTexte),
    updatedAt: new Date(majTexte),
  },
  vide: {
    id: '',
    firstName: '',
    lastName: '',
    name: '',
    roles: [],
    kycStatus: 'PENDING',
    rating: 0,
    reviewCount: 0,
    specialties: [],
    services: [],
    selectedServices: [],
    isActive: false,
    isEmailVerified: false,
    avecProvider: false,
  },
  partiel: {
    id: 'id-partiel',
    firstName: '',
    lastName: '',
    name: 'Partiel Nom',
    roles: [],
    kycStatus: 'PENDING',
    rating: 4,
    reviewCount: 0,
    specialties: [],
    services: ['suivi'],
    selectedServices: [],
    isActive: true,
    isEmailVerified: false,
    avecProvider: true,
    status: 'ACTIVE',
    specialty: '',
    phone: '',
    city: '',
    createdAt: cree,
  },
  sansInfo: {
    id: 'id-sans',
    firstName: 'Léa',
    lastName: 'Martin',
    name: 'Léa Martin',
    roles: ['CSM'],
    kycStatus: 'REJECTED',
    rating: 1,
    reviewCount: 2,
    specialties: ['sage'],
    services: ['visite'],
    selectedServices: ['x'],
    isActive: false,
    isEmailVerified: true,
    avecProvider: false,
    status: 'SUSPENDED',
    city: 'Dakar',
    country: 'SN',
    updatedAt: new Date(majTexte),
  },
};

const OPTIONNELS = ['status', 'specialty', 'phone', 'city', 'country', 'createdAt', 'updatedAt'] as const;

function expectCommun(profil: UserProfile, variante: Variante, mode: 'liste' | 'profil') {
  const attente: Attente = { ...ATTENTES[variante] };
  if (variante === 'vide' && mode === 'profil') attente.status = 'PENDING';
  expect(profil).toMatchObject({
    id: attente.id,
    _id: attente.id,
    firstName: attente.firstName,
    lastName: attente.lastName,
    name: attente.name,
    roles: attente.roles,
    kycStatus: attente.kycStatus,
    rating: attente.rating,
    reviewCount: attente.reviewCount,
    specialties: attente.specialties,
    selectedServices: attente.selectedServices,
    isActive: attente.isActive,
    isEmailVerified: attente.isEmailVerified,
  });
  expect(profil.services as unknown).toEqual(attente.services);
  if (attente.avecProvider) expect(profil.providerInfo).toBeTruthy();
  else expect(profil.providerInfo).toBeUndefined();
  for (const cle of OPTIONNELS) {
    if (cle in attente) expect(profil[cle]).toEqual(attente[cle]);
    else expect(profil[cle]).toBeUndefined();
  }
}

function page(data: unknown[], offset = 0) {
  return { data, total: data.length, pagination: { limit: 50, page: 1, offset } };
}

function dernierMaj(): Record<string, unknown> {
  const appel = h.users.update.mock.calls.at(-1);
  if (!appel) throw new Error('mise à jour absente');
  return appel[1] as Record<string, unknown>;
}

const lieu = { address: 'Rue Joss', city: 'Douala', country: 'CM' };

function beneficiaire(extra: Record<string, unknown> = {}) {
  return {
    firstName: 'Mamadou',
    lastName: 'Diallo',
    relationship: 'PARENT',
    location: lieu,
    ...extra,
  };
}

function documentKyc(type: string) {
  return {
    type,
    fileUrl: 'https://exemple.test/doc.pdf',
    status: 'PENDING',
    uploadedAt: cree,
  };
}

beforeEach(() => {
  for (const groupe of [h.users, h.beneficiaries, h.kyc, h.notes, h.tx]) {
    for (const fn of Object.values(groupe)) {
      fn.mockReset();
    }
  }
  h.capture.mockReset();
  h.detect.mockReset();
  h.users.findUsersWithFilters.mockResolvedValue(page([]));
  h.users.findById.mockResolvedValue(null);
  h.users.update.mockImplementation(async (...args: unknown[]) => ({
    id: 'u1',
    email: 'a@test.fr',
    firstName: 'Awa',
    lastName: 'Diallo',
    status: 'ACTIVE',
    ...(args[1] as object),
  }));
  h.beneficiaries.findActiveByPayer.mockResolvedValue({ data: [] });
  h.beneficiaries.findByPayer.mockResolvedValue({ data: [] });
  h.beneficiaries.countByPayer.mockResolvedValue(0);
  h.beneficiaries.create.mockImplementation(async (...args: unknown[]) => ({
    id: 'ben-1',
    ...(args[0] as object),
  }));
  h.beneficiaries.deactivate.mockResolvedValue(true);
  h.kyc.findByUserId.mockResolvedValue(null);
  h.kyc.create.mockImplementation(async (...args: unknown[]) => ({
    _id: 'kyc-1',
    ...(args[0] as object),
  }));
  h.notes.findAll.mockResolvedValue([]);
  h.tx.findWithPagination.mockResolvedValue({ data: [] });
  h.detect.mockResolvedValue(undefined);
});

describe('UserService — branches restantes', () => {
  it('réutilise la même instance', () => {
    expect(UserService.getInstance()).toBe(userService);
  });

  it('filtre la liste et projette les profils riches, de repli et vides', async () => {
    h.users.findUsersWithFilters.mockImplementation(async (...args: unknown[]) => {
      const filtres = (args[0] ?? {}) as { roles?: unknown; status?: unknown };
      if (filtres.roles || filtres.status) return page([docs.riche], 8);
      return page([docs.riche, docs.repli, docs.vide, docs.partiel, docs.sansInfo], 0);
    });

    const liste = await userService.getUsers();
    expect(h.users.findUsersWithFilters).toHaveBeenCalledWith(
      {},
      { limit: 50, page: 1, offset: 0 },
    );
    expect(liste).toMatchObject({ total: 5, limit: 50, page: 1, offset: 0 });
    const parEmail = new Map(liste.data.map((profil) => [profil.email, profil]));
    expectCommun(parEmail.get('riche@test.fr')!, 'riche', 'liste');
    expectCommun(parEmail.get('repli@test.fr')!, 'repli', 'liste');
    expectCommun(parEmail.get('vide@test.fr')!, 'vide', 'liste');
    expectCommun(parEmail.get('partiel@test.fr')!, 'partiel', 'liste');
    expectCommun(parEmail.get('sans@test.fr')!, 'sansInfo', 'liste');

    const filtres = await userService.getUsers({ roles: [UserRole.PROVIDER], status: [UserStatus.ACTIVE] });
    expect(h.users.findUsersWithFilters).toHaveBeenLastCalledWith(
      { roles: [UserRole.PROVIDER], status: [UserStatus.ACTIVE] },
      { limit: 50, page: 1, offset: 0 },
    );
    expect(filtres).toMatchObject({ total: 1, offset: 8 });
    expectCommun(filtres.data[0]!, 'riche', 'liste');
  });

  it('remonte une panne lors de la liste', async () => {
    const panne = new Error('liste indisponible');
    h.users.findUsersWithFilters.mockRejectedValueOnce(panne);
    await expect(userService.getUsers()).rejects.toBe(panne);
    expect(h.capture).toHaveBeenCalledWith(panne);
  });

  it('compose le profil détaillé, le repli et les champs absents', async () => {
    const ordre: Variante[] = ['riche', 'repli', 'vide', 'partiel', 'sansInfo'];
    const profils: Partial<Record<Variante, UserProfile>> = {};
    for (const nom of ordre) {
      h.users.findById.mockResolvedValueOnce(docs[nom]);
      profils[nom] = await userService.getUserProfile(nom);
      expectCommun(profils[nom], nom, 'profil');
    }

    const riche = profils.riche!;
    expect(riche.company).toBe('Diaspo');
    expect(riche.address).toBe('Rue Joss');
    expect(riche.clientNotes).toBe('VIP');
    expect(riche.recommended).toBe(true);
    expect(riche.preferences).toEqual({
      language: 'en',
      timezone: 'Africa/Douala',
      notifications: false,
    });
    expect(riche.providerInfo?.services).toEqual([
      's1',
      'SansId',
      'string-service',
      '',
      'Nom',
      'Zero',
    ]);

    const repli = profils.repli!;
    expect(repli.recommended).toBe(false);
    expect(repli.company).toBeUndefined();
    expect(repli.address).toBeUndefined();
    expect(repli.clientNotes).toBeUndefined();
    expect(repli.preferences).toEqual({
      language: 'fr',
      timezone: 'Europe/Paris',
      notifications: true,
    });
    expect(repli.providerInfo?.services).toEqual([]);

    expect(profils.vide!.preferences).toEqual({
      language: 'fr',
      timezone: 'Europe/Paris',
      notifications: true,
    });
    expect(profils.vide!.recommended).toBeUndefined();
    expect(profils.sansInfo!.preferences).toEqual({
      language: 'fr',
      timezone: 'Europe/Paris',
      notifications: true,
    });
    expect(profils.sansInfo!.recommended).toBeUndefined();
    expect(profils.partiel!.providerInfo?.services).toEqual([]);
  });

  it('signale un profil introuvable ou une panne du dépôt', async () => {
    await expect(userService.getUserProfile('absent')).rejects.toThrow('Utilisateur non trouvé');
    expect(h.capture).toHaveBeenCalled();

    const panne = new Error('lecture impossible');
    h.users.findById.mockRejectedValueOnce(panne);
    await expect(userService.getUserProfile('u1')).rejects.toBe(panne);
    expect(h.capture).toHaveBeenCalledWith(panne);
  });

  it('lit le contexte d’autorisation selon l’identifiant, les rôles et le statut', async () => {
    h.users.findById.mockResolvedValueOnce({
      _id: { toString: () => 'id-1' },
      roles: ['ADMIN', 'CSM'],
      status: 'SUSPENDED',
    });
    expect(await userService.getAuthorizationContext('autre')).toEqual({
      id: 'id-1',
      roles: ['ADMIN', 'CSM'],
      status: 'SUSPENDED',
    });

    h.users.findById.mockResolvedValueOnce({ id: 'id-2' });
    expect(await userService.getAuthorizationContext('id-2')).toEqual({
      id: 'id-2',
      roles: [],
      status: 'PENDING',
    });

    h.users.findById.mockResolvedValueOnce({ email: 'a@test.fr', roles: ['CSM'], status: 'ACTIVE' });
    expect(await userService.getAuthorizationContext('secours')).toEqual({
      id: 'secours',
      roles: ['CSM'],
      status: 'ACTIVE',
    });

    await expect(userService.getAuthorizationContext('absent')).rejects.toThrow(
      'Utilisateur non trouvé',
    );
  });

  it('refuse un téléphone ou un pays invalide', async () => {
    const telephones = [
      'abc',
      '+12',
      '+1234567890123456',
      '00123',
      '0012345678901234',
      '012345678',
      '123456',
      '1234567890123456',
      '   ',
    ];
    for (const phone of telephones) {
      h.users.update.mockClear();
      await expect(userService.updateUserProfile('u1', { phone })).rejects.toThrow(
        'Numéro de téléphone invalide',
      );
      expect(h.users.update).not.toHaveBeenCalled();
    }
    await expect(
      userService.updateUserProfile('u1', { phone: 237 } as never),
    ).rejects.toThrow('Numéro de téléphone invalide');

    await expect(userService.updateUserProfile('u1', { country: 'US' })).rejects.toThrow(
      'Pays invalide',
    );
    await expect(
      userService.updateUserProfile('u1', { country: 1 } as never),
    ).rejects.toThrow('Pays invalide');
    expect(h.capture).toHaveBeenCalled();
  });

  it('accepte les téléphones et pays valides, y compris les champs vides', async () => {
    const telephones = [
      '+1234567',
      '+123456789012345',
      '0023767653118',
      '0612345678',
      '012345678901',
      '1234567',
      '123456789012345',
    ];
    for (const phone of telephones) {
      const profil = await userService.updateUserProfile('u1', { phone });
      expect(profil.phone).toBe(phone);
      expect(dernierMaj()['phone']).toBe(phone);
    }

    const pays = await userService.updateUserProfile('u1', { country: 'fr' });
    expect(pays.country).toBe('fr');
    expect(dernierMaj()['countryOfResidence']).toBe('fr');

    await userService.updateUserProfile('u1', {
      firstName: '',
      phone: '',
      country: '',
      name: '',
      email: '',
      preferences: null,
      providerInfo: null,
    } as never);
    expect(dernierMaj()).toMatchObject({
      firstName: '',
      phone: '',
      countryOfResidence: '',
    });
    expect(dernierMaj()).not.toHaveProperty('name');
    expect(dernierMaj()).not.toHaveProperty('email');
    expect(dernierMaj()).not.toHaveProperty('preferences');
    expect(dernierMaj()).not.toHaveProperty('providerInfo');
  });

  it('n’écrit que les champs présents et fusionne les préférences', async () => {
    await userService.updateUserProfile('u1', {
      firstName: 'Aminata',
      lastName: 'Sow',
      phone: '+33612345678',
      country: 'SN',
      roles: ['CUSTOMER', 'PROVIDER'],
      status: 'ACTIVE',
      specialty: 'Cardio',
      recommended: true,
      clientNotes: 'Note',
      preferences: { language: 'en', timezone: 'UTC', notifications: true },
      providerInfo: { rating: 1 },
      name: 'Aminata Sow',
      email: 'amine@test.fr',
    } as never);
    expect(dernierMaj()).toMatchObject({
      firstName: 'Aminata',
      lastName: 'Sow',
      phone: '+33612345678',
      countryOfResidence: 'SN',
      roles: ['CUSTOMER', 'PROVIDER'],
      status: 'ACTIVE',
      specialty: 'Cardio',
      recommended: true,
      clientNotes: 'Note',
      preferences: { language: 'en', timezone: 'UTC', notifications: true },
      providerInfo: { rating: 1 },
      name: 'Aminata Sow',
      email: 'amine@test.fr',
    });
    expect(dernierMaj()['updatedAt']).toBeInstanceOf(Date);

    await userService.updateUserProfile('u1', { preferences: {} });
    expect(dernierMaj()['preferences']).toEqual({
      language: '',
      timezone: '',
      notifications: false,
    });

    await userService.updateUserProfile('u1', {
      preferences: { notifications: false },
    });
    expect(dernierMaj()['preferences']).toEqual({
      language: '',
      timezone: '',
      notifications: false,
    });

    await userService.updateUserProfile('u1', {
      name: 4,
      email: false,
      providerInfo: { rating: 2 },
    } as never);
    expect(dernierMaj()['providerInfo']).toEqual({ rating: 2 });
    expect(dernierMaj()).not.toHaveProperty('name');
    expect(dernierMaj()).not.toHaveProperty('email');

    await userService.updateUserProfile('u1', { clientNotes: 'seul' });
    expect(Object.keys(dernierMaj()).sort()).toEqual(['clientNotes', 'updatedAt']);
  });

  it('projette le document renvoyé et les échecs de mise à jour', async () => {
    const ordre: Variante[] = ['riche', 'repli', 'vide', 'partiel', 'sansInfo'];
    for (const nom of ordre) {
      h.users.update.mockResolvedValueOnce(docs[nom]);
      const profil = await userService.updateUserProfile('u1', { clientNotes: nom });
      expectCommun(profil, nom, 'liste');
    }

    h.users.update.mockResolvedValueOnce(null);
    await expect(userService.updateUserProfile('u1', { clientNotes: 'x' })).rejects.toThrow(
      'Utilisateur non trouvé',
    );

    const panne = new Error('écriture impossible');
    h.users.update.mockRejectedValueOnce(panne);
    await expect(userService.updateUserProfile('u1', { clientNotes: 'x' })).rejects.toBe(panne);

    h.detect.mockRejectedValueOnce(new Error('anomalie'));
    await expect(userService.updateUserProfile('u1', { clientNotes: 'x' })).rejects.toThrow(
      'anomalie',
    );
    expect(h.capture).toHaveBeenCalled();
  });

  it('anonymise le compte et nettoie notifications, bénéficiaires et KYC', async () => {
    h.notes.findAll.mockResolvedValueOnce([{ id: 'n1' }, { id: 'n2' }]);
    h.beneficiaries.findActiveByPayer.mockResolvedValueOnce({
      data: [{ id: 'b1' }, { id: 'b2' }],
    });
    h.kyc.findByUserId.mockResolvedValueOnce({ _id: 'kyc-1' });

    await userService.deleteUserAccount('u1');
    expect(h.users.update).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        email: 'deleted_u1@anonymized.com',
        firstName: '[DELETED]',
        lastName: '[DELETED]',
        isActive: false,
        gdprDeleted: true,
        deletedAt: expect.any(Date),
      }),
    );
    expect(h.notes.delete).toHaveBeenCalledWith('n1');
    expect(h.notes.delete).toHaveBeenCalledWith('n2');
    expect(h.beneficiaries.deactivate).toHaveBeenCalledWith('b1', 'u1');
    expect(h.beneficiaries.deactivate).toHaveBeenCalledWith('b2', 'u1');
    expect(h.kyc.delete).toHaveBeenCalledWith('kyc-1');
    expect(h.detect).toHaveBeenCalledWith('u1', 'USER_DELETED');

    h.notes.delete.mockClear();
    h.beneficiaries.deactivate.mockClear();
    h.kyc.delete.mockClear();
    h.notes.findAll.mockResolvedValueOnce([]);
    h.beneficiaries.findActiveByPayer.mockResolvedValueOnce({ data: [] });
    h.kyc.findByUserId.mockResolvedValueOnce(null);
    await userService.deleteUserAccount('u2');
    expect(h.notes.delete).not.toHaveBeenCalled();
    expect(h.beneficiaries.deactivate).not.toHaveBeenCalled();
    expect(h.kyc.delete).not.toHaveBeenCalled();
    expect(h.detect).toHaveBeenCalledWith('u2', 'USER_DELETED');
  });

  it('poursuit la suppression si le nettoyage échoue, et remonte une panne d’anonymisation', async () => {
    h.notes.findAll.mockRejectedValueOnce(new Error('notifs'));
    await expect(userService.deleteUserAccount('u1')).resolves.toBeUndefined();
    expect(h.detect).toHaveBeenCalledWith('u1', 'USER_DELETED');
    expect(h.capture).not.toHaveBeenCalled();

    const panne = new Error('suppression');
    h.users.update.mockRejectedValueOnce(panne);
    h.detect.mockClear();
    await expect(userService.deleteUserAccount('u1')).rejects.toBe(panne);
    expect(h.capture).toHaveBeenCalledWith(panne);
    expect(h.detect).not.toHaveBeenCalled();
  });

  it('ajoute un bénéficiaire complet, partiel, ou le refuse', async () => {
    await expect(
      userService.addBeneficiary('   ', beneficiaire() as never),
    ).rejects.toThrow('Beneficiary requires ownerClientId');
    await expect(
      userService.addBeneficiary('u1', beneficiaire({ firstName: ' ' }) as never),
    ).rejects.toThrow('Beneficiary firstName and lastName are required');
    await expect(
      userService.addBeneficiary('u1', beneficiaire({ relationship: '' }) as never),
    ).rejects.toThrow('Relation requise');

    h.beneficiaries.countByPayer.mockClear();
    await expect(
      userService.addBeneficiary(
        'u1',
        { firstName: 'Mamadou', lastName: 'Diallo', relationship: 'PARENT' } as never,
      ),
    ).rejects.toThrow('Localisation requise');
    await expect(
      userService.addBeneficiary(
        'u1',
        beneficiaire({ location: { address: '', city: 'Douala', country: 'CM' } }) as never,
      ),
    ).rejects.toThrow('Adresse, ville et pays requis');
    await expect(
      userService.addBeneficiary(
        'u1',
        beneficiaire({ location: { address: 'Rue', city: '', country: 'CM' } }) as never,
      ),
    ).rejects.toThrow('Adresse, ville et pays requis');
    await expect(
      userService.addBeneficiary(
        'u1',
        beneficiaire({ location: { address: 'Rue', city: 'Douala', country: '' } }) as never,
      ),
    ).rejects.toThrow('Adresse, ville et pays requis');
    expect(h.beneficiaries.countByPayer).not.toHaveBeenCalled();

    const creeBen = await userService.addBeneficiary(
      'u1',
      beneficiaire({
        firstName: ' Mamadou ',
        lastName: ' Diallo ',
        email: ' fils@test.fr ',
        phone: ' +237600000001 ',
      }) as never,
    );
    expect(creeBen).toMatchObject({
      id: 'ben-1',
      payerId: 'u1',
      firstName: 'Mamadou',
      lastName: 'Diallo',
      email: 'fils@test.fr',
      phone: '+237600000001',
      isActive: true,
    });

    await userService.addBeneficiary(
      'u1',
      beneficiaire({ email: '   ', phone: '   ' }) as never,
    );
    const blanc = h.beneficiaries.create.mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(blanc).not.toHaveProperty('email');
    expect(blanc).not.toHaveProperty('phone');

    await userService.addBeneficiary('u1', beneficiaire() as never);
    const sansContact = h.beneficiaries.create.mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(sansContact).not.toHaveProperty('email');
    expect(sansContact).not.toHaveProperty('phone');

    h.beneficiaries.countByPayer.mockResolvedValueOnce(10);
    await expect(userService.addBeneficiary('u1', beneficiaire() as never)).rejects.toThrow(
      'Limite de bénéficiaires atteinte (10 max)',
    );

    h.beneficiaries.create.mockRejectedValueOnce(new Error('doublon'));
    await expect(userService.addBeneficiary('u1', beneficiaire() as never)).rejects.toThrow(
      'doublon',
    );
    expect(h.capture).toHaveBeenCalled();
  });

  it('liste et retire un bénéficiaire, ou signale l’échec', async () => {
    h.beneficiaries.findActiveByPayer.mockResolvedValueOnce({ data: [{ id: 'b1' }] });
    expect(await userService.getBeneficiaries('u1')).toEqual([{ id: 'b1' }]);
    h.beneficiaries.findActiveByPayer.mockRejectedValueOnce(new Error('liste'));
    await expect(userService.getBeneficiaries('u1')).rejects.toThrow('liste');

    await expect(userService.removeBeneficiary('u1', 'b1')).resolves.toBeUndefined();
    h.beneficiaries.deactivate.mockResolvedValueOnce(false);
    await expect(userService.removeBeneficiary('u1', 'b2')).rejects.toThrow(/n'appartient pas/);
    h.beneficiaries.deactivate.mockRejectedValueOnce(new Error('panne'));
    await expect(userService.removeBeneficiary('u1', 'b3')).rejects.toThrow('panne');
    expect(h.capture).toHaveBeenCalled();
  });

  it('dépose le KYC ou refuse un dossier incomplet', async () => {
    await expect(userService.submitKYCDocuments('u1', null as never)).rejects.toThrow(
      'Au moins un document requis',
    );
    await expect(userService.submitKYCDocuments('u1', [])).rejects.toThrow(
      'Au moins un document requis',
    );
    await expect(
      userService.submitKYCDocuments('u1', [documentKyc('PROOF_OF_ADDRESS')] as never),
    ).rejects.toThrow(/pièce d'identité/);

    const carte = await userService.submitKYCDocuments('u1', [documentKyc('ID_CARD')] as never);
    expect(carte).toMatchObject({ _id: 'kyc-1', status: 'PENDING', userId: 'u1' });
    expect(h.users.update).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ kycStatus: 'IN_REVIEW', kycSubmittedAt: expect.any(Date) }),
    );

    const passeport = await userService.submitKYCDocuments('u1', [
      documentKyc('PASSPORT'),
    ] as never);
    expect(passeport).toMatchObject({ status: 'PENDING' });

    h.kyc.create.mockRejectedValueOnce(new Error('kyc'));
    await expect(
      userService.submitKYCDocuments('u1', [documentKyc('ID_CARD')] as never),
    ).rejects.toThrow('kyc');

    h.kyc.findByUserId.mockResolvedValueOnce({ _id: 'k1', status: 'APPROVED' });
    expect(await userService.getKYCStatus('u1')).toMatchObject({ status: 'APPROVED' });
    expect(await userService.getKYCStatus('u2')).toBeNull();
    h.kyc.findByUserId.mockRejectedValueOnce(new Error('statut'));
    await expect(userService.getKYCStatus('u1')).rejects.toThrow('statut');
    expect(h.capture).toHaveBeenCalled();
  });

  it('exporte les données selon les champs et les listes disponibles', async () => {
    h.users.findById.mockResolvedValueOnce({
      id: 'u1',
      email: 'a@test.fr',
      firstName: 'Awa',
      lastName: 'Diallo',
      phone: '+33600000000',
      country: 'FR',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
      createdAt: cree,
      updatedAt: maj,
    });
    h.tx.findWithPagination.mockResolvedValueOnce({
      data: [{ id: 't1', amount: 19, currency: 'EUR', status: 'COMPLETED', createdAt: cree }],
    });
    h.beneficiaries.findByPayer.mockResolvedValueOnce({
      data: [
        {
          id: 'b1',
          firstName: 'Mamadou',
          lastName: 'Diallo',
          email: 'm@test.fr',
          relationship: 'PARENT',
          createdAt: cree,
        },
        {
          id: 'b2',
          firstName: 'Awa',
          lastName: 'Ba',
          relationship: 'CHILD',
          createdAt: cree,
        },
      ],
    });
    h.kyc.findByUserId.mockResolvedValueOnce({
      status: 'PENDING',
      submittedAt: cree,
      documents: [{ type: 'PASSPORT', status: 'PENDING', uploadedAt: cree }],
    });

    const complet = await userService.exportUserData('u1');
    expect(h.tx.findWithPagination).toHaveBeenCalledWith({
      $or: [{ payerId: 'u1' }, { beneficiaryId: 'u1' }],
    });
    expect(complet['personal_info']).toMatchObject({
      id: 'u1',
      email: 'a@test.fr',
      phone: '+33600000000',
      country: 'FR',
    });
    expect(complet['transactions']).toEqual([
      { id: 't1', amount: 19, currency: 'EUR', status: 'COMPLETED', createdAt: cree },
    ]);
    expect(complet['beneficiaries']).toEqual([
      expect.objectContaining({ id: 'b1', email: 'm@test.fr' }),
      expect.objectContaining({ id: 'b2', email: '' }),
    ]);
    expect(complet['kyc']).toEqual({
      status: 'PENDING',
      submittedAt: cree,
      documents: [{ type: 'PASSPORT', status: 'PENDING', uploadedAt: cree }],
    });
    expect(complet['exported_at']).toEqual(expect.any(String));

    h.users.findById.mockResolvedValueOnce({
      _id: 'oid-2',
      email: 'b@test.fr',
      firstName: 'Moussa',
      lastName: 'Bah',
      countryOfResidence: 'SN',
    });
    h.tx.findWithPagination.mockResolvedValueOnce({ data: 'pas-une-liste' } as never);
    h.beneficiaries.findByPayer.mockResolvedValueOnce({ data: null } as never);
    h.kyc.findByUserId.mockResolvedValueOnce({
      status: 'REJECTED',
      submittedAt: cree,
      documents: 'pas-une-liste',
    });
    const impair = await userService.exportUserData('u2');
    expect(impair['personal_info']).toMatchObject({ id: 'oid-2', country: 'SN' });
    expect(impair['transactions']).toEqual([]);
    expect(impair['beneficiaries']).toEqual([]);
    expect(impair['kyc']).toEqual({ status: 'REJECTED', submittedAt: cree, documents: [] });

    h.users.findById.mockResolvedValueOnce({
      email: 'c@test.fr',
      firstName: 'Vide',
      lastName: 'Total',
    });
    const vide = await userService.exportUserData('u3');
    const perso = vide['personal_info'] as Record<string, unknown>;
    expect(perso['id']).toBeUndefined();
    expect(perso['country']).toBeUndefined();
    expect(vide['transactions']).toEqual([]);
    expect(vide['beneficiaries']).toEqual([]);
    expect(vide['kyc']).toBeNull();

    await expect(userService.exportUserData('absent')).rejects.toThrow('Utilisateur non trouvé');
    const panne = new Error('export');
    h.users.findById.mockRejectedValueOnce(panne);
    await expect(userService.exportUserData('u1')).rejects.toBe(panne);
    expect(h.capture).toHaveBeenCalledWith(panne);
  });
});
