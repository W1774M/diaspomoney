/**
 * Réclamations (Paramètres) : formulaire, envoi, réinitialisation, historique vide.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import ComplaintsSettings from '@/components/settings/ComplaintsSettings';

describe('ComplaintsSettings', () => {
  it('affiche le formulaire et l’historique vide', () => {
    render(<ComplaintsSettings />);
    expect(screen.getByRole('heading', { name: /Mes réclamations/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Sujet/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Priorité/)).toHaveValue('medium');
    expect(screen.getByLabelText(/Description détaillée/)).toBeInTheDocument();
    expect(screen.getByText('Aucune réclamation')).toBeInTheDocument();
  });

  it('saisit une réclamation, appelle onSave puis réinitialise le formulaire', () => {
    const onSave = vi.fn();
    render(<ComplaintsSettings onSave={onSave} saving={false} />);

    fireEvent.change(screen.getByLabelText(/^Sujet/), {
      target: { value: 'Paiement non reçu' },
    });
    fireEvent.change(screen.getByLabelText(/^Priorité/), {
      target: { value: 'high' },
    });
    fireEvent.change(screen.getByLabelText(/Description détaillée/), {
      target: { value: 'Le virement du 12/03 n’apparaît pas.' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Envoyer la réclamation/ }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/^Sujet/)).toHaveValue('');
    expect(screen.getByLabelText(/^Priorité/)).toHaveValue('medium');
    expect(screen.getByLabelText(/Description détaillée/)).toHaveValue('');
  });

  it('désactive l’envoi pendant la sauvegarde', () => {
    render(<ComplaintsSettings onSave={vi.fn()} saving />);
    expect(screen.getByRole('button', { name: /Envoi/ })).toBeDisabled();
  });

  it('soumet sans erreur si onSave est absent', () => {
    render(<ComplaintsSettings />);
    fireEvent.change(screen.getByLabelText(/^Sujet/), { target: { value: 'Test' } });
    fireEvent.change(screen.getByLabelText(/Description détaillée/), {
      target: { value: 'Sans callback' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Envoyer la réclamation/ }));
    expect(screen.getByLabelText(/^Sujet/)).toHaveValue('');
  });
});
