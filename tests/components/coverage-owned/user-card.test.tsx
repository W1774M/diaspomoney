/**
 * Carte utilisateur : avatar, rôles, statut et actions de contact.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({
  default: (props: { alt?: string; src?: string; onError?: () => void }) => (
    <img alt={props.alt ?? ''} src={props.src} onError={props.onError} />
  ),
}));

import UserCard from '@/components/users/UserCard';

const actions = () => ({
  onDelete: vi.fn(),
  onEdit: vi.fn(),
  onView: vi.fn(),
  onSendEmail: vi.fn(),
  onCall: vi.fn(),
});

describe('UserCard', () => {
  it('affiche un profil complet et déclenche les actions', () => {
    const props = actions();
    render(
      <UserCard
        user={{
          _id: 'u-1',
          name: 'Awa Diallo',
          email: 'awa@example.com',
          phone: '+33601020304',
          company: 'Clinique Sahel',
          roles: ['ADMIN', 'PROVIDER', 'CUSTOMER', 'CSM', 'INVITE'],
          status: 'ACTIVE',
          avatar: { image: '/avatars/awa.png', name: 'Awa' },
        }}
        {...props}
      />,
    );

    expect(screen.getByRole('img', { name: 'Awa' })).toHaveAttribute('src', '/avatars/awa.png');
    expect(screen.getByText('Awa Diallo')).toBeInTheDocument();
    expect(screen.getByText('Clinique Sahel')).toBeInTheDocument();
    expect(screen.getByText('Administrateur')).toBeInTheDocument();
    expect(screen.getByText('Prestataire')).toBeInTheDocument();
    expect(screen.getByText('Client')).toBeInTheDocument();
    expect(screen.getByText('CSM')).toBeInTheDocument();
    expect(screen.getByText('INVITE')).toBeInTheDocument();
    expect(screen.getByText('Actif')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Email' }));
    fireEvent.click(screen.getByRole('button', { name: 'Appeler' }));
    fireEvent.click(screen.getByTitle('Voir les détails'));
    fireEvent.click(screen.getByTitle('Modifier'));
    fireEvent.click(screen.getByTitle('Supprimer'));

    expect(props.onSendEmail).toHaveBeenCalledWith(expect.objectContaining({ _id: 'u-1' }));
    expect(props.onCall).toHaveBeenCalledOnce();
    expect(props.onView).toHaveBeenCalledWith('u-1');
    expect(props.onEdit).toHaveBeenCalledWith('u-1');
    expect(props.onDelete).toHaveBeenCalledWith('u-1');
  });

  it('retombe sur les initiales si l avatar échoue et masque les contacts absents', () => {
    const props = actions();
    const { rerender } = render(
      <UserCard
        user={{
          _id: 'u-2',
          name: 'Bo Ndiaye',
          email: 'bo@example.com',
          roles: [],
          status: 'EN_PAUSE',
          avatar: { image: '/casse.png', name: 'Bo' },
        }}
        {...props}
      />,
    );

    fireEvent.error(screen.getByRole('img', { name: 'Bo' }));
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('EN_PAUSE')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Appeler' })).not.toBeInTheDocument();
    fireEvent.error(screen.queryByRole('img') ?? document.body);

    rerender(
      <UserCard
        user={{ _id: 'u-3', id: 'u-3', email: 'sans-nom@example.com' }}
        {...props}
      />,
    );
    expect(screen.getByText('S')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Appeler' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Voir les détails'));
    expect(props.onView).toHaveBeenCalledWith('u-3');
  });

  it('affiche un libellé neutre sans nom ni courriel', () => {
    render(
      <UserCard
        user={{ _id: '', company: '' }}
        {...actions()}
      />,
    );
    expect(screen.getByText('Utilisateur sans nom')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Email' })).not.toBeInTheDocument();
  });
});
