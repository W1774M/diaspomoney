/**
 * En-tête public : navigation, compte et masquage au défilement.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  user: null as { name?: string } | null,
  signOut: vi.fn(),
}));
const nav = vi.hoisted(() => ({
  pathname: '/',
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    onClick,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    onClick?: () => void;
  }) => (
    <a href={href} onClick={onClick} {...rest}>{children}</a>
  ),
}));
vi.mock('next/image', () => ({
  default: ({ alt }: { alt?: string }) => <img alt={alt || ''} />,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({ user: auth.user, signOut: auth.signOut }),
}));

import PublicHeader from '@/components/layout/header/PublicHeader';

function setScroll(value: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value });
  fireEvent.scroll(window);
}

describe('En-tête public', () => {
  beforeEach(() => {
    auth.user = null;
    auth.signOut.mockReset();
    nav.pathname = '/';
    setScroll(0);
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 4000 });
  });

  it('affiche la navigation visiteur et le menu mobile', () => {
    const view = render(<PublicHeader />);
    const home = screen.getByRole('link', { name: 'DiaspoMoney, accueil' });
    expect(home).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Comment ça marche' })).toHaveAttribute('href', '/#how-it-works');
    expect(screen.getByRole('link', { name: 'Se connecter' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Commencer' })).toHaveAttribute('href', '/#services');

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const mobileHome = screen.getByRole('link', { name: 'Accueil' });
    expect(mobileHome).toHaveAttribute('aria-current', 'page');
    fireEvent.click(mobileHome);
    expect(screen.queryByRole('link', { name: 'Accueil' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getAllByRole('link', { name: 'Se connecter' })[1]!);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getAllByRole('link', { name: 'Commencer' })[1]!);

    nav.pathname = '/about';
    view.rerender(<PublicHeader />);
    expect(screen.getByRole('link', { name: 'DiaspoMoney, accueil' })).not.toHaveAttribute('aria-current');
  });

  it('ouvre le compte connecté et se déconnecte', () => {
    auth.user = {};
    const view = render(<PublicHeader />);
    const account = screen.getByRole('button', { name: /Mon compte/ });
    fireEvent.click(account);
    expect(document.querySelector('.rotate-180')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Tableau de bord' }));
    expect(document.querySelector('.rotate-180')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Mon compte/ }));
    fireEvent.click(screen.getByRole('link', { name: 'Paramètres' }));
    fireEvent.click(screen.getByRole('button', { name: /Mon compte/ }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('.rotate-180')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Mon compte/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }));
    expect(auth.signOut).toHaveBeenCalledTimes(1);

    auth.user = { name: 'Awa Diop' };
    view.rerender(<PublicHeader />);
    expect(screen.getByRole('button', { name: /Awa Diop/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('link', { name: 'Tableau de bord' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }));
    expect(auth.signOut).toHaveBeenCalledTimes(2);
  });

  it('masque la barre en descendant et la ramène en remontant', () => {
    render(<PublicHeader />);
    const bar = document.querySelector('header') as HTMLElement;
    Object.defineProperty(bar, 'offsetHeight', { configurable: true, value: 64 });

    setScroll(-20);
    expect(bar.classList.contains('is-hidden')).toBe(false);

    setScroll(20);
    expect(bar.classList.contains('is-hidden')).toBe(false);
    setScroll(200);
    expect(bar.classList.contains('is-hidden')).toBe(true);
    setScroll(80);
    expect(bar.classList.contains('is-hidden')).toBe(false);

    setScroll(3200);
    setScroll(5000);
    expect(bar.classList.contains('is-hidden')).toBe(true);
  });
});
