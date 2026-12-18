/**
 * Branches restantes de HealthService (singleton, id/_id, error sans message).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  repos: {
    booking: {
      create: vi.fn(async () => ({ id: 'b1' })),
      findById: vi.fn(async () => null as Record<string, unknown> | null),
      updateStatus: vi.fn(async () => undefined),
      findBookingsWithFilters: vi.fn(async () => ({ data: [] as unknown[] })),
    },
    providers: { findProvidersWithFilters: vi.fn(async () => ({ data: [], total: 0 })) },
    tele: {
      create: vi.fn(async () => ({ id: 'tel' })),
      endTeleconsultation: vi.fn(async () => ({ id: 'tel' })),
    },
    rx: { create: vi.fn(async () => ({ id: 'rx' })) },
  },
  notify: vi.fn(async () => ({ id: 'n1' })),
  recordMetric: vi.fn(),
}));

vi.mock('@/repositories', () => ({
  getBookingRepository: () => h.repos.booking,
  getHealthProviderRepository: () => h.repos.providers,
  getTeleconsultationRepository: () => h.repos.tele,
  getPrescriptionRepository: () => h.repos.rx,
}));
vi.mock('@/services/notification/notification.service', () => ({
  notificationService: { sendNotification: h.notify },
}));
vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: { recordMetric: h.recordMetric },
}));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { healthService } from '@/services/health/health.service';

const when = new Date('2026-06-01T10:00:00.000Z');

describe('healthService — branches restantes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.notify.mockResolvedValue({ id: 'n1' });
    h.repos.booking.updateStatus.mockResolvedValue(undefined);
  });

  it('réutilise le singleton', () => {
    const Ctor = healthService.constructor as unknown as {
      getInstance: () => typeof healthService;
    };
    expect(Ctor.getInstance()).toBe(healthService);
  });

  it('utilise booking._id et duration par défaut si id/metadata absents', async () => {
    h.repos.booking.create.mockResolvedValueOnce({
      _id: 'oid-only',
      requesterId: 'pat',
      providerId: 'pro',
      serviceId: 'srv',
      status: 'PENDING',
    } as never);
    const apt = await healthService.bookAppointment(
      'pat',
      'pro',
      'srv',
      when,
      '10:00',
      30,
      'IN_PERSON',
    );
    expect(apt.id).toBe('oid-only');
    expect(apt.duration).toBe(30);

    h.repos.booking.create.mockResolvedValueOnce({
      requesterId: 'pat',
      providerId: 'pro',
      serviceId: 'srv',
      status: 'PENDING',
    } as never);
    const empty = await healthService.bookAppointment(
      'pat',
      'pro',
      'srv',
      when,
      '10:00',
      30,
      'IN_PERSON',
    );
    expect(empty.id).toBe('');
  });

  it('mappe un statut rendez-vous inconnu vers PENDING', async () => {
    h.repos.booking.findBookingsWithFilters.mockResolvedValueOnce({ data: [] });
    await healthService.getPatientAppointments('pat', 'WEIRD' as never);
    expect(h.repos.booking.findBookingsWithFilters).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PENDING' }),
      expect.any(Object),
    );
  });

  it('propage les erreurs sans message sur les chemins catch', async () => {
    h.repos.booking.create.mockRejectedValueOnce('panne-brute');
    await expect(
      healthService.bookAppointment('pat', 'pro', 'srv', when, '10:00', 15, 'IN_PERSON'),
    ).rejects.toBe('panne-brute');

    h.repos.booking.findById.mockRejectedValueOnce({ code: 1 });
    await expect(healthService.startTeleconsultation('apt')).rejects.toEqual({ code: 1 });

    h.repos.tele.endTeleconsultation.mockRejectedValueOnce('fin');
    await expect(
      (healthService.endTeleconsultation as (id: string) => Promise<void>)('tel'),
    ).rejects.toBe('fin');

    h.repos.booking.findById.mockRejectedValueOnce('rx');
    await expect(
      healthService.createPrescription(
        'apt',
        [{ name: 'A', dosage: '1', frequency: '1', duration: '1' }],
        'note',
        when,
        'dr',
      ),
    ).rejects.toBe('rx');

    h.repos.booking.findBookingsWithFilters.mockRejectedValueOnce('list');
    await expect(healthService.getPatientAppointments('pat')).rejects.toBe('list');
  });
});
