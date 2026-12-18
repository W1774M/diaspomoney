/**
 * HowItWorks : className optionnelle et layout zig-zag pair/impair.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({
  default: (props: { alt: string; src: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={props.alt} src={props.src} />
  ),
}));

import HowItWorks from '@/components/common/HowItWorks';

describe('HowItWorks — branches', () => {
  it('applique la className fournie et alterne flex-row / flex-row-reverse', () => {
    const { container, rerender } = render(<HowItWorks className="custom-hiw" />);
    expect(container.querySelector('#how-it-works')).toHaveClass('custom-hiw');
    expect(screen.getByText('Comment ça marche')).toBeInTheDocument();
    expect(screen.getByText('Vous payez depuis la France')).toBeInTheDocument();
    expect(screen.getByText('Le prestataire est payé directement')).toBeInTheDocument();
    expect(screen.getByText('Votre proche reçoit les soins')).toBeInTheDocument();

    const steps = container.querySelectorAll('li[data-step]');
    expect(steps).toHaveLength(3);
    expect(steps[0]).toHaveClass('md:flex-row');
    expect(steps[0]).not.toHaveClass('md:flex-row-reverse');
    expect(steps[1]).toHaveClass('md:flex-row-reverse');
    expect(steps[2]).toHaveClass('md:flex-row');
    const nextLinks = screen.getAllByRole('link', { name: /Étape suivante/ });
    expect(nextLinks).toHaveLength(2);
    expect(nextLinks[0]).toHaveAttribute('href', '#etape-2');
    expect(nextLinks[1]).toHaveAttribute('href', '#etape-3');

    rerender(<HowItWorks />);
    expect(container.querySelector('#how-it-works')).toHaveClass('py-16');
  });
});
