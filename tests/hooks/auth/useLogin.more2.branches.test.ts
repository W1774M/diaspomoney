/**
 * Branches encore ouvertes de useLogin (AbortError, status seul, URL error relative).
 */
import { act, renderHook } from '@testing-library/react';
import { signIn } from 'next-auth/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockUpdate,
  mockReplace,
  mockRefresh,
  mockAddSuccess,
  mockAddError,
  mockDispatch,
  emitUserLoggedIn,
  logger,
} = vi.hoisted(() => ({
  mockUpdate: vi.fn(),
  mockReplace: vi.fn(),
  mockRefresh: vi.fn(),
  mockAddSuccess: vi.fn(),
  mockAddError: vi.fn(),
  mockDispatch: vi.fn(),
  emitUserLoggedIn: vi.fn(async () => undefined),
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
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
  useSimpleStore: (selector: (state: { dispatch: typeof mockDispatch }) => unknown) =>
    selector({ dispatch: mockDispatch }),
  authActions: {
    loginStart: () => ({ type: 'AUTH/LOGIN_START' }),
    loginSuccess: (user: unknown) => ({ type: 'AUTH/LOGIN_SUCCESS', payload: user }),
    loginFailure: (error: string) => ({ type: 'AUTH/LOGIN_FAILURE', payload: error }),
  },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => logger,
}));
vi.mock('@/lib/auth/auth-cache', () => ({ clearAuthCache: vi.fn() }));

import { clearAuthCache } from '@/lib/auth/auth-cache';
import { useLogin } from '@/hooks/auth/useLogin';

const credentials = { email: 'ab@cd.ef', password: 'secret' };

function sessionResponse(user: Record<string, unknown> | null, ok = true) {
  return {
    ok,
    status: ok ? 200 : 503,
    statusText: ok ? 'OK' : 'down',
    json: async () => ({ user }),
    text: async () => '',
  } as unknown as Response;
}

async function submit(login: (data: typeof credentials) => Promise<boolean>) {
  let success = false;
  await act(async () => {
    const pending = login(credentials);
    await vi.runAllTimersAsync();
    success = await pending;
  });
  return success;
}

describe('useLogin — more2 branches', () => {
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
    vi.unstubAllGlobals();
  });

  it('traite AbortError spécifiquement', async () => {
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    vi.mocked(signIn).mockRejectedValueOnce(abort);
    const { result } = renderHook(() => useLogin());
    expect(await submit(result.current.login)).toBe(false);
    expect(mockAddError).toHaveBeenCalledWith(
      'La connexion a été annulée ou a expiré. Veuillez réessayer.',
    );
  });

  it('réussit via status 200 sans ok et purge le cache auth', async () => {
    vi.mocked(signIn).mockResolvedValueOnce({ status: 200 } as never);
    const { result } = renderHook(() => useLogin());
    expect(await submit(result.current.login)).toBe(true);
    expect(clearAuthCache).toHaveBeenCalled();
    expect(mockAddSuccess).toHaveBeenCalled();
  });

  it('extrait une erreur depuis une URL relative /api/auth/error', async () => {
    const RealURL = globalThis.URL;
    vi.spyOn(globalThis, 'URL').mockImplementation(((input: string | URL, base?: string | URL) => {
      if (String(input).startsWith('/') && !base) {
        throw new Error('relative');
      }
      return new RealURL(input as string, base);
    }) as unknown as typeof URL);

    const { result } = renderHook(() => useLogin());
    vi.mocked(signIn).mockResolvedValueOnce({
      ok: false,
      url: '/api/auth/error?error=OAuthSignin',
      status: 401,
    } as never);
    expect(await submit(result.current.login)).toBe(false);
    expect(mockAddError).toHaveBeenCalledWith(
      'Identifiants incorrects. Vérifiez votre email et mot de passe.',
    );
  });

  it('accepte un succès via url sans error et email session manquant', async () => {
    vi.mocked(signIn).mockResolvedValueOnce({
      url: 'https://example.test/ok',
      error: null,
    } as never);
    vi.mocked(fetch).mockResolvedValueOnce(
      sessionResponse({ id: 'u1' }),
    );
    const { result } = renderHook(() => useLogin());
    expect(await submit(result.current.login)).toBe(true);
    expect(emitUserLoggedIn).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'ab@cd.ef' }),
    );
  });

  it('échoue sur résultat inattendu ok=false sans error ni url auth', async () => {
    vi.mocked(signIn).mockResolvedValueOnce({ ok: false, status: 418 } as never);
    const { result } = renderHook(() => useLogin());
    expect(await submit(result.current.login)).toBe(false);
    expect(mockAddError).toHaveBeenCalledWith('Erreur lors de la connexion. Veuillez réessayer.');
  });

  it('décrit une URL localhost ou d’erreur qui n’est pas une Error', async () => {
    const RealURL = globalThis.URL;
    vi.stubGlobal(
      'URL',
      class {
        constructor(input: string | URL, base?: string | URL) {
          const value = String(input);
          if (value.includes('localhost') || value.includes('/api/auth/error')) {
            throw 'url brute';
          }
          return new RealURL(input, base);
        }
      },
    );
    vi.mocked(signIn).mockResolvedValueOnce({
      ok: false,
      url: 'http://localhost/api/auth/error?error=OAuth',
      status: 401,
    } as never);
    const { result } = renderHook(() => useLogin());
    expect(await submit(result.current.login)).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      { url: 'http://localhost/api/auth/error?error=OAuth', error: 'Erreur inconnue' },
      "Impossible de parser l'URL",
    );
    expect(logger.warn).toHaveBeenCalledWith(
      { url: 'http://localhost/api/auth/error?error=OAuth', error: 'Erreur inconnue' },
      "Impossible d'extraire l'erreur de l'URL",
    );
    expect(mockAddError).toHaveBeenCalledWith(
      'Identifiants incorrects. Vérifiez votre email et mot de passe.',
    );
  });

  it('poursuit la redirection si router.refresh jette une valeur brute', async () => {
    mockRefresh.mockImplementation(() => {
      throw 'refresh-brut';
    });
    vi.mocked(signIn).mockResolvedValueOnce({ ok: true, error: null, url: null, status: 200 } as never);
    const { result } = renderHook(() => useLogin());
    expect(await submit(result.current.login)).toBe(true);
    expect(logger.debug).toHaveBeenCalledWith(
      { error: 'refresh-brut' },
      'Échec du refresh router avant redirection, poursuite du flow',
    );
    expect(mockReplace).toHaveBeenCalledWith('/dashboard');
    expect(clearAuthCache).toHaveBeenCalled();
  });
});
