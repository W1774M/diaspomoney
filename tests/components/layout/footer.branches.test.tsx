/**
 * Pied de page : liens, icônes sociales, className optionnelle.
 */
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/ui/Logo', () => ({
  default: ({ alt }: { alt?: string }) => <img alt={alt || 'logo'} />,
}));
vi.mock('@/components/consent/CookieConsent', () => ({
  ManageCookiesButton: ({ className }: { className?: string }) => (
    <button type="button" className={className}>
      Gérer les cookies
    </button>
  ),
}));

import FooterComponent from '@/components/layout/footer/Footer';

describe('Footer', () => {
  it('affiche logo, liens services/entreprise, contact et légal', () => {
    render(<FooterComponent />);
    expect(screen.getByAltText('DiaspoMoney')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Services' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Santé' })).toHaveAttribute('href', '/services/health');
    expect(screen.getByRole('link', { name: 'À propos' })).toHaveAttribute('href', '/about');
    expect(screen.getByRole('link', { name: 'contact@diaspomoney.fr' })).toHaveAttribute(
      'href',
      'mailto:contact@diaspomoney.fr',
    );
    expect(screen.getByRole('link', { name: 'Mentions légales' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gérer les cookies' })).toBeInTheDocument();
    expect(screen.getByLabelText('Réseaux sociaux').querySelectorAll('a')).toHaveLength(3);
    expect(screen.getByText(/Facebook \(nouvel onglet\)/)).toBeInTheDocument();
    expect(screen.getByText(/Instagram \(nouvel onglet\)/)).toBeInTheDocument();
    expect(screen.getByText(/LinkedIn \(nouvel onglet\)/)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`${new Date().getFullYear()} DiaspoMoney`))).toBeInTheDocument();
  });

  it('applique une className personnalisée', () => {
    const { container } = render(<FooterComponent className="mt-8" />);
    expect(container.querySelector('footer')).toHaveClass('mt-8');
  });
});
