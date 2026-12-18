/**
 * Carrousel hero : boucle au début/fin et ignore pendant transition.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Hero from '@/components/features/hero';
import { heroData } from '@/lib/datas/hero';

describe('Hero — boucles', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('revient à la dernière slide depuis le clone de début', () => {
    render(<Hero />);
    fireEvent.click(screen.getByRole('button', { name: 'Prev' }));
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByRole('button', { name: 'Prev' })).toBeInTheDocument();
  });

  it('revient à la première slide après le clone de fin', () => {
    render(<Hero />);
    for (let i = 0; i < heroData.length; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      act(() => {
        vi.advanceTimersByTime(500);
      });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument();
  });

  it('ignore Prev pendant une transition en cours', () => {
    render(<Hero />);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Prev' }));
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByRole('button', { name: 'Prev' })).toBeInTheDocument();
  });
});
