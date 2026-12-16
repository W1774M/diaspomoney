/**
 * Branches du service spécialités : filtres, doublons, mises à jour partielles.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const doubles = vi.hoisted(() => ({
  findAll: vi.fn(),
  findById: vi.fn(),
  findByName: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  auditCreate: vi.fn(async () => undefined),
  auth: vi.fn(),
}));

vi.mock('@/repositories', () => ({
  getSpecialityRepository: () => ({
    findAll: doubles.findAll,
    findById: doubles.findById,
    findByName: doubles.findByName,
    create: doubles.create,
    update: doubles.update,
    delete: doubles.delete,
  }),
  getAuditLogRepository: () => ({ create: doubles.auditCreate }),
}));
vi.mock('@/auth', () => ({
  auth: doubles.auth,
}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), error: vi.fn(), warn: vi.fn() },
  childLogger: () => ({ debug: vi.fn(), info: vi.fn(), error: vi.fn(), warn: vi.fn() }),
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  setUser: vi.fn(),
}));

import { specialityService } from '@/services/speciality/speciality.service';

const adminSession = {
  user: { id: '507f1f77bcf86cd799439011', roles: ['ADMIN'] },
};

const stored = {
  id: 's1',
  name: 'Carreleur',
  group: 'BTP',
  isActive: true,
  description: 'Sols',
};

describe('SpecialityService', () => {
  beforeEach(() => {
    doubles.findAll.mockReset();
    doubles.findById.mockReset();
    doubles.findByName.mockReset();
    doubles.create.mockReset();
    doubles.update.mockReset();
    doubles.delete.mockReset();
    doubles.auth.mockReset();
    doubles.auth.mockResolvedValue(adminSession);
    doubles.findAll.mockResolvedValue([]);
    doubles.findById.mockResolvedValue(null);
    doubles.findByName.mockResolvedValue(null);
    doubles.create.mockResolvedValue({ id: 'sp1', name: 'Carreleur', group: 'BTP', isActive: true });
    doubles.update.mockResolvedValue(stored);
    doubles.delete.mockResolvedValue(true);
  });

  it('liste sans filtre, par groupe, par activité et propage une erreur', async () => {
    doubles.findAll.mockResolvedValueOnce([{ id: 'all' }]);
    await expect(specialityService.getAllSpecialities()).resolves.toEqual([{ id: 'all' }]);
    expect(doubles.findAll).toHaveBeenCalledWith(undefined);

    doubles.findAll.mockResolvedValueOnce([{ id: 'g' }]);
    await specialityService.getAllSpecialities({ group: 'HEALTH' });
    expect(doubles.findAll).toHaveBeenLastCalledWith({ group: 'HEALTH' });

    doubles.findAll.mockResolvedValueOnce([{ id: 'off' }]);
    await specialityService.getAllSpecialities({ isActive: false });
    expect(doubles.findAll).toHaveBeenLastCalledWith({ isActive: false });

    doubles.findAll.mockResolvedValueOnce([{ id: 'both' }]);
    await specialityService.getAllSpecialities({ group: 'BTP', isActive: true });
    expect(doubles.findAll).toHaveBeenLastCalledWith({ group: 'BTP', isActive: true });

    doubles.findAll.mockRejectedValueOnce(new Error('db'));
    await expect(specialityService.getAllSpecialities()).rejects.toThrow('db');
  });

  it('lit une spécialité trouvée, absente, en erreur, et refuse un id vide', async () => {
    doubles.findById.mockResolvedValueOnce(stored);
    await expect(specialityService.getSpecialityById('s1')).resolves.toEqual(stored);

    doubles.findById.mockResolvedValueOnce(null);
    await expect(specialityService.getSpecialityById('s2')).resolves.toBeNull();

    doubles.findById.mockRejectedValueOnce(new Error('db'));
    await expect(specialityService.getSpecialityById('s3')).rejects.toThrow('db');

    doubles.findById.mockClear();
    await expect(specialityService.getSpecialityById('')).rejects.toThrow(/Speciality ID is required/);
    expect(doubles.findById).not.toHaveBeenCalled();
  });

  it('crée une spécialité, refuse un doublon de nom et propage l’erreur du dépôt', async () => {
    const created = await specialityService.createSpeciality({
      name: '  Carreleur  ',
      description: 'Sols',
      group: 'btp',
      isActive: false,
    });
    expect(created.name).toBe('Carreleur');
    expect(doubles.findByName).toHaveBeenCalledWith('Carreleur');
    expect(doubles.create).toHaveBeenCalledWith({
      name: 'Carreleur',
      description: 'Sols',
      group: 'BTP',
      isActive: false,
    });

    doubles.create.mockClear();
    await specialityService.createSpeciality({
      name: 'Peintre',
      description: 'Murs',
      group: 'HEALTH',
    });
    expect(doubles.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Peintre', group: 'HEALTH', isActive: true }),
    );

    doubles.findByName.mockResolvedValueOnce({ id: 'exists', name: 'Carreleur' });
    await expect(
      specialityService.createSpeciality({
        name: 'Carreleur',
        description: 'Sols',
        group: 'BTP',
      }),
    ).rejects.toThrow('Une spécialité avec ce nom existe déjà');

    doubles.findByName.mockResolvedValueOnce(null);
    doubles.create.mockRejectedValueOnce(new Error('db'));
    await expect(
      specialityService.createSpeciality({
        name: 'Plombier',
        description: 'Eau',
        group: 'EDUCATION',
      }),
    ).rejects.toThrow('db');
  });

  it('met à jour : absente, renommage en doublon, partiel, résultat nul, succès', async () => {
    doubles.findById.mockResolvedValueOnce(null);
    await expect(
      specialityService.updateSpeciality('missing', { description: 'x' }),
    ).rejects.toThrow('Spécialité non trouvée');

    doubles.findById.mockResolvedValueOnce(stored);
    doubles.findByName.mockResolvedValueOnce({ id: 'other', name: 'Autre' });
    doubles.update.mockClear();
    await expect(
      specialityService.updateSpeciality('s1', { name: 'Autre' }),
    ).rejects.toThrow('Une spécialité avec ce nom existe déjà');
    expect(doubles.update).not.toHaveBeenCalled();

    doubles.findById.mockResolvedValueOnce(stored);
    doubles.findByName.mockClear();
    doubles.update.mockResolvedValueOnce({ ...stored, description: 'Seule' });
    await specialityService.updateSpeciality('s1', { description: 'Seule' });
    expect(doubles.findByName).not.toHaveBeenCalled();
    expect(doubles.update).toHaveBeenCalledWith('s1', { description: 'Seule' });

    doubles.findById.mockResolvedValueOnce(stored);
    doubles.update.mockResolvedValueOnce(null);
    await expect(
      specialityService.updateSpeciality('s1', { description: 'x' }),
    ).rejects.toThrow('Erreur lors de la mise à jour');

    doubles.findById.mockResolvedValueOnce(stored);
    doubles.findByName.mockResolvedValueOnce(null);
    doubles.update.mockResolvedValueOnce({ ...stored, name: 'Platrier', group: 'HEALTH', isActive: false });
    const renamed = await specialityService.updateSpeciality('s1', {
      name: 'Platrier',
      group: 'health',
      isActive: false,
    });
    expect(doubles.findByName).toHaveBeenCalledWith('Platrier');
    expect(doubles.update).toHaveBeenCalledWith('s1', {
      name: 'Platrier',
      group: 'health',
      isActive: false,
    });
    expect(renamed.name).toBe('Platrier');

    doubles.findById.mockResolvedValueOnce(stored);
    doubles.findByName.mockClear();
    await specialityService.updateSpeciality('s1', { name: 'Carreleur', description: 'Maj' });
    expect(doubles.findByName).not.toHaveBeenCalled();
  });

  it('supprime une spécialité absente, avec succès faux ou vrai, et propage une erreur', async () => {
    doubles.findById.mockResolvedValueOnce(null);
    await expect(specialityService.deleteSpeciality('missing')).rejects.toThrow('Spécialité non trouvée');

    doubles.findById.mockResolvedValueOnce(stored);
    doubles.delete.mockResolvedValueOnce(false);
    await expect(specialityService.deleteSpeciality('s1')).resolves.toBe(false);

    doubles.findById.mockResolvedValueOnce(stored);
    doubles.delete.mockResolvedValueOnce(true);
    await expect(specialityService.deleteSpeciality('s1')).resolves.toBe(true);

    doubles.findById.mockResolvedValueOnce(stored);
    doubles.delete.mockRejectedValueOnce(new Error('db'));
    await expect(specialityService.deleteSpeciality('s1')).rejects.toThrow('db');
  });
});
