/**
 * UserCard : avatar en erreur, id/_id, rôles, actions contact.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const logger = vi.hoisted(() => ({ debug: vi.fn() }));

vi.mock('@/lib/logger', () => ({ logger }));
vi.mock('next/image', () => ({
  default: (props: { alt: string; src: string; onError?: () => void }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={props.alt}
      src={props.src}
      {...(props.onError ? { onError: props.onError } : {})}
    />
  ),
}));
vi.mock('@/components/users/UserActions', () => ({
  default: ({
    onView,
    onEdit,
    onDelete,
  }: {
    onView: () => void;
    onEdit: () => void;
    onDelete: () => void;
  }) => (
    <div>
      <button type="button" onClick={onView}>Voir</button>
      <button type="button" onClick={onEdit}>Éditer</button>
      <button type="button" onClick={onDelete}>Supprimer</button>
    </div>
  ),
}));

import UserCard from '@/components/users/UserCard';

describe('UserCard — branches', () => {
  beforeEach(() => {
    logger.debug.mockReset();
  });

  it('affiche les initiales sans avatar et appelle les actions via id', () => {
    const handlers = {
      onView: vi.fn(),
      onEdit: vi.fn(),
      onDelete: vi.fn(),
      onSendEmail: vi.fn(),
      onCall: vi.fn(),
    };
    render(
      <UserCard
        user={
          {
            id: 'u-id',
            email: 'a@b.c',
            firstName: 'Ada',
            lastName: 'Lovelace',
            roles: ['CUSTOMER', 'ADMIN'],
            status: 'ACTIVE',
            phone: '+336',
            company: 'Lab',
          } as never
        }
        {...handlers}
      />,
    );
    expect(screen.getByText('Lab')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Email' }));
    fireEvent.click(screen.getByRole('button', { name: 'Appeler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Voir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Éditer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    expect(handlers.onSendEmail).toHaveBeenCalled();
    expect(handlers.onCall).toHaveBeenCalled();
    expect(handlers.onView).toHaveBeenCalledWith('u-id');
    expect(handlers.onEdit).toHaveBeenCalledWith('u-id');
    expect(handlers.onDelete).toHaveBeenCalledWith('u-id');
  });

  it('remplace l’avatar en erreur une seule fois et utilise _id', () => {
    const handlers = {
      onView: vi.fn(),
      onEdit: vi.fn(),
      onDelete: vi.fn(),
      onSendEmail: vi.fn(),
      onCall: vi.fn(),
    };
    render(
      <UserCard
        user={
          {
            _id: 'mongo-1',
            email: 'x@y.z',
            firstName: 'X',
            lastName: 'Y',
            roles: [],
            avatar: { image: '/bad.png', name: 'Avatar' },
          } as never
        }
        {...handlers}
      />,
    );
    const img = screen.getByAltText('Avatar');
    fireEvent.error(img);
    fireEvent.error(img);
    expect(logger.debug).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/X/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voir' }));
    expect(handlers.onView).toHaveBeenCalledWith('mongo-1');
  });

  it('passe une chaîne vide si ni _id ni id', () => {
    const onView = vi.fn();
    render(
      <UserCard
        user={{ email: 'z@z.z', firstName: 'Z', lastName: 'Z' } as never}
        onView={onView}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onSendEmail={vi.fn()}
        onCall={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Voir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Éditer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    expect(onView).toHaveBeenCalledWith('');
  });

  it('journalise l’avatar via id, puis unknown, et retombe sur le nom affiché', () => {
    const handlers = {
      onView: vi.fn(),
      onEdit: vi.fn(),
      onDelete: vi.fn(),
      onSendEmail: vi.fn(),
      onCall: vi.fn(),
    };
    const avecId = render(
      <UserCard
        user={
          {
            id: 'via-id',
            name: 'Id Only',
            email: 'id@ex.fr',
            avatar: { image: '/id.png' },
          } as never
        }
        {...handlers}
      />,
    );
    expect(screen.getByRole('img', { name: 'Id Only' })).toBeInTheDocument();
    fireEvent.error(screen.getByRole('img', { name: 'Id Only' }));
    expect(logger.debug).toHaveBeenCalledTimes(1);
    expect(logger.debug).toHaveBeenCalledWith(
      { userId: 'via-id', avatar: '/id.png' },
      expect.stringContaining('avatar'),
    );
    avecId.unmount();

    logger.debug.mockClear();
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    render(
      <UserCard
        user={
          {
            email: 'sans-id@ex.fr',
            avatar: { image: '/none.png' },
          } as never
        }
        onView={vi.fn()}
        onEdit={onEdit}
        onDelete={onDelete}
        onSendEmail={vi.fn()}
        onCall={vi.fn()}
      />,
    );
    fireEvent.error(screen.getByRole('img', { name: 'sans-id@ex.fr' }));
    expect(logger.debug).toHaveBeenCalledWith(
      { userId: 'unknown', avatar: '/none.png' },
      expect.stringContaining('avatar'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Éditer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    expect(onEdit).toHaveBeenCalledWith('');
    expect(onDelete).toHaveBeenCalledWith('');
  });
});
