// @vitest-environment node
import * as Sentry from '@sentry/nextjs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  send: vi.fn(async () => ({ id: 'n1' })),
  link: vi.fn(async () => 0),
  findUser: vi.fn(),
  recordMetric: vi.fn(),
}));

vi.mock('@/services/notification/notification.service', () => ({
  notificationService: { sendNotification: h.send },
}));
vi.mock('@/services/booking/booking.service', () => ({
  bookingService: { linkGuestBookingsToUser: h.link },
}));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({ findById: h.findUser }),
  getTransactionRepository: () => ({ findById: vi.fn(), findByPaymentIntentId: vi.fn() }),
}));
vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: { recordMetric: h.recordMetric },
}));

import { authEvents, bookingEvents, paymentEvents, systemEvents } from '@/lib/events';
import { setupAnalyticsEventListeners } from '@/lib/events/listeners/AnalyticsEventListeners';
import { setupAuthEventListeners, welcomeName } from '@/lib/events/listeners/AuthEventListeners';
import { setupSystemEventListeners } from '@/lib/events/listeners/SystemEventListeners';
import { initializeEventSystem, isEventSystemInitialized } from '@/lib/events/setup';
import {
  AuthServiceExample,
  PaymentServiceExample,
  setupAnalyticsTracking,
  setupErrorLogging,
  setupNotificationHandlers,
} from '@/lib/events/examples/integration.example';

const when = new Date('2026-06-01T08:00:00.000Z');

