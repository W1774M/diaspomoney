/**
 * Branches de AuthEventListeners (welcomeName + handlers login/register/logout).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  findById,
  linkGuestBookingsToUser,
  sendNotification,
  captureException,
  onUserLoggedIn,
  onUserRegistered,
  onUserLoggedOut,
} = vi.hoisted(() => {
  const handlers: {
    login?: (data: unknown) => Promise<void>;
    register?: (data: unknown) => Promise<void>;
    logout?: (data: unknown) => Promise<void>;
  } = {};
  return {
    findById: vi.fn(),
    linkGuestBookingsToUser: vi.fn(),
    sendNotification: vi.fn(),
    captureException: vi.fn(),
    onUserLoggedIn: vi.fn((fn: (data: unknown) => Promise<void>) => {
      handlers.login = fn;
    }),
    onUserRegistered: vi.fn((fn: (data: unknown) => Promise<void>) => {
      handlers.register = fn;
    }),
    onUserLoggedOut: vi.fn((fn: (data: unknown) => Promise<void>) => {
      handlers.logout = fn;
    }),
    handlers,
  };
});

vi.mock('@/repositories', () => ({
  getUserRepository: () => ({ findById }),
}));
vi.mock('@/services/booking/booking.service', () => ({
  bookingService: { linkGuestBookingsToUser },
}));
vi.mock('@/services/notification/notification.service', () => ({
  notificationService: { sendNotification },
}));
vi.mock('@sentry/nextjs', () => ({ captureException }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/events', () => ({
  authEvents: {
    onUserLoggedIn,
    onUserRegistered,
    onUserLoggedOut,
  },
}));

import {
  setupAuthEventListeners,
  welcomeName,
} from '@/lib/events/listeners/AuthEventListeners';

describe('AuthEventListeners — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findById.mockResolvedValue(null);
    linkGuestBookingsToUser.mockResolvedValue(0);
    sendNotification.mockResolvedValue({ ok: true });
  });

  it('choisit le prénom, le nom, le local-part ou le repli', async () => {
    findById.mockResolvedValueOnce({ firstName: '  Ada  ', name: 'Lovelace' });
    expect(await welcomeName('u1', 'ada@example.com')).toBe('Ada');

    findById.mockResolvedValueOnce({ firstName: '  ', name: ' Lovelace ' });
    expect(await welcomeName('u1', 'ada@example.com')).toBe('Lovelace');

    findById.mockResolvedValueOnce({});
    expect(await welcomeName('u1', 'ada@example.com')).toBe('ada');

    findById.mockRejectedValueOnce(new Error('down'));
    expect(await welcomeName('u1', '@example.com')).toBe('et bienvenue');
  });

  it('lie les commandes guest à la connexion et ignore les erreurs non critiques', async () => {
    setupAuthEventListeners();
    const login = (onUserLoggedIn.mock.calls[0] as unknown as [(data: unknown) => Promise<void>])[0];
    const { logger } = await import('@/lib/logger');

    linkGuestBookingsToUser.mockResolvedValueOnce(0);
    await login({ userId: 'u1', email: 'ada@example.com', timestamp: new Date() });
    expect(logger.info).toHaveBeenCalled();

    linkGuestBookingsToUser.mockResolvedValueOnce(2);
    await login({ userId: 'u1', email: 'ada@example.com', timestamp: new Date() });
    expect(linkGuestBookingsToUser).toHaveBeenCalledWith('u1', 'ada@example.com');
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ linkedBookingsCount: 2 }),
      expect.stringContaining('Commandes guest'),
    );

    linkGuestBookingsToUser.mockRejectedValueOnce(new Error('liaison KO'));
    await login({ userId: 'u1', email: 'ada@example.com', timestamp: new Date() });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'liaison KO' }),
      expect.stringContaining('liaison'),
    );
    expect(captureException).not.toHaveBeenCalled();

    linkGuestBookingsToUser.mockRejectedValueOnce('pas une Error');
    await login({ userId: 'u1', email: 'ada@example.com', timestamp: new Date() });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Unknown error' }),
      expect.any(String),
    );
  });

  it('envoie le welcome à l’inscription et gère template manquant / autre erreur', async () => {
    setupAuthEventListeners();
    const register = (
      onUserRegistered.mock.calls[0] as unknown as [(data: unknown) => Promise<void>]
    )[0];
    findById.mockResolvedValueOnce({ firstName: 'Ada' });

    await register({ userId: 'u1', email: 'ada@example.com' });
    expect(sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'WELCOME',
        data: expect.objectContaining({ userName: 'Ada' }),
      }),
    );

    sendNotification.mockRejectedValueOnce(new Error('Template non trouvé: welcome'));
    await register({ userId: 'u1', email: 'ada@example.com' });
    expect(captureException).not.toHaveBeenCalled();

    sendNotification.mockRejectedValueOnce(new Error('smtp down'));
    await register({ userId: 'u1', email: 'ada@example.com' });
    expect(captureException).toHaveBeenCalled();

    sendNotification.mockRejectedValueOnce('raw');
    await register({ userId: 'u1', email: 'ada@example.com' });
    expect(captureException).toHaveBeenCalled();
  });

  it('enregistre la déconnexion sans effet de bord', async () => {
    setupAuthEventListeners();
    const logout = (
      onUserLoggedOut.mock.calls[0] as unknown as [(data: unknown) => Promise<void>]
    )[0];
    await logout({ userId: 'u1' });
    expect(captureException).not.toHaveBeenCalled();
  });
});
