// @vitest-environment node
/**
 * Branches restantes resend : confirmation RDV, tags NODE_ENV, test connexion data?.id.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  send: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock('resend', () => ({
  Resend: class {
    emails = { send: h.send };
  },
}));
vi.mock('@/lib/decorators/retry.decorator', () => ({
  Retry: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
  RetryHelpers: { retryOnNetworkOrServerError: () => false },
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: h.captureException,
  captureMessage: h.captureMessage,
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));
vi.mock('@/lib/utils', () => ({
  cleanUrl: (u?: string) => u ?? 'https://app.test',
}));

type ResendModule = typeof import('@/lib/email/resend');

async function load(apiKey: string | null = 're_test'): Promise<ResendModule> {
  vi.resetModules();
  if (apiKey === null) vi.stubEnv('RESEND_API_KEY', '');
  else vi.stubEnv('RESEND_API_KEY', apiKey);
  return import('@/lib/email/resend');
}

const payload = () => h.send.mock.calls.at(-1)?.[0] as Record<string, any>;

beforeEach(() => {
  vi.clearAllMocks();
  h.send.mockResolvedValue({ data: { id: 'email-1' }, error: null });
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.test');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('resend — branches', () => {
  it('template appointment confirmation vs reminder', async () => {
    const m = await load();
    const conf = m.emailTemplates.appointmentNotification(
      'Awa',
      'Dr Bah',
      '25/12/2026',
      '10:00',
      'confirmation',
    );
    expect(conf.subject).toBe('Rendez-vous confirmé');
    expect(conf.html).toContain('confirmé');
    expect(conf.text).toContain('Confirmé');

    const rem = m.emailTemplates.appointmentNotification(
      'Awa',
      'Dr Bah',
      '25/12/2026',
      '10:00',
      'reminder',
    );
    expect(rem.subject).toBe('Rappel de rendez-vous');
    expect(rem.html).toContain('Rappel');
  });

  it('tags environnement sans NODE_ENV et bookingTakeCharge sans montant', async () => {
    vi.stubEnv('NODE_ENV', '');
    const m = await load();
    await m.sendEmail({ to: 'a@test.fr', subject: 's', html: 'h' });
    expect(payload()['tags']).toEqual(
      expect.arrayContaining([{ name: 'environment', value: 'development' }]),
    );

    await m.sendBookingTakeChargeEmail('a@test.fr', 'Awa', 'RES-1', 'Consult');
    expect(payload()['subject']).toBeTruthy();
  });

  it('testEmailConnection sans data.id et avec succès', async () => {
    const m = await load();
    h.send.mockResolvedValueOnce({ data: null, error: null });
    expect(await m.testEmailConnection()).toBe(true);

    h.send.mockResolvedValueOnce({ data: { id: 'ok' }, error: null });
    expect(await m.testEmailConnection()).toBe(true);
  });

  it('sendAppointmentNotificationEmail type confirmation', async () => {
    const m = await load();
    expect(
      await m.sendAppointmentNotificationEmail(
        'a@test.fr',
        'Awa',
        'Dr Bah',
        '1/1/2027',
        '09:00',
        'confirmation',
      ),
    ).toBe(true);
    expect(payload()['tags']).toEqual(
      expect.arrayContaining([{ name: 'type', value: 'appointment_confirmation' }]),
    );
  });

  it('providerAssignment sans champs optionnels en développement', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const m = await load();
    await m.sendExternalProviderAssignmentEmail({
      to: 'dr@x.fr',
      reservationNumber: 'R',
      serviceName: 'S',
    });
    expect(payload()['to']).toEqual(['malarbillaudrey@gmail.com']);
  });
});
