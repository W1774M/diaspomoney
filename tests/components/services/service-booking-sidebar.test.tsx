/**
 * Barre latérale de réservation : coordonnées d'aide.
 */
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ServiceBookingSidebar } from '@/components/services/ServiceBookingSidebar';

it('affiche et compose le numéro de la hotline', () => {
  render(<ServiceBookingSidebar serviceType='HEALTH' currentStep={1} />);
  expect(screen.getByRole('link', { name: '+33 6 51 27 65 70' })).toHaveAttribute('href', 'tel:+33651276570');
});
