/**
 * Section témoignages : utilisateurs et prestataires.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TestimonialsSection } from '@/components/features/home/TestimonialsSection';

describe('TestimonialsSection', () => {
  it('affiche les libellés et les témoignages utilisateurs / prestataires', () => {
    render(<TestimonialsSection />);

    expect(screen.getByText('Témoignages')).toBeInTheDocument();
    expect(screen.getByText('Ils nous font')).toBeInTheDocument();
    expect(screen.getByText('Nos utilisateurs')).toBeInTheDocument();
    expect(screen.getByText('Nos prestataires partenaires')).toBeInTheDocument();
    expect(screen.getByText('Sandrine')).toBeInTheDocument();
    expect(screen.getByText('Samuel')).toBeInTheDocument();
    expect(screen.getByText('Sophie')).toBeInTheDocument();
    expect(screen.getByText('Dr. Foulefack')).toBeInTheDocument();
    expect(screen.getByText('Dr. Téné')).toBeInTheDocument();
    expect(screen.getByText('Dr. Yotedje')).toBeInTheDocument();
  });
});
