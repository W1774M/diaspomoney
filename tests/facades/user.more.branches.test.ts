/**
 * Branches restantes de UserFacade (id vide pour KYC, pagination sans limit/page).
 * shouldRetry est inatteignable : createUserWithKYC catch toutes les erreurs (pas de throw).
 * Les `roles || []` / `status || PENDING` après defaults L123-124 sont aussi inatteignables.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
    retryOnNetworkOrServerError: () => false,
  },
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  childLogger: () => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() }),
}));
vi.mock('@sentry/nextjs', () => ({ captureException: (...args: unknown[]) => h.capture(...args) }));
vi.mock('@/repositories', () => ({ getUserRepository: () => h.users }));
vi.mock('@/services/user/user.service', () => ({
  userService: { submitKYCDocuments: (...args: unknown[]) => h.submitKYC(...args) },
}));
vi.mock('@/services/notification/notification.service', () => ({
  notificationService: { sendNotification: (...args: unknown[]) => h.sendNotification(...args) },
}));
vi.mock('@/lib/mappers', () => ({
  userMapper: { map: (...args: unknown[]) => h.mapUser(...args) },
}));
vi.mock('@/facades/_shared/dispatchNotification', () => ({
  dispatchFacadeNotification: (...args: unknown[]) => h.dispatch(...args),
}));

import { userFacade } from '@/facades/user.facade';

describe('UserFacade — branches complémentaires', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    h.dispatch.mockResolvedValue(true);
    h.mapUser.mockImplementation((...args: unknown[]) => args[0]);
    h.users.create.mockResolvedValue({
      id: 'user-1',
      email: 'ada@example.com',
      name: 'Ada',
      roles: ['CUSTOMER'],
      status: 'PENDING',
    });
    h.users.findWithPagination.mockResolvedValue({
      data: [],
      total: 0,
      pagination: { page: 1, limit: 20, offset: 0 },
    });
  });

  it('soumet le KYC avec id vide quand ni id ni _id ne sont présents', async () => {
    h.users.create.mockResolvedValueOnce({
      email: 'ada@example.com',
      name: '',
      firstName: '',
      lastName: '',
      roles: ['CUSTOMER'],
      status: 'PENDING',
      kycStatus: 'PENDING',
    });
    h.submitKYC.mockResolvedValueOnce({ id: 'kyc' });
    const created = await userFacade.createUserWithKYC({
      email: 'ada@example.com',
      name: 'Ada',
      kycData: { documents: [{ type: 'ID', fileUrl: 'https://f/id' }] },
    });
    expect(created.success).toBe(true);
    expect(h.submitKYC).toHaveBeenCalledWith('', expect.any(Array));
  });

  it('normalise la pagination quand le builder ne renvoie ni limit ni page', async () => {
    const { UserQueryBuilder } = await import('@/builders');
    const buildSpy = vi.spyOn(UserQueryBuilder.prototype, 'build').mockReturnValue({
      filters: {},
      pagination: {},
      sort: undefined,
    } as never);

    await userFacade.getUsers({}, {} as never);
    const pagination = h.users.findWithPagination.mock.calls.at(-1)?.[1] as {
      limit?: number;
      page?: number;
    };
    expect(pagination).toMatchObject({ limit: 20, page: 1 });
    buildSpy.mockRestore();
  });
});
