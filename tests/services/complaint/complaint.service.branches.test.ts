/**
 * Branches du service réclamations : filtres, création, transition, suppression.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const id = 'a'.repeat(24);
const { repo, auth } = vi.hoisted(() => ({
  repo: {
    findById: vi.fn(),
    findComplaintsWithFilters: vi.fn(),
    generateComplaintNumber: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  auth: vi.fn(),
}));

vi.mock('@/repositories', () => ({
  getComplaintRepository: () => repo,
  getAuditLogRepository: () => ({ create: vi.fn().mockResolvedValue(undefined) }),
}));
vi.mock('@/auth', () => ({ auth }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { complaintService } from '@/services/complaint/complaint.service';

const draft = {
  title: 'Retard de rendez-vous',
  type: 'DELAY',
  priority: 'HIGH',
  description: 'Le prestataire ne s’est pas présenté.',
  provider: id,
  userId: id,
  bookingId: id,
};

describe('complaintService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.mockResolvedValue({ user: { id, roles: ['ADMIN'] } });
    repo.generateComplaintNumber.mockResolvedValue('C-1');
  });

  it('lit une réclamation et propage l’erreur', async () => {
    repo.findById.mockResolvedValueOnce({ id });
    await expect(complaintService.getComplaintById(id)).resolves.toEqual({ id });
    repo.findById.mockRejectedValueOnce('panne');
    await expect(complaintService.getComplaintById(id)).rejects.toBe('panne');
  });

  it('filtre les réclamations avec ou sans offset', async () => {
    repo.findComplaintsWithFilters.mockResolvedValueOnce({
      data: [{ id }],
      total: 1,
      pagination: { limit: 10, offset: 5 },
    });
    const page = await complaintService.getComplaints({
      userId: id,
      provider: id,
      appointmentId: id,
      type: 'DELAY',
      priority: 'HIGH',
      status: 'OPEN',
      dateFrom: new Date('2026-01-01'),
      dateTo: new Date('2026-02-01'),
      limit: 10,
      page: 2,
      offset: 5,
    });
    expect(page.offset).toBe(5);

    repo.findComplaintsWithFilters.mockResolvedValueOnce({
      data: [],
      total: 0,
      pagination: { limit: 50 },
    });
    const defaults = await complaintService.getComplaints();
    expect(defaults.offset).toBe(0);
    expect(repo.findComplaintsWithFilters).toHaveBeenLastCalledWith(
      expect.objectContaining({ userId: undefined, dateTo: undefined }),
      expect.objectContaining({ limit: 50, page: 1 }),
    );

    repo.findComplaintsWithFilters.mockRejectedValueOnce(new Error('mongo'));
    await expect(complaintService.getComplaints()).rejects.toThrow('mongo');
  });

  it('crée une réclamation depuis le rendez-vous ou refuse les invariants', async () => {
    repo.create.mockResolvedValue({ id, number: 'C-1' });
    await expect(complaintService.createComplaint(draft as never)).resolves.toMatchObject({ number: 'C-1' });

    await expect(
      complaintService.createComplaint({ ...draft, bookingId: undefined, appointmentId: id } as never),
    ).resolves.toMatchObject({ id });

    await expect(
      complaintService.createComplaint({ ...draft, userId: '' } as never),
    ).rejects.toThrow(/userId/);

    repo.create.mockRejectedValueOnce(new Error('mongo'));
    await expect(complaintService.createComplaint(draft as never)).rejects.toThrow('mongo');
  });

  it('change le statut, ignore un statut identique et refuse une transition', async () => {
    repo.findById.mockResolvedValue({
      id,
      userId: id,
      bookingId: id,
      type: 'DELAY',
      status: 'OPEN',
    });
    repo.update.mockResolvedValue({ id, status: 'IN_PROGRESS' });
    await expect(
      complaintService.updateComplaint(id, { status: 'in progress', title: 'Suivi' } as never),
    ).resolves.toMatchObject({ status: 'IN_PROGRESS' });

    repo.update.mockResolvedValue({ id, status: 'OPEN' });
    await complaintService.updateComplaint(id, { status: 'OPEN' } as never);
    expect(repo.update).toHaveBeenLastCalledWith(id, expect.objectContaining({ status: 'OPEN' }));

    repo.findById.mockResolvedValueOnce(null);
    await expect(complaintService.updateComplaint(id, { title: 'x' } as never)).rejects.toThrow(
      'Réclamation non trouvée',
    );

    repo.findById.mockResolvedValueOnce({ id, status: 'OPEN', appointmentId: id, userId: id, type: 'DELAY' });
    await expect(
      complaintService.updateComplaint(id, { status: 'RESOLVED' } as never),
    ).rejects.toThrow(/transition/);

    repo.findById.mockResolvedValueOnce({ id, status: 'OPEN', userId: id });
    repo.update.mockResolvedValueOnce(null);
    await expect(complaintService.updateComplaint(id, { priority: 'LOW' } as never)).rejects.toThrow(
      'Réclamation non trouvée',
    );
  });

  it('supprime une réclamation pour un administrateur', async () => {
    repo.delete.mockResolvedValueOnce(true);
    await expect(complaintService.deleteComplaint(id)).resolves.toBe(true);
    repo.delete.mockRejectedValueOnce(new Error('mongo'));
    await expect(complaintService.deleteComplaint(id)).rejects.toThrow('mongo');
  });
});
