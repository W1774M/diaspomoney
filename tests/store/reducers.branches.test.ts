/**
 * Branches des reducers du store applicatif.
 */
import { describe, expect, it } from 'vitest';
import {
  APPOINTMENT_ACTIONS,
  AUTH_ACTIONS,
  INVOICE_ACTIONS,
  NOTIFICATION_ACTIONS,
  PROVIDER_ACTIONS,
  THEME_ACTIONS,
  USER_ACTIONS,
} from '@/store/actions';
import {
  appointmentReducer,
  authReducer,
  initialAppointmentState,
  initialAuthState,
  initialInvoiceState,
  initialNotificationState,
  initialProviderState,
  initialThemeState,
  initialUserState,
  invoiceReducer,
  notificationReducer,
  providerReducer,
  rootReducer,
  themeReducer,
  userReducer,
} from '@/store/reducers';

describe('store/reducers — branches', () => {
  it('couvre authReducer', () => {
    expect(authReducer(undefined, { type: 'UNKNOWN' } as never)).toEqual(initialAuthState);
    expect(authReducer(initialAuthState, { type: AUTH_ACTIONS.LOGIN_START })).toMatchObject({
      isLoading: true,
      error: null,
    });
    expect(
      authReducer(initialAuthState, { type: AUTH_ACTIONS.LOGIN_SUCCESS, payload: { id: 'u' } }),
    ).toMatchObject({ isAuthenticated: true, user: { id: 'u' } });
    expect(
      authReducer(initialAuthState, { type: AUTH_ACTIONS.LOGIN_FAILURE, payload: 'err' }),
    ).toMatchObject({ error: 'err', isAuthenticated: false });
    expect(
      authReducer(
        { ...initialAuthState, user: { id: 'u' }, isAuthenticated: true },
        { type: AUTH_ACTIONS.LOGOUT },
      ),
    ).toMatchObject({ user: null, isAuthenticated: false });
    expect(
      authReducer(initialAuthState, { type: AUTH_ACTIONS.SET_ERROR, payload: 'x' }),
    ).toMatchObject({ error: 'x' });
    expect(
      authReducer({ ...initialAuthState, error: 'x' }, { type: AUTH_ACTIONS.CLEAR_ERROR }),
    ).toMatchObject({ error: null });
    expect(
      authReducer(initialAuthState, { type: AUTH_ACTIONS.SET_LOADING, payload: true }),
    ).toMatchObject({ isLoading: true });
  });

  it('couvre notificationReducer et themeReducer', () => {
    const withNotif = notificationReducer(undefined, {
      type: NOTIFICATION_ACTIONS.ADD_NOTIFICATION,
      payload: { message: 'hi' },
    });
    expect(withNotif.notifications).toHaveLength(1);
    const id = withNotif.notifications[0].id;
    expect(
      notificationReducer(withNotif, {
        type: NOTIFICATION_ACTIONS.REMOVE_NOTIFICATION,
        payload: id,
      }).notifications,
    ).toHaveLength(0);
    expect(
      notificationReducer(withNotif, { type: NOTIFICATION_ACTIONS.CLEAR_ALL }).notifications,
    ).toEqual([]);
    expect(notificationReducer(initialNotificationState, { type: 'x' } as never)).toEqual(
      initialNotificationState,
    );

    expect(themeReducer(undefined, { type: THEME_ACTIONS.SET_THEME, payload: 'dark' }).theme).toBe(
      'dark',
    );
    expect(themeReducer({ theme: 'light' }, { type: THEME_ACTIONS.TOGGLE_THEME }).theme).toBe(
      'dark',
    );
    expect(themeReducer({ theme: 'dark' }, { type: THEME_ACTIONS.TOGGLE_THEME }).theme).toBe(
      'light',
    );
    expect(themeReducer(initialThemeState, { type: 'x' } as never)).toEqual(initialThemeState);
  });

  it('couvre userReducer', () => {
    expect(userReducer(undefined, { type: USER_ACTIONS.SET_USER, payload: { id: '1' } })).toMatchObject({
      currentUser: { id: '1' },
    });
    expect(
      userReducer(
        { ...initialUserState, currentUser: { id: '1', name: 'A' } },
        { type: USER_ACTIONS.UPDATE_USER, payload: { name: 'B' } },
      ).currentUser,
    ).toEqual({ id: '1', name: 'B' });
    expect(
      userReducer(initialUserState, { type: USER_ACTIONS.UPDATE_USER, payload: { name: 'B' } })
        .currentUser,
    ).toBeNull();
    expect(
      userReducer(
        { ...initialUserState, currentUser: { id: '1' } },
        { type: USER_ACTIONS.CLEAR_USER },
      ).currentUser,
    ).toBeNull();
    expect(userReducer(initialUserState, { type: 'x' } as never)).toEqual(initialUserState);
  });

  it('couvre appointment, provider et invoice reducers', () => {
    const apt = { id: 'a1', title: 'Visite' };
    let state = appointmentReducer(undefined, {
      type: APPOINTMENT_ACTIONS.SET_APPOINTMENTS,
      payload: [apt],
    });
    state = appointmentReducer(state, {
      type: APPOINTMENT_ACTIONS.ADD_APPOINTMENT,
      payload: { id: 'a2' },
    });
    state = appointmentReducer(state, {
      type: APPOINTMENT_ACTIONS.UPDATE_APPOINTMENT,
      payload: { id: 'a1', updates: { title: 'Maj' } },
    });
    expect(state.appointments.find((a) => a.id === 'a1')?.title).toBe('Maj');
    state = appointmentReducer(state, {
      type: APPOINTMENT_ACTIONS.UPDATE_APPOINTMENT,
      payload: { id: 'missing', updates: { title: 'x' } },
    });
    state = appointmentReducer(state, {
      type: APPOINTMENT_ACTIONS.DELETE_APPOINTMENT,
      payload: 'a2',
    });
    state = appointmentReducer(state, { type: APPOINTMENT_ACTIONS.SET_LOADING, payload: true });
    state = appointmentReducer(state, { type: APPOINTMENT_ACTIONS.SET_ERROR, payload: 'e' });
    expect(state.error).toBe('e');
    expect(appointmentReducer(initialAppointmentState, { type: 'x' } as never)).toEqual(
      initialAppointmentState,
    );

    let providers = providerReducer(undefined, {
      type: PROVIDER_ACTIONS.SET_PROVIDERS,
      payload: [{ id: 'p1', name: 'A' }],
    });
    providers = providerReducer(providers, {
      type: PROVIDER_ACTIONS.ADD_PROVIDER,
      payload: { id: 'p2' },
    });
    providers = providerReducer(providers, {
      type: PROVIDER_ACTIONS.UPDATE_PROVIDER,
      payload: { id: 'p1', updates: { name: 'B' } },
    });
    providers = providerReducer(providers, {
      type: PROVIDER_ACTIONS.UPDATE_PROVIDER,
      payload: { id: 'missing', updates: { name: 'x' } },
    });
    providers = providerReducer(providers, {
      type: PROVIDER_ACTIONS.DELETE_PROVIDER,
      payload: 'p2',
    });
    providers = providerReducer(providers, { type: PROVIDER_ACTIONS.SET_LOADING, payload: true });
    providers = providerReducer(providers, { type: PROVIDER_ACTIONS.SET_ERROR, payload: 'e' });
    expect(providers.error).toBe('e');
    expect(providerReducer(initialProviderState, { type: 'x' } as never)).toEqual(
      initialProviderState,
    );

    let invoices = invoiceReducer(undefined, {
      type: INVOICE_ACTIONS.SET_INVOICES,
      payload: [{ id: 'i1', total: 1 }],
    });
    invoices = invoiceReducer(invoices, {
      type: INVOICE_ACTIONS.ADD_INVOICE,
      payload: { id: 'i2' },
    });
    invoices = invoiceReducer(invoices, {
      type: INVOICE_ACTIONS.UPDATE_INVOICE,
      payload: { id: 'i1', updates: { total: 2 } },
    });
    invoices = invoiceReducer(invoices, {
      type: INVOICE_ACTIONS.UPDATE_INVOICE,
      payload: { id: 'missing', updates: { total: 9 } },
    });
    invoices = invoiceReducer(invoices, { type: INVOICE_ACTIONS.DELETE_INVOICE, payload: 'i2' });
    invoices = invoiceReducer(invoices, { type: INVOICE_ACTIONS.SET_LOADING, payload: true });
    invoices = invoiceReducer(invoices, { type: INVOICE_ACTIONS.SET_ERROR, payload: 'e' });
    expect(invoices.error).toBe('e');
    expect(invoiceReducer(initialInvoiceState, { type: 'x' } as never)).toEqual(initialInvoiceState);

    expect(rootReducer.auth).toBe(authReducer);
    expect(rootReducer.invoices).toBe(invoiceReducer);
  });
});
