/**
 * Outils super-admin : chargement, erreurs et liens configurés ou non.
 */
import { render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/auth', () => ({
  SuperAdminRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

import SuperAdminOutilsPage from '@/app/dashboard/superadmin/outils/page';

const outils = [
  {
    key: 'mongo',
    name: 'Mongo Express',
    description: 'Base documentaire',
    category: 'infra',
    url: 'https://mongo.exemple.fr',
    credentialsHint: 'Coffre infra',
  },
  {
    key: 'portainer',
    name: 'Portainer',
    description: 'Conteneurs',
    category: 'infra',
    url: '/portainer',
  },
  {
    key: 'grafana',
    name: 'Grafana',
    description: 'Tableaux de bord',
    category: 'monitoring',
    url: null,
    envVar: 'MONITORING_DOMAIN',
  },
  {
    key: 'stripe',
    name: 'Stripe',
    description: 'Paiements',
    category: 'services',
    url: 'https://dashboard.stripe.com',
  },
];

function reponse(body: unknown, ok = true, status = ok ? 200 : 500) {
  return Promise.resolve({
    ok,
    status,
    json: async () => body,
  } as Response);
}

describe('Page des outils super-admin', () => {
  beforeEach(() => {
    vi.mocked(fetch).mockReset();
  });

  it('affiche le chargement puis les outils par catégorie', async () => {
    const enAttente: Array<(valeur: Response) => void> = [];
    let prete: Response | undefined;
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise(resolve => {
          // Strict Mode / re-fetch : résoudre tout de suite si la réponse est déjà prête,
          // sinon empiler pour le déblocage unique ci-dessous.
          if (prete) {
            resolve(prete);
            return;
          }
          enAttente.push(resolve);
        }),
    );
    render(<SuperAdminOutilsPage />);
    expect(screen.getByText('Chargement…')).toBeInTheDocument();
    await waitFor(() => expect(enAttente.length).toBeGreaterThan(0));
    prete = await reponse({ tools: outils });
    enAttente.splice(0).forEach(resolve => resolve(prete as Response));
    // Strict Mode : tout fetch ultérieur reçoit la même réponse.
    vi.mocked(fetch).mockImplementation(() => Promise.resolve(prete as Response));

    expect(
      await screen.findByRole('heading', { name: 'Infrastructure & base de données' }, { timeout: 10000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Monitoring' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Services externes' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Code & déploiement' })).not.toBeInTheDocument();

    const externe = screen.getByRole('link', { name: /Mongo Express/ });
    expect(externe).toHaveAttribute('href', 'https://mongo.exemple.fr');
    expect(externe).toHaveAttribute('target', '_blank');
    expect(screen.getByText('Coffre infra')).toBeInTheDocument();

    const interne = screen.getByRole('link', { name: /Portainer/ });
    expect(interne).toHaveAttribute('href', '/portainer');
    expect(interne).not.toHaveAttribute('target');

    expect(screen.getByText('Grafana')).toBeInTheDocument();
    expect(screen.getByText('MONITORING_DOMAIN')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Grafana/ })).not.toBeInTheDocument();
  });

  it('affiche les différentes formes d erreur', async () => {
    vi.mocked(fetch).mockImplementation(() => reponse({ error: { message: 'Interdit' } }, false, 403));
    const vue = render(<SuperAdminOutilsPage />);
    expect(await screen.findByText('Interdit')).toBeInTheDocument();
    vue.unmount();

    vi.mocked(fetch).mockImplementation(() => reponse({ error: 'Jeton expiré' }, false, 401));
    const deuxieme = render(<SuperAdminOutilsPage />);
    expect(await screen.findByText('Jeton expiré')).toBeInTheDocument();
    deuxieme.unmount();

    vi.mocked(fetch).mockImplementation(() =>
      Promise.resolve({ ok: false, status: 502, json: async () => { throw new Error('illisible'); } } as unknown as Response),
    );
    const troisieme = render(<SuperAdminOutilsPage />);
    expect(await screen.findByText('Erreur 502')).toBeInTheDocument();
    troisieme.unmount();

    vi.mocked(fetch).mockRejectedValue(new Error('coupure'));
    render(<SuperAdminOutilsPage />);
    expect(await screen.findByText('coupure')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Chargement…')).not.toBeInTheDocument());
  });
});
