/**
 * Branches du service catalogue : services, options, association.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const doubles = vi.hoisted(() => ({
  auth: vi.fn(),
  auditCreate: vi.fn(async () => undefined),
  service: {
    findByCustomId: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findByCategory: vi.fn(),
    findActive: vi.fn(),
    findAll: vi.fn(),
  },
  option: {
    create: vi.fn(),
    findByCustomId: vi.fn(),
    findById: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findByCategory: vi.fn(),
    findActive: vi.fn(),
    findAll: vi.fn(),
    associateToService: vi.fn(),
    dissociateFromService: vi.fn(),
  },
}));

vi.mock('@/repositories', () => ({
  getServiceRepository: () => doubles.service,
  getServiceOptionRepository: () => doubles.option,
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

import { serviceService } from '@/services/service/service.service';

const adminSession = {
  user: { id: '507f1f77bcf86cd799439011', roles: ['ADMIN'] },
};

const newService = {
  id: 'consultation',
  category: 'HEALTH' as const,
  label: 'Consultation',
  description: 'Visite médicale',
  price: 50,
  isActive: true,
  important: false,
};

const newOption = {
  label: 'Garde nuit',
  description: 'Présence de nuit',
  price: 15,
  optional: true,
  isActive: true,
};

describe('ServiceService', () => {
  beforeEach(() => {
    for (const fn of Object.values(doubles.service)) fn.mockReset();
    for (const fn of Object.values(doubles.option)) fn.mockReset();
    doubles.auth.mockReset();
    doubles.auth.mockResolvedValue(adminSession);
    doubles.service.findByCustomId.mockResolvedValue(null);
    doubles.service.findById.mockResolvedValue(null);
    doubles.service.create.mockResolvedValue({ id: 'consultation' });
    doubles.service.update.mockResolvedValue({ id: 'consultation' });
    doubles.service.delete.mockResolvedValue(true);
    doubles.service.findAll.mockResolvedValue([]);
    doubles.service.findActive.mockResolvedValue([]);
    doubles.service.findByCategory.mockResolvedValue([]);
    doubles.option.create.mockResolvedValue({ id: 'garde-nuit' });
    doubles.option.update.mockResolvedValue({ id: 'garde-nuit' });
    doubles.option.delete.mockResolvedValue(true);
    doubles.option.findByCustomId.mockResolvedValue(null);
    doubles.option.findById.mockResolvedValue(null);
    doubles.option.findAll.mockResolvedValue([]);
    doubles.option.findActive.mockResolvedValue([]);
    doubles.option.findByCategory.mockResolvedValue([]);
    doubles.option.associateToService.mockResolvedValue(undefined);
    doubles.option.dissociateFromService.mockResolvedValue(undefined);
  });

  it('crée un service, refuse un doublon et propage l’erreur du dépôt', async () => {
    doubles.service.findByCustomId.mockResolvedValueOnce({ id: 'consultation' });
    await expect(serviceService.createService(newService)).rejects.toThrow(
      'Service with id consultation already exists',
    );

    doubles.service.findByCustomId.mockResolvedValueOnce(null);
    const created = await serviceService.createService({ ...newService, isActive: false });
    expect(created.id).toBe('consultation');
    expect(doubles.service.create).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'consultation',
        label: 'Consultation',
        category: 'HEALTH',
        price: 50,
        isActive: false,
        description: 'Visite médicale',
      }),
    );

    doubles.service.findByCustomId.mockResolvedValueOnce(null);
    doubles.service.create.mockRejectedValueOnce(new Error('db'));
    await expect(serviceService.createService(newService)).rejects.toThrow('db');
  });

  it('met à jour un service trouvé par id métier ou par _id, et couvre les replis', async () => {
    doubles.service.findByCustomId.mockResolvedValueOnce({
      id: 'consultation',
      label: 'Ancien',
      category: 'HEALTH',
      price: 10,
      isActive: true,
    });
    await serviceService.updateService('consultation', {
      label: 'Nouveau',
      category: 'BTP',
      price: 0,
      isActive: false,
      description: 'Détail',
    });
    expect(doubles.service.findById).not.toHaveBeenCalled();
    expect(doubles.service.update).toHaveBeenLastCalledWith(
      'consultation',
      expect.objectContaining({
        label: 'Nouveau',
        category: 'BTP',
        price: 0,
        isActive: false,
      }),
    );

    doubles.service.findByCustomId.mockResolvedValueOnce(null);
    doubles.service.findById.mockResolvedValueOnce({ name: 'Par nom' });
    await serviceService.updateService('mongo-id', { important: true });
    expect(doubles.service.update).toHaveBeenLastCalledWith(
      'mongo-id',
      expect.objectContaining({
        label: 'Par nom',
        category: 'HEALTH',
        price: 0,
        isActive: true,
        important: true,
      }),
    );

    doubles.service.findByCustomId.mockResolvedValueOnce({
      id: '',
      label: 'Libellé existant',
      category: 'EDUCATION',
      price: 8,
      isActive: false,
    });
    await serviceService.updateService('secours', { description: 'Note' });
    expect(doubles.service.update).toHaveBeenLastCalledWith(
      'secours',
      expect.objectContaining({
        label: 'Libellé existant',
        category: 'EDUCATION',
        price: 8,
        isActive: false,
        description: 'Note',
      }),
    );

    doubles.service.findByCustomId.mockResolvedValueOnce({ category: 'HEALTH' });
    await serviceService.updateService('secours-id', { important: false });
    expect(doubles.service.update).toHaveBeenLastCalledWith(
      'secours-id',
      expect.objectContaining({
        label: 'secours-id',
        category: 'HEALTH',
        price: 0,
        isActive: true,
      }),
    );

    doubles.service.findByCustomId.mockResolvedValueOnce(null);
    doubles.service.findById.mockResolvedValueOnce(null);
    await expect(serviceService.updateService('absent', { label: 'X' })).rejects.toThrow(
      'Service absent not found',
    );

    doubles.service.findByCustomId.mockResolvedValueOnce({
      id: 'consultation',
      label: 'A',
      category: 'HEALTH',
      price: 1,
      isActive: true,
    });
    doubles.service.update.mockRejectedValueOnce(new Error('db'));
    await expect(serviceService.updateService('consultation', { price: 3 })).rejects.toThrow('db');
  });

  it('supprime un service et propage une erreur', async () => {
    doubles.service.delete.mockResolvedValueOnce(true);
    await expect(serviceService.deleteService('consultation')).resolves.toBe(true);
    doubles.service.delete.mockResolvedValueOnce(false);
    await expect(serviceService.deleteService('consultation')).resolves.toBe(false);
    doubles.service.delete.mockRejectedValueOnce(new Error('db'));
    await expect(serviceService.deleteService('consultation')).rejects.toThrow('db');
  });

  it('lit un service par id métier puis par _id', async () => {
    doubles.service.findByCustomId.mockResolvedValueOnce({ id: 'custom' });
    await expect(serviceService.getService('custom')).resolves.toEqual({ id: 'custom' });
    expect(doubles.service.findById).not.toHaveBeenCalled();

    doubles.service.findByCustomId.mockResolvedValueOnce(null);
    doubles.service.findById.mockResolvedValueOnce({ id: 'mongo' });
    await expect(serviceService.getService('mongo')).resolves.toEqual({ id: 'mongo' });

    doubles.service.findByCustomId.mockResolvedValueOnce(null);
    doubles.service.findById.mockResolvedValueOnce(null);
    await expect(serviceService.getService('none')).resolves.toBeNull();

    doubles.service.findByCustomId.mockRejectedValueOnce(new Error('db'));
    await expect(serviceService.getService('x')).rejects.toThrow('db');
  });

  it('liste les services par catégorie, activité, sans filtre, et propage une erreur', async () => {
    doubles.service.findByCategory.mockResolvedValueOnce([{ id: 'edu' }]);
    await expect(serviceService.getAllServices({ category: 'EDUCATION' })).resolves.toEqual([{ id: 'edu' }]);
    expect(doubles.service.findByCategory).toHaveBeenCalledWith('EDUCATION');

    doubles.service.findByCategory.mockResolvedValueOnce([{ id: 'health' }]);
    await serviceService.getAllServices({ category: 'HEALTH', isActive: false });
    expect(doubles.service.findByCategory).toHaveBeenLastCalledWith('HEALTH');
    expect(doubles.service.findActive).not.toHaveBeenCalled();

    doubles.service.findActive.mockResolvedValueOnce([{ id: 'on' }]);
    await expect(serviceService.getAllServices({ isActive: true })).resolves.toEqual([{ id: 'on' }]);
    expect(doubles.service.findActive).toHaveBeenCalled();

    doubles.service.findAll.mockResolvedValueOnce([{ id: 'off' }]);
    await expect(serviceService.getAllServices({ isActive: false })).resolves.toEqual([{ id: 'off' }]);
    expect(doubles.service.findAll).toHaveBeenCalledWith({ isActive: false });

    doubles.service.findAll.mockResolvedValueOnce([{ id: 'all' }]);
    await expect(serviceService.getAllServices()).resolves.toEqual([{ id: 'all' }]);
    expect(doubles.service.findAll).toHaveBeenLastCalledWith();

    doubles.service.findAll.mockRejectedValueOnce(new Error('db'));
    await expect(serviceService.getAllServices()).rejects.toThrow('db');
  });

  it('crée, lit, met à jour et supprime une option', async () => {
    const created = await serviceService.createServiceOption(newOption);
    expect(created.id).toBe('garde-nuit');
    const withoutCategory = doubles.option.create.mock.calls[0]?.[0] as Record<string, unknown> | undefined;
    expect(withoutCategory?.['id']).toBe('garde-nuit');
    expect(withoutCategory?.['category']).toBeUndefined();

    await serviceService.createServiceOption({
      ...newOption,
      category: 'HEALTH',
      label: 'Visite à domicile',
    });
    expect(doubles.option.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'visite--domicile', category: 'HEALTH' }),
    );

    await expect(
      serviceService.createServiceOption({ ...newOption, category: 'LEGAL', label: 'Avocat' }),
    ).rejects.toThrow(/Invalid catalog category/);

    doubles.option.create.mockRejectedValueOnce(new Error('db'));
    await expect(serviceService.createServiceOption(newOption)).rejects.toThrow('db');

    doubles.option.findByCustomId.mockResolvedValueOnce({ id: 'custom' });
    await expect(serviceService.getServiceOptionById('custom')).resolves.toEqual({ id: 'custom' });
    expect(doubles.option.findById).not.toHaveBeenCalled();

    doubles.option.findByCustomId.mockResolvedValueOnce(null);
    doubles.option.findById.mockResolvedValueOnce({ id: 'mongo' });
    await expect(serviceService.getServiceOptionById('mongo')).resolves.toEqual({ id: 'mongo' });

    doubles.option.findByCustomId.mockResolvedValueOnce(null);
    doubles.option.findById.mockResolvedValueOnce(null);
    await expect(serviceService.getServiceOptionById('none')).resolves.toBeNull();

    doubles.option.findByCustomId.mockRejectedValueOnce(new Error('db'));
    await expect(serviceService.getServiceOptionById('x')).rejects.toThrow('db');

    await expect(serviceService.updateServiceOption('garde-nuit', { price: 0 })).resolves.toEqual({
      id: 'garde-nuit',
    });
    expect(doubles.option.update).toHaveBeenCalledWith('garde-nuit', { price: 0 });

    doubles.option.update.mockRejectedValueOnce(new Error('db'));
    await expect(serviceService.updateServiceOption('garde-nuit', { label: 'Autre' })).rejects.toThrow('db');

    doubles.option.delete.mockResolvedValueOnce(false);
    await expect(serviceService.deleteServiceOption('garde-nuit')).resolves.toBe(false);
    doubles.option.delete.mockResolvedValueOnce(true);
    await expect(serviceService.deleteServiceOption('garde-nuit')).resolves.toBe(true);
    doubles.option.delete.mockRejectedValueOnce(new Error('db'));
    await expect(serviceService.deleteServiceOption('garde-nuit')).rejects.toThrow('db');
  });

  it('liste les options selon les mêmes filtres que les services', async () => {
    doubles.option.findByCategory.mockResolvedValueOnce([{ id: 'btp' }]);
    await expect(serviceService.getAllOptions({ category: 'BTP' })).resolves.toEqual([{ id: 'btp' }]);
    expect(doubles.option.findByCategory).toHaveBeenCalledWith('BTP');

    doubles.option.findByCategory.mockResolvedValueOnce([{ id: 'health' }]);
    await serviceService.getAllOptions({ category: 'HEALTH', isActive: true });
    expect(doubles.option.findActive).not.toHaveBeenCalled();

    doubles.option.findActive.mockResolvedValueOnce([{ id: 'on' }]);
    await expect(serviceService.getAllOptions({ isActive: true })).resolves.toEqual([{ id: 'on' }]);

    doubles.option.findAll.mockResolvedValueOnce([{ id: 'off' }]);
    await expect(serviceService.getAllOptions({ isActive: false })).resolves.toEqual([{ id: 'off' }]);
    expect(doubles.option.findAll).toHaveBeenCalledWith({ isActive: false });

    doubles.option.findAll.mockResolvedValueOnce([{ id: 'all' }]);
    await expect(serviceService.getAllOptions()).resolves.toEqual([{ id: 'all' }]);
    expect(doubles.option.findAll).toHaveBeenLastCalledWith();

    doubles.option.findAll.mockRejectedValueOnce(new Error('db'));
    await expect(serviceService.getAllOptions()).rejects.toThrow('db');
  });

  it('associe et dissocie une option, et propage les erreurs', async () => {
    await serviceService.associateOptionToService('svc', 'opt');
    expect(doubles.option.associateToService).toHaveBeenCalledWith('opt', 'svc');

    doubles.option.associateToService.mockRejectedValueOnce(new Error('lien'));
    await expect(serviceService.associateOptionToService('svc', 'opt')).rejects.toThrow('lien');

    await serviceService.dissociateOptionFromService('svc', 'opt');
    expect(doubles.option.dissociateFromService).toHaveBeenCalledWith('opt', 'svc');

    doubles.option.dissociateFromService.mockRejectedValueOnce(new Error('lien'));
    await expect(serviceService.dissociateOptionFromService('svc', 'opt')).rejects.toThrow('lien');
  });
});
