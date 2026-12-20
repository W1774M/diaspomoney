/**
 * useAuth : defaults de mapping, promise partagée, JSON invalide et rôles.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ROLES, USER_STATUSES } from '@/lib/constants';

const {
  mockGetCachedAuth,
  mockGetAuthPromise,
  mockSetAuthPromise,
  mockSetCachedAuth,
  mockClearAuthCache,
  mockSignOut,
  onUserLoggedIn,
  onUserLoggedOut,
} = vi.hoisted(() => ({
  mockGetCachedAuth: vi.fn(),
  mockGetAuthPromise: vi.fn(),
  mockSetAuthPromise: vi.fn(),
  mockSetCachedAuth: vi.fn(),
  mockClearAuthCache: vi.fn(),
  mockSignOut: vi.fn(),
  onUserLoggedIn: vi.fn(() => undefined),
  onUserLoggedOut: vi.fn(() => undefined),
}));

vi.mock('@/lib/auth/auth-cache', () => ({
  getCachedAuth: () => mockGetCachedAuth(),
  getAuthPromise: () => mockGetAuthPromise(),
  setAuthPromise: mockSetAuthPromise,
  setCachedAuth: mockSetCachedAuth,
  clearAuthCache: mockClearAuthCache,
}));

vi.mock('@/hooks/auth/useSignOut', () => ({
  useSignOut: () => ({ signOut: mockSignOut, isSigningOut: false }),
}));

vi.mock('@/lib/events', () => ({
  authEvents: {
    onUserLoggedIn,
    onUserLoggedOut,
  },
}));

import { useAuth } from '@/hooks/auth/useAuth';

describe('useAuth — branches restantes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    onUserLoggedIn.mockReturnValue(undefined);
    onUserLoggedOut.mockReturnValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('applique les défauts de mapping et les helpers de rôles', async () => {
    mockGetCachedAuth.mockReturnValue({
      user: {
        id: 'u1',
        email: 'a@b.c',
        providerInfo: 'pas-un-objet',
      },
      timestamp: Date.now(),
    });

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.user).toMatchObject({
      id: 'u1',
      email: 'a@b.c',
      name: '',
      roles: [ROLES.CUSTOMER],
      status: USER_STATUSES.ACTIVE,
      phone: '',
      company: '',
      address: '',
      oauth: {},
      avatar: { image: '', name: '' },
    });
    expect(result.current.user).not.toHaveProperty('providerInfo');
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.isAdmin()).toBe(false);
    expect(result.current.isProvider()).toBe(false);
    expect(result.current.isCSM()).toBe(false);
    expect(result.current.isCustomer()).toBe(true);
    expect(result.current.status).toBe('authenticated');
  });

  it('reconnaît SUPERADMIN et CSM, puis reste faux sans utilisateur', async () => {
    mockGetCachedAuth.mockReturnValue({
      user: {
        id: 'admin',
        email: 'admin@ex.fr',
        name: 'Admin',
        roles: [ROLES.SUPERADMIN, ROLES.CSM],
        status: USER_STATUSES.ACTIVE,
      },
      timestamp: Date.now(),
    });

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isAdmin()).toBe(true);
    expect(result.current.isCSM()).toBe(true);

    await act(async () => {
      await result.current.signOut();
    });
    expect(result.current.isAdmin()).toBe(false);
    expect(result.current.isProvider()).toBe(false);
    expect(result.current.isCSM()).toBe(false);
    expect(result.current.isCustomer()).toBe(false);
  });

  it('gère une promise partagée vide, en erreur, et un JSON invalide', async () => {
    mockGetCachedAuth.mockReturnValue(null);
    mockGetAuthPromise.mockReturnValue(Promise.resolve({ user: null }));

    const empty = renderHook(() => useAuth());
    await waitFor(() => expect(empty.result.current.isLoading).toBe(false));
    expect(empty.result.current.user).toBeNull();
    expect(empty.result.current.isAuthenticated).toBe(false);
    expect(empty.result.current.status).toBe('unauthenticated');
    empty.unmount();

    mockGetAuthPromise.mockReturnValue(Promise.reject(new Error('partagée')));
    const failed = renderHook(() => useAuth());
    await waitFor(() => expect(failed.result.current.isLoading).toBe(false));
    expect(failed.result.current.user).toBeNull();
    failed.unmount();

    mockGetAuthPromise.mockReturnValue(null);
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new Error('bad json');
      },
    } as unknown as Response);

    const invalid = renderHook(() => useAuth());
    await waitFor(() => expect(invalid.result.current.isLoading).toBe(false));
    expect(invalid.result.current.user).toBeNull();
    expect(invalid.result.current.status).toBe('unauthenticated');
  });

  it('affiche le statut loading et se désabonne sans unsubscribe', async () => {
    mockGetCachedAuth.mockReturnValue(null);
    mockGetAuthPromise.mockReturnValue(null);
    vi.mocked(global.fetch).mockImplementationOnce(() => new Promise(() => {}));

    const { result, unmount } = renderHook(() => useAuth());
    expect(result.current.status).toBe('loading');
    expect(result.current.isLoading).toBe(true);
    unmount();
  });
});
