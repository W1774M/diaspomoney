/**
 * Branches restantes de EmailService (queue to array, catch array, processEmail array to).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  passThrough: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
  resend: {
    sendAppointmentNotificationEmail: vi.fn(async () => true),
    sendEmail: vi.fn(async () => true),
    sendPasswordResetEmail: vi.fn(async () => true),
    sendPaymentConfirmationEmail: vi.fn(async () => true),
    sendWelcomeEmail: vi.fn(async () => true),
    testEmailConnection: vi.fn(async () => true),
  },
}));

vi.mock('@/lib/decorators/cache.decorator', () => ({ Cacheable: h.passThrough }));
vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/performance.decorator', () => ({
  Performance: h.passThrough,
}));
vi.mock('@/lib/decorators/retry.decorator', () => ({
  Retry: h.passThrough,
  RetryHelpers: { retryOnNetworkOrServerError: () => false },
}));
vi.mock('@/lib/email/resend', () => h.resend);

import { EmailService } from '@/services/email/email.service';

const config = {
  from: 'DiaspoMoney <noreply@diaspomoney.fr>',
  replyTo: 'contact@diaspomoney.fr',
  enabled: true,
};

describe('EmailService — branches restantes', () => {
  let svc: EmailService;

  beforeEach(() => {
    vi.clearAllMocks();
    for (const fn of Object.values(h.resend)) fn.mockResolvedValue(true);
    svc = new EmailService(config);
  });

  it('sendCustomEmail gère to vide et le catch avec tableau', async () => {
    expect(await svc.sendCustomEmail([], 'Objet', '<p>x</p>')).toBe(false);

    h.resend.sendEmail.mockRejectedValueOnce(new Error('quota'));
    expect(await svc.sendCustomEmail(['a@test.fr', 'b@test.fr'], 'Objet', '<p>x</p>')).toBe(
      false,
    );
  });

  it('addToQueue normalise un tableau vide et un to nullish', async () => {
    const id = svc.addToQueue('custom', [], { subject: 'S', html: '<p>h</p>' });
    expect(id).toMatch(/^email_/);

    const id2 = svc.addToQueue(
      'custom',
      undefined as unknown as string,
      { subject: 'S', html: '<p>h</p>' },
    );
    expect(id2).toMatch(/^email_/);
  });

  it('processEmail accepte un to tableau via la file interne', async () => {
    const queue = (svc as unknown as { queue: Array<Record<string, unknown>> }).queue;
    queue.push({
      id: 'email_manual',
      type: 'welcome',
      to: ['awa@test.fr'],
      data: { name: 'Awa', verificationUrl: 'https://app.test/v' },
      priority: 'normal',
      scheduledAt: new Date(0),
      attempts: 0,
      maxAttempts: 3,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    queue.push({
      id: 'email_manual_pr',
      type: 'password_reset',
      to: ['awa@test.fr'],
      data: { name: 'Awa', resetUrl: 'https://app.test/r' },
      priority: 'normal',
      scheduledAt: new Date(0),
      attempts: 0,
      maxAttempts: 3,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    queue.push({
      id: 'email_manual_pay',
      type: 'payment_confirmation',
      to: ['awa@test.fr'],
      data: { name: 'Awa', amount: 10, currency: 'EUR', service: 'S' },
      priority: 'normal',
      scheduledAt: new Date(0),
      attempts: 0,
      maxAttempts: 3,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    queue.push({
      id: 'email_manual_apt',
      type: 'appointment_notification',
      to: ['awa@test.fr'],
      data: {
        name: 'Awa',
        provider: 'Dr',
        date: 'd',
        time: 't',
        type: 'confirmation',
      },
      priority: 'normal',
      scheduledAt: new Date(0),
      attempts: 0,
      maxAttempts: 3,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await svc.processQueue();
    expect(h.resend.sendWelcomeEmail).toHaveBeenCalledWith(
      'awa@test.fr',
      'Awa',
      'https://app.test/v',
    );
    expect(h.resend.sendPasswordResetEmail).toHaveBeenCalled();
    expect(h.resend.sendPaymentConfirmationEmail).toHaveBeenCalled();
    expect(h.resend.sendAppointmentNotificationEmail).toHaveBeenCalled();
  });
});
