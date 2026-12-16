/**
 * Carrousel de services : liste vide, un seul service, défilement.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/features/home/ServiceCarouselCard', () => ({
  ServiceCarouselCard: ({
    title,
    onClick,
  }: {
    title: string;
    onClick: () => void;
  }) => (
    <button type="button" onClick={onClick}>
      {title}
    </button>
  ),
}));

import { ServiceCarousel } from '@/components/features/home/ServiceCarousel';

const services = [
  {
    id: 's1',
    type: 'HEALTH',
    image: '/a.png',
    title: 'Santé',
    description: 'Soins',
    serviceType: 'HEALTH',
  },
  {
    id: 's2',
    type: 'BTP',
    image: '/b.png',
    title: 'Bâtiment',
    description: 'Travaux',
    serviceType: 'BTP',
  },
];

describe('ServiceCarousel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('n’affiche rien sans service et pas d’indicateur pour un seul', () => {
    const onServiceClick = vi.fn();
    const { container, rerender } = render(
      <ServiceCarousel services={[]} onServiceClick={onServiceClick} />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <ServiceCarousel services={[services[0]!]} onServiceClick={onServiceClick} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Santé' }));
    expect(onServiceClick).toHaveBeenCalledWith('s1');
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('défile tout seul et accepte un indicateur', () => {
    const onServiceClick = vi.fn();
    render(<ServiceCarousel services={services} onServiceClick={onServiceClick} />);
    expect(screen.getByRole('tab', { name: /Aller au service 1/ })).toHaveAttribute('aria-selected', 'true');
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByRole('tab', { name: /Aller au service 2/ })).toHaveAttribute('aria-selected', 'true');
    act(() => {
      vi.advanceTimersByTime(500);
    });
    fireEvent.click(screen.getByRole('tab', { name: /Aller au service 1/ }));
    expect(screen.getByRole('tab', { name: /Aller au service 1/ })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Bâtiment' }));
    expect(onServiceClick).toHaveBeenCalledWith('s2');
  });
});
