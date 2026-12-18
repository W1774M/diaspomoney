/**
 * Modale admin de création d'utilisateur : rôles, informations client,
 * prestataire (individuel ou entreprise), adresse professionnelle, validation,
 * soumission via useCreateUser et fermeture.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createUser, hookState, addSuccess, addError } = vi.hoisted(() => ({
  createUser: vi.fn(),
  hookState: { loading: false },
  addSuccess: vi.fn(),
  addError: vi.fn(),
}));

vi.mock('@/hooks/users', () => ({
  useCreateUser: () => ({ createUser, loading: hookState.loading }),
}));
vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addSuccess, addError }),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Téléphone" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import CreateUserModal from '@/components/users/CreateUserModal';

const fetchMock = vi.mocked(global.fetch);

function renderModal(props: Partial<React.ComponentProps<typeof CreateUserModal>> = {}) {
  const onClose = vi.fn();
  const onSuccess = vi.fn();
  const utils = render(<CreateUserModal isOpen onClose={onClose} onSuccess={onSuccess} {...props} />);
  return { ...utils, onClose, onSuccess };
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const toggleRole = (role: string) => fireEvent.click(screen.getByLabelText(role));
const submit = () => fireEvent.submit(document.getElementById('create-user-form') as HTMLFormElement);

function fillAddress() {
  type('Adresse', 'Rue Njo-Njo');
  type('Quartier', 'Bonapriso');
  type('Ville *', 'Douala');
  type('Code postal', 'BP 1');
  type('Pays *', 'CM');
}

const ADDRESS = { street: 'Rue Njo-Njo', district: 'Bonapriso', city: 'Douala', country: 'CM', postalCode: 'BP 1' };

describe('CreateUserModal', () => {
  beforeEach(() => {
    createUser.mockReset();
    addSuccess.mockReset();
    addError.mockReset();
    hookState.loading = false;
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ countries: [{ iso: 'CM', name: 'Cameroun' }, { iso: 'SN', name: 'Sénégal' }] }),
    } as Response);
    document.body.style.overflow = '';
  });

  it('ne rend rien fermée et libère le scroll', () => {
    const { container } = renderModal({ isOpen: false });
    expect(container).toBeEmptyDOMElement();
    expect(document.body.style.overflow).toBe('');
  });

  it('bloque le scroll ouverte, le libère à la fermeture et réinitialise le formulaire', () => {
    const onClose = vi.fn();
    const { rerender } = render(<CreateUserModal isOpen onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'Nouvel Utilisateur' })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    type('Email *', 'jean@test.fr');
    toggleRole('CUSTOMER');
    expect(screen.getByLabelText('CUSTOMER')).toBeChecked();

    rerender(<CreateUserModal isOpen={false} onClose={onClose} />);
    expect(document.body.style.overflow).toBe('');
    rerender(<CreateUserModal isOpen onClose={onClose} />);
    expect(screen.getByLabelText('Email *')).toHaveValue('');
    expect(screen.getByLabelText('CUSTOMER')).not.toBeChecked();
  });

  it('ferme via Échap, la croix, Annuler et le fond, mais pas en cliquant dans la modale', () => {
    const { onClose } = renderModal();
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(onClose).toHaveBeenCalledTimes(3);

    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(3);
    const backdropContainer = screen.getByRole('dialog').parentElement as HTMLElement;
    fireEvent.click(backdropContainer);
    expect(onClose).toHaveBeenCalledTimes(4);
  });

  it('ne se ferme pas pendant le chargement et affiche « Création... »', () => {
    hookState.loading = true;
    const { onClose } = renderModal();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('dialog').parentElement as HTMLElement);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Création...' })).toBeDisabled();
  });

  it('désactive la création tant qu’aucun rôle n’est coché et gère l’ajout/retrait de rôles', () => {
    renderModal();
    const createButton = screen.getByRole('button', { name: "Créer l'utilisateur" });
    expect(createButton).toBeDisabled();
    expect(screen.queryByText('Informations client')).not.toBeInTheDocument();

    toggleRole('CUSTOMER');
    expect(createButton).toBeEnabled();
    expect(screen.getByText('Informations client')).toBeInTheDocument();

    toggleRole('CUSTOMER');
    expect(createButton).toBeDisabled();
    expect(screen.queryByText('Informations client')).not.toBeInTheDocument();
  });

  describe('validation', () => {
    it('exige email et rôle', () => {
      renderModal();
      submit();
      expect(addError).toHaveBeenCalledWith('Veuillez remplir tous les champs obligatoires (email, rôles)', 6000);
      type('Email *', 'jean@test.fr');
      submit();
      expect(addError).toHaveBeenCalledTimes(2);
      expect(createUser).not.toHaveBeenCalled();
    });

    it('exige prénom et nom pour un client seul', () => {
      renderModal();
      type('Email *', 'jean@test.fr');
      toggleRole('CUSTOMER');
      type('Prénom *', 'Jean');
      submit();
      expect(addError).toHaveBeenCalledWith('Veuillez remplir le prénom et le nom', 6000);
      expect(createUser).not.toHaveBeenCalled();
    });

    it('exige prénom et nom du prestataire individuel puis l’adresse', () => {
      renderModal();
      type('Email *', 'pro@test.fr');
      toggleRole('CUSTOMER');
      toggleRole('PROVIDER');
      type('Prénom', 'Jean');
      type('Nom', 'Dupont');
      submit();
      expect(addError).toHaveBeenLastCalledWith(
        'Pour un prestataire individuel, le prénom et le nom sont obligatoires',
        6000,
      );

      type('Prénom *', 'Jean');
      type('Nom *', 'Dupont');
      type('Ville *', 'Douala');
      submit();
      expect(addError).toHaveBeenLastCalledWith(
        "La ville et le pays de l'adresse professionnelle sont obligatoires pour un prestataire",
        6000,
      );
      expect(createUser).not.toHaveBeenCalled();
    });

    it('exige le nom de l’entreprise sans demander prénom et nom de base', () => {
      renderModal();
      type('Email *', 'clinique@test.fr');
      toggleRole('PROVIDER');
      fireEvent.click(screen.getByLabelText('Entreprise'));
      expect(screen.getByText('Informations entreprise')).toBeInTheDocument();
      expect(screen.queryByText('Informations individuelles')).not.toBeInTheDocument();
      submit();
      expect(addError).toHaveBeenCalledWith("Pour une entreprise, le nom de l'entreprise est obligatoire", 6000);
      expect(createUser).not.toHaveBeenCalled();

      fireEvent.click(screen.getByLabelText('Individuel'));
      expect(screen.getByText('Informations individuelles')).toBeInTheDocument();
      expect(screen.queryByText('Informations entreprise')).not.toBeInTheDocument();
    });
  });

  describe('soumission', () => {
    it('crée un client seul, notifie, rafraîchit puis ferme', async () => {
      createUser.mockResolvedValue({ success: true, user: { id: 'u1', email: 'jean@test.fr' } });
      const { onClose, onSuccess } = renderModal();
      type('Email *', 'jean@test.fr');
      type('Téléphone', '+33612345678');
      toggleRole('CUSTOMER');
      type('Prénom *', 'Jean');
      type('Nom *', 'Dupont');
      fireEvent.click(screen.getByRole('button', { name: "Créer l'utilisateur" }));

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(createUser).toHaveBeenCalledWith({
        email: 'jean@test.fr',
        name: 'Jean Dupont',
        firstName: 'Jean',
        lastName: 'Dupont',
        phone: '+33612345678',
        roles: ['CUSTOMER'],
        status: 'PENDING',
        clientNotes: '',
      });
      expect(addSuccess).toHaveBeenCalledWith(
        "Utilisateur créé avec succès ! Un email d'activation a été envoyé à jean@test.fr",
        8000,
      );
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onSuccess.mock.invocationCallOrder[0]).toBeLessThan(onClose.mock.invocationCallOrder[0] as number);
    });

    it('crée un client prestataire individuel avec spécialités, catégorie, recommandation et adresse', async () => {
      createUser.mockResolvedValue({ success: true, user: { _id: 'u2' } });
      const onClose = vi.fn();
      render(<CreateUserModal isOpen onClose={onClose} />);
      type('Email *', 'pro@test.fr');
      toggleRole('CUSTOMER');
      toggleRole('PROVIDER');
      expect(screen.getByText('Informations client (optionnel)')).toBeInTheDocument();
      expect(screen.getByLabelText('Prénom')).not.toBeRequired();
      type('Prénom *', 'Awa');
      type('Nom *', 'Diallo');
      type('RCS', 'RCS Dakar 1');
      type('TVA', 'SN 1');
      type('SIRET', '111');
      type('SIREN', '222');
      await waitFor(() => expect(screen.getByRole('option', { name: 'Cameroun' })).toBeInTheDocument());
      fillAddress();
      fireEvent.change(screen.getByLabelText('Catégorie *'), { target: { value: 'EDUCATION' } });
      fireEvent.click(screen.getByLabelText('Prestataire recommandé'));

      const specialty = screen.getByPlaceholderText('Ajouter une spécialité');
      fireEvent.change(specialty, { target: { value: '  Pédiatrie  ' } });
      fireEvent.keyPress(specialty, { key: 'Enter', code: 'Enter', charCode: 13 });
      expect(screen.getByText('Pédiatrie')).toBeInTheDocument();
      expect(specialty).toHaveValue('');

      fireEvent.change(specialty, { target: { value: 'Cardiologie' } });
      fireEvent.keyPress(specialty, { key: 'a', code: 'KeyA', charCode: 97 });
      expect(screen.queryByText('Cardiologie')).not.toBeInTheDocument();
      const addButton = specialty.parentElement?.querySelector('button') as HTMLButtonElement;
      fireEvent.click(addButton);
      fireEvent.change(specialty, { target: { value: '   ' } });
      fireEvent.click(addButton);
      fireEvent.change(specialty, { target: { value: 'Temporaire' } });
      fireEvent.click(addButton);
      expect(screen.getByText('Cardiologie')).toBeInTheDocument();

      const removeTemp = screen.getByText('Temporaire').querySelector('button') as HTMLButtonElement;
      fireEvent.click(removeTemp);
      expect(screen.queryByText('Temporaire')).not.toBeInTheDocument();

      submit();
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(createUser).toHaveBeenCalledWith({
        email: 'pro@test.fr',
        name: 'Awa Diallo',
        firstName: 'Awa',
        lastName: 'Diallo',
        phone: '',
        roles: ['CUSTOMER', 'PROVIDER'],
        status: 'PENDING',
        clientNotes: '',
        providerInfo: {
          type: 'INDIVIDUAL',
          category: 'EDUCATION',
          specialties: ['Pédiatrie', 'Cardiologie'],
          recommended: true,
          individual: { firstName: 'Awa', lastName: 'Diallo', rcs: 'RCS Dakar 1', tva: 'SN 1', siret: '111', siren: '222' },
          professionalAddress: ADDRESS,
        },
      });
      expect(addSuccess).toHaveBeenCalledWith(
        "Utilisateur créé avec succès ! Un email d'activation a été envoyé à pro@test.fr",
        8000,
      );
    });

    it('crée un prestataire individuel seul, nommé par sa fiche prestataire', async () => {
      createUser.mockResolvedValue({ success: true, user: { email: 'doc@test.fr' } });
      const { onClose } = renderModal();
      type('Email *', 'doc@test.fr');
      toggleRole('PROVIDER');
      expect(screen.queryByText('Informations client')).not.toBeInTheDocument();
      expect(screen.queryByText('Identité')).not.toBeInTheDocument();
      type('Prénom *', 'Awa');
      type('Nom *', 'Diallo');
      fillAddress();
      submit();

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(addError).not.toHaveBeenCalled();
      expect(createUser).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Awa Diallo',
          firstName: 'Awa',
          lastName: 'Diallo',
          roles: ['PROVIDER'],
          providerInfo: expect.objectContaining({ type: 'INDIVIDUAL', individual: expect.objectContaining({ firstName: 'Awa', lastName: 'Diallo' }) }),
        }),
      );
    });

    it('crée un admin : prénom et nom demandés dans « Identité »', async () => {
      createUser.mockResolvedValue({ success: true, user: { email: 'admin@test.fr' } });
      const { onClose } = renderModal();
      type('Email *', 'admin@test.fr');
      toggleRole('ADMIN');
      expect(screen.getByText('Identité')).toBeInTheDocument();
      submit();
      expect(addError).toHaveBeenCalledWith('Veuillez remplir le prénom et le nom', 6000);

      type('Prénom *', 'Bill');
      type('Nom *', 'Malar');
      submit();
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(createUser).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Bill Malar', firstName: 'Bill', lastName: 'Malar', roles: ['ADMIN'] }),
      );
    });

    it('crée une entreprise avec le nom de l’entreprise comme nom', async () => {
      createUser.mockResolvedValue({ success: true, user: { email: 'clinique@test.fr' } });
      const { onClose } = renderModal();
      type('Email *', 'clinique@test.fr');
      toggleRole('PROVIDER');
      fireEvent.click(screen.getByLabelText('Entreprise'));
      type("Nom de l'entreprise *", 'Clinique Akwa');
      type('RCS', 'RCS-9');
      type('TVA', 'CM-TVA');
      type('SIRET', 'S1');
      type('SIREN', 'S2');
      fillAddress();
      submit();

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(createUser).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Clinique Akwa',
          firstName: 'Clinique Akwa',
          lastName: '',
          providerInfo: expect.objectContaining({
            type: 'INSTITUTION',
            category: 'HEALTH',
            institution: {
              legalName: 'Clinique Akwa',
              registrationNumber: 'RCS-9',
              taxId: 'CM-TVA',
              rcs: 'RCS-9',
              siret: 'S1',
              siren: 'S2',
            },
            professionalAddress: ADDRESS,
          }),
        }),
      );
    });

    it('utilise le SIRET comme numéro d’enregistrement d’une entreprise sans RCS', async () => {
      createUser.mockResolvedValue({ success: true, user: { email: 'clinique@test.fr' } });
      const { onClose } = renderModal();
      type('Email *', 'clinique@test.fr');
      toggleRole('PROVIDER');
      fireEvent.click(screen.getByLabelText('Entreprise'));
      type("Nom de l'entreprise *", 'Clinique Akwa');
      type('SIRET', 'S1');
      fillAddress();
      submit();

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(createUser.mock.calls[0]?.[0].providerInfo.institution).toMatchObject({
        registrationNumber: 'S1',
        taxId: '',
      });
    });

    it('client et prestataire entreprise : nom de l’entreprise et nom de famille client', async () => {
      createUser.mockResolvedValue({ success: true, user: { email: 'mixte@test.fr' } });
      const { onClose } = renderModal();
      type('Email *', 'mixte@test.fr');
      toggleRole('CUSTOMER');
      toggleRole('PROVIDER');
      type('Prénom', 'Jean');
      type('Nom', 'Dupont');
      fireEvent.click(screen.getByLabelText('Entreprise'));
      type("Nom de l'entreprise *", 'Clinique Akwa');
      fillAddress();
      submit();

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(createUser).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Clinique Akwa', firstName: 'Clinique Akwa', lastName: '' }),
      );
    });

    it('signale un doublon, ferme et rafraîchit la liste', async () => {
      createUser.mockResolvedValue({ success: false, error: 'Un utilisateur avec cet email existe déjà' });
      const { onClose, onSuccess } = renderModal();
      type('Email *', 'jean@test.fr');
      toggleRole('CUSTOMER');
      type('Prénom *', 'Jean');
      type('Nom *', 'Dupont');
      submit();

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(addError).toHaveBeenCalledWith('Un utilisateur avec cet email existe déjà', 8000);
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(addSuccess).not.toHaveBeenCalled();
    });

    it('reconnaît le code DUPLICATE_EMAIL même sans callback de succès', async () => {
      createUser.mockResolvedValue({ success: false, error: 'DUPLICATE_EMAIL' });
      const onClose = vi.fn();
      render(<CreateUserModal isOpen onClose={onClose} />);
      type('Email *', 'jean@test.fr');
      toggleRole('CUSTOMER');
      type('Prénom *', 'Jean');
      type('Nom *', 'Dupont');
      submit();
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(addError).toHaveBeenLastCalledWith('DUPLICATE_EMAIL', 8000);
    });

    it('garde la modale ouverte sur une autre erreur, avec message par défaut', async () => {
      createUser.mockResolvedValueOnce({ success: false, error: 'Rôle invalide' });
      createUser.mockResolvedValueOnce({ success: false });
      const { onClose, onSuccess } = renderModal();
      type('Email *', 'jean@test.fr');
      toggleRole('CUSTOMER');
      type('Prénom *', 'Jean');
      type('Nom *', 'Dupont');

      submit();
      await waitFor(() => expect(addError).toHaveBeenCalledWith('Rôle invalide', 8000));
      submit();
      await waitFor(() => expect(addError).toHaveBeenCalledWith("Erreur lors de la création de l'utilisateur", 8000));
      expect(onClose).not.toHaveBeenCalled();
      expect(onSuccess).not.toHaveBeenCalled();
      expect(screen.getByLabelText('Email *')).toHaveValue('jean@test.fr');
    });

    it('affiche le message d’une exception, ou un message générique', async () => {
      createUser.mockRejectedValueOnce(new Error('Réseau indisponible'));
      createUser.mockRejectedValueOnce('boom');
      const { onClose } = renderModal();
      type('Email *', 'jean@test.fr');
      toggleRole('CUSTOMER');
      type('Prénom *', 'Jean');
      type('Nom *', 'Dupont');

      submit();
      await waitFor(() => expect(addError).toHaveBeenCalledWith('Réseau indisponible', 8000));
      submit();
      await waitFor(() =>
        expect(addError).toHaveBeenCalledWith(
          "Erreur lors de la création de l'utilisateur. Veuillez réessayer.",
          8000,
        ),
      );
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});
