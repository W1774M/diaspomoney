/**
 * Coquille Paramètres : en-tête, onglets et page (aiguillage + chargement).
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockUseAuth, mockUseSettings, setActiveTab } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  mockUseSettings: vi.fn(),
  setActiveTab: vi.fn(),
}));

vi.mock('@/hooks', () => ({ useAuth: () => mockUseAuth() }));
vi.mock('@/hooks/settings', () => ({ useSettings: () => mockUseSettings() }));

vi.mock('@/components/settings/ProfileSettings', () => ({
  default: () => <div>Panneau profil</div>,
}));
vi.mock('@/components/settings/SecuritySettings', () => ({
  default: () => <div>Panneau sécurité</div>,
}));
vi.mock('@/components/settings/NotificationSettings', () => ({
  default: () => <div>Panneau notifications</div>,
}));
vi.mock('@/components/settings/PrivacySettings', () => ({
  default: () => <div>Panneau confidentialité</div>,
}));
vi.mock('@/components/settings/ComplaintsSettings', () => ({
  default: () => <div>Panneau réclamations</div>,
}));

import SettingsHeader from '@/components/settings/SettingsHeader';
import SettingsPage from '@/components/settings/SettingsPage';
import SettingsTabs from '@/components/settings/SettingsTabs';

const baseSettings = {
  activeTab: 'profile',
  setActiveTab,
  saving: false,
  profileData: {},
  setProfileData: vi.fn(),
  preferencesData: {},
  setPreferencesData: vi.fn(),
  securityData: {},
  setSecurityData: vi.fn(),
  privacyData: {},
  setPrivacyData: vi.fn(),
  handleSave: vi.fn(),
};

describe('SettingsHeader', () => {
  it('affiche le titre Paramètres', () => {
    render(<SettingsHeader userName="Awa Diop" userEmail="awa@example.com" />);
    expect(screen.getByRole('heading', { name: 'Paramètres' })).toBeInTheDocument();
    expect(screen.getByText(/Gérez vos préférences/)).toBeInTheDocument();
  });
});

describe('SettingsTabs', () => {
  it('affiche les onglets par défaut et change d’onglet', () => {
    const onTab = vi.fn();
    render(<SettingsTabs activeTab="profile" setActiveTab={onTab} tabs={[]} />);
    expect(screen.getByRole('button', { name: /Profil/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sécurité/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
    expect(onTab).toHaveBeenCalledWith('notifications');
  });

  it('utilise les onglets fournis à la place des défauts', () => {
    const Icon = () => <span data-testid="custom-icon" />;
    render(
      <SettingsTabs
        activeTab="custom"
        setActiveTab={vi.fn()}
        tabs={[{ id: 'custom', name: 'Personnalisé', icon: Icon, description: 'x' }]}
      />,
    );
    expect(screen.getByRole('button', { name: /Personnalisé/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Profil/ })).not.toBeInTheDocument();
  });
});

describe('SettingsPage', () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseSettings.mockReset();
    setActiveTab.mockReset();
    mockUseSettings.mockReturnValue({ ...baseSettings });
  });

  it('affiche le chargement sans utilisateur', () => {
    mockUseAuth.mockReturnValue({ user: null });
    render(<SettingsPage />);
    expect(screen.getByText('Chargement...')).toBeInTheDocument();
    expect(screen.queryByText('Panneau profil')).not.toBeInTheDocument();
  });

  it.each([
    ['profile', 'Panneau profil'],
    ['security', 'Panneau sécurité'],
    ['notifications', 'Panneau notifications'],
    ['privacy', 'Panneau confidentialité'],
    ['complaints', 'Panneau réclamations'],
    ['inconnu', 'Panneau profil'],
  ] as const)('affiche le panneau pour l’onglet %s', (tab, label) => {
    mockUseAuth.mockReturnValue({
      user: { name: 'Awa Diop', email: 'awa@example.com' },
    });
    mockUseSettings.mockReturnValue({ ...baseSettings, activeTab: tab });
    render(<SettingsPage />);
    expect(screen.getByRole('heading', { name: 'Paramètres' })).toBeInTheDocument();
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
