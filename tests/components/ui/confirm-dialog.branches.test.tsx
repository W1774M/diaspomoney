/**
 * Branches de ConfirmDialog : variantes, Escape, overlay, chargement.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import ConfirmDialog from '@/components/ui/ConfirmDialog';

describe('ConfirmDialog — branches', () => {
  it('ne rend rien fermé et restaure le scroll', () => {
    document.body.style.overflow = 'hidden';
    const { rerender, container } = render(
      <ConfirmDialog
        isOpen={false}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        title="T"
        message="M"
      />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(document.body.style.overflow).toBe('');

    rerender(
      <ConfirmDialog
        isOpen
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        title="Ouvert"
        message="Message"
      />,
    );
    expect(document.body.style.overflow).toBe('hidden');
  });

  it.each([
    ['default', 'Confirmer'],
    ['danger', 'Supprimer'],
    ['warning', 'Attention'],
    ['success', 'Valider'],
  ] as const)('applique la variante %s', (variant, confirmText) => {
    render(
      <ConfirmDialog
        isOpen
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        title={`Titre ${variant}`}
        message="Corps"
        variant={variant}
        confirmText={confirmText}
        cancelText="Non"
      />,
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: confirmText })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Non' })).toBeInTheDocument();
  });

  it('ferme via Escape, overlay et boutons, sauf pendant le chargement', async () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const { rerender, container } = render(
      <ConfirmDialog
        isOpen
        onClose={onClose}
        onConfirm={onConfirm}
        title="Confirmer ?"
        message="Action"
      />,
    );

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.keyDown(document, { key: 'Enter' });
    fireEvent.click(container.firstChild as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalledTimes(4);

    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    rerender(
      <ConfirmDialog
        isOpen
        onClose={onClose}
        onConfirm={onConfirm}
        title="Confirmer ?"
        message="Action"
        isLoading
      />,
    );
    expect(screen.getByText('Traitement...')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(container.firstChild as HTMLElement);
    const busy = screen.getByRole('button', { name: /Traitement/ });
    const key = Object.keys(busy).find(name => name.startsWith('__reactProps'));
    const bag = busy as unknown as Record<string, { onClick?: () => void } | undefined>;
    key && bag[key]?.onClick?.();
    expect(onClose).toHaveBeenCalledTimes(4);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
