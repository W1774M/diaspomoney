/**
 * Branches de UserFacade : création, KYC, rappels et liste.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import type { UserFacadeData } from '@/lib/types';

const h = vi.hoisted(() => {
  const passThrough = () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) =>
    descriptor;
  return {
    passThrough,
    capture: vi.fn(),
    dispatch: vi.fn(),
    submitKYC: vi.fn(),
    mapUser: vi.fn(),
    sendNotification: vi.fn(),
    users: {
      create: vi.fn(),
      findWithPagination: vi.fn(),
    },
  };
});

vi.mock('@/lib/decorators/cache.decorator', () => ({
  Cacheable: h.passThrough,
  InvalidateCache: h.passThrough,
}));
vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/validate.decorator', () => ({ Validate: h.passThrough }));
vi.mock('@/lib/decorators/audit.decorator', () => ({ Audit: h.passThrough }));
vi.mock('@/lib/decorators/performance.decorator', () => ({
  Performance: h.passThrough,
}));
vi.mock('@/lib/decorators/transaction.decorator', () => ({
  Transaction: h.passThrough,
}));
vi.mock('@/lib/decorators/retry.decorator', () => ({
  Retry: h.passThrough,
  RetryHelpers: {
    retryOnNetworkOrServerError: (..._args: unknown[]) => false,
  },
}));
vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
  childLogger: (..._args: unknown[]) => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: (...args: unknown[]) => h.capture(...args),
}));
vi.mock('@/repositories', () => ({
  getUserRepository: () => h.users,
}));
vi.mock('@/services/user/user.service', () => ({
  userService: {
    submitKYCDocuments: (...args: unknown[]) => h.submitKYC(...args),
  },
}));
vi.mock('@/services/notification/notification.service', () => ({
  notificationService: {
    sendNotification: (...args: unknown[]) => h.sendNotification(...args),
  },
}));
vi.mock('@/lib/mappers', () => ({
  userMapper: {
    map: (...args: unknown[]) => h.mapUser(...args),
  },
}));
vi.mock('@/facades/_shared/dispatchNotification', () => ({
  dispatchFacadeNotification: (...args: unknown[]) => h.dispatch(...args),
}));

import { UserFacade, userFacade } from '@/facades/user.facade';

function storedUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user-1',
    email: 'ada@example.com',
    name: 'Ada Lovelace',
    firstName: 'Ada',
    lastName: 'Lovelace',
    roles: ['CUSTOMER'],
    status: 'PENDING',
    ...overrides,
  };
}

describe('UserFacade branches', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    h.dispatch.mockResolvedValue(true);
    h.submitKYC.mockResolvedValue({ status: 'PENDING' });
    h.sendNotification.mockResolvedValue({ ok: true });
    h.mapUser.mockImplementation((...args: unknown[]) => args[0]);
    h.users.create.mockResolvedValue(storedUser());
    h.users.findWithPagination.mockResolvedValue({
      data: [],
      total: 0,
      pagination: { page: 1, limit: 20, offset: 0 },
    });
  });

  it('réutilise le singleton et délègue execute', async () => {
    expect(UserFacade.getInstance()).toBe(userFacade);
    h.users.create.mockResolvedValueOnce(storedUser());
    const result = await userFacade.execute({
      email: 'ada@example.com',
      name: 'Ada Lovelace',
      sendWelcomeNotification: false,
    });
    expect(result.success).toBe(true);
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  describe('createUserWithKYC', () => {
    it('hache le mot de passe, aplatit le profil, et envoie le message de bienvenue', async () => {
      h.users.create.mockResolvedValueOnce(
        storedUser({ roles: ['CUSTOMER'], kycStatus: 'APPROVED' }),
      );
      const result = await userFacade.createUserWithKYC({
        email: 'ada@example.com',
        name: 'Ada Lovelace',
        firstName: 'Ada',
        lastName: 'Lovelace',
        phone: '+33',
        roles: ['CUSTOMER'],
        status: 'ACTIVE',
        password: 'Secret-123!',
        sendWelcomeNotification: true,
        metadata: {
          countryOfResidence: 'FR',
          email: 'pirate@example.com',
          status: 'PENDING',
        },
      } as UserFacadeData);

      expect(result.success).toBe(true);
      expect(result.notificationSent).toBe(true);
      const created = h.users.create.mock.calls.at(-1)?.[0] as Record<string, unknown>;
      expect(created['email']).toBe('ada@example.com');
      expect(created['status']).toBe('ACTIVE');
      expect(created['countryOfResidence']).toBe('FR');
      expect(created['firstName']).toBe('Ada');
      expect(created['password']).not.toBe('Secret-123!');
      expect(await bcrypt.compare('Secret-123!', String(created['password']))).toBe(true);
      expect(h.sendNotification).not.toHaveBeenCalled();
    });

    it('couvre les identifiants, le KYC, et les rappels client ou prestataire', async () => {
      h.users.create.mockResolvedValueOnce(storedUser({ id: 'user-1' }));
      h.submitKYC.mockResolvedValueOnce({ id: 'kyc-1' });
      const withKyc = await userFacade.createUserWithKYC({
        email: 'ada@example.com',
        name: 'Ada Lovelace',
        kycData: { documents: [{ type: 'ID', fileUrl: 'https://files/id' }] },
      });
      expect(withKyc.success).toBe(true);
      expect(withKyc.kycData).toEqual({ id: 'kyc-1' });
      expect(h.submitKYC).toHaveBeenCalledWith(
        'user-1',
        expect.arrayContaining([expect.objectContaining({ type: 'ID' })]),
      );
      expect(h.sendNotification).not.toHaveBeenCalled();

      h.submitKYC.mockRejectedValueOnce(new Error('kyc'));
      h.users.create.mockResolvedValueOnce(
        storedUser({ id: '', _id: { toString: () => 'mongo-user' }, name: '', firstName: 'Ada', lastName: '' }),
      );
      const reminded = await userFacade.createUserWithKYC({
        email: 'ada@example.com',
        name: '',
        firstName: '',
        lastName: '',
        phone: '',
        roles: ['CUSTOMER'],
        kycData: { documents: [{ type: 'ID', fileUrl: 'https://files/id' }] },
      });
      expect(reminded.success).toBe(true);
      expect(reminded.notificationSent).toBe(true);
      expect(h.sendNotification).toHaveBeenCalledTimes(3);
      expect(h.sendNotification.mock.calls[0]?.[0]).toEqual(
        expect.objectContaining({
          recipient: 'mongo-user',
          type: 'KYC_REQUIRED_REMINDER',
        }),
      );

      h.sendNotification.mockClear();
      h.users.create.mockResolvedValueOnce(
        storedUser({ id: '', name: '', firstName: '', lastName: '', roles: ['PROVIDER'] }),
      );
      const provider = await userFacade.createUserWithKYC({
        email: 'ada@example.com',
        name: 'Ada Lovelace',
        roles: ['PROVIDER'],
        kycData: { documents: [] },
      });
      expect(provider.success).toBe(true);
      expect(h.sendNotification.mock.calls[0]?.[0]).toEqual(
        expect.objectContaining({
          recipient: '',
          type: 'PROVIDER_KYC_REQUIRED_REMINDER',
        }),
      );
      const payload = h.sendNotification.mock.calls[0]?.[0] as { data?: { userName?: string } };
      expect(payload.data?.userName).toBe('Bonjour');

      h.sendNotification.mockClear();
      h.dispatch.mockResolvedValueOnce(false);
      h.users.create.mockResolvedValueOnce(
        storedUser({ roles: ['ADMIN'], name: '', firstName: 'Ada', lastName: 'Lovelace' }),
      );
      const admin = await userFacade.createUserWithKYC({
        email: 'ada@example.com',
        name: '',
        firstName: 'Ada',
        lastName: 'Lovelace',
        roles: ['ADMIN'],
      });
      expect(admin.success).toBe(true);
      expect(admin.notificationSent).toBe(false);
      expect(h.sendNotification).not.toHaveBeenCalled();

      h.sendNotification.mockRejectedValueOnce(new Error('rappel'));
      h.users.create.mockResolvedValueOnce(storedUser({ roles: ['CUSTOMER'] }));
      const reminderFailed = await userFacade.createUserWithKYC({
        email: 'ada@example.com',
        name: 'Ada Lovelace',
        roles: ['CUSTOMER'],
      });
      expect(reminderFailed.success).toBe(true);
    });

    it('retourne l’erreur de création avec ou sans message', async () => {
      h.users.create.mockRejectedValueOnce(new Error('Email déjà existe'));
      const failed = await userFacade.createUserWithKYC({
        email: 'ada@example.com',
        name: 'Ada',
      });
      expect(failed).toMatchObject({
        success: false,
        error: 'Email déjà existe',
        errorCode: 'USER_CREATION_FAILED',
      });

      h.users.create.mockRejectedValueOnce({ code: 'X' });
      const fallback = await userFacade.createUserWithKYC({
        email: 'ada@example.com',
        name: 'Ada',
      });
      expect(fallback.error).toBe("Erreur lors de la création de l'utilisateur");
      expect(h.capture).toHaveBeenCalled();
    });
  });

  describe('getUsers', () => {
    it('applique rôle, statut, recherche, et les valeurs de pagination par défaut', async () => {
      h.users.findWithPagination.mockResolvedValue({
        data: [{ id: 'u1' }, { id: 'u2' }],
        total: 2,
        pagination: { page: 2, limit: 5, offset: 5 },
      });

      const listed = await userFacade.getUsers(
        { role: 'CUSTOMER', status: ['ACTIVE'], search: 'a.+b' } as never,
        { limit: 5, page: 2 },
      );
      expect(listed.success).toBe(true);
      expect(listed.data).toHaveLength(2);
      expect(listed.pagination).toEqual({ page: 2, limit: 5, total: 2 });
      const filters = h.users.findWithPagination.mock.calls.at(-1)?.[0] as {
        roles?: { $in: string[] };
        status?: string;
        $or?: Array<Record<string, { $regex?: string }>>;
      };
      expect(filters.roles).toEqual({ $in: ['CUSTOMER'] });
      expect(filters.status).toBe('ACTIVE');
      expect(filters['$or']?.[2]?.['email']?.['$regex']).toBe('a\\.\\+b');

      await userFacade.getUsers({ status: 'PENDING' } as never, { limit: 0, page: 0 });
      const paged = h.users.findWithPagination.mock.calls.at(-1)?.[1] as {
        limit?: number;
        page?: number;
        offset?: number;
      };
      expect(paged).toMatchObject({ limit: 20, page: 1, offset: 0 });

      await userFacade.getUsers({ status: [] } as never);
      const emptyStatus = h.users.findWithPagination.mock.calls.at(-1)?.[0] as {
        status?: string;
      };
      expect(emptyStatus.status).toBeUndefined();

      await userFacade.getUsers({ status: [1] } as never);
      const oddStatus = h.users.findWithPagination.mock.calls.at(-1)?.[0] as {
        status?: string;
      };
      expect(oddStatus.status).toBeUndefined();

      await userFacade.getUsers({ status: 4 } as never);
      const numeric = h.users.findWithPagination.mock.calls.at(-1)?.[0] as Record<string, unknown>;
      expect(numeric['status']).toBeUndefined();
      expect(numeric['roles']).toBeUndefined();

      const defaults = await userFacade.getUsers();
      expect(defaults.success).toBe(true);
    });

    it('retourne l’échec de lecture', async () => {
      h.users.findWithPagination.mockRejectedValueOnce(new Error('lecture'));
      await expect(userFacade.getUsers({ role: 'ADMIN' })).resolves.toMatchObject({
        success: false,
        error: 'lecture',
      });

      h.users.findWithPagination.mockRejectedValueOnce({});
      const fallback = await userFacade.getUsers();
      expect(fallback.error).toBe('Erreur lors de la récupération des utilisateurs');
      expect(h.capture).toHaveBeenCalled();
    });
  });
});
