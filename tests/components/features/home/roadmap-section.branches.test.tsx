/**
 * Roadmap : items, ouverture des modales d’inscription et prestataire.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/features/home/RoadmapSubscribeModal', () => ({
  RoadmapSubscribeModal: ({
    isOpen,
    onClose,
  }: {
    isOpen: boolean;
    onClose: () => void;
  }) =>
    isOpen ? (
      <div>
        <span>Modal subscribe</span>
        <button type="button" onClick={onClose}>
          Fermer subscribe
        </button>
      </div>
    ) : null,
}));

vi.mock('@/components/features/home/RoadmapBecomeProviderModal', () => ({
  RoadmapBecomeProviderModal: ({
    isOpen,
    onClose,
  }: {
    isOpen: boolean;
    onClose: () => void;
  }) =>
    isOpen ? (
      <div>
        <span>Modal provider</span>
        <button type="button" onClick={onClose}>
          Fermer provider
        </button>
      </div>
    ) : null,
}));

import { RoadmapSection } from '@/components/features/home/RoadmapSection';

describe('RoadmapSection', () => {
  it('affiche la roadmap et ouvre / ferme les deux modales', () => {
    render(<RoadmapSection />);

    expect(screen.getByText('Roadmap')).toBeInTheDocument();
    expect(screen.getByText('Application Mobile')).toBeInTheDocument();
    expect(screen.getByText('API Développeurs')).toBeInTheDocument();
    expect(screen.getByText('Plus de pays')).toBeInTheDocument();
    expect(screen.getByText('Notifications avancées')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Être notifié des nouveautés/ }));
    expect(screen.getByText('Modal subscribe')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer subscribe' }));
    expect(screen.queryByText('Modal subscribe')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Devenir Prestataire/ }));
    expect(screen.getByText('Modal provider')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer provider' }));
    expect(screen.queryByText('Modal provider')).not.toBeInTheDocument();
  });
});
