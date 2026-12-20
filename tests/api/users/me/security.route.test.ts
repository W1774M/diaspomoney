/**
 * PUT /api/users/me/security — changement de mot de passe et 2FA
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockAuth,
  findByEmail,
  verifyPassword,
  updatePassword,
  get2FAInfo,
  enable2FA,
  disable2FA,
  hash,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  findByEmail: vi.fn(),
  verifyPassword: vi.fn(),
  updatePassword: vi.fn(),
  get2FAInfo: vi.fn(),
  enable2FA: vi.fn(),
  disable2FA: vi.fn(),
  hash: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({
    findByEmail,
    verifyPassword,
    updatePassword,
    get2FAInfo,
    enable2FA,
    disable2FA,
  }),
}));
vi.mock('bcryptjs', () => ({ default: { hash } }));

import { PUT } from '@/app/api/users/me/security/route';

function put(body: unknown) {
  return PUT(
    new NextRequest('http://localhost/api/users/me/security', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

describe('PUT /api/users/me/security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { email: 'awa@example.com', id: 'u1' } });
    findByEmail.mockResolvedValue({ id: 'u1', email: 'awa@example.com' });
    get2FAInfo.mockResolvedValue({ twoFactorEnabled: false });
    verifyPassword.mockResolvedValue(true);
    updatePassword.mockResolvedValue(true);
    hash.mockResolvedValue('hashed-new');
    enable2FA.mockResolvedValue(true);
    disable2FA.mockResolvedValue(true);
  });

  it('répond 401 sans session', async () => {
    mockAuth.mockResolvedValue(null);
    expect((await put({ newPassword: 'Nouveau!123', confirmPassword: 'Nouveau!123', currentPassword: 'Ancien!123' })).status).toBe(401);
  });

  it('change le mot de passe quand le courant est valide', async () => {
    const res = await put({
      currentPassword: 'Ancien!123',
      newPassword: 'Nouveau!123',
      confirmPassword: 'Nouveau!123',
      twoFactorEnabled: false,
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.passwordChanged).toBe(true);
    expect(verifyPassword).toHaveBeenCalledWith('u1', 'Ancien!123');
    expect(hash).toHaveBeenCalledWith('Nouveau!123', 12);
    expect(updatePassword).toHaveBeenCalledWith('u1', 'hashed-new');
  });

  it('refuse un mot de passe actuel incorrect', async () => {
    verifyPassword.mockResolvedValue(false);
    const res = await put({
      currentPassword: 'Mauvais!123',
      newPassword: 'Nouveau!123',
      confirmPassword: 'Nouveau!123',
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'Mot de passe actuel incorrect' });
    expect(updatePassword).not.toHaveBeenCalled();
  });

  it('refuse l’activation 2FA sans secret configuré', async () => {
    get2FAInfo.mockResolvedValue({ twoFactorEnabled: false });
    const res = await put({ twoFactorEnabled: true });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/configuration préalable/);
    expect(enable2FA).not.toHaveBeenCalled();
  });

  it('active la 2FA si un secret existe déjà', async () => {
    get2FAInfo.mockResolvedValue({
      twoFactorEnabled: false,
      twoFactorSecret: 'SECRET',
    });
    const res = await put({ twoFactorEnabled: true });
    expect(res.status).toBe(200);
    expect(enable2FA).toHaveBeenCalledWith('u1');
  });

  it('désactive la 2FA quand elle est active', async () => {
    get2FAInfo.mockResolvedValue({
      twoFactorEnabled: true,
      twoFactorSecret: 'SECRET',
    });
    const res = await put({ twoFactorEnabled: false });
    expect(res.status).toBe(200);
    expect(disable2FA).toHaveBeenCalledWith('u1');
  });

  it('répond 400 sans aucune modification', async () => {
    const res = await put({ twoFactorEnabled: false });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: 'Aucune modification de sécurité à enregistrer',
    });
  });

  it('refuse des mots de passe qui ne correspondent pas', async () => {
    const res = await put({
      currentPassword: 'Ancien!123',
      newPassword: 'Nouveau!123',
      confirmPassword: 'Autre!123',
    });
    expect(res.status).toBe(400);
  });
});
