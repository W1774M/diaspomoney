/**
 * Filtres avancés des prestataires : statut, note et prix.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { AdvancedFilters } from '@/components/features/providers/AdvancedFilters';

function Harness() {
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState<string[]>([]);
  const [rating, setRating] = useState<number | null>(null);
  const [price, setPrice] = useState<string[]>([]);
  return (
    <AdvancedFilters
      showAdvancedFilters={show}
      setShowAdvancedFilters={setShow}
      selectedStatus={status}
      setSelectedStatus={setStatus}
      selectedRating={rating}
      setSelectedRating={setRating}
      selectedPriceRange={price}
      setSelectedPriceRange={setPrice}
    />
  );
}

describe('AdvancedFilters', () => {
  it('ouvre les filtres, les coche et les efface', () => {
    render(<Harness />);
    expect(screen.queryByText('Statut')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Filtres avancés/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Actif' }));
    expect(screen.getByText('1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Actif' }));
    expect(screen.queryByText('1')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: '5 étoiles' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '0€ - 50€' }));
    expect(screen.getByText('2')).toBeInTheDocument();
    const note = screen.getByRole('radio', { name: '5 étoiles' });
    const propsKey = Object.keys(note).find((key) => key.startsWith('__reactProps'));
    const props = propsKey ? (note as unknown as Record<string, { onChange?: () => void }>)[propsKey] : undefined;
    act(() => {
      props?.onChange?.();
    });
    fireEvent.click(screen.getByRole('checkbox', { name: '0€ - 50€' }));
    expect(screen.queryByRole('button', { name: /Effacer tous les filtres/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'En attente' }));
    fireEvent.click(screen.getByRole('button', { name: /Effacer tous les filtres/ }));
    expect(screen.getByRole('checkbox', { name: 'En attente' })).not.toBeChecked();
  });
});
