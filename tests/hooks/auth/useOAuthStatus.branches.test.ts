/**
 * Branches de useOAuthStatus : session absente, fournisseurs, vérification.
 */
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  isAuthenticated: false,
  isLoading: false,
  user: null as Record<string, unknown> | null,
}));

vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => auth,
}));

import { useOAuthStatus } from '@/hooks/auth/useOAuthStatus';

function status() {
  return renderHook(() => useOAuthStatus()).result.current;
}

describe('useOAuthStatus', () => {
  beforeEach(() => {
    auth.isAuthenticated = false;
    auth.isLoading = false;
    auth.user = null;
  });

  it('reste neutre sans session, sans profil, ou pendant le chargement', () => {
    expect(status()).toEqual({
      isOAuthUser: false,
      isVerified: false,
      needsEmailVerification: false,
      provider: null,
    });

    auth.isAuthenticated = true;
    expect(status().isOAuthUser).toBe(false);

    auth.user = { status: 'ACTIVE' };
    auth.isLoading = true;
    expect(status().provider).toBeNull();
  });

  it('reconnaît Google, Facebook, ou aucun lien', () => {
    auth.isAuthenticated = true;
    auth.user = { status: 'PENDING', oauth: {} };
    expect(status()).toMatchObject({ isOAuthUser: false, provider: null, needsEmailVerification: true });

    auth.user = { status: 'PENDING', oauth: { google: { linked: false }, facebook: { linked: false } } };
    expect(status()).toMatchObject({ isOAuthUser: false, provider: null });

    auth.user = { status: 'PENDING', oauth: { google: { linked: true } } };
    expect(status()).toMatchObject({ isOAuthUser: true, provider: 'google', needsEmailVerification: false });

    auth.user = { status: 'PENDING', oauth: { facebook: { linked: true } } };
    expect(status()).toMatchObject({ isOAuthUser: true, provider: 'facebook', needsEmailVerification: false });

    auth.user = { status: 'PENDING', oauth: { google: { linked: true }, facebook: { linked: true } } };
    expect(status().provider).toBe('google');
  });

  it('vérifie le compte seulement si le statut et les deux drapeaux sont vrais', () => {
    auth.isAuthenticated = true;
    auth.user = { status: 'ACTIVE', isEmailVerified: true, emailVerified: false };
    expect(status()).toMatchObject({ isVerified: false, needsEmailVerification: true });

    auth.user = { status: 'ACTIVE', isEmailVerified: false, emailVerified: true };
    expect(status().isVerified).toBe(false);

    auth.user = { status: 'PENDING', isEmailVerified: true, emailVerified: true };
    expect(status().isVerified).toBe(false);

    auth.user = { status: 'ACTIVE', isEmailVerified: true, emailVerified: true };
    expect(status()).toMatchObject({ isVerified: true, needsEmailVerification: false, isOAuthUser: false });

    auth.user = {
      status: 'ACTIVE',
      isEmailVerified: true,
      emailVerified: true,
      oauth: { google: { linked: true } },
    };
    expect(status()).toMatchObject({
      isOAuthUser: true,
      isVerified: true,
      needsEmailVerification: false,
      provider: 'google',
    });
  });
});
