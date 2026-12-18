/**
 * Branches du service santé : statuts, téléconsultation, ordonnance, erreurs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { repos, notify, recordMetric } = vi.hoisted(() => ({
  repos: {
    booking: {
      create: vi.fn(),
      findById: vi.fn(),
      updateStatus: vi.fn(),
      findBookingsWithFilters: vi.fn(),
    },
    providers: { findProvidersWithFilters: vi.fn() },
    tele: { create: vi.fn(), endTeleconsultation: vi.fn() },
    rx: { create: vi.fn() },
  },
  notify: vi.fn(),
  recordMetric: vi.fn(),
}));

vi.mock('@/repositories', () => ({
  getBookingRepository: () => repos.booking,
  getHealthProviderRepository: () => repos.providers,
  getTeleconsultationRepository: () => repos.tele,
  getPrescriptionRepository: () => repos.rx,
}));
vi.mock('@/services/notification/notification.service', () => ({
  notificationService: { sendNotification: notify },
}));
vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: { recordMetric },
}));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { healthService } from '@/services/health/health.service';

const medication = { name: 'Amox', dosage: '500mg', frequency: '2', duration: '5j' };
const when = new Date('2026-06-01T10:00:00.000Z');

describe('healthService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notify.mockResolvedValue({ id: 'n1' });
    repos.booking.updateStatus.mockResolvedValue(undefined);
  });

  it('cherche des prestataires et propage une erreur sans message', async () => {
    repos.providers.findProvidersWithFilters.mockResolvedValue({ data: [{ id: 'p1' }], total: 1 });
    await expect(healthService.searchProviders({ city: 'Dakar' } as never)).resolves.toEqual([{ id: 'p1' }]);

    repos.providers.findProvidersWithFilters.mockRejectedValue('panne');
    await expect(healthService.searchProviders()).rejects.toBe('panne');
  });

  it('réserve en cabinet ou en vidéo et mappe les statuts', async () => {
    repos.booking.create.mockResolvedValueOnce({
      id: 'b1',
      requesterId: 'pat',
      providerId: 'pro',
      serviceId: 'srv',
      appointmentDate: when,
      timeslot: '10:00',
      status: 'CONFIRMED',
      metadata: { duration: 20 },
      createdAt: when,
      updatedAt: when,
    });
    const cabinet = await healthService.bookAppointment('pat', 'pro', 'srv', when, '10:00', 30, 'IN_PERSON');
    expect(cabinet.status).toBe('CONFIRMED');
    expect(cabinet.duration).toBe(20);
    expect(repos.booking.create).toHaveBeenCalledWith(expect.objectContaining({ consultationMode: 'cabinet' }));

    repos.booking.create.mockResolvedValueOnce({
      _id: 'b2',
      requesterId: 'pat',
      providerId: 'pro',
      serviceId: 'srv',
      status: 'NO_SHOW',
    });
    const video = await healthService.bookAppointment('pat', 'pro', 'srv', when, '11:00', 15, 'TELEMEDICINE');
    expect(video.id).toBe('b2');
    expect(video.time).toBe('11:00');
    expect(video.duration).toBe(15);
    expect(video.status).toBe('NO_SHOW');

    notify.mockRejectedValueOnce(new Error('mail'));
    repos.booking.create.mockResolvedValueOnce({ id: 'b3', requesterId: 'pat', status: 'COMPLETED' });
    await expect(
      healthService.bookAppointment('pat', 'pro', 'srv', when, '12:00', 15, 'IN_PERSON'),
    ).rejects.toThrow('mail');
  });

  it('démarre et termine une téléconsultation', async () => {
    repos.booking.findById.mockResolvedValueOnce(null);
    await expect(healthService.startTeleconsultation('apt')).rejects.toThrow('Appointment not found');

    repos.booking.findById.mockResolvedValueOnce({ id: 'apt' });
    repos.tele.create.mockResolvedValueOnce({ id: 'tel' });
    await expect(healthService.startTeleconsultation('apt')).resolves.toEqual({ id: 'tel' });
    expect(recordMetric).toHaveBeenCalledWith(expect.objectContaining({ name: 'health_teleconsultations_started' }));

    repos.tele.endTeleconsultation.mockResolvedValueOnce(null);
    await expect(
      (healthService.endTeleconsultation as (id: string, appointmentId: string) => Promise<void>)('tel', 'apt'),
    ).rejects.toThrow('Teleconsultation not found');

    repos.tele.endTeleconsultation.mockResolvedValueOnce({ id: 'tel' });
    await (healthService.endTeleconsultation as (id: string, appointmentId: string) => Promise<void>)('tel', 'apt');
    expect(recordMetric).toHaveBeenCalledWith(expect.objectContaining({ name: 'health_teleconsultations_ended' }));
  });

  it('crée une ordonnance ou signale un rendez-vous absent', async () => {
    repos.booking.findById.mockResolvedValueOnce(null);
    await expect(
      healthService.createPrescription('apt', [medication], 'Après repas', when, 'dr'),
    ).rejects.toThrow('Appointment not found');

    repos.booking.findById.mockResolvedValueOnce({ id: 'apt', requesterId: 'pat' });
    repos.rx.create.mockResolvedValueOnce({ id: 'rx' });
    await expect(
      healthService.createPrescription('apt', [medication], 'Après repas', when, 'dr'),
    ).resolves.toEqual({ id: 'rx' });
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ recipient: 'pat' }));
  });

  it('liste les rendez-vous en traduisant les filtres et les modes', async () => {
    repos.booking.findBookingsWithFilters.mockResolvedValue({
      data: [
        { _id: 'a', id: 'a', requesterId: 'pat', status: 'PENDING', consultationMode: 'video' },
        { id: 'b', requesterId: 'pat', status: 'CANCELLED', consultationMode: 'cabinet', appointmentDate: when, timeslot: '09:00', metadata: { duration: 45 } },
        { id: 'c', requesterId: 'pat', status: 'UNKNOWN' },
      ],
    });
    const rows = await healthService.getPatientAppointments('pat-list', 'IN_PROGRESS', when, when);
    expect(repos.booking.findBookingsWithFilters).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'CONFIRMED', dateFrom: when, dateTo: when }),
      expect.any(Object),
    );
    expect(rows.map(row => row.status)).toEqual(['SCHEDULED', 'CANCELLED', 'SCHEDULED']);
    expect(rows[0]!.type).toBe('TELEMEDICINE');
    expect(rows[1]!.type).toBe('IN_PERSON');
    expect(rows[1]!.duration).toBe(45);

    await healthService.getPatientAppointments('pat-scheduled', 'SCHEDULED');
    expect(repos.booking.findBookingsWithFilters).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'PENDING' }),
      expect.any(Object),
    );

    repos.booking.findBookingsWithFilters.mockRejectedValueOnce(new Error('mongo'));
    await expect(healthService.getPatientAppointments('pat-err')).rejects.toThrow('mongo');
  });
});
