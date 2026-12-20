/**
 * Branches restantes de NotificationService.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  passThrough: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
  notifRepo: {
    create: vi.fn(async (n: Record<string, unknown>) => ({ ...n })),
    updateStatus: vi.fn(async (_a?: unknown, _b?: unknown, _c?: unknown) => undefined),
    findById: vi.fn(),
    getStats: vi.fn(),
  },
  templateRepo: { findByNameAndLocale: vi.fn(async () => null) },
  userRepo: {
    findByEmail: vi.fn(async () => null as Record<string, unknown> | null),
    findById: vi.fn(async () => null as Record<string, unknown> | null),
  },
  sendEmail: vi.fn(async () => true),
  recordMetric: vi.fn(),
}));

vi.mock('@/lib/decorators/cache.decorator', () => ({ Cacheable: h.passThrough }));
vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/performance.decorator', () => ({
  Performance: h.passThrough,
}));
vi.mock('@/repositories', () => ({
  getNotificationRepository: () => h.notifRepo,
  getNotificationTemplateRepository: () => h.templateRepo,
  getUserRepository: () => h.userRepo,
}));
vi.mock('@/lib/email/resend', () => ({ sendEmail: h.sendEmail }));
vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: { recordMetric: h.recordMetric },
}));

import {
  NotificationService,
  notificationService as svc,
} from '@/services/notification/notification.service';

beforeEach(() => {
  vi.clearAllMocks();
  h.notifRepo.create.mockImplementation(async (n: Record<string, unknown>) => ({ ...n }));
  h.templateRepo.findByNameAndLocale.mockResolvedValue(null);
  h.userRepo.findByEmail.mockResolvedValue(null);
  h.userRepo.findById.mockResolvedValue(null);
  h.sendEmail.mockResolvedValue(true);
});

describe('NotificationService — branches restantes', () => {
  it('réutilise le singleton', () => {
    expect(NotificationService.getInstance()).toBe(svc);
  });

  it('couvre les fallbacks privés type/channels/data/priority', async () => {
    const priv = svc as unknown as {
      isForcedEmailType: (t: string) => boolean;
      shouldSendEmailForNotification: (n: Record<string, unknown>) => Promise<boolean>;
    };
    expect(priv.isForcedEmailType(undefined as unknown as string)).toBe(false);
    expect(
      await priv.shouldSendEmailForNotification({
        type: undefined,
        recipient: 'awa@test.fr',
      }),
    ).toBe(true);

    h.userRepo.findByEmail.mockResolvedValueOnce({
      preferences: { notificationEmailByType: { '': false } },
    });
    expect(
      await priv.shouldSendEmailForNotification({
        type: '',
        recipient: 'awa@test.fr',
      }),
    ).toBe(false);
  });

  it('sendToChannels sort tôt si shouldDeliverNow est faux', async () => {
    const notification = {
      id: 'n-sched',
      recipient: 'awa@test.fr',
      type: 'WELCOME_EMAIL',
      subject: 'S',
      content: 'C',
      channels: [{ type: 'EMAIL', enabled: true }],
      status: 'PENDING',
      scheduledAt: new Date(Date.now() + 3_600_000),
      createdAt: new Date(),
      updatedAt: new Date(),
      userId: 'u1',
      read: false,
      metadata: {},
    };
    await (svc as unknown as { sendToChannels: (n: unknown) => Promise<void> }).sendToChannels(
      notification,
    );
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(h.notifRepo.updateStatus).not.toHaveBeenCalled();
  });

  it('marque Unknown error si le canal jette une non-Error', async () => {
    h.sendEmail.mockImplementationOnce(() => {
      throw 'panne';
    });
    await svc.sendNotification({
      recipient: 'awa@test.fr',
      type: 'WELCOME_EMAIL',
      template: 'welcome',
      data: { userName: 'Awa', appName: 'DiaspoMoney' },
      channels: [
        { type: 'EMAIL', enabled: true, priority: 'MEDIUM' },
        { type: 'IN_APP', enabled: true, priority: 'MEDIUM' },
      ],
      locale: 'fr',
      priority: 'MEDIUM',
    } as never);
    expect(h.notifRepo.updateStatus.mock.calls.some((c) => c[1] === 'FAILED')).toBe(true);
    const failed = h.notifRepo.updateStatus.mock.calls.find((c) => c[1] === 'FAILED');
    expect(String((failed?.[2] as { failureReason?: string } | undefined)?.failureReason ?? '')).toContain(
      'Unknown error',
    );
  });

  it('accepte priority absent (fallback NORMAL) avec data fourni', async () => {
    const n = await svc.sendNotification({
      recipient: 'u-1',
      type: 'INFO',
      template: 'welcome',
      data: { userName: 'Awa', appName: 'DiaspoMoney' },
      channels: [{ type: 'PUSH', enabled: true, priority: 'LOW' }],
      locale: 'fr',
    } as never);
    expect(n).toBeTruthy();
  });

  it('évalue data.data || {} puis échoue dans processTemplate si data absent', async () => {
    await expect(
      svc.sendNotification({
        recipient: 'awa@test.fr',
        type: 'INFO',
        template: 'welcome',
        channels: [{ type: 'EMAIL', enabled: true, priority: 'MEDIUM' }],
        locale: 'fr',
      } as never),
    ).rejects.toThrow();
  });
});


