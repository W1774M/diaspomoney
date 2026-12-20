/**
 * Branches supplémentaires de app/dashboard/services/page.tsx
 * (annulation confirm, filtre pack, segment _id).
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Service, ServiceOption } from '@/hooks/services';

const notify = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  addWarning: vi.fn(),
  addInfo: vi.fn(),
}));
const state = vi.hoisted(() => ({
  roles: ['ADMIN'] as string[],
  confirm: false,
  services: [] as unknown[],
  options: [] as unknown[],
  refetchServices: vi.fn(async () => {}),
  refetchOptions: vi.fn(async () => {}),
}));

vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('@/components/ui/ConfirmProvider', () => ({ useConfirm: () => async () => state.confirm }));
vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u1', roles: state.roles } }),
}));
vi.mock('@/hooks/services', () => ({
  useServices: () => ({
    services: state.services,
    loading: false,
    error: null,
    refetch: state.refetchServices,
  }),
  useServiceOptions: () => ({
    options: state.options,
    loading: false,
    error: null,
    refetch: state.refetchOptions,
  }),
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));
vi.mock('../../../app/dashboard/services/_components/modals/ServiceFormModal', () => ({
  default: () => null,
}));
vi.mock('../../../app/dashboard/services/_components/modals/OptionFormModal', () => ({
  default: () => null,
}));
vi.mock('../../../app/dashboard/services/_components/modals/PackFormModal', () => ({
  default: () => null,
}));

import ServicesManagementPage from '../../../app/dashboard/services/page';

function svc(id: string, extra: Partial<Service> = {}): Service {
  return {
    id,
    _id: `mongo-${id}`,
    category: 'HEALTH',
    label: `Service ${id}`,
    description: `Description ${id}`,
    price: 50,
    isActive: true,
    important: false,
    optional: false,
    ...extra,
  };
}

function opt(id: string, extra: Partial<ServiceOption> = {}): ServiceOption {
  return {
    id,
    category: 'HEALTH',
    label: `Option ${id}`,
    description: `Détail ${id}`,
    price: 10,
    optional: true,
    isActive: true,
    ...extra,
  };
}

describe('Services page — branches supplémentaires', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.confirm = false;
    state.roles = ['ADMIN'];
    state.services = [svc('h', { important: true }), svc('e', { category: 'EDUCATION' })];
    state.options = [opt('o1')];
    Object.defineProperty(window, 'scrollTo', { configurable: true, value: vi.fn() });
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: [], codes: [] }),
      text: async () => '{}',
    } as Response);
  });

  it('n’appelle pas DELETE si la confirmation est refusée', async () => {
    const fetchMock = vi.mocked(global.fetch);
    fetchMock.mockClear();
    render(<ServicesManagementPage />);
    await act(async () => {
      fireEvent.click(screen.getAllByTitle('Supprimer')[0]!);
    });
    expect(
      fetchMock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'DELETE'),
    ).toBe(false);
    expect(notify.addSuccess).not.toHaveBeenCalled();
  });

  it('filtre les packs par catégorie et utilise le segment mongo-_id', async () => {
    const packs = [
      {
        id: 'p1',
        _id: 'mongo-p1',
        label: 'Pack santé',
        description: 'Soins',
        category: 'HEALTH',
        serviceIds: ['h'],
        isActive: true,
      },
      {
        id: 'p2',
        label: 'Pack école',
        category: 'EDUCATION',
        serviceIds: ['e'],
        isActive: true,
      },
    ];
    vi.mocked(global.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/packs') && (!init?.method || init.method === 'GET')) {
        return {
          ok: true,
          json: async () => ({ success: true, data: packs }),
          text: async () => '',
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({ success: true }),
        text: async () => '',
      } as Response;
    });

    render(<ServicesManagementPage />);
    fireEvent.click(screen.getByRole('button', { name: /Packs/ }));
    expect(await screen.findByText('Pack santé')).toBeInTheDocument();

    const filter = screen.getByTitle('Filtrer par catégorie');
    fireEvent.change(filter, { target: { value: 'EDUCATION' } });
    expect(screen.getByText('Pack école')).toBeInTheDocument();
    expect(screen.queryByText('Pack santé')).not.toBeInTheDocument();

    state.confirm = true;
    const table = screen.getByRole('table', { name: 'Liste des packs' });
    await act(async () => {
      fireEvent.click(within(table).getAllByTitle('Supprimer')[0]!);
    });
    await waitFor(() =>
      expect(
        vi.mocked(global.fetch).mock.calls.some(
          (c) => String(c[0]).includes('/api/packs/') && (c[1] as RequestInit)?.method === 'DELETE',
        ),
      ).toBe(true),
    );
  });

  it('signale une association ou une suppression sans message d’erreur', async () => {
    state.confirm = true;
    vi.mocked(global.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/api/services/associations') || method === 'DELETE') {
        throw new Error('');
      }
      return {
        ok: true,
        json: async () => ({ success: true, data: [], codes: [] }),
        text: async () => '',
      } as Response;
    });

    render(<ServicesManagementPage />);
    fireEvent.click(screen.getByRole('button', { name: /Associations/ }));
    fireEvent.change(screen.getByTitle('Sélectionner un service'), { target: { value: 'h' } });
    fireEvent.change(screen.getByTitle('Sélectionner une option'), { target: { value: 'o1' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Associer' }));
    });
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'association"),
    );

    fireEvent.click(screen.getByRole('button', { name: /Services \(/ }));
    await act(async () => {
      fireEvent.click(screen.getAllByTitle('Supprimer')[0]!);
    });
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la suppression'),
    );

    fireEvent.click(screen.getByRole('button', { name: /Options \(/ }));
    await act(async () => {
      fireEvent.click(screen.getAllByTitle('Supprimer')[0]!);
    });
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la suppression'),
    );
  });

  it('préremplit une date de début, détaille la suppression mobile et ignore un statut refusé', async () => {
    state.confirm = true;
    const codes = [
      {
        _id: 'plein',
        label: 'PLEIN',
        percentage: 20,
        validFrom: '2026-06-15T12:00:00.000Z',
        validUntil: '2026-12-31T12:00:00.000Z',
        maxUsage: 5,
        usageCount: 1,
        status: 'valid',
        calculatedStatus: 'valid',
      },
    ];
    let deleteBody: Record<string, unknown> = { success: false, message: 'refusé carte' };
    vi.mocked(global.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (method === 'GET' && url.includes('/api/promotion-codes')) {
        return {
          ok: true,
          json: async () => ({ success: true, codes }),
          text: async () => '',
        } as Response;
      }
      if (method === 'DELETE') {
        return {
          ok: true,
          json: async () => deleteBody,
          text: async () => '',
        } as Response;
      }
      if (method === 'PATCH') {
        return {
          ok: true,
          json: async () => ({ success: false }),
          text: async () => '',
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({ success: true, codes }),
        text: async () => '',
      } as Response;
    });

    render(<ServicesManagementPage />);
    fireEvent.click(screen.getByRole('button', { name: /Codes promotionnels/ }));
    expect(await screen.findAllByText('PLEIN')).toHaveLength(2);

    const cards = document.querySelector('.md\\:hidden') as HTMLElement;
    fireEvent.click(within(cards).getByRole('button', { name: /^Modifier$/ }));
    expect(document.getElementById('services-valid-from')).toHaveValue('2026-06-15');
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));

    await act(async () => {
      fireEvent.click(within(cards).getByRole('button', { name: /^Supprimer$/ }));
    });
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('refusé carte'));

    deleteBody = { success: false };
    await act(async () => {
      fireEvent.click(within(cards).getByRole('button', { name: /^Supprimer$/ }));
    });
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la suppression'),
    );

    fireEvent.click(within(cards).getByRole('button', { name: /^Modifier$/ }));
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Statut'), { target: { value: 'expired' } });
    });
    await waitFor(() =>
      expect(
        vi.mocked(global.fetch).mock.calls.some(
          (call) =>
            String(call[0]).includes('/api/promotion-codes/plein') &&
            (call[1] as RequestInit | undefined)?.method === 'PATCH',
        ),
      ).toBe(true),
    );
    expect(notify.addSuccess).not.toHaveBeenCalledWith('Statut mis à jour');
  });
});
