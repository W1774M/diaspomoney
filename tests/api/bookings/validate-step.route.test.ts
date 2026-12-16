/**
 * POST /api/bookings/[id]/validate-step
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLES } from '@/lib/constants';

const ID = '507f1f77bcf86cd799439011';

const { mockAuth, validateStep } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  validateStep: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/services/booking/booking.service', () => ({
  bookingService: { validateStep },
}));

import { POST } from '@/app/api/bookings/[id]/validate-step/route';

function post(body: unknown, id = ID) {
  return POST(
    new NextRequest(`http://localhost/api/bookings/${id}/validate-step`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: { id } },
  );
}

describe('POST /api/bookings/[id]/validate-step', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({
      user: { id: 'admin-1', roles: [ROLES.ADMIN] },
    });
    validateStep.mockResolvedValue({ id: ID, currentStep: 2 });
  });

  it('répond 401 sans session', async () => {
    mockAuth.mockResolvedValue(null);
    expect((await post({ step: 1 })).status).toBe(401);
  });

  it('répond 403 si non admin', async () => {
    mockAuth.mockResolvedValue({
      user: { id: 'u1', roles: [ROLES.CUSTOMER] },
    });
    expect((await post({ step: 1 })).status).toBe(403);
  });

  it('répond 400 si body invalide', async () => {
    expect((await post({ step: 99 })).status).toBe(400);
  });

  it('répond 400 sans en faire une panne quand l’étape est déjà complétée', async () => {
    const { ExpectedDomainError } = await import('@/lib/errors/expected-domain-error');
    validateStep.mockRejectedValue(
      new ExpectedDomainError("L'étape 3 est déjà complétée. Vous pouvez valider l'étape suivante (4)."),
    );

    const res = await post({ step: 3 });
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.code).toBe('STEP_VALIDATION_ERROR');
    expect(body.error).toContain('déjà complétée');
    expect(body.error).toContain('4');
  });

  it('valide l’étape pour un admin', async () => {
    const res = await post({ step: 2 });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(validateStep).toHaveBeenCalledWith(ID, 2, 'admin-1');
  });

  it('accepte un super admin, refuse un id invalide et des paramètres illisibles', async () => {
    mockAuth.mockResolvedValueOnce({ user: { id: 'root', roles: [ROLES.SUPERADMIN] } });
    expect((await post({ step: 1 })).status).toBe(200);

    mockAuth.mockResolvedValueOnce({ user: { id: 'admin-1' } });
    expect((await post({ step: 1 })).status).toBe(403);

    expect((await post({ step: 1 }, 'pas-un-id')).status).toBe(400);

    const broken = await POST(
      new NextRequest(`http://localhost/api/bookings/${ID}/validate-step`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step: 1 }),
      }),
      { params: Promise.reject(new Error('params')) },
    );
    expect(broken.status).toBe(400);
  });

  it('traduit les erreurs métier, Stripe et inconnues', async () => {
    const { ExpectedDomainError } = await import('@/lib/errors/expected-domain-error');
    validateStep.mockRejectedValueOnce(new ExpectedDomainError('Réservation non trouvée'));
    expect((await post({ step: 1 })).status).toBe(404);

    for (const message of [
      'Réservation non trouvée',
      'ne peut pas être validée',
      'étape déjà passée',
      'ne peut valider que l’étape suivante',
      'Impossible de valider cette étape',
    ]) {
      validateStep.mockRejectedValueOnce(new Error(message));
      const status = message === 'Réservation non trouvée' ? 404 : 400;
      expect((await post({ step: 1 })).status).toBe(status);
    }

    vi.stubEnv('NODE_ENV', 'development');
    validateStep.mockRejectedValueOnce(new Error('Stripe refusé'));
    const stripe = await post({ step: 4 });
    expect(stripe.status).toBe(500);
    expect((await stripe.json()).details).toBe('Stripe refusé');

    vi.stubEnv('NODE_ENV', 'production');
    validateStep.mockRejectedValueOnce(new Error('STRIPE_SECRET_KEY manquante'));
    const hidden = await post({ step: 4 });
    expect(hidden.status).toBe(500);
    expect((await hidden.json()).details).toBeUndefined();

    validateStep.mockRejectedValueOnce('panne texte');
    expect((await post({ step: 1 })).status).toBe(500);

    validateStep.mockRejectedValueOnce({ error: 'objet', code: 'E1', name: 'Boom' });
    expect((await post({ step: 1 })).status).toBe(500);

    validateStep.mockRejectedValueOnce({ step: 2 });
    expect((await post({ step: 1 })).status).toBe(500);

    const empty = new Error('');
    validateStep.mockRejectedValueOnce(empty);
    expect((await post({ step: 1 })).status).toBe(500);
    vi.unstubAllEnvs();
  });
});
