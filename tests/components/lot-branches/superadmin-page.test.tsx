/**
 * Tableau super admin : santé de la plateforme.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
  user: null as { id?: string; name?: string } | null,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/dashboard/superadmin',
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: nav.user }),
}));
vi.mock('@/components/auth', () => ({
  SuperAdminRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/dashboard/DashboardHeader', () => ({
  default: ({ userName, subtitle }: { userName: string; subtitle: string }) => (
    <header>
      <h1>{userName}</h1>
      <p>{subtitle}</p>
    </header>
  ),
}));
vi.mock('@/components/dashboard/DashboardSwitcher', () => ({
  default: () => <div>sélecteur de tableau de bord</div>,
}));
vi.mock('@/components/dashboard/RoleSpecificStats', () => ({
  default: (props: { userId?: string }) => <p>stats-role {props.userId ?? 'aucun'}</p>,
}));

import SuperAdminDashboardPage from '@/app/dashboard/superadmin/page';

const fetchMock = vi.mocked(global.fetch);

function health(partial: Record<string, unknown> = {}) {
  return {
    status: 'healthy',
    timestamp: '2026-06-01T10:00:00.000Z',
    version: '2.4.0',
    uptime: 90.6,
    services: {
      database: { status: 'connected', responseTime: 12, host: 'db.local', name: 'diaspo' },
      redis: { status: 'connected', responseTime: 4 },
    },
    metrics: { totalRequests: 20, errorRate: 0.015, averageResponseTime: 42.4, activeAlerts: 2 },
    alerts: [
      { id: 'a1', severity: 'warning', message: 'Latence élevée', timestamp: '2026-06-01T10:00:00.000Z' },
    ],
    ...partial,
  };
}

function ok(body: unknown): Response {
  return { ok: true, json: async () => body } as Response;
}

describe('Tableau de bord super admin', () => {
  beforeEach(() => {
    nav.user = { id: 'sa-1', name: 'Awa' };
    fetchMock.mockReset();
  });

  it('charge la santé, rafraîchit et couvre les statuts', async () => {
    let resolveFetch: (value: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise((resolve) => {
      resolveFetch = resolve as (value: Response) => void;
    }));
    const view = render(<SuperAdminDashboardPage />);
    expect(screen.getByRole('heading', { name: 'Awa' })).toBeInTheDocument();
    expect(screen.getByText('stats-role sa-1')).toBeInTheDocument();
    expect(screen.getByText('sélecteur de tableau de bord')).toBeInTheDocument();
    expect(await screen.findByText('Chargement…')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Métriques/ })).toHaveAttribute('href', '/api/monitoring/metrics');

    await act(async () => {
      resolveFetch(ok(health()));
    });
    expect(await screen.findByText('OK')).toBeInTheDocument();
    expect(screen.getByText('Version: 2.4.0')).toBeInTheDocument();
    expect(screen.getByText('Uptime: 91s')).toBeInTheDocument();
    expect(screen.getByText('12ms • db.local')).toBeInTheDocument();
    expect(screen.getAllByText('connected').length).toBeGreaterThan(1);
    expect(screen.getByText('4ms')).toBeInTheDocument();
    expect(screen.getByText('1.50%')).toBeInTheDocument();
    expect(screen.getByText('42ms')).toBeInTheDocument();
    expect(screen.getByText('Latence élevée')).toBeInTheDocument();
    expect(screen.getByText('warning')).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce(ok(health({
      status: 'degraded',
      services: { database: { status: 'slow' } },
      alerts: [],
    })));
    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    expect(await screen.findByText('Dégradé')).toBeInTheDocument();
    expect(screen.getByText('disconnected')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.queryByText('Latence élevée')).not.toBeInTheDocument();

    fetchMock.mockResolvedValueOnce(ok(health({
      status: 'unhealthy',
      services: { database: { status: 'down', responseTime: 0 }, redis: { status: 'down' } },
      alerts: [{ id: 'a2', severity: 'critical', message: 'Base arrêtée', timestamp: '2026-06-02T08:00:00.000Z' }],
    })));
    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    expect(await screen.findByText('KO')).toBeInTheDocument();
    expect(screen.getByText('Base arrêtée')).toBeInTheDocument();

    nav.user = null;
    view.rerender(<SuperAdminDashboardPage />);
    expect(screen.getByRole('heading', { name: 'Super Admin' })).toBeInTheDocument();
    expect(screen.getByText('stats-role aucun')).toBeInTheDocument();

    nav.user = { name: '' };
    view.rerender(<SuperAdminDashboardPage />);
    expect(screen.getByRole('heading', { name: 'Super Admin' })).toBeInTheDocument();
  });

  it('affiche les erreurs de santé', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      text: async () => 'service down',
    } as Response);
    const view = render(<SuperAdminDashboardPage />);
    expect(await screen.findByText('service down')).toBeInTheDocument();
    expect(screen.getByText('Aucune donnée.')).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => {
        throw new Error('illisible');
      },
    } as unknown as Response);
    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    expect(await screen.findByText('Erreur health (500)')).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw 'boom';
      },
    } as unknown as Response);
    fireEvent.click(screen.getByRole('button', { name: /Rafraîchir/ }));
    expect(await screen.findByText('Erreur inconnue')).toBeInTheDocument();
    view.unmount();
  });
});
