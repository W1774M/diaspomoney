/**
 * Page /register : loaders CDN quality ?? 85 et composition.
 */
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

const getAssetURL = vi.hoisted(() =>
  vi.fn((src: string, opts?: { width?: number; quality?: number }) =>
    `${src}?w=${opts?.width ?? 0}&q=${opts?.quality ?? 0}`,
  ),
);

vi.mock('@/config/cdn', () => ({ getAssetURL }));
vi.mock('@/components/features/auth/RegisterForm', () => ({
  RegisterForm: () => <div>Formulaire inscription</div>,
}));
vi.mock('@/components/features/auth', () => ({
  GoogleLoginButton: () => <button type="button">Google</button>,
  FacebookLoginButton: () => <button type="button">Facebook</button>,
}));
vi.mock('next/image', () => ({
  default: ({
    alt,
    loader,
    src,
    width,
  }: {
    alt: string;
    src: string;
    width?: number;
    loader?: (args: { src: string; width: number; quality?: number }) => string;
  }) => {
    const largeur = width ?? 100;
    const parDefaut = loader ? loader({ src, width: largeur }) : src;
    const explicite = loader ? loader({ src, width: largeur, quality: 40 }) : src;
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt={alt} src={parDefaut} data-explicit={explicite} />;
  },
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

import RegisterPage from '@/app/register/page';

describe('RegisterPage — branches', () => {
  it('affiche le formulaire OAuth et appelle getAssetURL avec quality 85 par défaut', () => {
    render(<RegisterPage />);
    expect(screen.getByText('Formulaire inscription')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Google' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Facebook' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Aide' })).toHaveAttribute('href', '/hotline');
    expect(screen.getByRole('link', { name: 'Support' })).toHaveAttribute('href', '/support');
    expect(screen.getByRole('link', { name: 'Confidentialité' })).toHaveAttribute('href', '/privacy');
    expect(screen.getAllByRole('heading', { name: 'Rejoignez DiaspoMoney' })).toHaveLength(2);
    expect(screen.getByText('Inscription Rapide')).toBeInTheDocument();
    expect(screen.getByText('Paiements Sécurisés')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Créer un compte' })).toBeInTheDocument();
    expect(screen.getByText('Créez votre compte en quelques secondes')).toBeInTheDocument();

    const logos = screen.getAllByAltText('DiaspoMoney');
    expect(logos).toHaveLength(2);
    expect(logos[0]).toHaveAttribute('src', expect.stringContaining('q=85'));
    expect(logos[0]).toHaveAttribute('data-explicit', expect.stringContaining('q=40'));
    expect(logos[1]).toHaveAttribute('src', expect.stringContaining('w=140'));
    expect(getAssetURL.mock.calls.filter((call) => call[1]?.quality === 85)).toHaveLength(2);
    expect(getAssetURL.mock.calls.filter((call) => call[1]?.quality === 40)).toHaveLength(2);
  });
});
