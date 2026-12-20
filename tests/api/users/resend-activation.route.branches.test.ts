/**
 * Branches restantes de POST /api/users/[id]/resend-activation.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  getUserProfile: vi.fn(),
  getAuthorizationContext: vi.fn(),
  sendAccountActivationEmail: vi.fn(),
  sign: vi.fn((_payload?: unknown, _secret?: unknown, _options?: unknown) => 'signed-token'),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/services/user/user.service', () => ({
  userService: {
    getUserProfile: (id: string) => h.getUserProfile(id),
    getAuthorizationContext: (id: string) => h.getAuthorizationContext(id),
  },
}));
vi.mock('@/lib/email/resend', () => ({
  sendAccountActivationEmail: (email: string, name: string, url: string) =>
    h.sendAccountActivationEmail(email, name, url),
}));
vi.mock('jsonwebtoken', () => ({
  default: { sign: (payload: unknown, secret: unknown, options: unknown) => h.sign(payload, secret, options) },
}));

import { POST } from '@/app/api/users/[id]/resend-activation/route';

function post(id: unknown, requestId?: string, rawParams?: unknown) {
  const headers = new Headers();
  if (requestId) headers.set('x-request-id', requestId);
  const params = rawParams === undefined ? { id: id as string } : rawParams;
  return POST(
    new NextRequest('http://localhost/api/users/x/resend-activation', { method: 'POST', headers }),
    { params } as { params: { id: string } },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: 'admin-1' } });
  h.getAuthorizationContext.mockResolvedValue({ roles: ['ADMIN'] });
  h.getUserProfile.mockResolvedValue({
    status: 'PENDING',
    email: 'ada@exemple.fr',
    name: 'Ada',
  });
  h.sendAccountActivationEmail.mockResolvedValue(undefined);
});

describe('POST /api/users/[id]/resend-activation — branches', () => {
  it('refuse une session absente et chaque forme d’identifiant invalide', async () => {
    h.auth.mockResolvedValueOnce(null);
    expect((await post('u1')).status).toBe(401);

    h.auth.mockResolvedValueOnce({ user: { id: '' } });
    expect((await post('u1')).status).toBe(401);

    expect((await post('', undefined, null)).status).toBe(400);
    expect((await post('null')).status).toBe(400);
    expect((await post('undefined')).status).toBe(400);
    expect((await post(12)).status).toBe(400);
    expect((await post('   ')).status).toBe(400);
  });

  it('accepte un superadmin et décode l’identifiant', async () => {
    h.getAuthorizationContext.mockResolvedValueOnce({ roles: ['SUPERADMIN'] });
    h.getUserProfile.mockResolvedValueOnce({
      status: 'PENDING',
      email: 'ada@exemple.fr',
      firstName: 'Ada',
      lastName: 'Lovelace',
    });

    const res = await post('prov%2F1', 'req-1', Promise.resolve({ id: 'prov%2F1' }));
    expect(res.status).toBe(200);
    expect(h.getUserProfile).toHaveBeenCalledWith('prov/1');
    expect(h.sendAccountActivationEmail).toHaveBeenCalledWith(
      'ada@exemple.fr',
      'Ada Lovelace',
      expect.stringContaining('token=signed-token'),
    );
  });

  it('fabrique le nom depuis le prénom, le nom ou l’e-mail', async () => {
    h.getUserProfile.mockResolvedValueOnce({ status: 'PENDING', email: 'g@exemple.fr', firstName: 'Grace' });
    expect((await post('g1')).status).toBe(200);
    expect(h.sendAccountActivationEmail).toHaveBeenCalledWith('g@exemple.fr', 'Grace', expect.any(String));

    h.getUserProfile.mockResolvedValueOnce({ status: 'PENDING', email: 'h@exemple.fr', lastName: 'Hopper' });
    expect((await post('h1')).status).toBe(200);
    expect(h.sendAccountActivationEmail).toHaveBeenCalledWith('h@exemple.fr', 'Hopper', expect.any(String));

    h.getUserProfile.mockResolvedValueOnce({ status: 'PENDING', email: 'seul@exemple.fr' });
    expect((await post('s1')).status).toBe(200);
    expect(h.sendAccountActivationEmail).toHaveBeenCalledWith('seul@exemple.fr', 'seul@exemple.fr', expect.any(String));
  });

  it('refuse un compte introuvable ou déjà activé', async () => {
    h.getUserProfile.mockResolvedValueOnce(null);
    expect((await post('missing')).status).toBe(404);

    h.getUserProfile.mockResolvedValueOnce({ status: 'ACTIVE', email: 'ada@exemple.fr', name: 'Ada' });
    expect((await post('active')).status).toBe(400);
    expect(h.sendAccountActivationEmail).not.toHaveBeenCalled();
  });

  it('traduit les exceptions de lecture du profil', async () => {
    h.getUserProfile.mockRejectedValueOnce(new Error('Utilisateur non trouvé'));
    expect((await post('gone')).status).toBe(404);

    h.getUserProfile.mockRejectedValueOnce(new Error('mongo'));
    expect((await post('boom')).status).toBe(500);

    h.auth.mockRejectedValueOnce(new Error('auth'));
    expect((await post('x', undefined, null)).status).toBe(500);
  });
});
