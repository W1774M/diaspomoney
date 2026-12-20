/**
 * SettingsPage : repli nom/email et appels handleSave de chaque onglet.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockUseAuth, mockUseSettings, handleSave } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  mockUseSettings: vi.fn(),
  handleSave: vi.fn(),
}));

vi.mock('@/hooks', () => ({ useAuth: () => mockUseAuth() }));
vi.mock('@/hooks/settings', () => ({ useSettings: () => mockUseSettings() }));

vi.mock('@/components/settings/SettingsHeader', () => ({
  default: ({ userName, userEmail }: { userName: string; userEmail: string }) => (
    <div>
      <span>{userName}</span>
      <span>{userEmail || '(email vide)'}</span>
    </div>
  ),
}));
vi.mock('@/components/settings/SettingsTabs', () => ({
  default: () => null,
}));
vi.mock('@/components/settings/ProfileSettings', () => ({
  default: ({ onSave }: { onSave: () => void }) => (
    <button type="button" onClick={onSave}>
      Sauver profil
    </button>
  ),
}));
vi.mock('@/components/settings/SecuritySettings', () => ({
  default: ({ onSave }: { onSave: () => void }) => (
    <button type="button" onClick={onSave}>
      Sauver sécurité
    </button>
  ),
}));
vi.mock('@/components/settings/NotificationSettings', () => ({
  default: ({ onSave }: { onSave: () => void }) => (
    <button type="button" onClick={onSave}>
      Sauver notifications
    </button>
  ),
}));
vi.mock('@/components/settings/PrivacySettings', () => ({
  default: ({ onSave }: { onSave: () => void }) => (
    <button type="button" onClick={onSave}>
      Sauver confidentialité
    </button>
  ),
}));
vi.mock('@/components/settings/ComplaintsSettings', () => ({
  default: ({ onSave }: { onSave: () => void }) => (
    <button type="button" onClick={onSave}>
      Sauver réclamations
    </button>
  ),
}));

import SettingsPage from '@/components/settings/SettingsPage';

const baseSettings = {
  setActiveTab: vi.fn(),
  saving: false,
  profileData: {},
  setProfileData: vi.fn(),
  preferencesData: {},
  setPreferencesData: vi.fn(),
  securityData: {},
  setSecurityData: vi.fn(),
  privacyData: {},
  setPrivacyData: vi.fn(),
  handleSave,
};

describe('SettingsPage — branches restantes', () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseSettings.mockReset();
    handleSave.mockReset();
  });

  it('utilise Utilisateur et email vide quand les champs manquent', () => {
    mockUseAuth.mockReturnValue({ user: { name: '', email: undefined } });
    mockUseSettings.mockReturnValue({ ...baseSettings, activeTab: 'profile' });
    render(<SettingsPage />);
    expect(screen.getByText('Utilisateur')).toBeInTheDocument();
    expect(screen.getByText('(email vide)')).toBeInTheDocument();
  });

  it.each([
    ['profile', 'Sauver profil', 'profile'],
    ['security', 'Sauver sécurité', 'security'],
    ['notifications', 'Sauver notifications', 'notifications'],
    ['privacy', 'Sauver confidentialité', 'privacy'],
    ['complaints', 'Sauver réclamations', 'complaints'],
    ['autre', 'Sauver profil', 'profile'],
  ] as const)('appelle handleSave pour l’onglet %s', (tab, label, expected) => {
    mockUseAuth.mockReturnValue({ user: { name: 'Awa', email: 'awa@ex.com' } });
    mockUseSettings.mockReturnValue({ ...baseSettings, activeTab: tab });
    render(<SettingsPage />);
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(handleSave).toHaveBeenCalledWith(expected);
  });
});
