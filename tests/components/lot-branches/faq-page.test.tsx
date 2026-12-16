/**
 * FAQ selon le rôle : recherche, catégories et réponses.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
  user: null as { roles?: string[] } | null,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/dashboard/settings/faq',
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: nav.user }),
}));
vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

import FAQPage from '@/app/dashboard/settings/faq/page';

describe('Page FAQ', () => {
  beforeEach(() => {
    nav.user = null;
  });

  it('affiche la FAQ client sans rôle, la filtre et déplie une réponse', () => {
    const view = render(<FAQPage />);
    expect(screen.getByText('CUSTOMER')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Comment prendre un rendez-vous ?' })).toBeInTheDocument();

    nav.user = { roles: [] };
    view.rerender(<FAQPage />);
    expect(screen.getByText('CUSTOMER')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Comment prendre un rendez-vous ?' }));
    expect(screen.getByText(/sélectionnez un prestataire/)).toBeInTheDocument();
    expect(screen.getAllByText('Réservation').length).toBeGreaterThan(1);
    fireEvent.click(screen.getByRole('button', { name: 'Comment prendre un rendez-vous ?' }));
    expect(screen.queryByText(/sélectionnez un prestataire/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Rechercher dans la FAQ...'), { target: { value: 'FACTURE' } });
    expect(screen.getByRole('button', { name: 'Comment payer pour un service ?' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Comment prendre un rendez-vous ?' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filtrer par catégorie'), { target: { value: 'Paiement' } });
    expect(screen.getByRole('button', { name: 'Comment payer pour un service ?' })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Rechercher dans la FAQ...'), { target: { value: 'rendez-vous' } });
    expect(screen.getByRole('heading', { name: 'Aucune question trouvée' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filtrer par catégorie'), { target: { value: '' } });
    fireEvent.change(screen.getByPlaceholderText('Rechercher dans la FAQ...'), { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Comment gérer mes bénéficiaires ?' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Contacter le support' })).toHaveAttribute('href', '/dashboard/settings/support');
  });

  it('choisit la FAQ du rôle le plus élevé', () => {
    nav.user = { roles: ['SUPERADMIN'] };
    const view = render(<FAQPage />);
    expect(screen.getByText('ADMIN')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Comment gérer les utilisateurs de la plateforme ?' })).toBeInTheDocument();

    nav.user = { roles: ['ADMIN', 'CSM'] };
    view.rerender(<FAQPage />);
    expect(screen.getByText('ADMIN')).toBeInTheDocument();

    nav.user = { roles: ['CSM', 'PROVIDER'] };
    view.rerender(<FAQPage />);
    expect(screen.getByRole('button', { name: 'Comment suivre les prestataires ?' })).toBeInTheDocument();

    nav.user = { roles: ['PROVIDER'] };
    view.rerender(<FAQPage />);
    expect(screen.getByRole('button', { name: 'Comment ajouter mes disponibilités ?' })).toBeInTheDocument();

    nav.user = { roles: ['CUSTOMER'] };
    view.rerender(<FAQPage />);
    expect(screen.getByRole('button', { name: 'Comment prendre un rendez-vous ?' })).toBeInTheDocument();

    nav.user = { roles: ['BENEFICIARY'] };
    view.rerender(<FAQPage />);
    expect(screen.getByRole('button', { name: 'Comment voir mes services à venir ?' })).toBeInTheDocument();

    nav.user = { roles: ['INVITE'] };
    view.rerender(<FAQPage />);
    expect(screen.getByRole('button', { name: 'Comment prendre un rendez-vous ?' })).toBeInTheDocument();
  });
});
