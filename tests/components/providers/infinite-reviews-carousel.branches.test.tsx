/**
 * Carrousel d’avis : fallback, providerId, liste vide, rotation, étoiles.
 */
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getProviderReviews } = vi.hoisted(() => ({
  getProviderReviews: vi.fn(),
}));

vi.mock('@/mocks', () => ({
  getProviderReviews: (...args: unknown[]) => getProviderReviews(...args),
}));

import { InfiniteReviewsCarousel } from '@/components/providers/InfiniteReviewsCarousel';

describe('InfiniteReviewsCarousel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getProviderReviews.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('utilise les avis statiques sans providerId et fait tourner l’index', () => {
    render(<InfiniteReviewsCarousel />);
    expect(screen.getByText(/Excellent service/)).toBeInTheDocument();
    expect(screen.getByText('- Marie D.')).toBeInTheDocument();
    expect(getProviderReviews).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText(/Très satisfait/)).toBeInTheDocument();
    expect(screen.getByText('- Jean P.')).toBeInTheDocument();
  });

  it('charge les avis du prestataire et nettoie l’intervalle au démontage', () => {
    getProviderReviews.mockReturnValue([
      { text: 'Super', author: 'Awa', rating: 5 },
      { text: 'Bien', author: 'Omar', rating: 3 },
    ]);
    const { unmount } = render(<InfiniteReviewsCarousel providerId="prov-1" />);
    expect(getProviderReviews).toHaveBeenCalledWith('prov-1');
    expect(screen.getByText(/Super/)).toBeInTheDocument();
    expect(screen.getByText('5/5')).toBeInTheDocument();

    unmount();
    act(() => {
      vi.advanceTimersByTime(6000);
    });
  });

  it('affiche l’état vide et ignore l’intervalle si aucun avis', () => {
    getProviderReviews.mockReturnValue([]);
    render(<InfiniteReviewsCarousel providerId="vide" />);
    expect(screen.getByText('Aucun avis disponible pour le moment.')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText('Aucun avis disponible pour le moment.')).toBeInTheDocument();
  });

  it('gère un avis sans note via le repli à 0 pour les étoiles', () => {
    getProviderReviews.mockReturnValue([{ text: 'Sans note', author: 'Inconnu' }]);
    render(<InfiniteReviewsCarousel providerId="sans-note" />);
    expect(screen.getByText('/5')).toBeInTheDocument();
    expect(screen.getByText(/Sans note/)).toBeInTheDocument();
  });
});
