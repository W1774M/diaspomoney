/**
 * Store simple (Zustand + réducteurs) : créateurs d'actions, chaque réducteur et sélecteurs.
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  authActions,
  notificationActions,
  themeActions,
  useAuth,
  useDispatch,
  useNotifications,
  useSimpleStore,
  useTheme,
} from '@/store/simple-store';

const initialAuth = { isLoading: false, error: null, user: null, isAuthenticated: false };
const dispatch = (action: Parameters<ReturnType<typeof useSimpleStore.getState>['dispatch']>[0]) =>
  act(() => useSimpleStore.getState().dispatch(action));

beforeEach(() => {
  useSimpleStore.setState({ theme: 'system', notifications: [], auth: initialAuth });
});

describe('créateurs d’actions', () => {
  it('produisent les actions attendues', () => {
    expect(themeActions.set('dark')).toEqual({ type: 'THEME/SET', payload: 'dark' });
    expect(themeActions.toggle()).toEqual({ type: 'THEME/TOGGLE' });
    expect(notificationActions.add({ message: 'x' })).toEqual({ type: 'NOTIFICATION/ADD', payload: { message: 'x' } });
    expect(notificationActions.remove('n1')).toEqual({ type: 'NOTIFICATION/REMOVE', payload: 'n1' });
    expect(notificationActions.clearAll()).toEqual({ type: 'NOTIFICATION/CLEAR_ALL' });
    expect(authActions.loginStart()).toEqual({ type: 'AUTH/LOGIN_START' });
    expect(authActions.loginSuccess({ id: 'u1' })).toEqual({ type: 'AUTH/LOGIN_SUCCESS', payload: { id: 'u1' } });
    expect(authActions.loginFailure('refus')).toEqual({ type: 'AUTH/LOGIN_FAILURE', payload: 'refus' });
    expect(authActions.logout()).toEqual({ type: 'AUTH/LOGOUT' });
  });
});

describe('useSimpleStore', () => {
  it('change et bascule le thème', () => {
    const theme = renderHook(() => useTheme());
    dispatch(themeActions.set('light'));
    expect(theme.result.current).toBe('light');
    dispatch(themeActions.toggle());
    expect(theme.result.current).toBe('dark');
    dispatch(themeActions.toggle());
    expect(theme.result.current).toBe('light');
  });

  it('ajoute, retire et vide les notifications', () => {
    const notifications = renderHook(() => useNotifications());
    dispatch(notificationActions.add({ message: 'Un' }));
    dispatch(notificationActions.add({ message: 'Deux' }));
    expect(notifications.result.current.map((n: { message: string }) => n.message)).toEqual(['Un', 'Deux']);
    const first = notifications.result.current[0] as { id: string };
    expect(first.id).toMatch(/^notification-\d+-\d+$/);

    dispatch(notificationActions.remove(first.id));
    expect(notifications.result.current).toHaveLength(1);
    dispatch(notificationActions.clearAll());
    expect(notifications.result.current).toEqual([]);
  });

  it('suit le cycle de connexion', () => {
    const auth = renderHook(() => useAuth());
    dispatch(authActions.loginStart());
    expect(auth.result.current).toMatchObject({ isLoading: true, error: null });
    dispatch(authActions.loginSuccess({ id: 'u1' }));
    expect(auth.result.current).toEqual({ isLoading: false, error: null, user: { id: 'u1' }, isAuthenticated: true });
    dispatch(authActions.loginFailure('Mot de passe incorrect'));
    expect(auth.result.current).toEqual({ isLoading: false, error: 'Mot de passe incorrect', user: null, isAuthenticated: false });
    dispatch(authActions.logout());
    expect(auth.result.current).toMatchObject({ user: null, isAuthenticated: false, error: null });
  });

  it('ignore les actions inconnues ou sans tranche', () => {
    const before = useSimpleStore.getState();
    dispatch({ type: 'THEME/INCONNU' } as never);
    dispatch({ type: 'NOTIFICATION/INCONNU' } as never);
    dispatch({ type: 'AUTH/INCONNU' } as never);
    dispatch({ type: 'AUTRE/X' } as never);
    dispatch({ type: '' } as never);
    const after = useSimpleStore.getState();
    expect(after.theme).toBe(before.theme);
    expect(after.notifications).toEqual(before.notifications);
    expect(after.auth).toEqual(before.auth);
  });

  it('expose dispatch via useDispatch', () => {
    const { result } = renderHook(() => useDispatch());
    act(() => result.current(themeActions.set('dark')));
    expect(useSimpleStore.getState().theme).toBe('dark');
  });
});
