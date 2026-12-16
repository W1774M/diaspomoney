/**
 * Branches du service BTP : recherches, coûts, devis et erreurs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BTP_CONSTANTS } from '@/lib/constants';

const doubles = vi.hoisted(() => {
  const child = {
    debug: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  };
  return {
    create: vi.fn(),
    sendNotification: vi.fn(),
    recordMetric: vi.fn(),
    captureException: vi.fn(),
    child,
  };
});

vi.mock('@/repositories', () => ({
  getQuoteRepository: () => ({ create: doubles.create }),
}));
vi.mock('@/services/notification/notification.service', () => ({
  notificationService: { sendNotification: doubles.sendNotification },
}));
vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: { recordMetric: doubles.recordMetric },
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: doubles.captureException,
  captureMessage: vi.fn(),
  setUser: vi.fn(),
}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), error: vi.fn(), warn: vi.fn() },
  childLogger: () => doubles.child,
}));

import { btpService } from '@/services/btp/btp.service';

const propertyDraft = {
  title: 'Villa',
  description: 'Belle villa',
  type: 'HOUSE' as const,
  status: 'FOR_SALE' as const,
  price: 1000,
  currency: 'XOF',
  area: 120,
  location: {
    address: '1 rue',
    city: 'Dakar',
    country: 'SN',
    postalCode: '10000',
    coordinates: { latitude: 14.7, longitude: -17.4 },
  },
  features: [],
  images: [],
  documents: [],
  owner: {
    id: 'owner_1',
    name: 'Awa',
    type: 'INDIVIDUAL' as const,
    contact: { phone: '+221', email: 'awa@example.com' },
  },
  isActive: true,
  isFeatured: false,
  views: 9,
  favorites: 4,
};

const projectDraft = {
  name: 'Chantier Almadies',
  description: 'Construction',
  type: 'NEW_CONSTRUCTION' as const,
  status: 'PLANNING' as const,
  budget: 1000,
  currency: 'XOF',
  startDate: new Date('2026-01-01T00:00:00.000Z'),
  expectedEndDate: new Date('2026-12-01T00:00:00.000Z'),
  clientId: 'client_1',
  location: { address: '1 rue', city: 'Dakar', country: 'SN' },
  milestones: [],
  materials: [],
  documents: [],
  progress: 40,
};

const quoteBase = {
  projectType: 'NEW_CONSTRUCTION',
  area: 10,
  features: ['piscine'],
  location: { city: 'Dakar', country: 'SN' },
  contact: { name: 'Awa', email: 'awa@example.com', phone: '+221' },
};

describe('BTPService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    doubles.create.mockReset();
    doubles.create.mockResolvedValue({ id: 'q1' });
    doubles.sendNotification.mockReset();
    doubles.sendNotification.mockResolvedValue(undefined);
    doubles.recordMetric.mockReset();
    doubles.child.debug.mockReset();
    doubles.child.info.mockReset();
    doubles.child.error.mockReset();
  });

  it('cherche des biens selon le type, la position et le prix, et propage une métrique en échec', async () => {
    const all = await btpService.searchProperties({});
    expect(all).toHaveLength(1);
    expect(all[0]?.title).toContain('Villa');
    expect(doubles.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'btp_properties_searched',
        labels: { search_type: 'all', has_location: 'false', has_price_range: 'false' },
      }),
    );

    await btpService.searchProperties({
      type: 'HOUSE',
      coordinates: { latitude: 14, longitude: -17, radius: 5 },
      minPrice: 1000,
    });
    expect(doubles.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: { search_type: 'HOUSE', has_location: 'true', has_price_range: 'true' },
      }),
    );

    await btpService.searchProperties({ maxPrice: 5000 });
    expect(doubles.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: { search_type: 'all', has_location: 'false', has_price_range: 'true' },
      }),
    );

    expect(await btpService.getProperty('prop_x')).toBeNull();

    doubles.recordMetric.mockImplementationOnce(() => {
      throw new Error('métrique');
    });
    await expect(btpService.searchProperties({ type: 'LAND' })).rejects.toThrow('métrique');
    expect(doubles.captureException).toHaveBeenCalled();
  });

  it('crée une propriété et propage l’échec de la métrique', async () => {
    const created = await btpService.createProperty(propertyDraft);
    expect(created.id).toMatch(/^prop_/);
    expect(created.views).toBe(0);
    expect(created.favorites).toBe(0);
    expect(created.type).toBe('HOUSE');
    expect(doubles.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'btp_properties_created',
        labels: { property_type: 'HOUSE', status: 'FOR_SALE' },
      }),
    );

    doubles.recordMetric.mockImplementationOnce(() => {
      throw new Error('métrique');
    });
    await expect(btpService.createProperty(propertyDraft)).rejects.toThrow('métrique');
    expect(doubles.captureException).toHaveBeenCalled();
  });

  it('cherche des entrepreneurs et des matériaux, y compris si le journal lève', async () => {
    const contractors = await btpService.searchContractors({ city: 'Dakar' });
    expect(contractors).toHaveLength(1);
    expect(contractors[0]?.name).toBe('BTP Excellence');

    const materials = await btpService.searchMaterials({ type: 'CONSTRUCTION' });
    expect(materials).toHaveLength(1);
    expect(materials[0]?.name).toBe('Ciment Portland');

    doubles.child.debug.mockImplementation((_ctx: unknown, message?: string) => {
      if (message === 'Contractors searched' || message === 'Materials searched') {
        throw new Error(String(message));
      }
    });
    await expect(btpService.searchContractors({})).rejects.toThrow('Contractors searched');
    await expect(btpService.searchMaterials({})).rejects.toThrow('Materials searched');
    expect(doubles.captureException).toHaveBeenCalled();
  });

  it('crée un chantier, et un échec de notification rejette la création', async () => {
    const created = await btpService.createConstructionProject(projectDraft);
    expect(created.progress).toBe(0);
    expect(created.id).toMatch(/^proj_/);
    expect(doubles.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: 'client_1', type: 'PROJECT_CREATED' }),
    );
    expect(doubles.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'btp_projects_created',
        labels: { project_type: 'NEW_CONSTRUCTION', status: 'PLANNING' },
      }),
    );

    doubles.sendNotification.mockRejectedValueOnce(new Error('push'));
    await expect(btpService.createConstructionProject(projectDraft)).rejects.toThrow('push');
    expect(doubles.captureException).toHaveBeenCalled();
  });

  it('met à jour l’avancement avec et sans jalon', async () => {
    await btpService.updateProjectProgress('p1', 40);
    expect(doubles.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'btp_project_progress_updated',
        value: 40,
        labels: { project_id: 'p1', milestone_completed: 'false' },
      }),
    );

    await btpService.updateProjectProgress('p1', 80, 'ms1');
    expect(doubles.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({
        value: 80,
        labels: { project_id: 'p1', milestone_completed: 'true' },
      }),
    );

    doubles.recordMetric.mockImplementationOnce(() => {
      throw new Error('métrique');
    });
    await expect(btpService.updateProjectProgress('p1', 10)).rejects.toThrow('métrique');
  });

  it('calcule un coût avec une fonctionnalité connue et une inconnue', async () => {
    const area = 10;
    const base = area * BTP_CONSTANTS.BASE_COST_PER_SQM;
    const knownMultiplier =
      BTP_CONSTANTS.FEATURE_MULTIPLIERS.piscine * BTP_CONSTANTS.FEATURE_MULTIPLIERS.jardin;

    const known = await btpService.calculateProjectCost('NEW_CONSTRUCTION', area, ['piscine', 'jardin']);
    expect(known.currency).toBe(BTP_CONSTANTS.CURRENCY);
    expect(known.estimatedCost).toBe(base * knownMultiplier);
    expect(known.breakdown['Construction de base']).toBe(base);
    expect(known.breakdown['Fonctionnalités']).toBe(base * knownMultiplier - base);

    const unknown = await btpService.calculateProjectCost('REPAIR', area, ['ascenseur']);
    expect(unknown.estimatedCost).toBe(base);
    expect(unknown.breakdown['Fonctionnalités']).toBe(0);

    const empty = await btpService.calculateProjectCost('REPAIR', area, []);
    expect(empty.estimatedCost).toBe(base);
  });

  it('enregistre un devis complet, sans e-mail, malgré une notification en échec, et propage l’échec du dépôt', async () => {
    const estimated = 10 * BTP_CONSTANTS.BASE_COST_PER_SQM * BTP_CONSTANTS.FEATURE_MULTIPLIERS.piscine;
    const created = await btpService.createBTPQuote({
      ...quoteBase,
      budget: 500000,
      timeline: '6 mois',
      description: 'Villa avec piscine',
      urgency: 'HIGH',
      providerId: 'prov_1',
    });
    expect(created).toEqual({ id: 'q1' });
    expect(doubles.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'BTP',
        projectType: 'NEW_CONSTRUCTION',
        area: 10,
        features: ['piscine'],
        budget: 500000,
        timeline: '6 mois',
        description: 'Villa avec piscine',
        providerId: 'prov_1',
        urgency: 'HIGH',
        costEstimate: estimated,
        status: 'PENDING',
        contact: quoteBase.contact,
      }),
    );
    expect(doubles.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: 'awa@example.com', type: 'QUOTE_REQUEST' }),
    );
    expect(doubles.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'btp_quote_requests',
        labels: { project_type: 'NEW_CONSTRUCTION', urgency: 'HIGH', has_budget: 'true' },
      }),
    );

    doubles.sendNotification.mockClear();
    await btpService.createBTPQuote({
      projectType: 'REPAIR',
      area: 1,
      features: [],
      location: { city: 'Dakar', country: 'SN' },
      contact: { name: 'Sans', email: '' },
    });
    expect(doubles.sendNotification).not.toHaveBeenCalled();
    expect(doubles.recordMetric).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: { project_type: 'REPAIR', urgency: 'MEDIUM', has_budget: 'false' },
      }),
    );

    doubles.sendNotification.mockRejectedValueOnce(new Error('smtp'));
    await expect(btpService.createBTPQuote(quoteBase)).resolves.toEqual({ id: 'q1' });
    expect(doubles.captureException).toHaveBeenCalled();

    doubles.create.mockRejectedValueOnce(new Error('doublon'));
    await expect(btpService.createBTPQuote(quoteBase)).rejects.toThrow('doublon');
    expect(doubles.captureException).toHaveBeenCalled();
  });
});
