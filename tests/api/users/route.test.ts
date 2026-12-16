/**
 * Tests d'intégration pour /api/users
 * 
 * Implémente les tests pour :
 * - GET /api/users
 * - POST /api/users
 * - Validation des paramètres
 * - Gestion d'erreurs
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET, POST } from '@/app/api/users/route';
import { NextRequest } from 'next/server';

const { ApiErrors, ApiError } = vi.hoisted(() => {
  class ApiError extends Error {
    status: number;
    statusCode: number;
    constructor(status: number, message: string) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.statusCode = status;
    }
  }
  const make = (status: number, message: string) => new ApiError(status, message) as any;
  const ApiErrors = {
    UNAUTHORIZED: make(401, 'Non autorisé'),
    FORBIDDEN: make(403, 'Accès non autorisé'),
    NOT_FOUND: make(404, 'Ressource non trouvée'),
    VALIDATION_ERROR: (msg: string) => make(400, msg || 'Erreur de validation'),
  };
  return { ApiErrors, ApiError };
});

// Session NextAuth simulée (la vraie lib/api/auth est utilisée)
const { mockAuth, userRepository, sendActivation } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  userRepository: {
    update: vi.fn(),
    findById: vi.fn().mockResolvedValue(null),
  },
  sendActivation: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/repositories', () => ({
  getUserRepository: () => userRepository,
}));
vi.mock('@/lib/email/resend', () => ({
  sendAccountActivationEmail: sendActivation,
}));
vi.mock('@/lib/api/public-url', () => ({
  getPublicBaseUrl: () => 'https://app.test',
}));

const sessionWithRoles = (roles: string[]) => ({
  user: { id: 'session-user', email: 'session@example.com', roles },
});

// Mock de userFacade
vi.mock('@/facades', () => ({
  userFacade: {
    getUsers: vi.fn(),
    execute: vi.fn(),
  },
}));

// Mock de handleApiRoute
vi.mock('@/lib/api/error-handler', () => ({
  handleApiRoute: vi.fn(async (_request, handler) => {
    try {
      const result = await handler();
      return {
        json: async () => result,
        status: 200,
      };
    } catch (error: any) {
      // Gérer les erreurs ApiError
      if (error.status || error.statusCode) {
        return {
          json: async () => ({ error: error.message || 'Erreur', success: false }),
          status: error.status || error.statusCode,
        };
      }
      // Autres erreurs (Error standard)
      return {
        json: async () => ({ error: error.message || 'Erreur interne du serveur', success: false }),
        status: 500,
      };
    }
  }),
  validateBody: vi.fn((body) => body),
  validateQuery: vi.fn((params) => {
    const result: Record<string, any> = {};
    params.forEach((value: string, key: string) => {
      result[key] = value;
    });
    return result;
  }),
  ApiError,
  ApiErrors,
}));

describe('GET /api/users', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(sessionWithRoles(['ADMIN']));
  });

  it('refuse un visiteur non connecté (401) sans lire les utilisateurs', async () => {
    mockAuth.mockResolvedValue(null);
    const { userFacade } = await import('@/facades');

    const response = await GET(new NextRequest('http://localhost:3000/api/users'));

    expect(response.status).toBe(401);
    expect(userFacade.getUsers).not.toHaveBeenCalled();
  });

  it.each([['CUSTOMER'], ['PROVIDER']])('refuse le rôle %s (403) sans lire les utilisateurs', async role => {
    mockAuth.mockResolvedValue(sessionWithRoles([role]));
    const { userFacade } = await import('@/facades');

    const response = await GET(new NextRequest('http://localhost:3000/api/users'));

    expect(response.status).toBe(403);
    expect(userFacade.getUsers).not.toHaveBeenCalled();
  });

  it.each([['ADMIN'], ['SUPERADMIN'], ['CSM']])('autorise le rôle %s', async role => {
    mockAuth.mockResolvedValue(sessionWithRoles([role]));
    const { userFacade } = await import('@/facades');
    vi.mocked(userFacade.getUsers).mockResolvedValue({
      success: true,
      data: [],
      total: 0,
      pagination: { page: 1, limit: 20, total: 0 },
    });

    const response = await GET(new NextRequest('http://localhost:3000/api/users'));

    expect(response.status).toBe(200);
    expect(userFacade.getUsers).toHaveBeenCalledOnce();
  });

  it('devrait retourner une liste paginée d\'utilisateurs', async () => {
    const mockUsers = [
      {
        id: '1',
        email: 'user1@example.com',
        name: 'User 1',
        roles: ['CUSTOMER'],
        status: 'ACTIVE',
      },
      {
        id: '2',
        email: 'user2@example.com',
        name: 'User 2',
        roles: ['CUSTOMER'],
        status: 'ACTIVE',
      },
    ];

    const { userFacade } = await import('@/facades');
    vi.mocked(userFacade.getUsers).mockResolvedValue({
      success: true,
      data: mockUsers as any,
      total: 2,
      pagination: {
        page: 1,
        limit: 20,
        total: 2,
      },
    });

    const request = new NextRequest('http://localhost:3000/api/users?limit=20&page=1');
    const response = await GET(request);
    const data = await response.json();

    expect(data.success).toBe(true);
    expect(data.data).toHaveLength(2);
    expect(data.pagination.total).toBe(2);
  });

  it('devrait appliquer les filtres correctement', async () => {
    const { userFacade } = await import('@/facades');
    vi.mocked(userFacade.getUsers).mockResolvedValue({
      success: true,
      data: [],
      total: 0,
      pagination: { page: 1, limit: 20, total: 0 },
    });

    const request = new NextRequest(
      'http://localhost:3000/api/users?role=CUSTOMER&status=ACTIVE',
    );
    await GET(request);

    expect(userFacade.getUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'CUSTOMER',
      }),
      expect.any(Object),
    );
  });

  it('devrait gérer les erreurs correctement', async () => {
    const { userFacade } = await import('@/facades');
    vi.mocked(userFacade.getUsers).mockResolvedValue({
      success: false,
      error: 'Erreur lors de la récupération',
    });

    const request = new NextRequest('http://localhost:3000/api/users');
    const response = await GET(request);
    const data = await response.json();
    
    expect(response.status).toBe(500);
    expect(data.success).toBe(false);
  });

  it('prend le premier statut et la pagination par défaut', async () => {
    const { validateQuery } = await import('@/lib/api/error-handler');
    vi.mocked(validateQuery).mockReturnValueOnce({
      status: ['ACTIVE', 'PENDING'],
      search: 'awa',
      limit: undefined,
      page: undefined,
    } as never);
    const { userFacade } = await import('@/facades');
    vi.mocked(userFacade.getUsers).mockResolvedValue({
      success: true,
      data: [{ id: '1' }],
      total: 1,
    } as never);

    const response = await GET(new NextRequest('http://localhost:3000/api/users'));
    const data = await response.json();

    expect(userFacade.getUsers).toHaveBeenCalledWith(
      expect.objectContaining({ status: ['ACTIVE'], search: 'awa' }),
      { limit: 20, page: 1 },
    );
    expect(data.data).toHaveLength(1);
  });

  it('ignore un statut qui n’est pas une chaîne et un échec sans message', async () => {
    const { validateQuery } = await import('@/lib/api/error-handler');
    vi.mocked(validateQuery).mockReturnValueOnce({ status: 1, role: '' } as never);
    const { userFacade } = await import('@/facades');
    vi.mocked(userFacade.getUsers).mockResolvedValue({ success: false } as never);

    const response = await GET(new NextRequest('http://localhost:3000/api/users'));
    const data = await response.json();

    expect(userFacade.getUsers).toHaveBeenCalledWith({}, { limit: 20, page: 1 });
    expect(data.error).toMatch(/récupération des utilisateurs/);
  });
});

describe('POST /api/users', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { validateBody } = await import('@/lib/api/error-handler');
    vi.mocked(validateBody).mockImplementation((body: any) => body);
    mockAuth.mockResolvedValue(sessionWithRoles(['ADMIN']));
  });

  const postRequest = (body: Record<string, unknown>) =>
    new NextRequest('http://localhost:3000/api/users', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  const mockCreated = async (roles: string[]) => {
    const { userFacade } = await import('@/facades');
    vi.mocked(userFacade.execute).mockResolvedValue({
      success: true,
      user: { id: '123', email: 'x@example.com', name: 'X Y', roles, status: 'PENDING' } as any,
      message: 'Utilisateur créé avec succès',
      notificationSent: false,
    });
    return userFacade;
  };

  it('retourne 401 sans session et ne crée rien', async () => {
    mockAuth.mockResolvedValue(null);
    const { userFacade } = await import('@/facades');

    const response = await POST(
      postRequest({ email: 'pirate@example.com', firstName: 'A', lastName: 'B', roles: ['SUPERADMIN'] }),
    );

    expect(response.status).toBe(401);
    expect(userFacade.execute).not.toHaveBeenCalled();
  });

  it.each([['CUSTOMER'], ['PROVIDER'], ['CSM'], ['BENEFICIARY']])(
    'retourne 403 pour une session %s',
    async role => {
      mockAuth.mockResolvedValue(sessionWithRoles([role]));
      const { userFacade } = await import('@/facades');

      const response = await POST(
        postRequest({ email: 'x@example.com', firstName: 'A', lastName: 'B', roles: ['CUSTOMER'] }),
      );

      expect(response.status).toBe(403);
      expect(userFacade.execute).not.toHaveBeenCalled();
    },
  );

  it.each([['SUPERADMIN'], ['ADMIN']])(
    'retourne 403 si un ADMIN tente d\'attribuer le rôle %s',
    async role => {
      const { userFacade } = await import('@/facades');

      const response = await POST(
        postRequest({ email: 'x@example.com', firstName: 'A', lastName: 'B', roles: ['CUSTOMER', role] }),
      );

      expect(response.status).toBe(403);
      expect(userFacade.execute).not.toHaveBeenCalled();
    },
  );

  it('permet à un ADMIN de créer un prestataire', async () => {
    const userFacade = await mockCreated(['PROVIDER']);

    const response = await POST(
      postRequest({ email: 'Presta@Example.com', firstName: 'A', lastName: 'B', roles: ['PROVIDER'] }),
    );

    expect(response.status).toBe(200);
    expect(userFacade.execute).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'presta@example.com', roles: ['PROVIDER'], status: 'PENDING' }),
    );
  });

  it('permet à un SUPERADMIN de créer un ADMIN', async () => {
    mockAuth.mockResolvedValue(sessionWithRoles(['SUPERADMIN']));
    const userFacade = await mockCreated(['ADMIN']);

    const response = await POST(
      postRequest({ email: 'admin2@example.com', firstName: 'A', lastName: 'B', roles: ['ADMIN'] }),
    );

    expect(response.status).toBe(200);
    expect(userFacade.execute).toHaveBeenCalledWith(
      expect.objectContaining({ roles: ['ADMIN'] }),
    );
  });

  it('devrait créer un utilisateur avec succès', async () => {
    const mockUser = {
      id: '123',
      email: 'newuser@example.com',
      name: 'New User',
      roles: ['CUSTOMER'],
      status: 'ACTIVE',
    };

    const { userFacade } = await import('@/facades');
    vi.mocked(userFacade.execute).mockResolvedValue({
      success: true,
      user: mockUser as any,
      message: 'Utilisateur créé avec succès',
      notificationSent: true,
    });

    const request = new NextRequest('http://localhost:3000/api/users', {
      method: 'POST',
      body: JSON.stringify({
        email: 'newuser@example.com',
        name: 'New User',
        firstName: 'New',
        lastName: 'User',
        roles: ['CUSTOMER'],
      }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(data.success).toBe(true);
    expect(data.data.email).toBe('newuser@example.com');
  });

  it('devrait valider les données d\'entrée', async () => {
    const { validateBody } = await import('@/lib/api/error-handler');
    vi.mocked(validateBody).mockImplementation(() => {
      throw ApiErrors.VALIDATION_ERROR('Email invalide');
    });

    const request = new NextRequest('http://localhost:3000/api/users', {
      method: 'POST',
      body: JSON.stringify({
        email: 'invalid-email', // Email invalide
      }),
    });

    // La validation devrait retourner 400
    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.success).toBe(false);
  });
  const createdUser = (extra: Record<string, unknown> = {}) => ({
    id: '123',
    _id: '123',
    email: 'x@example.com',
    name: 'Awa Diop',
    firstName: 'Awa',
    lastName: 'Diop',
    phone: '+221',
    roles: ['PROVIDER'],
    status: 'PENDING',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: '2026-02-01',
    company: 'Co',
    address: 'Dakar',
    specialty: 'Cardio',
    preferences: { language: 'fr', timezone: 'UTC', notifications: true },
    ...extra,
  });

  it('crée une entreprise, enregistre le prestataire et envoie l’activation', async () => {
    const { userFacade } = await import('@/facades');
    vi.mocked(userFacade.execute).mockResolvedValue({
      success: true,
      user: createdUser(),
      notificationSent: true,
    } as never);
    userRepository.findById.mockResolvedValue({ id: '123' });
    userRepository.update.mockResolvedValue(undefined);

    const response = await POST(
      postRequest({
        email: 'Clinique@Example.com',
        providerInfo: {
          type: 'INSTITUTION',
          category: 'HEALTH',
          recommended: true,
          specialties: ['Cardio'],
          institution: {
            legalName: '  Clinique Soleil  ',
            registrationNumber: 'REG',
            taxId: 'TVA',
            rcs: 'RCS',
            siret: 'SIRET',
            siren: 'SIREN',
          },
          professionalAddress: { street: ' 12 ', city: 'Dakar', country: 'sn', postalCode: '10000' },
        },
        phone: '  +221770000000  ',
        company: '  Soleil  ',
        address: '  Plateau  ',
        specialty: '  Santé  ',
        clientNotes: 'note',
        preferences: { language: 'fr', timezone: 'UTC', notifications: true },
        recommended: true,
        kycData: { documents: [{ type: 'id', fileUrl: 'https://files/id' }] },
        status: 'ACTIVE',
      }),
    );
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(userFacade.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'clinique@example.com',
        name: 'Clinique Soleil',
        firstName: 'Clinique Soleil',
        lastName: '',
        phone: '+221770000000',
      }),
    );
    expect(userRepository.update).toHaveBeenCalled();
    expect(sendActivation).toHaveBeenCalledWith(
      'x@example.com',
      'Awa Diop',
      expect.stringContaining('https://app.test/activate-account?token='),
    );
    expect(data.data.company).toBe('Co');
    expect(data.data.createdAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('crée un prestataire individuel à partir du nom complet', async () => {
    const { userFacade } = await import('@/facades');
    vi.mocked(userFacade.execute).mockResolvedValue({
      success: true,
      user: createdUser({ name: '', firstName: '', lastName: '', createdAt: undefined, updatedAt: undefined, company: '', specialty: '' }),
      message: 'ok',
    } as never);
    userRepository.findById.mockResolvedValue(null);

    const response = await POST(
      postRequest({
        email: 'moussa@example.com',
        name: 'Moussa Diallo Fall',
        providerInfo: {
          type: 'INDIVIDUAL',
          category: 'BTP',
          individual: { firstName: 'Moussa', lastName: 'Diallo', rcs: 'R', tva: 'T', siret: 'S', siren: 'N' },
          professionalAddress: { street: '1', city: 'Dakar', country: 'SN', postalCode: '10000' },
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(userFacade.execute).toHaveBeenCalledWith(
      expect.objectContaining({ firstName: 'Moussa', lastName: 'Diallo Fall', roles: ['CUSTOMER'] }),
    );
    expect(userRepository.update).toHaveBeenCalled();
    expect(sendActivation).not.toHaveBeenCalled();
  });

  it('refuse un nom incomplet et signale un doublon', async () => {
    const response = await POST(postRequest({ email: 'a@example.com', name: 'Awa' }));
    expect(response.status).toBe(500);
    expect((await response.json()).error).toMatch(/prénom et le nom/);

    const { userFacade } = await import('@/facades');
    vi.mocked(userFacade.execute).mockResolvedValue({ success: false, error: 'Cet email existe déjà' } as never);
    const duplicate = await POST(postRequest({ email: 'a@example.com', firstName: 'Awa', lastName: 'Diop' }));
    expect(duplicate.status).toBe(409);

    vi.mocked(userFacade.execute).mockResolvedValue({ success: false, error: 'duplicate key' } as never);
    const duplicateKey = await POST(postRequest({ email: 'a@example.com', firstName: 'Awa', lastName: 'Diop' }));
    expect(duplicateKey.status).toBe(409);

    vi.mocked(userFacade.execute).mockResolvedValue({ success: false } as never);
    const generic = await POST(postRequest({ email: 'a@example.com', firstName: 'Awa', lastName: 'Diop' }));
    expect((await generic.json()).error).toMatch(/création de l'utilisateur/);
  });

  it('conserve l’utilisateur si le prestataire ou l’e-mail échoue', async () => {
    const { userFacade } = await import('@/facades');
    vi.mocked(userFacade.execute).mockResolvedValue({
      success: true,
      user: createdUser({ id: undefined, name: undefined, firstName: 'Awa', lastName: 'Diop' }),
    } as never);
    userRepository.update.mockRejectedValue(new Error('mongo'));
    userRepository.findById.mockResolvedValue({ _id: '123' });
    sendActivation.mockRejectedValue(new Error('smtp'));

    const response = await POST(
      postRequest({
        email: 'awa@example.com',
        firstName: 'Awa',
        lastName: 'Diop',
        phone: '   ',
        company: '   ',
        providerInfo: {
          type: 'INSTITUTION',
          category: 'EDUCATION',
          institution: { legalName: '', rcs: 'RCS' },
          professionalAddress: { street: '1', city: 'Dakar', country: 'SN', postalCode: '1' },
        },
      }),
    );

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.data.name).toBe('Awa Diop');
    expect(data.data.preferences.language).toBeTruthy();
  });
});


describe('CreateUserSchema (roles et status)', () => {
  const base = { email: 'x@example.com', firstName: 'A', lastName: 'B' };

  it('accepte les rôles et statuts connus', async () => {
    const { CreateUserSchema } = await import('@/lib/validations/user.schema');
    const result = CreateUserSchema.safeParse({ ...base, roles: ['PROVIDER', 'CSM'], status: 'PENDING' });
    expect(result.success).toBe(true);
  });

  it('rejette un rôle inconnu', async () => {
    const { CreateUserSchema } = await import('@/lib/validations/user.schema');
    expect(CreateUserSchema.safeParse({ ...base, roles: ['ROOT'] }).success).toBe(false);
    expect(CreateUserSchema.safeParse({ ...base, roles: ['admin'] }).success).toBe(false);
  });


  it('rejette un statut inconnu', async () => {
    const { CreateUserSchema } = await import('@/lib/validations/user.schema');
    expect(CreateUserSchema.safeParse({ ...base, status: 'VERIFIED' }).success).toBe(false);
  });
});
