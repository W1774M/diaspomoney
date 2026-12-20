// @vitest-environment node
/**
 * Chemins encore ouverts de ComplaintFacade : replis d’identifiant,
 * notifications conditionnelles, CSM, et erreur sans message.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  passThrough: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
  createComplaint: vi.fn(),
  map: vi.fn(),
  dispatch: vi.fn(),
  sendNotification: vi.fn(),
  findById: vi.fn(),
  toArray: vi.fn(),
  getMongoClient: vi.fn(),
  capture: vi.fn(),
}));

vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/validate.decorator', () => ({ Validate: h.passThrough }));
vi.mock('@/lib/decorators/audit.decorator', () => ({ Audit: h.passThrough }));
vi.mock('@/lib/decorators/performance.decorator', () => ({ Performance: h.passThrough }));
vi.mock('@/services/complaint/complaint.service', () => ({
  complaintService: { createComplaint: (...args: unknown[]) => h.createComplaint(...args) },
}));
vi.mock('@/services/notification/notification.service', () => ({
  notificationService: { sendNotification: (...args: unknown[]) => h.sendNotification(...args) },
}));
vi.mock('@/lib/mappers', () => ({ complaintMapper: { map: (...args: unknown[]) => h.map(...args) } }));
vi.mock('@/facades/_shared/dispatchNotification', () => ({
  dispatchFacadeNotification: (...args: unknown[]) => h.dispatch(...args),
}));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({ findById: (...args: unknown[]) => h.findById(...args) }),
}));
vi.mock('@/lib/database/mongodb', () => ({
  getMongoClient: (...args: unknown[]) => h.getMongoClient(...args),
}));
vi.mock('@sentry/nextjs', () => ({ captureException: (...args: unknown[]) => h.capture(...args) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { ComplaintFacade, complaintFacade } from '@/facades/complaint.facade';

const base = {
  userId: 'user-1',
  title: 'Titre',
  type: 'QUALITY' as const,
  priority: 'LOW' as const,
  description: 'Description',
  provider: 'prov-1',
};

function typesOf(mock: { mock: { calls: unknown[][] } }) {
  return mock.mock.calls.map((call) => (call[0] as { type?: string }).type);
}

describe('ComplaintFacade — branches restantes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.createComplaint.mockResolvedValue({ id: 'c1' });
    h.map.mockReturnValue({ id: 'c1' });
    h.dispatch.mockResolvedValue(true);
    h.sendNotification.mockResolvedValue({ ok: true });
    h.findById.mockResolvedValue(null);
    h.toArray.mockResolvedValue([]);
    h.getMongoClient.mockResolvedValue({
      db: () => ({
        collection: () => ({
          find: () => ({ toArray: () => h.toArray() }),
        }),
      }),
    });
  });

  it('réutilise le singleton', () => {
    expect(ComplaintFacade.getInstance()).toBe(complaintFacade);
    expect(ComplaintFacade.getInstance()).toBe(ComplaintFacade.getInstance());
  });

  it('prend bookingId, sinon appointmentId, et refuse l’absence des deux', async () => {
    const withBooking = await complaintFacade.createComplaint({
      ...base,
      bookingId: 'book-1',
      sendNotification: false,
      notifyProvider: false,
      sendEmail: false,
    });
    expect(withBooking.success).toBe(true);
    expect(h.createComplaint).toHaveBeenCalledWith(expect.objectContaining({
      bookingId: 'book-1',
      appointmentId: 'book-1',
    }));

    await complaintFacade.createComplaint({
      ...base,
      appointmentId: 'appt-1',
      bookingId: 'book-9',
      sendNotification: false,
      notifyProvider: false,
      sendEmail: false,
    });
    expect(h.createComplaint).toHaveBeenLastCalledWith(expect.objectContaining({
      bookingId: 'book-9',
      appointmentId: 'appt-1',
    }));

    await complaintFacade.createComplaint({
      ...base,
      appointmentId: 'appt-seule',
      sendNotification: false,
      notifyProvider: false,
      sendEmail: false,
    });
    expect(h.createComplaint).toHaveBeenLastCalledWith(expect.objectContaining({
      bookingId: 'appt-seule',
      appointmentId: 'appt-seule',
    }));

    const missing = await complaintFacade.createComplaint({ ...base, sendNotification: false });
    expect(missing.success).toBe(false);
    expect(missing.error).toMatch(/bookingId/);
    expect(h.capture).toHaveBeenCalled();
  });

  it('notifie l’utilisateur, le prestataire et l’e-mail selon les drapeaux', async () => {
    h.findById.mockResolvedValueOnce({ id: 'prov-1' });
    const quiet = await complaintFacade.createComplaint({
      ...base,
      bookingId: 'book-1',
      priority: 'LOW',
      sendNotification: false,
      notifyProvider: true,
      sendEmail: true,
    });
    expect(quiet).toMatchObject({ success: true, notificationSent: false, emailSent: false });
    expect(typesOf(h.dispatch)).toEqual(['PROVIDER_COMPLAINT_CREATED']);
    expect(h.dispatch.mock.calls[0]?.[0]).toMatchObject({
      recipient: 'prov-1',
      channels: ['PUSH'],
      priority: 'NORMAL',
    });

    h.findById.mockResolvedValueOnce({ _id: { toString: () => 'prov-oid' } });
    await complaintFacade.createComplaint({
      ...base,
      bookingId: 'book-1',
      priority: 'HIGH',
      sendNotification: true,
      notifyProvider: true,
      sendEmail: true,
      recipientEmail: 'client@test',
    });
    const providerCall = h.dispatch.mock.calls.find(
      (call) => (call[0] as { type?: string }).type === 'PROVIDER_COMPLAINT_CREATED' &&
        (call[0] as { recipient?: string }).recipient === 'prov-oid',
    );
    expect(providerCall?.[0]).toMatchObject({
      channels: ['PUSH', 'EMAIL'],
      priority: 'HIGH',
    });
    expect((providerCall?.[0] as { payload: { actionLine: string } }).payload.actionLine).toMatch(/Action requise/);
    expect(h.dispatch).toHaveBeenCalledWith(expect.objectContaining({
      recipient: 'client@test',
      channels: ['EMAIL'],
    }));

    h.dispatch.mockResolvedValueOnce(false);
    const userOnly = await complaintFacade.createComplaint({
      ...base,
      bookingId: 'book-1',
      notifyProvider: false,
      sendEmail: false,
    });
    expect(userOnly.notificationSent).toBe(false);

    h.findById.mockResolvedValueOnce({ id: '', _id: { toString: () => '' } });
    await complaintFacade.createComplaint({
      ...base,
      bookingId: 'book-1',
      sendNotification: false,
      notifyProvider: true,
      sendEmail: false,
    });
    expect(h.dispatch).toHaveBeenLastCalledWith(expect.objectContaining({ recipient: 'prov-1' }));

    h.findById.mockResolvedValueOnce({});
    const skipped = await complaintFacade.createComplaint({
      ...base,
      bookingId: 'book-1',
      sendNotification: false,
      notifyProvider: true,
      sendEmail: false,
    });
    expect(skipped.success).toBe(true);

    h.findById.mockResolvedValueOnce({ id: 'prov-1' });
    h.dispatch.mockRejectedValueOnce(new Error('notif HS'));
    const survived = await complaintFacade.createComplaint({
      ...base,
      bookingId: 'book-1',
      sendNotification: false,
      notifyProvider: true,
      sendEmail: false,
    });
    expect(survived.success).toBe(true);

    h.findById.mockRejectedValueOnce(new Error('user HS'));
    const missed = await complaintFacade.createComplaint({
      ...base,
      bookingId: 'book-1',
      sendNotification: false,
      notifyProvider: true,
      sendEmail: false,
    });
    expect(missed.success).toBe(true);
  });

  it('prévient les CSM du portefeuille, ou continue si la base lâche', async () => {
    h.toArray.mockResolvedValueOnce([]);
    await complaintFacade.createComplaint({
      ...base,
      bookingId: 'book-1',
      priority: 'LOW',
      sendNotification: false,
      notifyProvider: false,
      sendEmail: false,
    });
    expect(h.sendNotification).not.toHaveBeenCalled();

    h.toArray.mockResolvedValueOnce([{ _id: { toString: () => 'csm-1' } }]);
    await complaintFacade.createComplaint({
      ...base,
      bookingId: 'book-1',
      priority: 'LOW',
      sendNotification: false,
      notifyProvider: false,
      sendEmail: false,
    });
    expect(h.sendNotification).toHaveBeenCalledWith(expect.objectContaining({
      recipient: 'csm-1',
      type: 'CSM_COMPLAINT_CREATED',
      priority: 'MEDIUM',
      channels: [{ type: 'IN_APP', enabled: true, priority: 'HIGH' }],
    }));

    h.toArray.mockResolvedValueOnce([{ _id: { toString: () => 'csm-2' } }]);
    await complaintFacade.createComplaint({
      ...base,
      bookingId: 'book-1',
      priority: 'HIGH',
      sendNotification: false,
      notifyProvider: false,
      sendEmail: false,
    });
    const high = h.sendNotification.mock.calls.at(-1)?.[0] as { channels: unknown[]; priority: string };
    expect(high.priority).toBe('HIGH');
    expect(high.channels).toEqual([
      { type: 'IN_APP', enabled: true, priority: 'HIGH' },
      { type: 'EMAIL', enabled: true, priority: 'MEDIUM' },
    ]);

    h.getMongoClient.mockRejectedValueOnce(new Error('mongo HS'));
    const still = await complaintFacade.createComplaint({
      ...base,
      bookingId: 'book-1',
      sendNotification: false,
      notifyProvider: false,
      sendEmail: false,
    });
    expect(still.success).toBe(true);
  });

  it('renvoie le message d’erreur, ou un libellé par défaut', async () => {
    h.createComplaint.mockRejectedValueOnce(new Error('Service HS'));
    expect((await complaintFacade.createComplaint({ ...base, bookingId: 'book-1' })).error).toBe('Service HS');

    h.createComplaint.mockRejectedValueOnce(new Error(''));
    expect((await complaintFacade.createComplaint({ ...base, bookingId: 'book-1' })).error).toBe(
      'Erreur lors de la création de la réclamation',
    );

    h.createComplaint.mockRejectedValueOnce('panne brute');
    expect((await complaintFacade.createComplaint({ ...base, bookingId: 'book-1' })).error).toBe(
      'Erreur lors de la création de la réclamation',
    );
  });
});
