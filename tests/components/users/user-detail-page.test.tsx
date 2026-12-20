/**
 * Fiche utilisateur : chargement, prestataire, proposition CSM, renvoi d'activation.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state, notes, params } = vi.hoisted(() => ({
  state: {
    user: null as Record<string, unknown> | null,
    loading: false,
    error: null as string | null,
    fetchUser: vi.fn(),
  },
  notes: { addSuccess: vi.fn(), addError: vi.fn() },
  params: { id: 'u1' as string | undefined },
}));

vi.mock('next/navigation', () => ({
  useParams: () => params,
  usePathname: () => '/dashboard/users/u1',
}));
vi.mock('@/hooks', () => ({
  useUser: () => state,
}));
vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => notes,
}));
vi.mock('@/components/support/SupportPanel', () => ({
  SupportPanel: ({ onChanged }: { onChanged?: () => void }) => (
    <button type="button" onClick={() => onChanged?.()}>
      support
    </button>
  ),
}));
vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import UserDetailPage from '@/app/dashboard/users/[id]/page';

const institution = {
  _id: 'u1',
  name: 'Clinique Soleil',
  email: 'clinique@example.com',
  phone: '+221770000000',
  company: 'Soleil SA',
  address: 'Dakar',
  status: 'PENDING',
  roles: ['PROVIDER', 'CUSTOMER'],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-02-01T00:00:00.000Z',
  recommended: true,
  specialties: ['Cardio'],
  clientNotes: 'Note client',
  preferences: { language: 'fr', timezone: 'Africa/Dakar', notifications: true },
  csmProposal: {
    csmName: 'Awa',
    proposedAt: '2026-03-01T00:00:00.000Z',
    notes: 'À rappeler',
    missingInfo: ['diplôme'],
  },
  providerInfo: {
    type: 'INSTITUTION',
    category: 'HEALTH',
    recommended: true,
    specialties: ['Cardio', 'Pédiatrie'],
    institution: {
      legalName: 'Soleil SA',
      managerName: 'Fatou',
      registrationNumber: 'REG-1',
      taxId: 'TVA-1',
      registrationNumbers: { rcs: 'RCS1', siret: 'SIRET1', siren: 'SIREN1' },
      certifications: ['ISO'],
    },
    professionalAddress: {
      street: '12 avenue',
      district: 'Plateau',
      postalCode: '10000',
      city: 'Dakar',
      country: 'Sénégal',
    },
  },
};

describe('UserDetailPage', () => {
  beforeEach(() => {
    state.user = null;
    state.loading = false;
    state.error = null;
    state.fetchUser.mockReset();
    notes.addSuccess.mockReset();
    notes.addError.mockReset();
    params.id = 'u1';
    vi.stubGlobal('fetch', vi.fn());
  });

  it('affiche le chargement puis une erreur', () => {
    state.loading = true;
    const { rerender } = render(<UserDetailPage />);
    expect(screen.getByText(/Chargement de l'utilisateur/)).toBeInTheDocument();

    state.loading = false;
    state.error = 'Introuvable';
    rerender(<UserDetailPage />);
    expect(screen.getByText('Introuvable')).toBeInTheDocument();
  });

  it('détaille un prestataire institution et renvoie le lien', async () => {
    state.user = institution;
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({}),
    } as Response);
    render(<UserDetailPage />);

    expect(screen.getByRole('heading', { name: 'Clinique Soleil' })).toBeInTheDocument();
    expect(screen.getByText(/Prestataire proposé par Awa/)).toBeInTheDocument();
    expect(screen.getByText(/diplôme/)).toBeInTheDocument();
    expect(screen.getByText(/Note du CSM/)).toBeInTheDocument();
    expect(screen.getAllByText('Entreprise').length).toBeGreaterThan(0);
    expect(screen.getByText('Santé')).toBeInTheDocument();
    expect(screen.getAllByText('Soleil SA').length).toBeGreaterThan(0);
    expect(screen.getByText('RCS1')).toBeInTheDocument();
    expect(screen.getByText('ISO')).toBeInTheDocument();
    expect(screen.getByText('Plateau')).toBeInTheDocument();
    expect(screen.getByText('Note client')).toBeInTheDocument();
    expect(screen.getByText('Français')).toBeInTheDocument();
    expect(screen.getByText('Activées')).toBeInTheDocument();
    expect(screen.getByText('support')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Renvoyer le lien/ }));
    await waitFor(() => expect(notes.addSuccess).toHaveBeenCalled());
  });

  it('signale un e-mail à compléter et un échec d’envoi', async () => {
    state.user = {
      ...institution,
      email: 'prestataire-x@a-completer.invalid',
      phone: undefined,
      company: undefined,
      address: undefined,
      recommended: false,
      specialties: undefined,
      specialty: 'Généraliste',
      clientNotes: undefined,
      preferences: { language: 'en', timezone: 'UTC', notifications: false },
      csmProposal: { missingInfo: [], notes: '' },
      providerInfo: {
        type: 'INDIVIDUAL',
        category: 'BTP',
        individual: {
          firstName: 'Moussa',
          lastName: 'Diallo',
          registrationNumbers: { rcs: 'R', tva: 'T', siret: 'S', siren: 'N' },
        },
      },
    };
    render(<UserDetailPage />);
    expect(screen.getByText(/Pas encore d'e-mail réel/)).toBeInTheDocument();
    expect(screen.getByText('Individuel')).toBeInTheDocument();
    expect(screen.getByText('BTP')).toBeInTheDocument();
    expect(screen.getByText('Moussa')).toBeInTheDocument();
    expect(screen.getByText('Généraliste')).toBeInTheDocument();
    expect(screen.getByText('English')).toBeInTheDocument();
    expect(screen.getByText('Désactivées')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Renvoyer le lien/ })).toBeDisabled();
    expect(screen.queryByRole('link', { name: /Envoyer un email/ })).not.toBeInTheDocument();
  });

  it('affiche les autres langues et catégories, puis l’erreur réseau', async () => {
    state.user = {
      ...institution,
      status: 'ACTIVE',
      roles: ['PROVIDER'],
      preferences: { language: 'es', notifications: true },
      csmProposal: undefined,
      providerInfo: { type: 'INSTITUTION', category: 'EDUCATION', institution: {} },
    };
    const { rerender } = render(<UserDetailPage />);
    expect(screen.getByText('Español')).toBeInTheDocument();
    expect(screen.getByText('Éducation')).toBeInTheDocument();

    state.user = {
      ...(state.user as object),
      preferences: { language: 'wo' },
      providerInfo: { type: 'INDIVIDUAL', category: 'AUTRE' },
    };
    rerender(<UserDetailPage />);
    expect(screen.getByText('wo')).toBeInTheDocument();
    expect(screen.getByText('AUTRE')).toBeInTheDocument();

    state.user = { ...institution, status: 'PENDING', csmProposal: undefined };
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Quota' }),
    } as Response);
    rerender(<UserDetailPage />);
    fireEvent.click(screen.getByRole('button', { name: /Renvoyer le lien/ }));
    await waitFor(() => expect(notes.addError).toHaveBeenCalledWith('Quota', 8000));

    vi.mocked(fetch).mockRejectedValue('panne');
    fireEvent.click(screen.getByRole('button', { name: /Renvoyer le lien/ }));
    await waitFor(() =>
      expect(notes.addError).toHaveBeenCalledWith(
        "Erreur lors de l'envoi du lien d'activation. Veuillez réessayer.",
        8000,
      ),
    );
  });

  it('affiche utilisateur introuvable, spécialités provider-only et langue par défaut', () => {
    state.error = null;
    state.user = null;
    const { unmount } = render(<UserDetailPage />);
    expect(screen.getByText('Utilisateur non trouvé')).toBeInTheDocument();
    unmount();

    state.user = {
      ...institution,
      specialties: undefined,
      recommended: false,
      preferences: {},
      providerInfo: {
        type: 'INSTITUTION',
        category: 'HEALTH',
        recommended: true,
        specialties: ['ORL'],
        institution: { legalName: 'Soleil SA' },
      },
    };
    render(<UserDetailPage />);
    expect(screen.getByText('ORL')).toBeInTheDocument();
    expect(screen.getByText('Oui')).toBeInTheDocument();
    expect(screen.getByText('Français')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'support' }));
    expect(state.fetchUser).toHaveBeenCalledWith('u1');
  });

  it('n’appelle pas fetch sans id et ignore le renvoi si l’id disparaît', async () => {
    state.fetchUser.mockClear();
    params.id = undefined;
    const { unmount } = render(<UserDetailPage />);
    expect(state.fetchUser).not.toHaveBeenCalled();
    unmount();

    params.id = 'u1';
    state.user = { ...institution, status: 'PENDING', csmProposal: undefined };
    const { rerender } = render(<UserDetailPage />);
    params.id = '';
    rerender(<UserDetailPage />);
    fireEvent.click(screen.getByRole('button', { name: /Renvoyer le lien/ }));
    expect(fetch).not.toHaveBeenCalled();

    params.id = 'u1';
    rerender(<UserDetailPage />);
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      json: async () => ({}),
    } as Response);
    fireEvent.click(screen.getByRole('button', { name: /Renvoyer le lien/ }));
    await waitFor(() =>
      expect(notes.addError).toHaveBeenCalledWith(
        "Erreur lors de l'envoi du lien d'activation",
        8000,
      ),
    );
  });
});
