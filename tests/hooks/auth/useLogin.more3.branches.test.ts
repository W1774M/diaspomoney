/**
 * Branches restantes de useLogin (erreur générique, redirect externe, fallback assign).
 * Les branches `typeof window === 'undefined'` et `result.error || '…'` dans un
 * `if (result?.error)` restent injoignables en jsdom (voir rapport unreachable).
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
} = vi.hoisted(() => ({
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
vi.mock('@/lib/auth/auth-cache', () => ({ clearAuthCache: vi.fn() }));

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

describe('useLogin — more3 branches', () => {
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
  });

  it('mappe une erreur NextAuth générique avec status et url', async () => {
    vi.mocked(signIn).mockResolvedValueOnce({
      ok: false,
      error: 'Configuration',
      url: 'https://example.test/fail',
      status: 500,
    } as never);
    const { result } = renderHook(() => useLogin());
    expect(await submit(result.current.login)).toBe(false);
    expect(mockAddError).toHaveBeenCalledWith(
      'Erreur lors de la connexion: Configuration. Veuillez réessayer.',
    );
  });

  it('refuse une callbackUrl externe et retombe sur /dashboard', async () => {
    storage.getItem.mockReturnValue('https://evil.example/phish');
    vi.mocked(signIn).mockResolvedValueOnce({ ok: true, error: null, url: null, status: 200 } as never);
    const { result } = renderHook(() => useLogin());
    expect(await submit(result.current.login)).toBe(true);
    expect(mockReplace).toHaveBeenCalledWith('/dashboard');
    expect(storage.removeItem).toHaveBeenCalledWith('authCallbackUrl');
  });

  it('retombe sur window.location.assign si replace échoue', async () => {
    mockReplace.mockImplementation(() => {
      throw new Error('nav');
    });
    vi.mocked(signIn).mockResolvedValueOnce({ ok: true, error: null, url: null, status: 200 } as never);
    const { result } = renderHook(() => useLogin());
    expect(await submit(result.current.login)).toBe(true);
    expect(assign).toHaveBeenCalledWith('/dashboard');
  });
});
