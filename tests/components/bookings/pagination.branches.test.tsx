/**
 * Pagination : placement, bornes, ellipses début/milieu/fin, navigation.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import Pagination from '@/components/bookings/Pagination';

describe('Pagination', () => {
  it('ne rend rien s’il n’y a qu’une page', () => {
    const { container } = render(
      <Pagination
        currentPage={1}
        totalPages={1}
        totalItems={5}
        itemsPerPage={10}
        onPageChange={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('affiche le placement haut, les pages courtes et la navigation', () => {
    const onPageChange = vi.fn();
    const { rerender } = render(
      <Pagination
        currentPage={1}
        totalPages={3}
        totalItems={0}
        itemsPerPage={10}
        onPageChange={onPageChange}
        placement="top"
      />,
    );
    expect(screen.getByText(/Affichage de/)).toHaveTextContent('0');
    const bar = screen.getByText(/Affichage de/).closest('div.flex.items-center.justify-between');
    expect(bar?.className).toContain('border-b');

    fireEvent.click(screen.getAllByRole('button', { name: 'Précédent' })[0]!);
    expect(onPageChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(onPageChange).toHaveBeenCalledWith(2);

    rerender(
      <Pagination
        currentPage={3}
        totalPages={3}
        totalItems={25}
        itemsPerPage={10}
        onPageChange={onPageChange}
      />,
    );
    expect(screen.getByText(/Affichage de/)).toHaveTextContent('21');
    expect(screen.getByText(/Affichage de/)).toHaveTextContent('25');
    fireEvent.click(screen.getAllByRole('button', { name: 'Suivant' })[0]!);
    expect(onPageChange).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getAllByRole('button', { name: 'Précédent' })[0]!);
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('génère les ellipses en début, milieu et fin', () => {
    const onPageChange = vi.fn();
    const { rerender } = render(
      <Pagination
        currentPage={2}
        totalPages={10}
        totalItems={100}
        itemsPerPage={10}
        onPageChange={onPageChange}
      />,
    );
    expect(screen.getAllByText('...')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '4' }));
    expect(onPageChange).toHaveBeenCalledWith(4);

    rerender(
      <Pagination
        currentPage={5}
        totalPages={10}
        totalItems={100}
        itemsPerPage={10}
        onPageChange={onPageChange}
      />,
    );
    expect(screen.getAllByText('...')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: '6' }));
    expect(onPageChange).toHaveBeenCalledWith(6);

    rerender(
      <Pagination
        currentPage={9}
        totalPages={10}
        totalItems={100}
        itemsPerPage={10}
        onPageChange={onPageChange}
      />,
    );
    expect(screen.getAllByText('...')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '10' }));
    expect(onPageChange).toHaveBeenCalledWith(10);
  });
});
