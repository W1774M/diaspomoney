/**
 * ComplaintsPage : handlers vue/commentaire/recherche, pluriel, filtres actifs.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockUseAuth,
  mockFetchComplaints,
  mockUpdateFilter,
  mockPush,
  tableProps,
  searchProps,
} = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  mockFetchComplaints: vi.fn(),
  mockUpdateFilter: vi.fn(),
  mockPush: vi.fn(),
  tableProps: { current: null as null | Record<string, unknown> },
  searchProps: { current: null as null | Record<string, unknown> },
}));

vi.mock('@/hooks/auth/useAuth', () => ({ useAuth: () => mockUseAuth() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));

const filtersState = vi.hoisted(() => ({
  filtered: [] as unknown[],
  hasActiveFilters: false,
  searchTerm: '',
}));

vi.mock('@/hooks/complaints', () => ({
  useComplaints: () => ({
    complaints: [{ _id: 'c1' }],
    loading: false,
    error: null,
    fetchComplaints: mockFetchComplaints,
  }),
  useComplaintFilters: () => ({
    filters: { searchTerm: filtersState.searchTerm },
    filteredComplaints: filtersState.filtered,
    availableStatuses: ['OPEN'],
    availableTypes: ['OTHER'],
    availablePriorities: ['LOW'],
    updateFilter: mockUpdateFilter,
    hasActiveFilters: filtersState.hasActiveFilters,
  }),
  useComplaintStats: () => ({ total: 1 }),
}));

vi.mock('@/components/complaints/ComplaintsHeader', () => ({
  default: ({ onNewComplaint }: { onNewComplaint: () => void }) => (
    <button type="button" onClick={onNewComplaint}>
      Nouvelle réclamation
    </button>
  ),
}));
vi.mock('@/components/complaints/ComplaintsSearch', () => ({
  default: (props: { setSearchTerm: (v: string) => void }) => {
    searchProps.current = props as unknown as Record<string, unknown>;
    return (
      <button type="button" onClick={() => props.setSearchTerm('facture')}>
        Chercher
      </button>
    );
  },
}));
vi.mock('@/components/complaints/ComplaintsFilters', () => ({
  default: ({
    onFilterChange,
  }: {
    onFilterChange: (key: string, value: string) => void;
  }) => (
    <button type="button" onClick={() => onFilterChange('status', 'OPEN')}>
      Filtrer statut
    </button>
  ),
}));
vi.mock('@/components/complaints/ComplaintsTable', () => ({
  default: (props: {
    onView: (c: { _id?: string; id?: string }) => void;
    onComment: (c: { _id?: string; id?: string }) => void;
  }) => {
    tableProps.current = props as unknown as Record<string, unknown>;
    return (
      <div>
        <button type="button" onClick={() => props.onView({ _id: 'abc' })}>
          Voir
        </button>
        <button type="button" onClick={() => props.onComment({ id: 'xyz' })}>
          Commenter
        </button>
      </div>
    );
  },
}));
vi.mock('@/components/complaints/ComplaintsStats', () => ({
  default: () => <div>Stats</div>,
}));

import ComplaintsPage from '@/components/complaints/ComplaintsPage';

describe('ComplaintsPage — branches restantes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    filtersState.filtered = [];
    filtersState.hasActiveFilters = false;
    filtersState.searchTerm = '';
    mockUseAuth.mockReturnValue({
      user: { id: 'u1', roles: ['CUSTOMER'], status: 'ACTIVE' },
      isAuthenticated: true,
      isLoading: false,
    });
  });

  it('conjugue au pluriel, signale les filtres et propage recherche/filtre', () => {
    filtersState.filtered = [{ _id: '1' }, { _id: '2' }];
    filtersState.hasActiveFilters = true;
    render(<ComplaintsPage />);
    expect(screen.getByText('2 réclamations trouvées')).toBeInTheDocument();
    expect(screen.getByText('Filtres appliqués')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Chercher' }));
    expect(mockUpdateFilter).toHaveBeenCalledWith('searchTerm', 'facture');
    fireEvent.click(screen.getByRole('button', { name: 'Filtrer statut' }));
    expect(mockUpdateFilter).toHaveBeenCalledWith('status', 'OPEN');
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle réclamation' }));
  });

  it('conjugue au singulier et navigue via _id ou id', () => {
    filtersState.filtered = [{ _id: 'only' }];
    render(<ComplaintsPage />);
    expect(screen.getByText('1 réclamation trouvé')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Voir' }));
    expect(mockPush).toHaveBeenCalledWith('/dashboard/complaints/abc');
    fireEvent.click(screen.getByRole('button', { name: 'Commenter' }));
    expect(mockPush).toHaveBeenCalledWith('/dashboard/complaints/xyz#comments');
  });

  it('ne charge pas sans identifiant utilisateur', () => {
    mockUseAuth.mockReturnValue({
      user: { roles: ['CUSTOMER'], status: 'ACTIVE' },
      isAuthenticated: true,
      isLoading: false,
    });
    render(<ComplaintsPage />);
    expect(mockFetchComplaints).not.toHaveBeenCalled();
  });
});