describe('écouteurs d’événements', () => {
  beforeAll(() => {
    setupAuthEventListeners();
    setupAnalyticsEventListeners();
    setupSystemEventListeners();
  });

  beforeEach(() => {
    h.send.mockClear();
    h.link.mockReset();
    h.link.mockResolvedValue(0);
    h.findUser.mockReset();
    h.recordMetric.mockReset();
    h.recordMetric.mockResolvedValue(undefined);
    vi.mocked(Sentry.captureException).mockClear();
  });

  it('choisit le prénom, le nom, le début de l’adresse, ou un libellé de repli', async () => {
    h.findUser.mockResolvedValueOnce({ firstName: '  Awa  ', name: 'Diallo' });
    expect(await welcomeName('u1', 'awa@diaspo.fr')).toBe('Awa');

    h.findUser.mockResolvedValueOnce({ name: '  Diallo  ' });
    expect(await welcomeName('u1', 'awa@diaspo.fr')).toBe('Diallo');

    h.findUser.mockResolvedValueOnce({});
    expect(await welcomeName('u1', 'awa@diaspo.fr')).toBe('awa');

    h.findUser.mockRejectedValueOnce(new Error('base'));
    expect(await welcomeName('u1', '@diaspo.fr')).toBe('et bienvenue');
  });

  it('relie les commandes invité à la connexion, et ignore un échec de liaison', async () => {
    h.link.mockResolvedValueOnce(2);
    await authEvents.emitUserLoggedIn({ userId: 'u1', email: 'awa@diaspo.fr', timestamp: when, ipAddress: '127.0.0.1' });
    expect(h.link).toHaveBeenCalledWith('u1', 'awa@diaspo.fr');

    h.link.mockResolvedValueOnce(0);
    await authEvents.emitUserLoggedIn({ userId: 'u1', email: 'awa@diaspo.fr', timestamp: when });

    h.link.mockRejectedValueOnce(new Error('liaison'));
    await authEvents.emitUserLoggedIn({ userId: 'u1', email: 'awa@diaspo.fr', timestamp: when });

    h.link.mockRejectedValueOnce('panne');
    await authEvents.emitUserLoggedIn({ userId: 'u1', email: 'awa@diaspo.fr', timestamp: when });
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('envoie le message de bienvenue, ignore un modèle absent, et signale une autre panne', async () => {
    h.findUser.mockResolvedValue({ firstName: 'Awa' });
    await authEvents.emitUserRegistered('u1', 'awa@diaspo.fr');
    expect(h.send).toHaveBeenCalledWith(expect.objectContaining({
      recipient: 'u1',
      template: 'welcome',
      data: expect.objectContaining({ userName: 'Awa', appName: 'DiaspoMoney' }),
    }));

    h.send.mockRejectedValueOnce(new Error('Template non trouvé : welcome'));
    await authEvents.emitUserRegistered('u2', 'b@diaspo.fr');
    expect(Sentry.captureException).not.toHaveBeenCalled();

    h.send.mockRejectedValueOnce(new Error('smtp'));
    await authEvents.emitUserRegistered('u3', 'c@diaspo.fr');
    expect(Sentry.captureException).toHaveBeenCalled();

    h.send.mockRejectedValueOnce('coupure');
    await authEvents.emitUserRegistered('u4', 'd@diaspo.fr');
    expect(Sentry.captureException).toHaveBeenCalled();
  });

  it('note une déconnexion', async () => {
    await authEvents.emitUserLoggedOut('u1');
  });

  it('trace les parcours d’analyse', async () => {
    await paymentEvents.emitPaymentSucceeded({
      transactionId: 't1', amount: 10, currency: 'EUR', userId: 'u1', provider: 'STRIPE', timestamp: when,
    });
    await paymentEvents.emitPaymentFailed('t1', 'refus');
    await paymentEvents.emitPaymentRefunded('t1', 10);
    await bookingEvents.emitBookingCreated({
      bookingId: 'b1', requesterId: 'u1', providerId: 'p1', serviceId: 's1', appointmentDate: when, timestamp: when,
    });
    await bookingEvents.emitBookingConfirmed('b1');
    await bookingEvents.emitBookingCancelled('b1', 'absent');
    await authEvents.emitUserLoggedOut('u9');
  });

  it('enregistre une erreur système, y compris critique, et survit à un monitoring en panne', async () => {
    const critique = new Error('x'.repeat(180));
    await systemEvents.emitError(critique, { critical: true });
    expect(h.recordMetric).toHaveBeenCalled();
    expect(Sentry.captureException).toHaveBeenCalled();

    await systemEvents.emitError(new Error('mineure'));

    h.recordMetric.mockImplementationOnce(() => {
      throw new Error('metrics');
    });
    await systemEvents.emitError(new Error('suite'));
  });

  it('n’initialise le bus qu’une fois', () => {
    initializeEventSystem();
    expect(isEventSystemInitialized()).toBe(true);
    initializeEventSystem();
    expect(isEventSystemInitialized()).toBe(true);
  });

  it('joue les exemples d’intégration du bus', async () => {
    const track = vi.fn();
    vi.stubGlobal('window', { analytics: { track }, alert: vi.fn() });

    await new AuthServiceExample().login('awa@diaspo.fr', 'secret');
    await new AuthServiceExample().logout('u1');
    await new AuthServiceExample().register('u1', 'awa@diaspo.fr');
    await new PaymentServiceExample().processPayment(12, 'EUR', 'u1', 'STRIPE', 'pi_1', when);
    await new PaymentServiceExample().refund('pi_1', 12, when, 'EUR', 'u1', 'STRIPE');

    setupErrorLogging();
    setupNotificationHandlers();
    setupAnalyticsTracking();

    await systemEvents.emitError(new Error('exemple'), { source: 'test' });
    await paymentEvents.emitPaymentSucceeded({
      transactionId: 't2', amount: 8, currency: 'EUR', userId: 'u1', provider: 'STRIPE', timestamp: when,
    });
    await bookingEvents.emitBookingCreated({
      bookingId: 'b2', requesterId: 'u1', providerId: 'p1', serviceId: 's1', appointmentDate: when, timestamp: when,
    });
    await authEvents.emitUserLoggedIn({ userId: 'u1', email: 'awa@diaspo.fr', timestamp: when, ipAddress: '1.1.1.1' });
    expect(track).toHaveBeenCalled();
    expect(h.send).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
