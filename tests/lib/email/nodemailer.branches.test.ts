// @vitest-environment node
/**
 * Branches de lib/email/nodemailer : transporter, sendEmail, vérification.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  sendMail: vi.fn(async () => ({ messageId: 'm1' })),
  createTransport: vi.fn(),
  cleanUrl: vi.fn((url?: string) => url ?? 'http://fallback.test'),
}));

vi.mock('nodemailer', () => ({
  default: {
    createTransport: (...args: unknown[]) => h.createTransport(...args),
  },
}));

vi.mock('@/lib/utils', () => ({
  cleanUrl: (...args: unknown[]) => h.cleanUrl(...args as [string?]),
}));

import {
  createTransporter,
  sendEmail,
  sendEmailVerification,
} from '@/lib/email/nodemailer';

const envKeys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'NEXT_PUBLIC_APP_URL', 'NEXT_PUBLIC_URL'] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  vi.clearAllMocks();
  h.createTransport.mockReturnValue({ sendMail: h.sendMail });
  for (const key of envKeys) {
    saved[key] = process.env[key];
  }
});

afterEach(() => {
  for (const key of envKeys) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

describe('nodemailer — branches', () => {
  it('crée un transporter avec défauts localhost:587', () => {
    delete process.env['SMTP_HOST'];
    delete process.env['SMTP_PORT'];
    delete process.env['SMTP_USER'];
    delete process.env['SMTP_PASS'];

    createTransporter();
    expect(h.createTransport).toHaveBeenCalledWith({
      host: 'localhost',
      port: 587,
      secure: false,
      auth: { user: undefined, pass: undefined },
    });
  });

  it('utilise SMTP_HOST/PORT et envoie un mail', async () => {
    process.env['SMTP_HOST'] = 'smtp.example.com';
    process.env['SMTP_PORT'] = '465';
    process.env['SMTP_USER'] = 'user';
    process.env['SMTP_PASS'] = 'pass';
    process.env['SMTP_FROM'] = 'noreply@example.com';

    createTransporter();
    expect(h.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.example.com',
        port: 465,
        auth: { user: 'user', pass: 'pass' },
      }),
    );

    await expect(sendEmail('a@x.fr', 'Sujet', '<p>Hi</p>')).resolves.toEqual({ messageId: 'm1' });
    expect(h.sendMail).toHaveBeenCalledWith({
      from: 'noreply@example.com',
      to: 'a@x.fr',
      subject: 'Sujet',
      html: '<p>Hi</p>',
    });
  });

  it('construit l’URL de vérification via APP_URL puis URL publique', async () => {
    process.env['NEXT_PUBLIC_APP_URL'] = 'https://app.test';
    delete process.env['NEXT_PUBLIC_URL'];
    h.cleanUrl.mockReturnValueOnce('https://app.test');

    await sendEmailVerification('u@x.fr', 'tok-1');
    expect(h.cleanUrl).toHaveBeenCalledWith('https://app.test');
    expect(h.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'u@x.fr',
        subject: 'Vérification de votre email',
        html: expect.stringContaining('https://app.test/verify-email?token=tok-1'),
      }),
    );

    delete process.env['NEXT_PUBLIC_APP_URL'];
    process.env['NEXT_PUBLIC_URL'] = 'https://pub.test';
    h.cleanUrl.mockReturnValueOnce('https://pub.test');
    await sendEmailVerification('u@x.fr', 'tok-2');
    expect(h.cleanUrl).toHaveBeenCalledWith('https://pub.test');
    expect(h.sendMail).toHaveBeenLastCalledWith(
      expect.objectContaining({
        html: expect.stringContaining('https://pub.test/verify-email?token=tok-2'),
      }),
    );
  });
});
