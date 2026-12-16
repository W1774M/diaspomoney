/**
 * Page bénéficiaires : liste, formulaire et suppression.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  filtered: [] as Array<Record<string, unknown>>,
  loading: false,
  error: null as string | null,
  hasActiveFilters: false,
  filters: { searchTerm: '' },
  relationships: ['CHILD', 'PARENT'],
  confirm: true,
  payload: {} as Record<string, unknown>,
  create: vi.fn(async () => ({ id: 'new' })),
  update: vi.fn(async () => ({ id: 'upd' })),
  remove: vi.fn(async () => true),
  updateFilter: vi.fn(),
  clearFilters: vi.fn(),
}));

vi.mock('@/components/ui/ConfirmProvider', () => ({
  useConfirm: () => async () => state.confirm,
}));
vi.mock('@/hooks/beneficiaries/useBeneficiaries', () => ({
  useBeneficiaries: () => ({
    beneficiaries: state.filtered,
    loading: state.loading,
    error: state.error,
    createBeneficiary: state.create,
    updateBeneficiary: state.update,
    deleteBeneficiary: state.remove,
  }),
}));
vi.mock('@/hooks/beneficiaries', () => ({
  useBeneficiaryFilters: () => ({
    filters: state.filters,
    filteredBeneficiaries: state.filtered,
    availableRelationships: state.relationships,
    updateFilter: state.updateFilter,
    clearFilters: state.clearFilters,
    hasActiveFilters: state.hasActiveFilters,
  }),
}));
vi.mock('@/components/beneficiaries/BeneficiariesHeader', () => ({
  default: ({ onAddBeneficiary }: { onAddBeneficiary: () => void }) => (
    <button type="button" onClick={onAddBeneficiary}>Ajouter un bénéficiaire</button>
  ),
}));
vi.mock('@/components/beneficiaries/BeneficiariesSearch', () => ({
  default: ({ setSearchTerm }: { searchTerm: string; setSearchTerm: (value: string) => void }) => (
    <input aria-label="Recherche bénéficiaires" onChange={(event) => setSearchTerm(event.target.value)} />
  ),
}));
vi.mock('@/components/beneficiaries/BeneficiariesFilters', () => ({
  default: ({
    onFilterChange,
  }: {
    onFilterChange: (key: string, value: string) => void;
  }) => (
    <button type="button" onClick={() => onFilterChange('relationship', 'CHILD')}>
      Changer le filtre
    </button>
  ),
}));
vi.mock('@/components/beneficiaries/BeneficiariesTable', () => ({
  default: ({
    beneficiaries,
    loading,
    error,
    onEdit,
    onDelete,
  }: {
    beneficiaries: Array<Record<string, unknown>>;
    loading: boolean;
    error: string | null;
    onEdit: (beneficiary: Record<string, unknown>) => void;
    onDelete: (id: string) => void;
  }) => (
    <div>
      {loading ? <p>Chargement des bénéficiaires</p> : null}
      {error ? <p>{error}</p> : null}
      {beneficiaries.map((beneficiary) => (
        <div key={String(beneficiary['_id'] || beneficiary['id'] || beneficiary['firstName'])}>
          <span>{String(beneficiary['firstName'])}</span>
          <button type="button" onClick={() => onEdit(beneficiary)}>
            Modifier {String(beneficiary['firstName'])}
          </button>
          <button type="button" onClick={() => onDelete(String(beneficiary['_id'] || beneficiary['id'] || ''))}>
            Supprimer {String(beneficiary['firstName'])}
          </button>
        </div>
      ))}
    </div>
  ),
}));
vi.mock('@/components/beneficiaries/BeneficiaryForm', () => ({
  default: ({
    beneficiary,
    onSubmit,
    onCancel,
    isSubmitting,
  }: {
    beneficiary?: { firstName?: string } | null;
    onSubmit: (data: Record<string, unknown>) => void;
    onCancel: () => void;
    isSubmitting: boolean;
  }) => (
    <div>
      <p>{beneficiary ? `édition ${beneficiary.firstName}` : 'création'}</p>
      <p>{isSubmitting ? 'en cours' : 'prêt'}</p>
      <button type="button" onClick={() => onSubmit(state.payload)}>Valider le formulaire</button>
      <button type="button" onClick={onCancel}>Annuler le formulaire</button>
    </div>
  ),
}));

import BeneficiariesPage from '@/components/beneficiaries/BeneficiariesPage';

const fullLocation = {
  address: '1 rue',
  city: 'Dakar',
  country: 'Sénégal',
  postalCode: '11000',
};

describe('Page des bénéficiaires', () => {
  beforeEach(() => {
    state.filtered = [];
    state.loading = false;
    state.error = null;
    state.hasActiveFilters = false;
    state.confirm = true;
    state.payload = {};
    state.create.mockReset();
    state.create.mockResolvedValue({ id: 'new' });
    state.update.mockReset();
    state.update.mockResolvedValue({ id: 'upd' });
    state.remove.mockReset();
    state.remove.mockResolvedValue(true);
    state.updateFilter.mockReset();
    state.clearFilters.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('accorde le singulier, le pluriel, le chargement et l’erreur', () => {
    state.loading = true;
    state.error = 'Impossible de charger';
    const view = render(<BeneficiariesPage />);
    expect(screen.getByRole('heading', { name: '0 bénéficiaires trouvés' })).toBeInTheDocument();
    expect(screen.getByText('Chargement des bénéficiaires')).toBeInTheDocument();
    expect(screen.getByText('Impossible de charger')).toBeInTheDocument();
    view.unmount();

    state.loading = false;
    state.error = null;
    state.filtered = [{ _id: 'b1', firstName: 'Awa' }];
    const one = render(<BeneficiariesPage />);
    expect(screen.getByRole('heading', { name: '1 bénéficiaire trouvé' })).toBeInTheDocument();
    one.unmount();

    state.filtered = [{ _id: 'b1', firstName: 'Awa' }, { _id: 'b2', firstName: 'Moussa' }];
    render(<BeneficiariesPage />);
    expect(screen.getByRole('heading', { name: '2 bénéficiaires trouvés' })).toBeInTheDocument();
  });

  it('filtre, efface et annule une suppression', async () => {
    state.filtered = [{ _id: 'b1', firstName: 'Awa' }];
    state.hasActiveFilters = true;
    state.confirm = false;
    render(<BeneficiariesPage />);

    fireEvent.change(screen.getByLabelText('Recherche bénéficiaires'), { target: { value: 'awa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Changer le filtre' }));
    fireEvent.click(screen.getByRole('button', { name: 'Effacer' }));
    expect(state.updateFilter).toHaveBeenCalledWith('searchTerm', 'awa');
    expect(state.updateFilter).toHaveBeenCalledWith('relationship', 'CHILD');
    expect(state.clearFilters).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Awa' }));
    await waitFor(() => expect(state.remove).not.toHaveBeenCalled());
  });

  it('crée, modifie et supprime un bénéficiaire', async () => {
    state.filtered = [
      { _id: 'b1', id: 'b1', firstName: 'Awa' },
      { firstName: 'Sans' },
    ];
    let resolveCreate: (value: unknown) => void = () => {};
    state.create.mockImplementation(() => new Promise((resolve) => {
      resolveCreate = resolve as (value: unknown) => void;
    }));
    render(<BeneficiariesPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un bénéficiaire' }));
    expect(screen.getByText('création')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler le formulaire' }));
    expect(screen.queryByText('création')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un bénéficiaire' }));
    state.payload = {
      firstName: 'Awa',
      lastName: 'Diop',
      relationship: 'CHILD',
      email: 'awa@ex.fr',
      phone: '+221',
      location: fullLocation,
    };
    fireEvent.click(screen.getByRole('button', { name: 'Valider le formulaire' }));
    expect(await screen.findByText('en cours')).toBeInTheDocument();
    await act(async () => {
      resolveCreate(null);
    });
    expect(screen.getByText('création')).toBeInTheDocument();

    state.create.mockResolvedValue({ id: 'new' });
    fireEvent.click(screen.getByRole('button', { name: 'Valider le formulaire' }));
    await waitFor(() => expect(screen.queryByText('création')).not.toBeInTheDocument());
    expect(state.create).toHaveBeenCalledWith({
      firstName: 'Awa',
      lastName: 'Diop',
      relationship: 'CHILD',
      location: fullLocation,
      email: 'awa@ex.fr',
      phone: '+221',
    });

    state.payload = { firstName: 'Awa', location: { address: '', city: 'Dakar', country: 'SN' } };
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un bénéficiaire' }));
    fireEvent.click(screen.getByRole('button', { name: 'Valider le formulaire' }));
    await waitFor(() => expect(console.error).toHaveBeenCalledWith('Localisation incomplète'));

    state.payload = { relationship: undefined, location: { address: '1', city: 'D', country: 'C' } };
    fireEvent.click(screen.getByRole('button', { name: 'Valider le formulaire' }));
    await waitFor(() => expect(state.create).toHaveBeenCalledWith(expect.objectContaining({
      firstName: '',
      lastName: '',
      relationship: 'OTHER',
    })));

    state.create.mockRejectedValueOnce(new Error('panne'));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un bénéficiaire' }));
    fireEvent.click(screen.getByRole('button', { name: 'Valider le formulaire' }));
    await waitFor(() => expect(console.error).toHaveBeenCalledWith('Erreur lors de la soumission:', expect.any(Error)));
    expect(screen.getByText('prêt')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Annuler le formulaire' }));
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Awa' }));
    expect(screen.getByText('édition Awa')).toBeInTheDocument();
    state.payload = { firstName: 'Awa', lastName: 'Diop', relationship: 'PARENT', location: fullLocation };
    state.update.mockResolvedValueOnce(undefined as unknown as { id: string });
    fireEvent.click(screen.getByRole('button', { name: 'Valider le formulaire' }));
    await waitFor(() => expect(state.update).toHaveBeenCalledWith('b1', state.payload));
    expect(screen.getByText('édition Awa')).toBeInTheDocument();

    state.update.mockResolvedValueOnce({ id: 'upd' });
    fireEvent.click(screen.getByRole('button', { name: 'Valider le formulaire' }));
    await waitFor(() => expect(screen.queryByText('édition Awa')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Modifier Sans' }));
    fireEvent.click(screen.getByRole('button', { name: 'Valider le formulaire' }));
    await waitFor(() => expect(console.error).toHaveBeenCalledWith('ID de bénéficiaire manquant'));

    state.confirm = true;
    state.filtered = [{ _id: 'b1', firstName: 'Awa' }];
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Awa' }));
    await waitFor(() => expect(state.remove).toHaveBeenCalledWith('b1'));
  });
});
