/**
 * Hook useSettings : onglet URL, hydratation depuis l'utilisateur, sauvegarde profil / notifications / confidentialité.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockUseAuth } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
}));

vi.mock('@/hooks', () => ({ useAuth: () => mockUseAuth() }));

import { useSettings } from '@/hooks/settings/useSettings';

const fetchMock = vi.mocked(global.fetch);

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('useSettings', () => {
  const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
  const reloadSpy = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    alertSpy.mockClear();
    reloadSpy.mockReset();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, search: '', reload: reloadSpy },
    });
    mockUseAuth.mockReturnValue({ user: null });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ouvre l’onglet profile par défaut et ignore un ?tab= invalide', () => {
    window.location.search = '?tab=inconnu';
    const { result } = renderHook(() => useSettings());
    expect(result.current.activeTab).toBe('profile');
  });

  it('ouvre l’onglet demandé via ?tab=', async () => {
    window.location.search = '?tab=notifications';
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.activeTab).toBe('notifications'));
  });

  it('hydrate le profil, les préférences et la confidentialité depuis l’utilisateur', async () => {
    mockUseAuth.mockReturnValue({
      user: {
        name: 'Awa Diop',
        email: 'awa@example.com',
        phone: '+33600000000',
        firstName: 'Awa',
        lastName: 'Diop',
        company: 'Diaspo SARL',
        address: '12 rue Test',
        dateOfBirth: '1990-04-15T00:00:00.000Z',
        countryOfResidence: 'France',
        targetCountry: 'Sénégal',
        targetCity: 'Dakar',
        monthlyBudget: '500-1000',
        specialty: 'Conseil',
        preferences: {
          language: 'en',
          timezone: 'Europe/London',
          notifications: false,
          emailNotifications: false,
          smsNotifications: true,
          notificationEmailByType: { WELCOME_EMAIL: false },
        },
        marketingConsent: true,
        kycConsent: true,
      },
    });

    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.profileData.name).toBe('Awa Diop'));
    expect(result.current.profileData.firstName).toBe('Awa');
    expect(result.current.profileData.dateOfBirth).toBe('1990-04-15');
    expect(result.current.preferencesData.language).toBe('en');
    expect(result.current.preferencesData.smsNotifications).toBe(true);
    expect(result.current.preferencesData.notificationEmailByType).toEqual({ WELCOME_EMAIL: false });
    expect(result.current.privacyData.marketingConsent).toBe(true);
    expect(result.current.privacyData.kycConsent).toBe(true);
  });

  it('applique les valeurs par défaut de préférences quand elles sont absentes', async () => {
    mockUseAuth.mockReturnValue({
      user: { name: 'Awa', email: 'awa@example.com', preferences: null },
    });
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.profileData.name).toBe('Awa'));
    expect(result.current.preferencesData.language).toBe('fr');
    expect(result.current.preferencesData.notifications).toBe(true);
    expect(result.current.preferencesData.emailNotifications).toBe(true);
    expect(result.current.preferencesData.smsNotifications).toBe(false);
    expect(result.current.preferencesData.notificationEmailByType).toEqual({});
  });

  it('sauvegarde le profil puis recharge la page', async () => {
    mockUseAuth.mockReturnValue({
      user: { name: 'Awa Diop', email: 'awa@example.com', firstName: 'Awa', lastName: 'Diop' },
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.profileData.name).toBe('Awa Diop'));

    await act(async () => {
      await result.current.handleSave('profile');
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/users/me',
      expect.objectContaining({
        method: 'PUT',
        body: expect.stringContaining('"firstName":"Awa"'),
      }),
    );
    expect(alertSpy).toHaveBeenCalledWith('Paramètres sauvegardés avec succès !');
    expect(reloadSpy).toHaveBeenCalled();
    expect(result.current.saving).toBe(false);
  });

  it('sauvegarde les notifications', async () => {
    mockUseAuth.mockReturnValue({ user: { name: 'Awa', email: 'a@b.c' } });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    const { result } = renderHook(() => useSettings());

    await act(async () => {
      result.current.setPreferencesData(prev => ({ ...prev, language: 'en' }));
    });
    await act(async () => {
      await result.current.handleSave('notifications');
    });

    const notifCall = fetchMock.mock.calls.at(0);
    expect(notifCall).toBeDefined();
    const body = JSON.parse(String((notifCall![1] as RequestInit).body));
    expect(body.preferences.language).toBe('en');
    expect(alertSpy).toHaveBeenCalled();
  });

  it('sauvegarde la confidentialité', async () => {
    mockUseAuth.mockReturnValue({ user: { name: 'Awa', email: 'a@b.c' } });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    const { result } = renderHook(() => useSettings());

    await act(async () => {
      result.current.setPrivacyData(prev => ({ ...prev, profileVisibility: 'public' }));
    });
    await act(async () => {
      await result.current.handleSave('privacy');
    });

    const privacyCall = fetchMock.mock.calls.at(0);
    expect(privacyCall).toBeDefined();
    const body = JSON.parse(String((privacyCall![1] as RequestInit).body));
    expect(body.privacy.profileVisibility).toBe('public');
  });

  it('affiche l’erreur API quand la sauvegarde échoue', async () => {
    mockUseAuth.mockReturnValue({ user: { name: 'Awa', email: 'a@b.c' } });
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { error: 'Téléphone invalide' }));
    const { result } = renderHook(() => useSettings());

    await act(async () => {
      await result.current.handleSave('profile');
    });

    expect(alertSpy).toHaveBeenCalledWith('Téléphone invalide');
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(result.current.saving).toBe(false);
  });

  it('sauvegarde la sécurité via /api/users/me/security', async () => {
    mockUseAuth.mockReturnValue({ user: { name: 'Awa', email: 'a@b.c' } });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    const { result } = renderHook(() => useSettings());

    await act(async () => {
      result.current.setSecurityData(prev => ({
        ...prev,
        currentPassword: 'Ancien!123',
        newPassword: 'Nouveau!123',
        confirmPassword: 'Nouveau!123',
      }));
    });
    await act(async () => {
      await result.current.handleSave('security');
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/users/me/security',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          currentPassword: 'Ancien!123',
          newPassword: 'Nouveau!123',
          confirmPassword: 'Nouveau!123',
          twoFactorEnabled: false,
        }),
      }),
    );
    expect(alertSpy).toHaveBeenCalledWith('Paramètres sauvegardés avec succès !');
    expect(reloadSpy).toHaveBeenCalled();
  });

  it('refuse un type de paramètres inconnu', async () => {
    mockUseAuth.mockReturnValue({ user: { name: 'Awa', email: 'a@b.c' } });
    const { result } = renderHook(() => useSettings());

    await act(async () => {
      await result.current.handleSave('complaints');
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith(
      expect.stringMatching(/non supporté/),
    );
  });
});
