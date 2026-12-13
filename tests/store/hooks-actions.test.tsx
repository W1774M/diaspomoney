/**
 * Hooks d'actions du store : chaque action modifie la bonne tranche, et chaque sélecteur
 * relit la valeur posée.
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  useAppointmentError,
  useAppointmentLoading,
  useAppointments,
  useAppStore,
  useAuthError,
  useAuthLoading,
  useAuthUser,
  useCurrentUser,
  useInvoiceError,
  useInvoiceLoading,
  useInvoices,
  useIsAuthenticated,
  useNotifications,
  useProviderError,
  useProviderLoading,
  useProviders,
  useUserError,
  useUserLoading,
  useUsers,
} from '@/store';
import {
  useAppointmentActions,
  useAuthActions,
  useNotificationActions,
  useProviderActions,
  useThemeActions,
  useUserActions,
} from '@/store/hooks';

const state = () => useAppStore.getState();

beforeEach(() => {
  localStorage.clear();
  act(() => {
    state().reset();
  });
});

describe('hooks d’actions du store', () => {
  it('pilote la connexion et ses erreurs', () => {
    const { result } = renderHook(() => useAuthActions());
    const user = renderHook(() => useAuthUser());
    const loading = renderHook(() => useAuthLoading());
    const error = renderHook(() => useAuthError());
    const authenticated = renderHook(() => useIsAuthenticated());

    act(() => result.current.loginStart());
    expect(loading.result.current).toBe(true);

    act(() => result.current.loginFailure('mot de passe faux'));
    expect(error.result.current).toBe('mot de passe faux');

    act(() => {
      result.current.clearError();
      result.current.setLoading(true);
      result.current.setError('session expirée');
    });
    expect(error.result.current).toBe('session expirée');

    act(() => result.current.loginSuccess({ id: 'u1', name: 'Awa' }));
    expect(user.result.current).toMatchObject({ id: 'u1' });
    expect(authenticated.result.current).toBe(true);

    act(() => result.current.logout());
    expect(authenticated.result.current).toBe(false);
  });

  it('ajoute, retire et vide les notifications', () => {
    const { result } = renderHook(() => useNotificationActions());
    const list = renderHook(() => useNotifications());

    act(() => {
      result.current.add({ message: 'un' });
      result.current.add({ message: 'deux' });
    });
    expect(list.result.current).toHaveLength(2);

    const firstId = list.result.current[0]?.id as string;
    act(() => result.current.remove(firstId));
    expect(list.result.current).toHaveLength(1);

    act(() => result.current.clearAll());
    expect(list.result.current).toHaveLength(0);
  });

  it('change le thème', () => {
    const { result } = renderHook(() => useThemeActions());
    act(() => result.current.set('light'));
    expect(state().theme.theme).toBe('light');
  });

  it('pose, met à jour et efface l’utilisateur courant', () => {
    const { result } = renderHook(() => useUserActions());
    const current = renderHook(() => useCurrentUser());
    renderHook(() => [useUsers(), useUserLoading(), useUserError()]);

    act(() => result.current.set({ id: 'u1', name: 'Awa' }));
    act(() => result.current.update({ name: 'Awa D.' }));
    expect(current.result.current).toMatchObject({ id: 'u1', name: 'Awa D.' });

    act(() => result.current.clear());
    expect(current.result.current).toBeNull();
  });

  it('gère la liste des rendez-vous', () => {
    const { result } = renderHook(() => useAppointmentActions());
    const list = renderHook(() => useAppointments());
    const loading = renderHook(() => useAppointmentLoading());
    const error = renderHook(() => useAppointmentError());

    act(() => {
      result.current.setAll([{ id: 'a1', status: 'pending' }]);
      result.current.add({ id: 'a2', status: 'pending' });
      result.current.update('a1', { status: 'confirmed' });
      result.current.delete('a2');
    });
    expect(list.result.current).toEqual([{ id: 'a1', status: 'confirmed' }]);

    act(() => result.current.setLoading(true));
    expect(loading.result.current).toBe(true);
    act(() => result.current.setError('indisponible'));
    expect(error.result.current).toBe('indisponible');
  });

  it('gère la liste des prestataires', () => {
    const { result } = renderHook(() => useProviderActions());
    const list = renderHook(() => useProviders());
    const loading = renderHook(() => useProviderLoading());
    const error = renderHook(() => useProviderError());

    act(() => {
      result.current.add({ id: 'p1', name: 'Clinique' });
      result.current.add({ id: 'p2', name: 'Cabinet' });
      result.current.update('p2', { name: 'Cabinet Sow' });
      result.current.delete('p1');
    });
    expect(list.result.current).toEqual([{ id: 'p2', name: 'Cabinet Sow' }]);

    act(() => result.current.setLoading(true));
    expect(loading.result.current).toBe(true);
    act(() => result.current.setError(null));
    expect(error.result.current).toBeNull();
  });

  it('relit les factures du store', () => {
    const list = renderHook(() => useInvoices());
    const loading = renderHook(() => useInvoiceLoading());
    const error = renderHook(() => useInvoiceError());
    expect(list.result.current).toEqual([]);
    expect(loading.result.current).toBe(false);
    expect(error.result.current).toBeNull();
  });
});
