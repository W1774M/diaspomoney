// @vitest-environment node
/**
 * Registre des services, routes d'API par identifiant et cache mémoire de repli.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  repos: { booking: { kind: 'booking' }, invoice: { kind: 'invoice' }, transaction: { kind: 'transaction' }, user: { kind: 'user' } },
  instances: {
    notification: { kind: 'notification' },
    payment: { kind: 'payment' },
    transaction: { kind: 'transaction-service' },
    user: { kind: 'user-service' },
    booking: { kind: 'booking-service' },
    invoice: { kind: 'invoice-service' },
  },
}));

vi.mock('@/repositories', () => ({
  getBookingRepository: () => h.repos.booking,
  getInvoiceRepository: () => h.repos.invoice,
  getTransactionRepository: () => h.repos.transaction,
  getUserRepository: () => h.repos.user,
}));
vi.mock('@/services/notification/notification.service', () => ({
  NotificationService: { getInstance: () => h.instances.notification },
}));
vi.mock('@/services/payment/payment.service', () => ({
  PaymentService: { getInstance: () => h.instances.payment },
}));
vi.mock('@/services/transaction/transaction.service', () => ({
  TransactionService: { getInstance: () => h.instances.transaction },
}));
vi.mock('@/services/user/user.service', () => ({
  UserService: { getInstance: () => h.instances.user },
}));
vi.mock('@/services/booking/booking.service', () => ({
  BookingService: { getInstance: () => h.instances.booking },
}));
vi.mock('@/services/invoice/invoice.service', () => ({
  InvoiceService: { getInstance: () => h.instances.invoice },
}));
vi.mock('@/services/email/email.service', () => ({
  EmailService: class {
    constructor(readonly config: unknown) {}
  },
}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { serviceContainer } from '@/containers/service-container';
import { getService, initializeServiceRegistry, ServiceKeys } from '@/containers/service-registry';
import { API_ENDPOINTS } from '@/lib/constants';

describe('service-registry', () => {
  beforeEach(() => {
    serviceContainer.reset();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    serviceContainer.reset();
    vi.unstubAllEnvs();
  });

  it('enregistre dépôts et services, résolus par getService', () => {
    initializeServiceRegistry();
    expect(getService(ServiceKeys.BookingRepository)).toBe(h.repos.booking);
    expect(getService(ServiceKeys.InvoiceRepository)).toBe(h.repos.invoice);
    expect(getService(ServiceKeys.TransactionRepository)).toBe(h.repos.transaction);
    expect(getService(ServiceKeys.UserRepository)).toBe(h.repos.user);
    expect(getService(ServiceKeys.NotificationService)).toBe(h.instances.notification);
    expect(getService(ServiceKeys.PaymentService)).toBe(h.instances.payment);
    expect(getService(ServiceKeys.TransactionService)).toBe(h.instances.transaction);
    expect(getService(ServiceKeys.UserService)).toBe(h.instances.user);
    expect(getService(ServiceKeys.BookingService)).toBe(h.instances.booking);
    expect(getService(ServiceKeys.InvoiceService)).toBe(h.instances.invoice);
  });

  it('configure l’e-mail par défaut sans clé Resend', () => {
    vi.stubEnv('FROM_EMAIL', '');
    vi.stubEnv('REPLY_TO_EMAIL', '');
    vi.stubEnv('RESEND_API_KEY', '');
    initializeServiceRegistry();
    expect(getService<{ config: unknown }>(ServiceKeys.EmailService).config).toEqual({
      from: 'noreply@diaspomoney.fr',
      replyTo: 'noreply@diaspomoney.fr',
      enabled: false,
    });
  });

  it('reprend l’expéditeur et active l’e-mail avec une clé Resend', () => {
    vi.stubEnv('FROM_EMAIL', 'contact@diaspomoney.fr');
    vi.stubEnv('REPLY_TO_EMAIL', 'support@diaspomoney.fr');
    vi.stubEnv('RESEND_API_KEY', 're_test');
    initializeServiceRegistry();
    expect(getService<{ config: unknown }>(ServiceKeys.EmailService).config).toEqual({
      from: 'contact@diaspomoney.fr',
      replyTo: 'support@diaspomoney.fr',
      enabled: true,
    });
  });
});

describe('API_ENDPOINTS', () => {
  it('construit les routes par identifiant', () => {
    expect([
      API_ENDPOINTS.USERS.BY_ID('u1'),
      API_ENDPOINTS.TRANSACTIONS.BY_ID('t1'),
      API_ENDPOINTS.BOOKINGS.BY_ID('b1'),
      API_ENDPOINTS.INVOICES.BY_ID('i1'),
      API_ENDPOINTS.BENEFICIARIES.BY_ID('be1'),
      API_ENDPOINTS.COMPLAINTS.BY_ID('c1'),
      API_ENDPOINTS.NOTIFICATIONS.BY_ID('n1'),
    ]).toEqual([
      '/api/users/u1',
      '/api/transactions/t1',
      '/api/bookings/b1',
      '/api/invoices/i1',
      '/api/beneficiaries/be1',
      '/api/complaints/c1',
      '/api/notifications/n1',
    ]);
  });
});

describe('memoryCache', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
    vi.resetModules();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('stocke, expire, supprime et filtre les clés', async () => {
    const { memoryCache } = await import('@/lib/cache/memory-fallback');
    await memoryCache.set('user:1', { id: 1 }, 10);
    await memoryCache.set('user:2', 'b');
    await memoryCache.set('booking:1', 'c');
    expect(await memoryCache.get('user:1')).toEqual({ id: 1 });
    expect(await memoryCache.get('absent')).toBeNull();
    expect((await memoryCache.keys('user:*')).sort()).toEqual(['user:1', 'user:2']);

    vi.setSystemTime(new Date('2026-12-13T12:00:11Z'));
    expect(await memoryCache.get('user:1')).toBeNull();

    await memoryCache.del('user:2');
    expect(await memoryCache.keys('user:*')).toEqual([]);
    memoryCache.destroy();
    expect(await memoryCache.keys('*')).toEqual([]);
  });

  it('purge les entrées expirées toutes les cinq minutes', async () => {
    const { memoryCache } = await import('@/lib/cache/memory-fallback');
    await memoryCache.set('court', 1, 60);
    await memoryCache.set('long', 2, 3600);
    vi.advanceTimersByTime(5 * 60 * 1000);
    expect(await memoryCache.keys('.*')).toEqual(['long']);
    memoryCache.destroy();
  });
});
