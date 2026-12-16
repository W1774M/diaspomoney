/**
 * Page utilisateurs : accès, statistiques, filtres et suppression.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
}));

const state = vi.hoisted(() => ({
  authorized: true,
  users: [] as Array<Record<string, unknown>>,
  loading: false,
  error: null as string | null,
  refetch: vi.fn() as undefined | ReturnType<typeof vi.fn>,
  opts: undefined as unknown,
  apiStats: null as null | { totalUsers: number; usersToday: number; previousMonthUsers: number },
  statsLoading: false,
  hasActiveFilters: false,
  isDeleting: false,
  deletedId: null as string | null,
  onDeleteSuccess: undefined as undefined | (() => void),
  updateFilter: vi.fn(),
  clearFilters: vi.fn(),
  deleteUser: vi.fn(async (id: string) => {
    state.deletedId = id;
    await state.onDeleteSuccess?.();
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/dashboard/users',
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('@/hooks', () => ({
  useUsers: (opts: unknown) => {
    state.opts = opts;
    return {
      users: state.users,
      loading: state.loading,
      error: state.error,
      refetch: state.refetch,
    };
  },
  useAuthorization: () => ({ isAuthorized: state.authorized }),
}));
vi.mock('@/hooks/users', () => ({
  useUserFilters: (users: unknown[]) => ({
    filteredUsers: users,
    updateFilter: state.updateFilter,
    clearFilters: state.clearFilters,
    hasActiveFilters: state.hasActiveFilters,
  }),
  useUserActions: (onSuccess: () => void) => {
    state.onDeleteSuccess = onSuccess;
    return { deleteUser: state.deleteUser, isDeleting: state.isDeleting };
  },
  useUserStatistics: () => ({ statistics: state.apiStats, loading: state.statsLoading }),
}));
vi.mock('@/components/users/UsersHeader', () => ({
  default: ({ onAddUser }: { onAddUser: () => void }) => (
    <button type="button" onClick={onAddUser}>Nouvel utilisateur</button>
  ),
}));
vi.mock('@/components/users/UsersStatsCards', () => ({
  default: (props: { totalUsers: number; usersToday: number; previousMonthUsers: number }) => (
    <p>{`stats ${props.totalUsers}/${props.usersToday}/${props.previousMonthUsers}`}</p>
  ),
}));
vi.mock('@/components/users/UsersFilters', () => ({
  default: (props: {
    setSearchTerm: (value: string) => void;
    setRoleFilter: (value: string) => void;
    setStatusFilter: (value: string) => void;
  }) => (
    <div>
      <input aria-label="Recherche utilisateurs" onChange={(e) => props.setSearchTerm(e.target.value)} />
      <button type="button" onClick={() => props.setRoleFilter('ADMIN')}>Filtrer admin</button>
      <button type="button" onClick={() => props.setStatusFilter('ACTIVE')}>Filtrer actif</button>
    </div>
  ),
}));
vi.mock('@/components/users/UsersTableModern', () => ({
  default: ({
    users,
    loading,
    onDelete,
    onEdit,
    onView,
    onSendEmail,
    onCall,
  }: {
    users: Array<Record<string, unknown>>;
    loading: boolean;
    onDelete: (id: string) => void;
    onEdit: (id: string) => void;
    onView: (id: string) => void;
    onSendEmail: (user: Record<string, unknown>) => void;
    onCall: (user: Record<string, unknown>) => void;
  }) => (
    <div>
      {loading ? <p>Chargement du tableau</p> : null}
      {users.map((user) => {
        const id = String(user['_id'] || user['id'] || user['email']);
        return (
          <div key={id}>
            <span>{String(user['email'] || id)}</span>
            <button type="button" onClick={() => onView(id)}>Voir {id}</button>
            <button type="button" onClick={() => onEdit(id)}>Modifier {id}</button>
            <button type="button" onClick={() => onDelete(id)}>Supprimer {id}</button>
            <button type="button" onClick={() => onSendEmail(user)}>Email {id}</button>
            <button type="button" onClick={() => onCall(user)}>Appeler {id}</button>
          </div>
        );
      })}
    </div>
  ),
}));
vi.mock('@/components/users/CreateUserModal', () => ({
  default: ({
    isOpen,
    onClose,
    onSuccess,
  }: {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
  }) => (
    <div>
      {isOpen ? <p>modal création</p> : null}
      <button type="button" onClick={onClose}>Fermer création</button>
      <button type="button" onClick={onSuccess}>Création réussie</button>
    </div>
  ),
}));
vi.mock('@/components/ui/ConfirmDialog', () => ({
  default: ({
    isOpen,
    onClose,
    onConfirm,
    isLoading,
  }: {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    isLoading?: boolean;
  }) => (
    <div>
      {isOpen ? <p>dialogue ouvert</p> : <p>dialogue fermé</p>}
      {isLoading ? <p>suppression en cours</p> : null}
      <button type="button" onClick={onClose}>Fermer dialogue</button>
      <button type="button" onClick={onConfirm}>Confirmer suppression</button>
    </div>
  ),
}));

import UsersPage from '@/components/users/UsersPage';
import { logger } from '@/lib/logger';

describe('Page de gestion des utilisateurs', () => {
  beforeEach(() => {
    state.authorized = true;
    state.users = [];
    state.loading = false;
    state.error = null;
    state.refetch = vi.fn();
    state.apiStats = null;
    state.statsLoading = false;
    state.hasActiveFilters = false;
    state.isDeleting = false;
    state.deletedId = null;
    state.opts = undefined;
    state.updateFilter.mockReset();
    state.clearFilters.mockReset();
    state.deleteUser.mockClear();
    nav.router.push.mockReset();
    vi.mocked(logger.error).mockClear();
    vi.mocked(logger.warn).mockClear();
    vi.stubGlobal('open', vi.fn());
  });

  it('refuse l’accès et journalise la tentative', () => {
    state.authorized = false;
    render(<UsersPage />);
    expect(screen.getByRole('heading', { name: 'Accès non autorisé' })).toBeInTheDocument();
    expect(logger.warn).toHaveBeenCalled();
    expect(screen.queryByText('Nouvel utilisateur')).not.toBeInTheDocument();
  });

  it('calcule les statistiques locales, filtre et contacte un utilisateur', () => {
    const today = new Date();
    const previous = new Date();
    previous.setDate(15);
    previous.setMonth(previous.getMonth() - 1);
    state.users = [
      { _id: 'u-today', email: 'today@ex.fr', phone: '0611111111', createdAt: today.toISOString() },
      { _id: 'u-prev', email: 'prev@ex.fr', createdAt: previous.toISOString() },
      { _id: 'u-old', email: 'old@ex.fr', createdAt: '2020-01-01T00:00:00.000Z' },
      { email: 'sans-id@ex.fr' },
      { _id: 'u-nodate', createdAt: null },
    ];
    state.loading = true;
    state.hasActiveFilters = true;
    state.error = 'lecture impossible';

    render(<UsersPage />);
    expect(screen.getByText('stats 5/1/1')).toBeInTheDocument();
    expect(screen.getByText('Chargement du tableau')).toBeInTheDocument();
    expect(logger.error).toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Recherche utilisateurs'), { target: { value: 'awa' } });
    expect(state.updateFilter).toHaveBeenCalledWith('searchTerm', 'awa');
    fireEvent.click(screen.getByRole('button', { name: 'Filtrer admin' }));
    fireEvent.click(screen.getByRole('button', { name: 'Filtrer actif' }));
    expect(state.opts).toMatchObject({ role: 'ADMIN', status: 'ACTIVE', limit: 100 });
    fireEvent.click(screen.getByRole('button', { name: 'Effacer tous les filtres' }));
    expect(state.clearFilters).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Voir u-today' }));
    fireEvent.click(screen.getByRole('button', { name: 'Modifier u-today' }));
    expect(nav.router.push).toHaveBeenCalledWith('/dashboard/users/u-today');
    expect(nav.router.push).toHaveBeenCalledWith('/dashboard/users/u-today/edit');

    fireEvent.click(screen.getByRole('button', { name: 'Email u-today' }));
    fireEvent.click(screen.getByRole('button', { name: 'Appeler u-today' }));
    expect(window.open).toHaveBeenCalledWith('mailto:today@ex.fr');
    expect(window.open).toHaveBeenCalledWith('tel:0611111111');

    fireEvent.click(screen.getByRole('button', { name: 'Email u-nodate' }));
    fireEvent.click(screen.getByRole('button', { name: 'Appeler u-nodate' }));
    expect(window.open).toHaveBeenCalledTimes(2);
  });

  it('affiche les statistiques de l’API et ignore le repli local', () => {
    state.apiStats = { totalUsers: 40, usersToday: 3, previousMonthUsers: 7 };
    state.statsLoading = false;
    state.users = [{ _id: 'u1', email: 'a@b.c', createdAt: new Date().toISOString() }];
    render(<UsersPage />);
    expect(screen.getByText('stats 40/3/7')).toBeInTheDocument();
  });

  it('ouvre la création, supprime un utilisateur et bloque la fermeture pendant l’envoi', async () => {
    state.users = [
      { _id: 'u1', email: 'a@b.c' },
      { email: 'orphelin@ex.fr' },
    ];
    state.refetch = undefined;
    render(<UsersPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Nouvel utilisateur' }));
    expect(screen.getByText('modal création')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer création' }));
    expect(screen.queryByText('modal création')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Création réussie' }));

    fireEvent.click(screen.getByRole('button', { name: 'Confirmer suppression' }));
    expect(state.deleteUser).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer u1' }));
    expect(screen.getByText('dialogue ouvert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer dialogue' }));
    expect(screen.getByText('dialogue fermé')).toBeInTheDocument();

    state.isDeleting = true;
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer u1' }));
    expect(screen.getByText('suppression en cours')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer dialogue' }));
    expect(screen.getByText('dialogue ouvert')).toBeInTheDocument();

    state.isDeleting = false;
    fireEvent.click(screen.getByRole('button', { name: 'Filtrer admin' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer dialogue' }));
    expect(screen.getByText('dialogue fermé')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer u1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer suppression' }));
    await waitFor(() => expect(screen.queryByText('a@b.c')).not.toBeInTheDocument());
    expect(screen.queryByText('orphelin@ex.fr')).not.toBeInTheDocument();
    expect(state.deletedId).toBe('u1');
  });

  it('rafraîchit la liste après une suppression confirmée', async () => {
    state.users = [{ _id: 'u9', email: 'neuf@ex.fr' }];
    state.refetch = vi.fn();
    render(<UsersPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Nouvel utilisateur' }));
    fireEvent.click(screen.getByRole('button', { name: 'Création réussie' }));
    expect(state.refetch).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer u9' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer suppression' }));
    await waitFor(() => expect(state.refetch).toHaveBeenCalledTimes(2), { timeout: 2000 });
  });
});
