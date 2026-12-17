/**
 * Branches encore ouvertes de useLogin.
 */
import { act, renderHook } from '@testing-library/react';
import { signIn } from 'next-auth/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockUpdate, mockReplace, mockRefresh, mockAddSuccess, mockAddError, mockDispatch, emitUserLoggedIn } =
  vi.hoisted(() => ({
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
  useSimpleStore: (selector: (state: { dispatch: typeof mockDispatch }) => unknown) =>
    selector({ dispatch: mockDispatch }),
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

describe('useLogin — branches supplémentaires', () => {
  const storage = {
    getItem: vi.fn<(key: string) => string | null>(() => null),
    removeItem: vi.fn<(key: string) => void>(),
    setItem: vi.fn<(key: string, value: string) => void>(),
    clear: vi.fn<() => void>(),
    key: vi.fn<(index: number) => string | null>(() => null),
    length: 0,
  };
  const assign = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockUpdate.mockResolvedValue({ user: { id: 'user123', email: 'ab@cd.ef' } });
    mockReplace.mockReset();
    mockRefresh.mockReset();
    assign.mockReset();
    storage.getItem.mockReturnValue(null);
    Object.defineProperty(window, 'sessionStorage', { configurable: true, value: storage });
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { origin: 'http://localhost:3000', assign },
    });
    vi.stubGlobal('fetch', vi.fn(async () => sessionResponse({ id: 'user123', email: 'ab@cd.ef' })));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('nomme un utilisateur sans identifiant et une erreur d’événement brute', async () => {
    const { result } = renderHook(() => useLogin());
    emitUserLoggedIn.mockRejectedValueOnce('event-brut');
    vi.mocked(signIn).mockResolvedValueOnce(undefined as never);
    vi.mocked(fetch).mockResolvedValueOnce(sessionResponse({}));
    expect(await submit(result.current.login)).toBe(true);
    expect(emitUserLoggedIn).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'unknown', email: '' }),
    );
  });

  it('détaille un refus d’identifiants et un statut nul', async () => {
    const { result } = renderHook(() => useLogin());
    vi.mocked(signIn).mockResolvedValueOnce({
      ok: false,
      error: 'CredentialsSignin',
      status: 0,
      url: '',
    } as never);
    expect(await submit(result.current.login)).toBe(false);
    expect(mockAddError).toHaveBeenCalledWith(
      'Identifiants incorrects. Vérifiez votre email et mot de passe.',
    );

    vi.mocked(signIn).mockResolvedValueOnce({ ok: false, error: 'Callback', status: 401 } as never);
    expect(await submit(result.current.login)).toBe(false);
    expect(mockAddError).toHaveBeenCalledWith(
      'Erreur lors de la validation de la connexion. Veuillez réessayer.',
    );
  });

  it('encaisse une URL illisible qui n’est pas une Error', async () => {
    const RealURL = globalThis.URL;
    vi.spyOn(globalThis, 'URL').mockImplementation(((input: string | URL, base?: string | URL) => {
      if (base === undefined && String(input).includes('localhost')) throw 'url brute';
      return new RealURL(input, base);
    }) as unknown as typeof URL);

    const { result } = renderHook(() => useLogin());
    vi.mocked(signIn).mockResolvedValueOnce({
      ok: true,
      url: 'http://localhost:3000/dashboard',
      status: 200,
    } as never);
    expect(await submit(result.current.login)).toBe(true);

    vi.mocked(signIn).mockResolvedValueOnce({
      ok: false,
      url: 'http://localhost/api/auth/error?error=OAuth',
      status: 401,
    } as never);
    expect(await submit(result.current.login)).toBe(false);
    expect(mockAddError).toHaveBeenCalledWith(
      'Identifiants incorrects. Vérifiez votre email et mot de passe.',
    );
  });

  it('poursuit si la session, le refresh ou la navigation échouent sans Error', async () => {
    const { result } = renderHook(() => useLogin());
    vi.mocked(signIn).mockResolvedValue({ ok: true, error: null, url: null, status: 200 } as never);
    vi.mocked(fetch).mockResolvedValue(sessionResponse(null));
    mockUpdate.mockImplementation(() => {
      throw 'refresh-brut';
    });
    expect(await submit(result.current.login)).toBe(true);
    expect(mockAddSuccess).toHaveBeenCalled();

    mockUpdate.mockResolvedValue({ user: { id: 'user123' } });
    mockReplace.mockImplementation(() => {
      throw 'nav-brut';
    });
    expect(await submit(result.current.login)).toBe(true);
    expect(assign).toHaveBeenCalledWith('/dashboard');
  });

  it('conserve un callback interne que l’URL ne sait pas analyser', async () => {
    const RealURL = globalThis.URL;
    vi.spyOn(globalThis, 'URL').mockImplementation(((input: string | URL, base?: string | URL) => {
      if (String(input).startsWith('/casse')) throw new Error('parse');
      return new RealURL(input, base);
    }) as unknown as typeof URL);

    const { result } = renderHook(() => useLogin());
    vi.mocked(signIn).mockResolvedValue({ ok: true, error: null, url: null, status: 200 } as never);
    storage.getItem.mockReturnValue('/casse');
    expect(await submit(result.current.login)).toBe(true);
    expect(mockReplace).toHaveBeenCalledWith('/casse');
  });
});
