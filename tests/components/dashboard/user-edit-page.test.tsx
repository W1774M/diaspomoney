/**
 * Tests de la page d'édition d'un utilisateur (dashboard admin) :
 * chargement, pré-remplissage, saisie, rôles, prestataire et enregistrement.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const notify = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  addWarning: vi.fn(),
  addInfo: vi.fn(),
}));
const state = vi.hoisted(() => ({
  params: { id: 'u1' } as Record<string, string>,
  push: vi.fn(),
  currentRoles: ['ADMIN'] as string[],
  user: null as Record<string, unknown> | null,
  loading: false,
  error: null as string | null,
  saving: false,
  fetchUser: vi.fn(),
  updateUser: vi.fn(),
  authorizedRoles: [] as string[],
}));

vi.mock('next/navigation', () => ({
  useParams: () => state.params,
  useRouter: () => ({ push: state.push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/dashboard/users/u1/edit',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children, roles }: { children: ReactNode; roles: string[] }) => {
    state.authorizedRoles = roles;
    return <>{children}</>;
  },
}));
vi.mock('@/hooks', () => ({
  useUser: () => ({ user: state.user, loading: state.loading, error: state.error, fetchUser: state.fetchUser }),
  useUserEdit: () => ({ updateUser: state.updateUser, loading: state.saving }),
  useAuth: () => ({ user: { id: 'admin', roles: state.currentRoles } }),
}));

import EditUserPage from '../../../app/dashboard/users/[id]/edit/page';

const fetchMock = vi.mocked(global.fetch);

const customer = {
  id: 'u1',
  _id: 'u1',
  email: 'jean.dupont@example.com',
  firstName: 'Jean',
  lastName: 'Dupont',
  name: 'Jean Dupont',
  phone: '+33612345678',
  roles: ['CUSTOMER'],
  status: 'ACTIVE',
  clientNotes: 'Client fidèle',
  avatar: 'avatar.png',
  preferences: { language: 'en', timezone: 'UTC', notifications: false },
};

const institution = {
  id: 'u1',
  _id: 'u1',
  email: 'contact@clinique-soleil.cm',
  name: 'Clinique Soleil',
  roles: ['PROVIDER'],
  status: 'PENDING',
  avatar: { image: 'logo.png' },
  providerInfo: {
    type: 'INSTITUTION',
    category: 'BTP',
    institution: {
      legalName: 'Clinique Soleil',
      registrationNumbers: { rcs: 'RCS Douala 1', siret: '11122233300011', siren: '111222333' },
      taxId: 'CM-TVA-1',
    },
    professionalAddress: { street: 'Rue 1', district: 'Bonapriso', city: 'Douala', country: 'cm', postalCode: '' },
    specialties: ['Cardiologie'],
    recommended: true,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: false, json: async () => null } as Response);
  state.params = { id: 'u1' };
  // Nouvelle instance : une redirection différée d'un test précédent ne fuit pas.
  state.push = vi.fn();
  state.currentRoles = ['ADMIN'];
  state.user = customer;
  state.loading = false;
  state.error = null;
  state.saving = false;
  state.updateUser.mockResolvedValue({ id: 'u1' });
});

const renderPage = () => render(<EditUserPage />);
const form = () => document.querySelector('form')!;
const submit = async () => {
  await act(async () => {
    fireEvent.submit(form());
  });
};
const field = (id: string) => document.getElementById(id)!;
const change = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
const labelled = (text: string) => screen.getByText(text, { selector: 'span' }).previousElementSibling!;
const roleBox = labelled;
const radio = labelled;
const sentData = () => state.updateUser.mock.calls[0]![1] as Record<string, any>;

describe("Tableau de bord — édition d'un utilisateur", () => {
  it('protège la page par le rôle ADMIN', () => {
    renderPage();
    expect(state.authorizedRoles).toEqual(['ADMIN']);
  });

  it('affiche le chargement', () => {
    state.loading = true;
    renderPage();
    expect(screen.getByText("Chargement de l'utilisateur...")).toBeInTheDocument();
  });

  it("affiche l'erreur de chargement, ou « Utilisateur non trouvé » sans utilisateur", () => {
    state.error = 'Accès refusé';
    const { unmount } = renderPage();
    expect(screen.getByText('Accès refusé')).toBeInTheDocument();
    expect(screen.getByText('Retour aux utilisateurs').closest('a')).toHaveAttribute('href', '/dashboard/users');
    unmount();

    state.error = null;
    state.user = null;
    renderPage();
    expect(screen.getByText('Utilisateur non trouvé')).toBeInTheDocument();
  });

  it("charge l'utilisateur de l'URL et pré-remplit le formulaire client", () => {
    renderPage();
    expect(state.fetchUser).toHaveBeenCalledWith('u1');
    expect(screen.getByText('Modifiez les informations de Jean Dupont')).toBeInTheDocument();
    expect(field('edit-email')).toHaveValue('jean.dupont@example.com');
    expect(field('edit-first-name')).toHaveValue('Jean');
    expect(field('edit-last-name')).toHaveValue('Dupont');
    expect(field('edit-status')).toHaveValue('ACTIVE');
    expect(field('edit-client-notes')).toHaveValue('Client fidèle');
    expect(field('edit-language')).toHaveValue('en');
    expect(field('edit-timezone')).toHaveValue('UTC');
    expect(screen.getByTitle('Notifications activées')).not.toBeChecked();
    expect(roleBox('CUSTOMER')).toBeChecked();
    expect(screen.queryByText('Informations prestataire')).not.toBeInTheDocument();
    expect(screen.getByText('Annuler').closest('a')).toHaveAttribute(
      'href',
      '/dashboard/users/u1',
    );
  });

  it('masque le rôle SUPERADMIN à un admin et le propose à un super admin', () => {
    const { unmount } = renderPage();
    expect(screen.queryByText('SUPERADMIN', { selector: 'span' })).not.toBeInTheDocument();
    unmount();

    state.currentRoles = ['SUPERADMIN'];
    renderPage();
    fireEvent.click(roleBox('SUPERADMIN'));
    expect(roleBox('SUPERADMIN')).toBeChecked();
    expect(notify.addError).not.toHaveBeenCalled();
  });

  it('applique des valeurs par défaut quand le profil est incomplet', () => {
    state.user = { id: 'u1', email: 'x@example.com', name: '', roles: [], status: '' };
    renderPage();
    expect(field('edit-status')).toHaveValue('ACTIVE');
    expect(field('edit-language')).toHaveValue('fr');
    expect(field('edit-timezone')).toHaveValue('Europe/Paris');
    expect(screen.getByTitle('Notifications activées')).toBeChecked();
    expect(screen.getByText('Sauvegarder')).toBeDisabled();
  });

  it('enregistre un client modifié puis redirige vers sa fiche', async () => {
    renderPage();
    change('edit-email', 'jean@example.org');
    fireEvent.change(document.querySelector('input[type="tel"]')!, { target: { value: '+33 7 00 00 00 01' } });
    change('edit-status', 'SUSPENDED');
    change('edit-first-name', 'Jeanne');
    change('edit-last-name', 'Martin');
    change('edit-client-notes', 'À rappeler');
    change('edit-language', 'es');
    change('edit-timezone', 'America/New_York');
    fireEvent.click(screen.getByTitle('Notifications activées'));

    await submit();

    expect(state.updateUser).toHaveBeenCalledTimes(1);
    expect(state.updateUser.mock.calls[0]![0]).toBe('u1');
    const data = sentData();
    expect(data).toMatchObject({
      email: 'jean@example.org',
      roles: ['CUSTOMER'],
      status: 'SUSPENDED',
      clientNotes: 'À rappeler',
      name: 'Jeanne Martin',
      firstName: 'Jeanne',
      lastName: 'Martin',
      preferences: { language: 'es', timezone: 'America/New_York', notifications: true },
    });
    expect(data['phone']).toMatch(/^\+33/);
    expect(data['phone']).not.toBe('+33612345678');
    expect(data).not.toHaveProperty('providerInfo');
    expect(notify.addSuccess).toHaveBeenCalledWith('Utilisateur mis à jour avec succès', 5000);
    await waitFor(() => expect(state.push).toHaveBeenCalledWith('/dashboard/users/u1'));
  });

  it("utilise le nom puis l'email quand prénom ou nom manquent", async () => {
    state.user = { ...customer, firstName: '', lastName: '', name: 'Alias' };
    const { unmount } = renderPage();
    await submit();
    expect(sentData()).toMatchObject({ name: 'Alias', firstName: '', lastName: '' });
    unmount();

    state.updateUser.mockClear();
    state.user = { ...customer, firstName: '', lastName: '', name: '' };
    renderPage();
    await submit();
    expect(sentData()['name']).toBe('jean.dupont@example.com');
  });

  it('signale un échec de mise à jour sans rediriger', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    state.updateUser.mockResolvedValueOnce(null);
    renderPage();
    await submit();
    expect(notify.addError).toHaveBeenCalledWith("Erreur lors de la mise à jour de l'utilisateur", 8000);

    state.updateUser.mockRejectedValueOnce(new Error('Email déjà utilisé'));
    await submit();
    expect(notify.addError).toHaveBeenCalledWith('Email déjà utilisé', 8000);

    state.updateUser.mockRejectedValueOnce('panne');
    await submit();
    expect(notify.addError).toHaveBeenCalledWith(
      "Erreur lors de la mise à jour de l'utilisateur. Veuillez réessayer.",
      8000,
    );
    expect(state.push).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("n'appelle rien sans identifiant dans l'URL", async () => {
    state.params = {};
    renderPage();
    expect(state.fetchUser).not.toHaveBeenCalled();
    await submit();
    expect(state.updateUser).not.toHaveBeenCalled();
  });

  it('affiche « Sauvegarde... » pendant l’enregistrement', () => {
    state.saving = true;
    renderPage();
    expect(screen.getByText('Sauvegarde...')).toBeDisabled();
  });

  it('adapte les sections aux rôles cochés', () => {
    renderPage();
    fireEvent.click(roleBox('PROVIDER'));
    expect(screen.getByText('Informations client (optionnel)')).toBeInTheDocument();
    expect(screen.getByText('Informations prestataire')).toBeInTheDocument();

    fireEvent.click(roleBox('CUSTOMER'));
    expect(screen.queryByText('Notes client', { selector: 'h2' })).not.toBeInTheDocument();
    expect(screen.queryByText('Informations client (optionnel)')).not.toBeInTheDocument();

    fireEvent.click(roleBox('PROVIDER'));
    expect(screen.queryByText('Informations prestataire')).not.toBeInTheDocument();
    expect(screen.getByText('Sauvegarder')).toBeDisabled();
  });

  describe('prestataire', () => {
    it("pré-remplit et enregistre une entreprise", async () => {
      state.user = institution;
      renderPage();
      expect(radio('Entreprise')).toBeChecked();
      expect(field('edit-institution-name')).toHaveValue('Clinique Soleil');
      expect(field('edit-provider-category')).toHaveValue('BTP');
      expect(field('edit-address-country')).toHaveValue('CM');
      expect(screen.getByText('Cardiologie')).toBeInTheDocument();
      expect(field('recommended')).toBeChecked();

      change('edit-institution-name', 'Clinique Lune');
      change('edit-institution-rcs', 'RCS Douala 2');
      change('edit-institution-tva', 'CM-TVA-2');
      change('edit-institution-siret', '22233344400022');
      change('edit-institution-siren', '222333444');
      await submit();

      const data = sentData();
      expect(data).toMatchObject({ name: 'Clinique Lune', firstName: 'Clinique Lune', lastName: '', recommended: true });
      expect(data['providerInfo']).toEqual({
        type: 'INSTITUTION',
        category: 'BTP',
        specialties: ['Cardiologie'],
        recommended: true,
        institution: {
          legalName: 'Clinique Lune',
          registrationNumber: 'RCS Douala 2',
          taxId: 'CM-TVA-2',
          rcs: 'RCS Douala 2',
          siret: '22233344400022',
          siren: '222333444',
        },
        professionalAddress: { street: 'Rue 1', district: 'Bonapriso', city: 'Douala', country: 'CM', postalCode: '' },
      });
    });

    it('lit les anciens champs plats de l’entreprise', () => {
      state.user = {
        ...institution,
        providerInfo: {
          type: 'INSTITUTION',
          institution: { legalName: 'Labo', rcs: 'R1', tva: 'T1', siret: 'S1', siren: 'N1' },
        },
        specialties: ['Analyses'],
        recommended: false,
      };
      renderPage();
      expect(field('edit-institution-rcs')).toHaveValue('R1');
      expect(field('edit-institution-tva')).toHaveValue('T1');
      expect(field('edit-institution-siret')).toHaveValue('S1');
      expect(field('edit-institution-siren')).toHaveValue('N1');
      expect(field('edit-provider-category')).toHaveValue('HEALTH');
      expect(screen.getByText('Analyses')).toBeInTheDocument();
    });

    it('refuse un prestataire sans ville ni pays', async () => {
      state.user = { ...institution, providerInfo: { ...institution.providerInfo, professionalAddress: undefined } };
      renderPage();
      await submit();
      expect(notify.addError).toHaveBeenCalledWith(
        "La ville et le pays de l'adresse professionnelle sont obligatoires pour un prestataire",
        6000,
      );
      expect(state.updateUser).not.toHaveBeenCalled();
    });

    it('saisit un prestataire individuel, ses spécialités et son adresse', async () => {
      state.user = { ...customer, roles: ['PROVIDER'], providerInfo: { type: 'INDIVIDUAL' } };
      renderPage();
      expect(radio('Individuel')).toBeChecked();

      change('edit-individual-first-name', 'Awa');
      change('edit-individual-last-name', 'Diallo');
      change('edit-individual-rcs', 'RCS Dakar 9');
      change('edit-individual-tva', 'SN-9');
      change('edit-individual-siret', '99988877700099');
      change('edit-individual-siren', '999888777');
      change('edit-address-street', 'Avenue 2');
      change('edit-address-city', 'Dakar');
      change('edit-address-country', 'CM');
      change('edit-provider-category', 'EDUCATION');
      fireEvent.click(field('recommended'));

      const input = field('edit-specialty-input');
      const addButton = input.parentElement!.querySelector('button')!;
      fireEvent.click(addButton);
      expect(input.parentElement!.nextElementSibling).toBeNull();
      fireEvent.change(input, { target: { value: '  Maths ' } });
      fireEvent.click(addButton);
      expect(input).toHaveValue('');
      fireEvent.change(input, { target: { value: 'Physique' } });
      fireEvent.keyPress(input, { key: 'a', code: 'KeyA', charCode: 97 });
      expect(input).toHaveValue('Physique');
      fireEvent.keyPress(input, { key: 'Enter', code: 'Enter', charCode: 13 });
      fireEvent.change(input, { target: { value: 'Chimie' } });
      fireEvent.click(addButton);

      const tags = screen.getByText('Maths').parentElement!;
      expect(within(tags).getByText('Physique')).toBeInTheDocument();
      fireEvent.click(within(screen.getByText('Physique')).getByRole('button'));
      expect(screen.queryByText('Physique')).not.toBeInTheDocument();

      await submit();
      const data = sentData();
      expect(data).toMatchObject({ name: 'Jean Dupont', recommended: true });
      expect(data['providerInfo']).toMatchObject({
        type: 'INDIVIDUAL',
        category: 'EDUCATION',
        specialties: ['Maths', 'Chimie'],
        recommended: true,
        individual: {
          firstName: 'Awa',
          lastName: 'Diallo',
          rcs: 'RCS Dakar 9',
          tva: 'SN-9',
          siret: '99988877700099',
          siren: '999888777',
        },
        professionalAddress: { street: 'Avenue 2', city: 'Dakar', country: 'CM' },
      });
      expect(data['providerInfo']).not.toHaveProperty('institution');
    });

    it('bascule du type individuel au type entreprise', () => {
      state.user = institution;
      renderPage();
      fireEvent.click(radio('Individuel'));
      expect(screen.getByText('Informations individuelles')).toBeInTheDocument();
      expect(screen.queryByText('Informations entreprise')).not.toBeInTheDocument();
      fireEvent.click(radio('Entreprise'));
      expect(screen.getByText('Informations entreprise')).toBeInTheDocument();
    });
  });

  describe('client et prestataire', () => {
    const both = {
      ...customer,
      roles: ['CUSTOMER', 'PROVIDER'],
      providerInfo: {
        type: 'INDIVIDUAL',
        individual: { firstName: 'Awa', lastName: 'Diallo' },
        professionalAddress: { city: 'Dakar', country: 'CM' },
      },
    };

    it('privilégie le nom individuel, sinon le nom client, sinon le nom ou l’email', async () => {
      state.user = both;
      const { unmount } = renderPage();
      expect(screen.getByText('Informations client (optionnel)')).toBeInTheDocument();
      change('edit-first-name-2', 'Jeanne');
      change('edit-last-name-2', 'Martin');
      await submit();
      expect(sentData()).toMatchObject({ name: 'Awa Diallo', firstName: 'Awa', lastName: 'Diallo' });
      unmount();

      state.updateUser.mockClear();
      state.user = { ...both, providerInfo: { ...both.providerInfo, individual: {} } };
      const second = renderPage();
      await submit();
      expect(sentData()).toMatchObject({ name: 'Jean Dupont', firstName: 'Jean', lastName: 'Dupont' });
      second.unmount();

      state.updateUser.mockClear();
      state.user = { ...both, firstName: '', lastName: '', name: '', providerInfo: { ...both.providerInfo, individual: {} } };
      renderPage();
      await submit();
      expect(sentData()).toMatchObject({ name: 'jean.dupont@example.com', firstName: '', lastName: '' });
    });

    it("enregistre une entreprise qui est aussi cliente", async () => {
      state.user = { ...both, providerInfo: { ...both.providerInfo, type: 'INSTITUTION' } };
      renderPage();
      change('edit-institution-name', 'Ecole Les Pins');
      await submit();
      expect(sentData()).toMatchObject({ name: 'Ecole Les Pins', firstName: 'Ecole Les Pins', lastName: '' });
      expect(sentData()['providerInfo'].institution).toMatchObject({ legalName: 'Ecole Les Pins', registrationNumber: '' });
    });
  });
});
