/**
 * Page de connexion : chargement, redirection, profil OAuth et formulaire.
 */
import { render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const etat = vi.hoisted(() => ({
  isAuthenticated: false,
  isLoading: false,
  needsProfileCompletion: false,
  isChecking: false,
  userProfile: null as { email: string } | null,
  appointment: null as { id: string } | null,
}));

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() },
  params: { id: 'login' },
  searchParams: new URLSearchParams(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/login',
  useSearchParams: () => nav.searchParams,
  useParams: () => nav.params,
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock('next/image', () => ({
  default: (props: { alt?: string; src?: string; loader?: (args: { src: string; width?: number; quality?: number }) => string; width?: number; quality?: number }) => {
    const src =
      props.loader && props.src
        ? props.loader({
            src: props.src,
            ...(props.width !== undefined ? { width: props.width } : {}),
            ...(props.quality !== undefined ? { quality: props.quality } : {}),
          })
        : props.src;
    return <img alt={props.alt ?? ''} src={src} />;
  },
}));

vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: etat.isAuthenticated, isLoading: etat.isLoading }),
}));

vi.mock('@/hooks/auth/useOAuthProfileCheck', () => ({
  useOAuthProfileCheck: () => ({
    needsProfileCompletion: etat.needsProfileCompletion,
    userProfile: etat.userProfile,
    isChecking: etat.isChecking,
  }),
}));

vi.mock('@/components/features/providers', () => ({
  useAppointment: () => ({ data: etat.appointment, setData: vi.fn() }),
}));

vi.mock('@/components/features/auth', () => ({
  LoginForm: () => <form aria-label="Formulaire de connexion" />,
  GoogleLoginButton: () => <button type="button">Google</button>,
  FacebookLoginButton: () => <button type="button">Facebook</button>,
  OAuthProfileCompletion: ({ user }: { user: { email: string } }) => <p>Compléter le profil {user.email}</p>,
}));

import LoginPage from '@/app/login/page';

describe('Page de connexion', () => {
  beforeEach(() => {
    etat.isAuthenticated = false;
    etat.isLoading = false;
    etat.needsProfileCompletion = false;
    etat.isChecking = false;
    etat.userProfile = null;
    etat.appointment = null;
    nav.router.replace.mockReset();
    sessionStorage.clear();
    window.history.pushState({}, '', '/login');
  });

  it('affiche le chargement de session ou de vérification', () => {
    etat.isLoading = true;
    const vue = render(<LoginPage />);
    expect(document.querySelector('.animate-spin')).toBeTruthy();
    expect(nav.router.replace).not.toHaveBeenCalled();
    vue.unmount();

    etat.isLoading = false;
    etat.isChecking = true;
    render(<LoginPage />);
    expect(document.querySelector('.animate-spin')).toBeTruthy();
  });

  it('redirige vers les rendez-vous ou le tableau de bord', async () => {
    etat.isAuthenticated = true;
    etat.appointment = { id: 'rdv-1' };
    const vue = render(<LoginPage />);
    await waitFor(() => expect(nav.router.replace).toHaveBeenCalledWith('/dashboard/appointments'));
    expect(screen.queryByRole('heading', { name: 'Connexion' })).not.toBeInTheDocument();
    vue.unmount();

    etat.appointment = null;
    render(<LoginPage />);
    await waitFor(() => expect(nav.router.replace).toHaveBeenCalledWith('/dashboard'));
  });

  it('demande de compléter le profil ou affiche le formulaire si le profil manque', async () => {
    etat.isAuthenticated = true;
    etat.needsProfileCompletion = true;
    etat.userProfile = { email: 'awa@example.com' };
    const vue = render(<LoginPage />);
    expect(screen.getByText('Compléter le profil awa@example.com')).toBeInTheDocument();
    await waitFor(() => expect(nav.router.replace).toHaveBeenCalled());
    vue.unmount();

    etat.userProfile = null;
    render(<LoginPage />);
    expect(screen.getByRole('heading', { name: 'Connexion' })).toBeInTheDocument();
  });

  it('affiche le formulaire public et mémorise l url de retour', () => {
    window.history.pushState({}, '', '/login?callbackUrl=%2Fdashboard%2Ffactures');
    render(<LoginPage />);
    expect(screen.getByRole('heading', { name: 'Connexion' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Formulaire de connexion' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Google' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Facebook' })).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'DiaspoMoney' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Aide' })).toHaveAttribute('href', '/hotline');
    expect(screen.getByRole('link', { name: 'Support' })).toHaveAttribute('href', '/support');
    expect(screen.getByRole('link', { name: 'Confidentialité' })).toHaveAttribute('href', '/privacy-policy');
    expect(sessionStorage.getItem('authCallbackUrl')).toBe('/dashboard/factures');
    expect(screen.getAllByText('10K+').length).toBeGreaterThan(0);
  });
});
