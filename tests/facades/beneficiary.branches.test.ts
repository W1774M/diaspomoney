/**
 * Branches restantes de BeneficiaryFacade.
 * Fichier distinct de beneficiary.facade.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const passThrough = () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) =>
    descriptor;
  return {
    passThrough,
    capture: vi.fn(),
    dispatch: vi.fn(),
    addBeneficiary: vi.fn(),
    removeBeneficiary: vi.fn(),
    getBeneficiaries: vi.fn(),
    mapBeneficiary: vi.fn(),
    repo: {
      findById: vi.fn(),
      findByPayer: vi.fn(),
      update: vi.fn(),
    },
  };
});

vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/validate.decorator', () => ({ Validate: h.passThrough }));
vi.mock('@/lib/decorators/audit.decorator', () => ({ Audit: h.passThrough }));
vi.mock('@/lib/decorators/performance.decorator', () => ({
  Performance: h.passThrough,
}));
vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
  childLogger: (..._args: unknown[]) => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: (...args: unknown[]) => h.capture(...args),
}));
vi.mock('@/repositories', () => ({
  getBeneficiaryRepository: () => h.repo,
}));
vi.mock('@/services/user/user.service', () => ({
  userService: {
    addBeneficiary: (...args: unknown[]) => h.addBeneficiary(...args),
    removeBeneficiary: (...args: unknown[]) => h.removeBeneficiary(...args),
    getBeneficiaries: (...args: unknown[]) => h.getBeneficiaries(...args),
  },
}));
vi.mock('@/lib/mappers', () => ({
  beneficiaryMapper: {
    map: (...args: unknown[]) => h.mapBeneficiary(...args),
  },
}));
vi.mock('@/facades/_shared/dispatchNotification', () => ({
  dispatchFacadeNotification: (...args: unknown[]) => h.dispatch(...args),
}));

import { BeneficiaryFacade, beneficiaryFacade } from '@/facades/beneficiary.facade';

const location = { address: '1 rue', city: 'Dakar', country: 'SN' };

describe('BeneficiaryFacade branches', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    h.dispatch.mockResolvedValue(true);
    h.addBeneficiary.mockResolvedValue({ id: 'raw' });
    h.mapBeneficiary.mockReturnValue({ id: 'ben-1', firstName: 'Awa', lastName: 'Diallo' });
    h.removeBeneficiary.mockResolvedValue(undefined);
    h.getBeneficiaries.mockResolvedValue([]);
    h.repo.findById.mockResolvedValue(null);
    h.repo.findByPayer.mockResolvedValue({ data: [] });
    h.repo.update.mockResolvedValue({ id: 'ben-1' });
  });

  it('réutilise le singleton', () => {
    expect(BeneficiaryFacade.getInstance()).toBe(beneficiaryFacade);
  });

  describe('createBeneficiary', () => {
    it('envoie ou saute notification et email selon les drapeaux', async () => {
      const created = await beneficiaryFacade.createBeneficiary('user-1', {
        firstName: 'Awa',
        lastName: 'Diallo',
        relationship: 'CHILD',
        location,
        phone: '+221',
        email: 'awa@example.com',
      });
      expect(created).toMatchObject({
        success: true,
        notificationSent: true,
        emailSent: true,
      });
      expect(h.addBeneficiary).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ email: 'awa@example.com', phone: '+221' }),
      );
      expect(h.dispatch).toHaveBeenCalledTimes(2);

      h.dispatch.mockClear();
      const silent = await beneficiaryFacade.createBeneficiary('user-1', {
        firstName: 'Awa',
        lastName: 'Diallo',
        relationship: 'CHILD',
        location,
        sendNotification: false,
        sendEmail: false,
        email: 'awa@example.com',
      });
      expect(silent.notificationSent).toBe(false);
      expect(silent.emailSent).toBe(false);
      expect(h.dispatch).not.toHaveBeenCalled();
      expect(h.addBeneficiary).toHaveBeenLastCalledWith(
        'user-1',
        expect.objectContaining({ email: 'awa@example.com', phone: '' }),
      );

      h.dispatch.mockResolvedValue(false);
      const failedDispatch = await beneficiaryFacade.createBeneficiary('user-1', {
        firstName: 'Awa',
        lastName: 'Diallo',
        relationship: 'SPOUSE',
        location,
        sendNotification: true,
        sendEmail: true,
        email: 'awa@example.com',
      });
      expect(failedDispatch.notificationSent).toBe(false);
      expect(failedDispatch.emailSent).toBe(false);

      const noEmail = await beneficiaryFacade.createBeneficiary('user-1', {
        firstName: 'Awa',
        lastName: 'Diallo',
        relationship: 'PARENT',
        location,
        sendEmail: true,
      });
      expect(noEmail.emailSent).toBe(false);
      expect(noEmail.notificationSent).toBe(false);
      expect(h.addBeneficiary).toHaveBeenLastCalledWith(
        'user-1',
        expect.objectContaining({ email: '', phone: '' }),
      );
    });

    it('retourne l’échec métier ou le message de repli', async () => {
      const invalid = await beneficiaryFacade.createBeneficiary('user-1', {
        firstName: ' ',
        lastName: 'Diallo',
        relationship: 'OTHER',
        location,
      });
      expect(invalid.success).toBe(false);
      expect(invalid.error).toContain('firstName');
      expect(h.addBeneficiary).not.toHaveBeenCalled();

      h.addBeneficiary.mockRejectedValueOnce(new Error('doublon'));
      const failed = await beneficiaryFacade.createBeneficiary('user-1', {
        firstName: 'Awa',
        lastName: 'Diallo',
        relationship: 'FRIEND',
        location,
      });
      expect(failed).toMatchObject({ success: false, error: 'doublon' });

      h.addBeneficiary.mockRejectedValueOnce({ code: 'X' });
      const fallback = await beneficiaryFacade.createBeneficiary('user-1', {
        firstName: 'Awa',
        lastName: 'Diallo',
        relationship: 'SIBLING',
        location,
      });
      expect(fallback.error).toBe('Erreur lors de la création du bénéficiaire');
      expect(h.capture).toHaveBeenCalled();
    });
  });

  describe('updateBeneficiary', () => {
    const owned = {
      id: 'ben-1',
      payerId: 'user-1',
      firstName: 'Awa',
      lastName: 'Diallo',
      email: 'awa@example.com',
      phone: '+221',
      location: { address: '1 rue', city: 'Dakar', country: 'SN', postalCode: '10000' },
    };

    it('refuse un bénéficiaire absent, étranger, ou un email déjà pris', async () => {
      const missing = await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {
        firstName: 'Awa',
      });
      expect(missing).toEqual({ success: false, error: 'Bénéficiaire non trouvé' });

      h.repo.findById.mockResolvedValueOnce({ ...owned, payerId: 'other' });
      const foreign = await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {
        firstName: 'Awa',
      });
      expect(foreign.error).toBe("Ce bénéficiaire n'appartient pas à cet utilisateur");

      h.repo.findById.mockResolvedValueOnce({ ...owned, payerId: '' });
      const unowned = await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {
        firstName: 'Awa',
      });
      expect(unowned.error).toBe("Ce bénéficiaire n'appartient pas à cet utilisateur");

      h.repo.findById.mockResolvedValueOnce({
        id: 'ben-1',
        payerId: 'user-1',
        firstName: '',
        lastName: '',
      });
      h.repo.update.mockResolvedValueOnce({ id: 'ben-1', firstName: 'Inconnu' });
      const unknown = await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {
        firstName: 'Inconnu',
      });
      expect(unknown.success).toBe(true);

      h.repo.findById.mockResolvedValueOnce(owned);
      const sameEmail = await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {
        email: 'awa@example.com',
      });
      expect(sameEmail.success).toBe(true);
      expect(h.repo.findByPayer).not.toHaveBeenCalled();

      h.repo.findById.mockResolvedValueOnce(owned);
      h.repo.findByPayer.mockResolvedValueOnce({
        data: [{ id: 'ben-2', email: 'other@example.com' }],
      });
      const duplicate = await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {
        email: 'other@example.com',
      });
      expect(duplicate.error).toBe('Un autre bénéficiaire avec cet email existe déjà');

      h.repo.findById.mockResolvedValueOnce(owned);
      h.repo.findByPayer.mockResolvedValueOnce({
        data: [{ id: 'ben-1', email: 'fresh@example.com' }],
      });
      const unique = await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {
        email: 'fresh@example.com',
      });
      expect(unique.success).toBe(true);
    });

    it('fusionne les champs et la localisation, ou signale un dépôt vide', async () => {
      h.repo.findById.mockResolvedValueOnce(owned);
      await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {
        firstName: 'Awa',
        lastName: 'Ba',
        email: '',
        phone: '+33',
        relationship: 'SPOUSE',
        location: { address: '2 rue', city: 'Paris', country: 'FR', postalCode: '75001' },
      });
      const full = h.repo.update.mock.calls.at(-1)?.[1] as {
        location?: Record<string, unknown>;
        email?: string;
      };
      expect(full.email).toBe('');
      expect(full.location).toEqual({
        address: '2 rue',
        city: 'Paris',
        country: 'FR',
        postalCode: '75001',
      });

      h.repo.findById.mockResolvedValueOnce(owned);
      await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {
        location: { city: 'Thiès' },
      });
      const merged = h.repo.update.mock.calls.at(-1)?.[1] as {
        location?: Record<string, unknown>;
      };
      expect(merged.location).toEqual({
        address: '1 rue',
        city: 'Thiès',
        country: 'SN',
        postalCode: '10000',
      });

      h.repo.findById.mockResolvedValueOnce({
        id: 'ben-1',
        payerId: 'user-1',
        firstName: 'Awa',
        lastName: 'Diallo',
      });
      await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {
        location: { city: 'Dakar' },
      });
      const bare = h.repo.update.mock.calls.at(-1)?.[1] as {
        location?: Record<string, unknown>;
      };
      expect(bare.location).toEqual({ address: '', city: 'Dakar', country: '' });
      expect(bare.location?.['postalCode']).toBeUndefined();

      h.repo.findById.mockResolvedValueOnce(owned);
      h.repo.update.mockResolvedValueOnce(null);
      const empty = await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {});
      expect(empty.error).toBe('Erreur lors de la mise à jour du bénéficiaire');

      h.repo.findById.mockResolvedValueOnce(owned);
      h.repo.update.mockRejectedValueOnce(new Error('write'));
      const failed = await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {
        lastName: 'Ba',
      });
      expect(failed.error).toBe('write');

      h.repo.findById.mockResolvedValueOnce(owned);
      h.repo.update.mockRejectedValueOnce({ code: 'X' });
      const fallback = await beneficiaryFacade.updateBeneficiary('user-1', 'ben-1', {
        phone: '+1',
      });
      expect(fallback.error).toBe('Erreur lors de la mise à jour du bénéficiaire');
      expect(h.capture).toHaveBeenCalled();
    });
  });

  describe('deleteBeneficiary et getBeneficiaries', () => {
    it('supprime, relaie l’échec, et propage la lecture', async () => {
      await expect(
        beneficiaryFacade.deleteBeneficiary('user-1', 'ben-1'),
      ).resolves.toEqual({ success: true });
      expect(h.removeBeneficiary).toHaveBeenCalledWith('user-1', 'ben-1');

      h.removeBeneficiary.mockRejectedValueOnce(new Error('suppression'));
      await expect(beneficiaryFacade.deleteBeneficiary('user-1', 'ben-1')).resolves.toMatchObject({
        success: false,
        error: 'suppression',
      });

      h.removeBeneficiary.mockRejectedValueOnce({});
      const fallback = await beneficiaryFacade.deleteBeneficiary('user-1', 'ben-1');
      expect(fallback.error).toBe('Erreur lors de la suppression du bénéficiaire');

      h.getBeneficiaries.mockResolvedValueOnce([{ id: 'ben-1' }]);
      await expect(beneficiaryFacade.getBeneficiaries('user-1')).resolves.toEqual([
        { id: 'ben-1' },
      ]);

      h.getBeneficiaries.mockRejectedValueOnce(new Error('lecture'));
      await expect(beneficiaryFacade.getBeneficiaries('user-1')).rejects.toThrow('lecture');
      expect(h.capture).toHaveBeenCalled();
    });
  });
});
