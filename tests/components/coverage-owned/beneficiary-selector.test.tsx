/**
 * Sélecteur de bénéficiaires : chargement, vide, erreur, sélection et création.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  beneficiaries: [] as Array<Record<string, unknown>>,
  loading: false,
  error: null as string | null,
  createBeneficiary: vi.fn(),
}));

vi.mock('@/hooks/beneficiaries/useBeneficiaries', () => ({
  useBeneficiaries: () => api,
}));

vi.mock('react-international-phone', () => ({
  PhoneInput: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (valeur: string) => void;
  }) => (
    <input aria-label="Téléphone" value={value} onChange={event => onChange(event.target.value)} />
  ),
}));

import BeneficiarySelector from '@/components/beneficiaries/BeneficiarySelector';

describe('BeneficiarySelector', () => {
  beforeEach(() => {
    api.beneficiaries = [];
    api.loading = false;
    api.error = null;
    api.createBeneficiary.mockReset();
  });

  it('affiche le chargement', () => {
    api.loading = true;
    render(
      <BeneficiarySelector selectedBeneficiaries={[]} onSelectionChange={vi.fn()} />,
    );
    expect(screen.getByText('Chargement...')).toBeInTheDocument();
    expect(screen.queryByText('Aucun bénéficiaire trouvé')).not.toBeInTheDocument();
  });

  it('affiche l état vide et ouvre le formulaire', () => {
    render(
      <BeneficiarySelector selectedBeneficiaries={[]} onSelectionChange={vi.fn()} />,
    );
    expect(screen.getByText('Aucun bénéficiaire trouvé')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter votre premier bénéficiaire' }));
    expect(screen.getByText('Ajouter un nouveau bénéficiaire')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByText('Ajouter un nouveau bénéficiaire')).not.toBeInTheDocument();
  });

  it('affiche l erreur renvoyée par le hook', () => {
    api.error = 'Session expirée';
    render(
      <BeneficiarySelector selectedBeneficiaries={[]} onSelectionChange={vi.fn()} />,
    );
    expect(screen.getByText('Session expirée')).toBeInTheDocument();
    expect(screen.queryByText('Sélectionner les bénéficiaires')).not.toBeInTheDocument();
  });

  it('sélectionne et retire un bénéficiaire riche', () => {
    api.beneficiaries = [
      {
        _id: 'b-1',
        name: 'Awa Diallo',
        relationship: 'Enfant',
        email: 'awa@example.com',
        phone: '0601020304',
        hasAccount: true,
      },
      {
        id: 'b-2',
        name: 'Moussa Diallo',
        relationship: 'Parent',
        hasAccount: false,
      },
      { name: 'Sans identifiant', relationship: 'Autre' },
    ];
    const onSelectionChange = vi.fn();
    render(
      <BeneficiarySelector selectedBeneficiaries={['b-1']} onSelectionChange={onSelectionChange} />,
    );

    expect(screen.getByText('Awa Diallo')).toBeInTheDocument();
    expect(screen.getByText('awa@example.com')).toBeInTheDocument();
    expect(screen.getByText('Compte actif')).toBeInTheDocument();
    expect(screen.getAllByText('Sans compte').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText('Awa Diallo'));
    expect(onSelectionChange).toHaveBeenCalledWith([]);
    fireEvent.click(screen.getByText('Moussa Diallo'));
    expect(onSelectionChange).toHaveBeenCalledWith(['b-1', 'b-2']);
    fireEvent.click(screen.getByText('Sans identifiant'));
    expect(onSelectionChange).toHaveBeenCalledTimes(2);
  });

  it('crée un bénéficiaire, gère un échec puis une réponse sans identifiant', async () => {
    const onSelectionChange = vi.fn();
    const onAddNew = vi.fn();
    api.createBeneficiary.mockResolvedValueOnce({ _id: 'b-9', name: 'Awa Diallo' });
    render(
      <BeneficiarySelector
        selectedBeneficiaries={['b-1']}
        onSelectionChange={onSelectionChange}
        onAddNew={onAddNew}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un nouveau' }));
    fireEvent.change(screen.getByLabelText(/Nom complet/), { target: { value: 'Awa Diallo' } });
    fireEvent.change(screen.getByLabelText('Adresse *'), { target: { value: '1 rue des Lilas' } });
    fireEvent.change(screen.getByLabelText('Ville *'), { target: { value: 'Paris' } });
    fireEvent.change(screen.getByLabelText('Code postal'), { target: { value: '75011' } });
    fireEvent.change(screen.getByLabelText('Pays *'), { target: { value: 'France' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'awa@example.com' } });
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '+33601020304' } });
    fireEvent.change(screen.getByLabelText('Relation *'), { target: { value: 'Enfant' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter et sélectionner' }));

    await waitFor(() => expect(onAddNew).toHaveBeenCalledWith(expect.objectContaining({ _id: 'b-9' })));
    expect(api.createBeneficiary).toHaveBeenCalledWith(
      expect.objectContaining({
        firstName: 'Awa',
        lastName: 'Diallo',
        email: 'awa@example.com',
        phone: '+33601020304',
        relationship: 'CHILD',
        location: expect.objectContaining({ postalCode: '75011', city: 'Paris' }),
      }),
    );
    expect(onSelectionChange).toHaveBeenCalledWith(['b-1', 'b-9']);
    expect(screen.queryByRole('button', { name: 'Ajouter et sélectionner' })).not.toBeInTheDocument();

    api.createBeneficiary.mockRejectedValueOnce(new Error('doublon'));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un nouveau' }));
    fireEvent.change(screen.getByLabelText(/Nom complet/), { target: { value: 'Bo' } });
    fireEvent.change(screen.getByLabelText('Adresse *'), { target: { value: '2 rue' } });
    fireEvent.change(screen.getByLabelText('Ville *'), { target: { value: 'Lyon' } });
    fireEvent.change(screen.getByLabelText('Pays *'), { target: { value: 'France' } });
    fireEvent.change(screen.getByLabelText('Relation *'), { target: { value: 'Autre' } });
    fireEvent.submit(screen.getByLabelText(/Nom complet/).closest('form')!);
    await waitFor(() => expect(api.createBeneficiary).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Ajouter un nouveau bénéficiaire')).toBeInTheDocument();

    api.createBeneficiary.mockResolvedValueOnce(null);
    fireEvent.submit(screen.getByLabelText(/Nom complet/).closest('form')!);
    await waitFor(() => expect(api.createBeneficiary).toHaveBeenCalledTimes(3));
    expect(screen.getByText('Ajouter un nouveau bénéficiaire')).toBeInTheDocument();

    api.createBeneficiary.mockResolvedValueOnce({ name: 'Sans id' });
    fireEvent.change(screen.getByLabelText('Relation *'), { target: { value: 'Ami(e)' } });
    fireEvent.submit(screen.getByLabelText(/Nom complet/).closest('form')!);
    await waitFor(() => expect(onAddNew).toHaveBeenCalledWith({ name: 'Sans id' }));
  });

  it('crée avec champs vides, relation inconnue, sans onAddNew ni form DOM', async () => {
    const onSelectionChange = vi.fn();
    api.createBeneficiary.mockResolvedValueOnce({ id: 'b-empty' });
    const querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(null);
    render(
      <BeneficiarySelector selectedBeneficiaries={[]} onSelectionChange={onSelectionChange} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un nouveau' }));
    fireEvent.submit(screen.getByLabelText(/Nom complet/).closest('form')!);
    await waitFor(() => expect(api.createBeneficiary).toHaveBeenCalled());
    expect(api.createBeneficiary).toHaveBeenCalledWith(
      expect.objectContaining({
        firstName: '',
        lastName: '',
        relationship: 'OTHER',
        location: { address: '', city: '', country: '' },
      }),
    );
    expect(onSelectionChange).toHaveBeenCalledWith(['b-empty']);
    querySpy.mockRestore();
  });
});
