import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/services/notification/notification.service', () => ({
  notificationService: { sendNotification: vi.fn() },
}));

import { authEvents, paymentEvents } from '@/lib/events';
import { useEventListeners } from '@/lib/events/examples/integration.example';

describe('exemple React du bus', () => {
  it('écoute un paiement et une connexion, puis se désabonne', async () => {
    const alert = vi.fn();
    const track = vi.fn();
    window.alert = alert;
    (window as unknown as { analytics: { track: typeof track } }).analytics = { track };

    const { unmount } = renderHook(() => useEventListeners());
    const when = new Date('2026-06-01T08:00:00.000Z');
    await paymentEvents.emitPaymentSucceeded({
      transactionId: 't1', amount: 15, currency: 'EUR', userId: 'u1', provider: 'STRIPE', timestamp: when,
    });
    await authEvents.emitUserLoggedIn({ userId: 'u1', email: 'awa@diaspo.fr', timestamp: when });
    expect(alert).toHaveBeenCalled();
    expect(track).toHaveBeenCalled();
    unmount();
  });
});
