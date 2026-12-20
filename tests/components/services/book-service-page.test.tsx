/**
 * Page réservation de service : type initial et clinique optionnels.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  search: new URLSearchParams(),
  clinic: null as null | { id: string; name: string },
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => nav.search,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/hooks/clinics/useHealthClinics', () => ({
  useHealthClinic: () => nav.clinic,
}));
vi.mock('@/components/services/ServiceBookingWizard', () => ({
  ServiceBookingWizard: ({
    initialServiceType,
    initialClinic,
  }: {
    initialServiceType?: string;
    initialClinic?: { id: string; name: string } | null;
  }) => (
    <div>
      <span>type:{initialServiceType ?? 'none'}</span>
      <span>clinic:{initialClinic?.name ?? 'none'}</span>
    </div>
  ),
}));

import BookServicePage from '@/app/services/book/page';

describe('Page réservation de service', () => {
  beforeEach(() => {
    nav.search = new URLSearchParams();
    nav.clinic = null;
  });

  it('rend le wizard sans type ni clinique', () => {
    render(<BookServicePage />);
    expect(screen.getByText('type:none')).toBeInTheDocument();
    expect(screen.getByText('clinic:none')).toBeInTheDocument();
  });

  it('passe le type et la clinique issus de l’URL', () => {
    nav.search = new URLSearchParams('type=HEALTH&clinic=clinique-deido');
    nav.clinic = { id: 'clinique-deido', name: 'Clinique Deido' };
    render(<BookServicePage />);
    expect(screen.getByText('type:HEALTH')).toBeInTheDocument();
    expect(screen.getByText('clinic:Clinique Deido')).toBeInTheDocument();
  });
});
