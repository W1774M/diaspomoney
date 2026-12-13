import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ClinicsCarouselSection } from '../../components/features/home/ClinicsCarouselSection';
import { mockClinicsApi, SEEDED_CLINICS } from './clinics-fixtures';

describe('ClinicsCarouselSection', () => {
  beforeEach(() => {
    mockClinicsApi();
  });

  it('affiche les cliniques partenaires de la base sans tarifs sur les cartes', async () => {
    render(<ClinicsCarouselSection />);

    expect(
      screen.getByRole('heading', { level: 2, name: /cliniques partenaires/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Chargement des cliniques partenaires…')).toBeInTheDocument();
    expect((await screen.findAllByText('CLINIQUE SAINT PETERSBOURG')).length).toBeGreaterThan(0);
    expect(global.fetch).toHaveBeenCalledWith('/api/clinics', expect.anything());
    expect(screen.getAllByText('CLINIQUE House Health')).not.toHaveLength(0);
    expect(screen.getAllByText('Clinique Dentaire Yosam')).not.toHaveLength(0);
    expect(screen.getAllByText(/Bonaberi - Douala/i)).not.toHaveLength(0);
    expect(screen.queryByText('Médecin généraliste : 19€')).not.toBeInTheDocument();
    expect(screen.queryByText('Médecin spécialiste : 29€')).not.toBeInTheDocument();
    // Carte = article dont le titre contient le bouton (pas de <h3> dans un <button>).
    const heading = screen.getAllByRole('heading', { level: 3, name: 'CLINIQUE SAINT PETERSBOURG' })[0];
    expect(heading?.querySelector('button')).not.toBeNull();
    expect(heading?.closest('button')).toBeNull();
  });

  it('ouvre le détail complet et propose de choisir une clinique', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    render(<ClinicsCarouselSection />);

    const [saintPetersbourgCard] = await screen.findAllByRole('button', {
      name: /CLINIQUE SAINT PETERSBOURG/i,
    });

    if (!saintPetersbourgCard) {
      throw new Error('Carte clinique introuvable');
    }

    fireEvent.click(saintPetersbourgCard);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Toutes les spécialités')).toBeInTheDocument();
    expect(screen.getByText('Médecin généraliste : 19€')).toBeInTheDocument();
    expect(screen.getByText('Médecin spécialiste : 29€')).toBeInTheDocument();
    const choose = screen.getByRole('link', { name: 'Choisir cette clinique' });
    expect(choose).toHaveAttribute('href', '/services/health?clinic=clinique-saint-petersbourg');

    fireEvent.click(choose);
    expect(setItem).toHaveBeenCalledWith('diaspomoney.selectedClinic', JSON.stringify(SEEDED_CLINICS[0]));
    setItem.mockRestore();
  });

  it('n’affiche qu’un tarif spécialiste pour une clinique sans généraliste', async () => {
    render(<ClinicsCarouselSection />);
    const [yosam] = await screen.findAllByRole('button', { name: 'Clinique Dentaire Yosam' });
    fireEvent.click(yosam!);
    expect(screen.getByText('Médecin spécialiste : 29€')).toBeInTheDocument();
    expect(screen.queryByText(/Médecin généraliste :/)).not.toBeInTheDocument();
  });

  it('affiche un visuel de repli pour une clinique sans image et ferme le détail', async () => {
    mockClinicsApi({ clinics: [{ ...SEEDED_CLINICS[5]!, image: '' }] });
    render(<ClinicsCarouselSection />);
    const [deido] = await screen.findAllByRole('button', { name: 'Clinique de Deido' });
    expect(document.querySelector('#cliniques article img')).toBeNull();

    fireEvent.click(deido!);
    fireEvent.click(screen.getByRole('button', { name: 'Fermer le détail de la clinique' }));
    await waitFor(() => expect(screen.queryByText('Toutes les spécialités')).not.toBeInTheDocument());
  });

  it('indique qu’aucune clinique n’est disponible si la base est vide ou l’API en erreur', async () => {
    mockClinicsApi({ clinics: [] });
    const { unmount } = render(<ClinicsCarouselSection />);
    expect(await screen.findByText(/Aucune clinique disponible/)).toBeInTheDocument();
    unmount();

    vi.mocked(global.fetch).mockResolvedValue({ ok: false, status: 500, json: async () => ({}) } as Response);
    render(<ClinicsCarouselSection />);
    expect(await screen.findByText(/Aucune clinique disponible/)).toBeInTheDocument();
  });
});
