/**
 * Branches restantes de useLogin (fichier isolé des mocks existants).
 */
import { act, renderHook } from '@testing-library/react';
import { signIn } from 'next-auth/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockUpdate, mockReplace, mockRefresh, mockAddSuccess, mockAddError, mockDispatch, emitUserLoggedIn } = vi.hoisted(() => ({
  mockUpdate: vi.fn(),
  mockReplace: vi.fn(),
  mockRefresh: vi.fn(),
  mockAddSuccess: vi.fn(),
  mockAddError: vi.fn(),
  mockDispatch: vi.fn(),
  emitUserLoggedIn: vi.fn(async () => undefined),
}));

vi.mock('@/lib/email/resend', () => ({ sendEmail: vi.fn(async () => true) }));
vi.mock('next-auth/react', () => ({
  signIn: vi.fn(),
  useSession: () => ({ status: 'unauthenticated', update: mockUpdate }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockReplace, replace: mockReplace, refresh: mockRefresh }),
}));
vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addSuccess: mockAddSuccess, addError: mockAddError }),
}));
vi.mock('@/lib/events', () => ({ authEvents: { emitUserLoggedIn } }));
vi.mock('@/store/simple-store', () => ({
  useSimpleStore: (selector: (state: { dispatch: typeof mockDispatch }) => unknown) => selector({ dispatch: mockDispatch }),
  authActions: {
    loginStart: () => ({ type: 'AUTH/LOGIN_START' }),
    loginSuccess: (user: unknown) => ({ type: 'AUTH/LOGIN_SUCCESS', payload: user }),
    loginFailure: (error: string) => ({ type: 'AUTH/LOGIN_FAILURE', payload: error }),
  },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import { useLogin } from '@/hooks/auth/useLogin';

const credentials = { email: 'ab@cd.ef', password: 'secret' };

function sessionResponse(user: Record<string, unknown> | null, ok = true) {
  return {
    ok,
    status: ok ? 200 : 503,
    statusText: ok ? 'OK' : 'down',
    json: async () => ({ user }),
    text: async () => (ok ? '' : 'nope'),
  } as unknown as Response;
}

async function submit(login: (data: typeof credentials) => Promise<boolean>, email = credentials.email) {
  let success = false;
  await act(async () => {
    const pending = login({ email, password: credentials.password });
    await vi.runAllTimersAsync();
    success = await pending;
  });
  return success;
}

describe('useLogin — branches restantes', () => {
  const storage = {
    getItem: vi.fn<(key: string) => string | null>(() => null),
    removeItem: vi.fn<(key: string) => void>(),
    setItem: vi.fn<(key: string, value: string) => void>(),
    clear: vi.fn<() => void>(),
    key: vi.fn<(index: number) => string | null>(() => null),
    length: 0,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockUpdate.mockResolvedValue({ user: { id: 'user123', email: 'ab@cd.ef' } });
    mockReplace.mockReset();
    mockRefresh.mockReset();
    storage.getItem.mockReturnValue(null);
    Object.defineProperty(window, 'sessionStorage', { configurable: true, value: storage });
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { origin: 'http://localhost:3000', assign: vi.fn() },
    });
    vi.stubGlobal('fetch', vi.fn(async () => sessionResponse({ id: 'user123', email: 'ab@cd.ef' })));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('réessaie sans callbackUrl si signIn rejette une URL invalide', async () => {
    vi.mocked(signIn)
      .mockRejectedValueOnce(new Error('Invalid URL'))
      .mockResolvedValueOnce({ ok: true, error: null, url: null, status: 200 } as never);
    const { result } = renderHook(() => useLogin());
    expect(await submit(result.current.login)).toBe(true);
    expect(signIn).toHaveBeenCalledTimes(2);
    expect(signIn).toHaveBeenLastCalledWith('credentials', expect.not.objectContaining({ callbackUrl: '/dashboard' }));
  });

  it('relaye l’échec du second essai, Error ou valeur brute', async () => {
    vi.mocked(signIn)
      .mockRejectedValueOnce(new Error('Failed to construct URL'))
      .mockRejectedValueOnce(new Error('toujours cassé'));
    const { result } = renderHook(() => useLogin());
    expect(await submit(result.current.login)).toBe(false);
    expect(mockAddError).toHaveBeenCalledWith('Erreur lors de la connexion. Veuillez réessayer.');

    vi.mocked(signIn)
      .mockRejectedValueOnce(new Error('Invalid URL'))
      .mockRejectedValueOnce('brut');
    expect(await submit(result.current.login)).toBe(false);

    vi.mocked(signIn).mockRejectedValueOnce('réseau');
    expect(await submit(result.current.login)).toBe(false);
    expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'AUTH/LOGIN_FAILURE' }));
  });

  it('vérifie la session quand signIn ne renvoie rien d’exploitable', async () => {
    const { result } = renderHook(() => useLogin());

    vi.mocked(signIn).mockResolvedValueOnce({} as never);
    expect(await submit(result.current.login)).toBe(true);

    vi.mocked(signIn).mockResolvedValueOnce(null as never);
    vi.mocked(fetch).mockResolvedValueOnce(sessionResponse(null, false));
    expect(await submit(result.current.login)).toBe(false);
    expect(mockAddError).toHaveBeenCalledWith('Erreur lors de la connexion. Veuillez réessayer.');

    vi.mocked(signIn).mockResolvedValueOnce({ ok: undefined, error: undefined, url: undefined } as never);
    vi.mocked(fetch).mockResolvedValueOnce(sessionResponse(null));
    expect(await submit(result.current.login)).toBe(false);

    vi.mocked(signIn).mockResolvedValueOnce(undefined as never);
    vi.mocked(fetch).mockRejectedValueOnce(new Error('session'));
    expect(await submit(result.current.login)).toBe(false);

    vi.mocked(signIn).mockResolvedValueOnce(undefined as never);
    vi.mocked(fetch).mockRejectedValueOnce('session-brute');
    expect(await submit(result.current.login)).toBe(false);

    emitUserLoggedIn.mockRejectedValueOnce(new Error('event'));
    vi.mocked(signIn).mockResolvedValueOnce(undefined as never);
    vi.mocked(fetch).mockResolvedValueOnce(sessionResponse({ email: 'ab@cd.ef' }));
    expect(await submit(result.current.login, 'ab')).toBe(true);
    expect(emitUserLoggedIn).toHaveBeenCalledWith(expect.objectContaining({ userId: 'ab@cd.ef', email: 'ab@cd.ef' }));
  });

  it('distingue succès, résultat inattendu et erreurs nommées', async () => {
    const { result } = renderHook(() => useLogin());

    vi.mocked(signIn).mockResolvedValueOnce({ status: 200 } as never);
    expect(await submit(result.current.login)).toBe(true);

    vi.mocked(signIn).mockResolvedValueOnce({ url: 'https://localhost.example/ok' } as never);
    expect(await submit(result.current.login)).toBe(true);

    vi.mocked(signIn).mockResolvedValueOnce({ ok: false, status: 400 } as never);
    expect(await submit(result.current.login)).toBe(false);

    vi.mocked(signIn).mockResolvedValueOnce({ ok: false, error: 'AccessDenied', status: 401 } as never);
    expect(await submit(result.current.login)).toBe(false);
    expect(mockAddError).toHaveBeenCalledWith('Erreur lors de la connexion: AccessDenied. Veuillez réessayer.');

    vi.mocked(signIn).mockResolvedValueOnce({
      ok: true,
      url: 'http://localhost:3000/dashboard?x=1',
      status: 200,
    } as never);
    expect(await submit(result.current.login)).toBe(true);

    vi.mocked(signIn).mockResolvedValueOnce({ ok: true, url: 'localhost/dashboard', status: 200 } as never);
    expect(await submit(result.current.login)).toBe(true);

    vi.mocked(signIn).mockResolvedValueOnce({
      ok: false,
      url: 'http://localhost:3000/api/auth/error?error=OAuthSignin',
      status: 401,
    } as never);
    expect(await submit(result.current.login)).toBe(false);

    vi.mocked(signIn).mockResolvedValueOnce({
      ok: false,
      url: '/api/auth/error?error=Callback',
      status: 401,
    } as never);
    expect(await submit(result.current.login)).toBe(false);
    expect(mockAddError).toHaveBeenCalledWith('Identifiants incorrects. Vérifiez votre email et mot de passe.');
  });

  it('encaisse un événement ou une session indisponible après un signIn réussi', async () => {
    const { result } = renderHook(() => useLogin());
    vi.mocked(signIn).mockResolvedValue({ ok: true, error: null, url: null, status: 200 } as never);

    vi.mocked(fetch).mockRejectedValueOnce(new Error('event-fetch'));
    expect(await submit(result.current.login)).toBe(true);

    emitUserLoggedIn.mockRejectedValueOnce('emit');
    vi.mocked(fetch).mockResolvedValueOnce(sessionResponse({}));
    expect(await submit(result.current.login)).toBe(true);
    expect(emitUserLoggedIn).toHaveBeenCalledWith(expect.objectContaining({ userId: 'unknown', email: 'ab@cd.ef' }));

    vi.mocked(fetch).mockResolvedValueOnce(sessionResponse(null, false));
    expect(await submit(result.current.login)).toBe(true);
  });

  it('rafraîchit la session, valide en boucle et normalise la redirection', async () => {
    const { result } = renderHook(() => useLogin());
    vi.mocked(signIn).mockResolvedValue({ ok: true, error: null, url: null, status: 200 } as never);

    mockUpdate.mockRejectedValueOnce(new Error('refresh')).mockResolvedValueOnce({});
    mockUpdate.mockResolvedValueOnce({ user: { id: 'user123' } });
    expect(await submit(result.current.login)).toBe(true);

    mockUpdate.mockResolvedValue(null);
    vi.mocked(fetch).mockResolvedValue(sessionResponse(null, false));
    expect(await submit(result.current.login)).toBe(true);
    expect(mockAddSuccess).toHaveBeenCalled();

    mockUpdate.mockResolvedValue({ user: { id: 'user123' } });
    vi.mocked(fetch).mockResolvedValue(sessionResponse({ id: 'user123', email: 'ab@cd.ef' }));
    vi.mocked(fetch).mockRejectedValueOnce(new Error('validation'));

    storage.getItem.mockReturnValue('http://localhost:3000/espace?x=1#haut');
    expect(await submit(result.current.login)).toBe(true);
    expect(mockReplace).toHaveBeenCalledWith('/espace?x=1#haut');
    expect(storage.removeItem).toHaveBeenCalledWith('authCallbackUrl');

    storage.getItem.mockReturnValue('http://evil.com/phish');
    expect(await submit(result.current.login)).toBe(true);
    expect(mockReplace).toHaveBeenCalledWith('/dashboard');

    storage.getItem.mockReturnValue('/mes-rdv');
    expect(await submit(result.current.login)).toBe(true);
    expect(mockReplace).toHaveBeenCalledWith('/mes-rdv');

    storage.getItem.mockReturnValue('http://[');
    expect(await submit(result.current.login)).toBe(true);
    expect(mockReplace).toHaveBeenCalledWith('/dashboard');

    mockRefresh.mockImplementation(() => { throw new Error('refresh router'); });
    storage.getItem.mockReturnValue(null);
    expect(await submit(result.current.login)).toBe(true);

    mockReplace.mockImplementation(() => { throw new Error('nav'); });
    expect(await submit(result.current.login)).toBe(true);
    expect(window.location.assign).toHaveBeenCalledWith('/dashboard');
  });
});
