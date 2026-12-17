// @vitest-environment node
/**
 * Branches d'AuthService encore ouvertes : limitation, budget, URL d'activation,
 * doublons, jetons incomplets et secrets 2FA absents.
 * Les décorateurs sont neutres, sauf RateLimit dont on rejoue le générateur de clé.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const passThrough = () => (_t: unknown, _k: string, d: PropertyDescriptor) => d;
  const rateLimits: Array<{ keyGenerator?: (...args: unknown[]) => string }> = [];
  return {
    passThrough,
    rateLimits,
    RateLimit: (options: { keyGenerator?: (...args: unknown[]) => string }) => {
      rateLimits.push(options);
      return passThrough();
    },
    repo: {
      findOne: vi.fn(async (..._args: unknown[]) => null as unknown),
      findById: vi.fn(async (..._args: unknown[]) => null as unknown),
      verifyPassword: vi.fn(async (..._args: unknown[]) => false),
      update: vi.fn(async (..._args: unknown[]) => null as unknown),
      setup2FA: vi.fn(async (..._args: unknown[]) => undefined),
      get2FAInfo: vi.fn(async (..._args: unknown[]) => null as unknown),
      enable2FA: vi.fn(async (..._args: unknown[]) => undefined),
      update2FABackupCodes: vi.fn(async (..._args: unknown[]) => undefined),
      updatePassword: vi.fn(async (..._args: unknown[]) => true),
    },
    security: {
      detectAnomalies: vi.fn(async (..._args: unknown[]) => undefined),
      generateTokens: vi.fn((..._args: unknown[]) => ({ accessToken: 'acc', refreshToken: 'ref' })),
      resetLoginAttempts: vi.fn(async (..._args: unknown[]) => undefined),
      verifyToken: vi.fn(async (..._args: unknown[]) => ({ userId: 'u1' })),
      blacklistToken: vi.fn((..._args: unknown[]) => undefined),
    },
    createAuditLog: vi.fn(async (..._args: unknown[]) => undefined),
    deleteSession: vi.fn(async (..._args: unknown[]) => undefined),
    userFacadeExecute: vi.fn(async (..._args: unknown[]) => ({ success: false }) as unknown),
    sendWelcomeEmail: vi.fn(async (..._args: unknown[]) => true),
    sendPasswordResetEmail: vi.fn(async (..._args: unknown[]) => true),
    dbConnect: vi.fn(async (..._args: unknown[]) => undefined),
    captureException: vi.fn((..._args: unknown[]) => undefined),
  };
});

vi.mock('@/lib/decorators/cache.decorator', () => ({
  Cacheable: h.passThrough,
  InvalidateCache: h.passThrough,
}));
vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/validate.decorator', () => ({ Validate: h.passThrough }));
vi.mock('@/lib/decorators/rate-limit.decorator', () => ({ RateLimit: h.RateLimit }));
vi.mock('@/lib/decorators/audit.decorator', () => ({ Audit: h.passThrough }));
vi.mock('@/lib/decorators/performance.decorator', () => ({ Performance: h.passThrough }));
vi.mock('@/repositories', () => ({ getUserRepository: () => h.repo }));
vi.mock('@/lib/security/advanced-security', () => ({ securityManager: h.security }));
vi.mock('@/lib/security/audit-logging', () => ({
  auditLogging: { createAuditLog: h.createAuditLog },
}));
vi.mock('@/lib/redis/redis-client', () => ({
  getRedisClient: () => ({ deleteSession: h.deleteSession }),
}));
vi.mock('@/lib/email/resend', () => ({
  sendWelcomeEmail: h.sendWelcomeEmail,
  sendPasswordResetEmail: h.sendPasswordResetEmail,
}));
vi.mock('@/lib/mongodb', () => ({ default: h.dbConnect }));
vi.mock('@/facades', () => ({ userFacade: { execute: h.userFacadeExecute } }));
vi.mock('@sentry/nextjs', () => ({
  captureException: h.captureException,
  captureMessage: vi.fn(),
  setUser: vi.fn(),
}));
vi.mock('speakeasy', () => ({
  generateSecret: (..._args: unknown[]) => ({ base32: '', otpauth_url: '' }),
  totp: { verify: (..._args: unknown[]) => false },
}));
vi.mock('qrcode', () => ({
  default: {
    toDataURL: async (..._args: unknown[]) => 'data:image/png;base64,AAAA',
  },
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

import { authService } from '@/services/auth/auth.service';

const CLES_URL = [
  'NEXTAUTH_URL',
  'NEXT_PUBLIC_APP_URL',
  'APP_URL',
  'NEXT_PUBLIC_URL',
  'PUBLIC_URL',
  'PROD_DOMAIN',
  'DOMAIN',
] as const;

function donnees(extra: Record<string, unknown> = {}, avecConditions = true) {
  const data: Record<string, unknown> = {
    email: 'z@test.fr',
    firstName: 'Zola',
    lastName: 'Ndiaye',
  };
  if (avecConditions) data['termsAccepted'] = true;
  return { ...data, ...extra };
}

function compteCree(partiel: Record<string, unknown> = {}) {
  return {
    success: true,
    user: {
      id: 'u9',
      email: 'z@test.fr',
      firstName: 'Zola',
      lastName: 'Ndiaye',
      name: 'Zola Ndiaye',
      roles: ['CUSTOMER'],
      ...partiel,
    },
  };
}

async function creer(extra: Record<string, unknown> = {}, avecConditions = true) {
  h.userFacadeExecute.mockResolvedValueOnce(compteCree());
  await authService.register(donnees(extra, avecConditions) as never);
}

function metadonnees(): Record<string, unknown> {
  const appel = h.userFacadeExecute.mock.calls.at(-1);
  if (!appel) throw new Error('façade non appelée');
  return (appel[0] as { metadata: Record<string, unknown> }).metadata;
}

function viderUrls() {
  for (const cle of CLES_URL) vi.stubEnv(cle, '');
}

async function urlActive(): Promise<string> {
  await creer();
  const appel = h.sendWelcomeEmail.mock.calls.at(-1);
  if (!appel) throw new Error('e-mail d’activation absent');
  return String(appel[2]);
}

function generateur(fragment: string): (...args: unknown[]) => string {
  const trouve = h.rateLimits
    .map((config) => config.keyGenerator)
    .find((fn) => fn?.({ email: 'a@b.c' }, { ipAddress: '8.8.8.8' }).includes(fragment));
  if (!trouve) throw new Error(`générateur ${fragment} introuvable`);
  return trouve;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('JWT_SECRET', 'secret-de-test');
  h.repo.findById.mockResolvedValue({
    id: 'u1',
    email: 'awa@test.fr',
    status: 'ACTIVE',
    roles: ['CUSTOMER'],
    isEmailVerified: true,
  });
  h.security.verifyToken.mockResolvedValue({ userId: 'u1' });
  h.security.generateTokens.mockReturnValue({ accessToken: 'acc', refreshToken: 'ref' });
  h.sendWelcomeEmail.mockResolvedValue(true);
  h.dbConnect.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('singleton et échec de connexion', () => {
  it('renvoie l’instance déjà construite', () => {
    const constructeur = authService.constructor as unknown as {
      getInstance: () => typeof authService;
    };
    expect(constructeur.getInstance()).toBe(authService);
  });

  it('journalise un identifiant inconnu sans adresse ni agent', async () => {
    h.repo.findOne.mockResolvedValueOnce(null);
    await expect(
      authService.login({ email: 'inconnu@test.fr', password: 'Secret-123' }),
    ).rejects.toThrow('Identifiants invalides');
    expect(h.createAuditLog).toHaveBeenCalledWith(
      'LOGIN_FAILED',
      'AUTH_SYSTEM',
      expect.objectContaining({ reason: 'user_not_found_or_inactive' }),
      expect.objectContaining({ ipAddress: 'unknown', userAgent: 'unknown' }),
    );
  });
});

describe('générateurs de clé de limitation', () => {
  it('borne la connexion par e-mail et adresse, ou par « unknown »', () => {
    const cle = generateur(':login:');
    expect(cle(undefined, undefined)).toBe(
      'ratelimit:AuthService:login:email:unknown:ip:unknown',
    );
    expect(cle({ email: 12 }, { ipAddress: 9 })).toBe(
      'ratelimit:AuthService:login:email:unknown:ip:unknown',
    );
    expect(cle({ email: '   ' }, { ipAddress: '  ' })).toBe(
      'ratelimit:AuthService:login:email:unknown:ip:unknown',
    );
    expect(cle({ email: ' Awa@Test.fr ' }, { ipAddress: ' 10.0.0.1 ' })).toBe(
      'ratelimit:AuthService:login:email:awa@test.fr:ip:10.0.0.1',
    );
  });

  it('borne l’inscription par IP, sinon par e-mail', () => {
    const cle = generateur(':register:');
    expect(cle(undefined, undefined)).toBe('ratelimit:AuthService:register:email:unknown');
    expect(cle(undefined, { ipAddress: 5 })).toBe('ratelimit:AuthService:register:email:unknown');
    expect(cle({ email: 4 }, { ipAddress: '   ' })).toBe(
      'ratelimit:AuthService:register:email:unknown',
    );
    expect(cle({ email: '   ' }, { ipAddress: 'unknown' })).toBe(
      'ratelimit:AuthService:register:email:unknown',
    );
    expect(cle({ email: ' Z@Test.fr ' }, undefined)).toBe(
      'ratelimit:AuthService:register:email:z@test.fr',
    );
    expect(cle({ email: 'z@test.fr' }, { ipAddress: ' 9.9.9.9 ' })).toBe(
      'ratelimit:AuthService:register:ip:9.9.9.9',
    );
  });
});

describe('inscription — champs optionnels', () => {
  it('retient un budget valide, une date objet, et ignore réponse ou services inutilisables', async () => {
    const naissance = new Date('1990-05-01T00:00:00.000Z');
    await creer({
      monthlyBudget: '12.5',
      dateOfBirth: naissance,
      securityAnswer: '   ',
      selectedServices: 'sante',
    });
    const meta = metadonnees();
    expect(meta['monthlyBudget']).toBe(12.5);
    expect(meta['dateOfBirth']).toBe(naissance);
    expect(meta).not.toHaveProperty('securityAnswer');
    expect(meta).not.toHaveProperty('selectedServices');
    expect(meta['kycConsent']).toBe(true);

    const budgets: Array<{ valeur: unknown; attendu?: number }> = [
      { valeur: 'abc' },
      { valeur: '-3' },
      { valeur: 0, attendu: 0 },
      { valeur: -1 },
      { valeur: Number.POSITIVE_INFINITY },
      { valeur: Number.NaN },
    ];
    for (const cas of budgets) {
      await creer({ monthlyBudget: cas.valeur });
      const budget = metadonnees();
      if (cas.attendu === undefined) {
        expect(budget).not.toHaveProperty('monthlyBudget');
      } else {
        expect(budget['monthlyBudget']).toBe(cas.attendu);
      }
    }
  });

  it('n’écrit le consentement KYC que lorsque les conditions sont fournies', async () => {
    await creer({ termsAccepted: false });
    expect(metadonnees()['kycConsent']).toBe(false);

    await creer({}, false);
    expect(metadonnees()).not.toHaveProperty('kycConsent');
    expect(metadonnees()['marketingConsent']).toBe(false);
  });

  it('omet prénom, nom et nom complet vides dans la réponse', async () => {
    h.userFacadeExecute.mockResolvedValueOnce(
      compteCree({ firstName: '', lastName: '', name: '' }),
    );
    const res = await authService.register(donnees() as never);
    expect(res.user.firstName).toBeUndefined();
    expect(res.user.lastName).toBeUndefined();
    expect(res.user.name).toBeUndefined();
    expect(res.user.id).toBe('u9');
  });
});

describe('inscription — adresse d’activation', () => {
  it('choisit la première URL d’environnement renseignée, sinon localhost', async () => {
    viderUrls();
    vi.stubEnv('NEXTAUTH_URL', 'https://next.test');
    await expect(urlActive()).resolves.toMatch(/^https:\/\/next\.test\/activate-account\?token=/);

    viderUrls();
    vi.stubEnv('APP_URL', 'https://app-interne.test');
    await expect(urlActive()).resolves.toMatch(
      /^https:\/\/app-interne\.test\/activate-account\?token=/,
    );

    viderUrls();
    vi.stubEnv('NEXT_PUBLIC_URL', 'https://public.test');
    await expect(urlActive()).resolves.toMatch(/^https:\/\/public\.test\/activate-account\?token=/);

    viderUrls();
    vi.stubEnv('PUBLIC_URL', 'https://publique.test');
    await expect(urlActive()).resolves.toMatch(/^https:\/\/publique\.test\/activate-account\?token=/);

    viderUrls();
    vi.stubEnv('PROD_DOMAIN', 'prod.test');
    await expect(urlActive()).resolves.toMatch(/^https:\/\/prod\.test\/activate-account\?token=/);

    viderUrls();
    vi.stubEnv('DOMAIN', 'domaine.test');
    await expect(urlActive()).resolves.toMatch(/^https:\/\/domaine\.test\/activate-account\?token=/);

    viderUrls();
    await expect(urlActive()).resolves.toMatch(
      /^http:\/\/localhost:3000\/activate-account\?token=/,
    );
  });
});

describe('inscription — doublons et erreurs', () => {
  it('reconnaît les messages anglais de doublon', async () => {
    h.userFacadeExecute.mockResolvedValueOnce({ success: false, error: 'duplicate key' });
    await expect(authService.register(donnees() as never)).rejects.toMatchObject({
      isDuplicate: true,
      message: 'duplicate key',
    });

    h.userFacadeExecute.mockResolvedValueOnce({
      success: false,
      error: 'Email already exists',
    });
    await expect(authService.register(donnees() as never)).rejects.toMatchObject({
      isDuplicate: true,
      message: 'Email already exists',
    });
    expect(h.createAuditLog).toHaveBeenCalledWith(
      'REGISTER_FAILED',
      'AUTH_SYSTEM',
      expect.objectContaining({ reason: 'email_already_exists' }),
      expect.anything(),
    );
  });

  it('transforme le code Mongo 11001 même sans message', async () => {
    h.userFacadeExecute.mockRejectedValueOnce({ code: 11001 });
    await expect(authService.register(donnees() as never)).rejects.toThrow(
      'Un compte avec cet email existe déjà',
    );
    expect(h.captureException).not.toHaveBeenCalled();
    expect(h.createAuditLog).toHaveBeenCalledWith(
      'REGISTER_FAILED',
      'AUTH_SYSTEM',
      expect.objectContaining({ email: 'z@test.fr', reason: 'email_already_exists' }),
      expect.anything(),
    );
  });
});

describe('jetons — comptes incomplets', () => {
  it('refuse un rafraîchissement sans utilisateur et retombe sur le rôle client', async () => {
    h.repo.findById.mockResolvedValueOnce(null);
    await expect(authService.refreshToken('ref')).rejects.toThrow(
      'Token de rafraîchissement invalide',
    );

    h.repo.findById.mockResolvedValueOnce({
      id: 'u1',
      email: 'awa@test.fr',
      status: 'ACTIVE',
    });
    const rafraichi = await authService.refreshToken('ref');
    expect(rafraichi.user).toMatchObject({
      id: 'u1',
      role: 'CUSTOMER',
      isVerified: false,
      kycStatus: 'PENDING',
    });
  });

  it('refuse un jeton si le compte n’est plus actif, et complète un profil sans rôle', async () => {
    h.repo.findById.mockResolvedValueOnce({
      id: 'u1',
      email: 'awa@test.fr',
      status: 'SUSPENDED',
      roles: ['ADMIN'],
      isEmailVerified: true,
    });
    await expect(authService.verifyToken('acc')).rejects.toThrow('Token invalide');

    h.repo.findById.mockResolvedValueOnce({
      id: 'u1',
      email: 'awa@test.fr',
      status: 'ACTIVE',
    });
    expect(await authService.verifyToken('acc')).toMatchObject({
      role: 'CUSTOMER',
      isVerified: false,
    });
  });
});

describe('double authentification — secrets absents', () => {
  it('n’active pas la 2FA sans secret enregistré', async () => {
    h.repo.get2FAInfo.mockResolvedValueOnce({});
    expect(await authService.enable2FA('u1', '123456')).toBe(false);
    expect(h.repo.enable2FA).not.toHaveBeenCalled();
  });

  it('refuse la vérification sans fiche, ou si les codes de secours ne sont pas une liste', async () => {
    h.repo.get2FAInfo.mockResolvedValueOnce(null);
    expect(await authService.verify2FA('u1', '123456')).toBe(false);

    h.repo.get2FAInfo.mockResolvedValueOnce({
      twoFactorEnabled: true,
      twoFactorBackupCodes: 'AAA',
    });
    expect(await authService.verify2FA('u1', 'AAA')).toBe(false);
    expect(h.repo.update2FABackupCodes).not.toHaveBeenCalled();
  });

  it('accepte un secret et une URL otpauth vides', async () => {
    const res = await authService.setup2FA('u1');
    expect(res.secret).toBe('');
    expect(res.qrCode).toBe('data:image/png;base64,AAAA');
    expect(res.backupCodes).toHaveLength(8);
    expect(h.repo.setup2FA).toHaveBeenCalledWith('u1', '', res.backupCodes);
  });
});
