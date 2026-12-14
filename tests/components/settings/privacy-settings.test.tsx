/**
 * Confidentialité : visibilité, partages, consentements et sauvegarde.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import PrivacySettings from '@/components/settings/PrivacySettings';

const base = {
  profileVisibility: 'private' as const,
  dataSharing: false,
  analytics: true,
  marketingConsent: false,
  kycConsent: false,
};

describe('PrivacySettings', () => {
  it('affiche les paramètres et enregistre à la soumission', () => {
    const setData = vi.fn();
    const onSave = vi.fn();
    render(<PrivacySettings data={base} setData={setData} onSave={onSave} saving={false} />);

    expect(screen.getByRole('heading', { name: /Paramètres de confidentialité/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Visibilité du profil/), { target: { value: 'public' } });
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ profileVisibility: 'public' }));

    fireEvent.click(screen.getByLabelText(/Partage de données avec des partenaires/));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ dataSharing: true }));

    fireEvent.click(screen.getByLabelText(/Analytics et amélioration du service/));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ analytics: false }));

    fireEvent.click(screen.getByLabelText(/Consentement marketing/));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ marketingConsent: true }));

    fireEvent.click(screen.getByLabelText(/Consentement KYC/));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ kycConsent: true }));

    fireEvent.click(screen.getByRole('button', { name: /Sauvegarder/ }));
    expect(onSave).toHaveBeenCalled();
  });

  it('indique la sauvegarde en cours', () => {
    render(<PrivacySettings data={base} setData={vi.fn()} onSave={vi.fn()} saving />);
    expect(screen.getByRole('button', { name: /Sauvegarde/ })).toBeDisabled();
  });
});
