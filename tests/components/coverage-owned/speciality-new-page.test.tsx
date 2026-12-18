/**
 * Création d'une spécialité : formulaire, chargement et redirection.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const create = vi.hoisted(() => ({
  createSpeciality: vi.fn(),
  loading: false,
  push: vi.fn(),
}));

vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: create.push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/hooks/specialities/useSpecialityCreate', () => ({
  useSpecialityCreate: () => ({
    createSpeciality: create.createSpeciality,
    loading: create.loading,
  }),
}));

import NewSpecialityPage from '@/app/dashboard/specialities/new/page';

describe('Page nouvelle spécialité', () => {
  beforeEach(() => {
    create.loading = false;
    create.createSpeciality.mockReset().mockResolvedValue({ _id: 'sp-1' });
    create.push.mockReset();
  });

  it('saisit le formulaire et redirige après une création réussie', async () => {
    render(<NewSpecialityPage />);
    expect(screen.getByRole('heading', { name: 'Nouvelle spécialité' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Créer la spécialité/ })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Nom de la spécialité/), {
      target: { value: 'Cardiologie' },
    });
    fireEvent.change(screen.getByTitle('Type de spécialité'), { target: { value: 'immo' } });
    expect(screen.getByRole('button', { name: /Créer la spécialité/ })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /Créer la spécialité/ }));
    await waitFor(() =>
      expect(create.createSpeciality).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Cardiologie', group: 'immo', isActive: true }),
      ),
    );
    expect(create.push).toHaveBeenCalledWith('/dashboard/specialities');
  });

  it('ne redirige pas si la création échoue et affiche le chargement', async () => {
    create.createSpeciality.mockResolvedValueOnce(null);
    const { rerender } = render(<NewSpecialityPage />);

    fireEvent.change(screen.getByLabelText(/Nom de la spécialité/), {
      target: { value: 'Dermatologie' },
    });
    fireEvent.change(screen.getByTitle('Type de spécialité'), { target: { value: 'edu' } });
    fireEvent.change(screen.getByTitle('Type de spécialité'), { target: { value: 'transport' } });
    fireEvent.change(screen.getByTitle('Type de spécialité'), { target: { value: 'sante' } });
    fireEvent.submit(screen.getByRole('button', { name: /Créer la spécialité/ }).closest('form')!);

    await waitFor(() => expect(create.createSpeciality).toHaveBeenCalled());
    expect(create.push).not.toHaveBeenCalled();

    create.loading = true;
    rerender(<NewSpecialityPage />);
    expect(screen.getByText('Création...')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour' })).toHaveAttribute(
      'href',
      '/dashboard/specialities',
    );
    expect(screen.getByRole('link', { name: 'Annuler' })).toHaveAttribute(
      'href',
      '/dashboard/specialities',
    );
  });
});
