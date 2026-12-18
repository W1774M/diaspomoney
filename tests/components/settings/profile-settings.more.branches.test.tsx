/**
 * Profil : champs, sauvegarde en cours, et erreurs d'avatar encore ouvertes.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockUseAuth, confirmer, notifier } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  confirmer: vi.fn(),
  notifier: { addWarning: vi.fn(), addError: vi.fn(), addSuccess: vi.fn() },
}));

vi.mock('@/hooks', () => ({ useAuth: () => mockUseAuth() }));
vi.mock('@/components/ui/ConfirmProvider', () => ({ useConfirm: () => confirmer }));
vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notifier }));
vi.mock('next/image', () => ({
  default: ({ alt, src }: { alt: string; src: string }) => <img alt={alt} src={src} />,
}));
vi.mock('@/lib/image-loader', () => ({ default: ({ src }: { src: string }) => src }));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Téléphone" value={value} onChange={e => onChange(e.target.value)} />
  ),
}));

import ProfileSettings from '@/components/settings/ProfileSettings';

const fetchMock = vi.mocked(global.fetch);

const data = {
  name: 'Awa Diop',
  firstName: 'Awa',
  lastName: 'Diop',
  email: 'awa@example.com',
  phone: '',
  company: 'Diaspo',
  address: 'Dakar',
  dateOfBirth: '1990-01-01',
  countryOfResidence: 'France',
  targetCountry: 'Sénégal',
  targetCity: 'Dakar',
  monthlyBudget: '500',
  specialty: 'Santé',
};

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    json: async () => body,
    text: async () => '',
  } as Response;
}

describe('ProfileSettings — branches restantes', () => {
  const reloadSpy = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    confirmer.mockReset();
    notifier.addError.mockReset();
    reloadSpy.mockReset();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: reloadSpy },
    });
    mockUseAuth.mockReturnValue({ user: null });
  });

  it('met à jour chaque champ et affiche la sauvegarde en cours', () => {
    const setData = vi.fn();
    render(<ProfileSettings data={data} setData={setData} onSave={vi.fn()} saving />);

    expect(screen.getAllByRole('button', { name: /Sauvegarde/ }).length).toBe(4);
    expect(screen.getByRole('button', { name: /Choisir une photo/ })).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: 'Awa' } });
    fireEvent.change(screen.getByLabelText('Nom de famille'), { target: { value: 'Ndiaye' } });
    fireEvent.change(screen.getByLabelText('Date de naissance'), { target: { value: '1991-02-02' } });
    fireEvent.change(screen.getByLabelText('Adresse'), { target: { value: 'Lyon' } });
    fireEvent.change(screen.getByLabelText('Entreprise'), { target: { value: 'Atelier' } });
    fireEvent.change(screen.getByLabelText('Spécialité'), { target: { value: 'BTP' } });
    fireEvent.change(screen.getByLabelText('Pays de résidence'), { target: { value: 'Belgique' } });
    fireEvent.change(screen.getByLabelText('Pays cible'), { target: { value: 'Mali' } });
    fireEvent.change(screen.getByLabelText('Ville cible'), { target: { value: 'Bamako' } });
    fireEvent.change(screen.getByLabelText('Budget mensuel'), { target: { value: '800' } });
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '+221770000000' } });

    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Awa' }));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ lastName: 'Ndiaye' }));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ dateOfBirth: '1991-02-02' }));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ address: 'Lyon' }));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ company: 'Atelier' }));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ specialty: 'BTP' }));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ countryOfResidence: 'Belgique' }));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ targetCountry: 'Mali' }));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ targetCity: 'Bamako' }));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ monthlyBudget: '800' }));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ phone: '+221770000000' }));
  });

  it('ouvre le sélecteur, ignore un fichier vide, et détaille les échecs d’upload', async () => {
    mockUseAuth.mockReturnValue({ user: { email: 'awa@example.com' } });
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    render(<ProfileSettings data={{ ...data, phone: '+33600000000' }} setData={vi.fn()} onSave={vi.fn()} saving={false} />);

    fireEvent.click(screen.getByRole('button', { name: /Choisir une photo/ }));
    expect(click).toHaveBeenCalled();
    click.mockRestore();

    const input = screen.getByLabelText(/Uploader une photo de profil/);
    fireEvent.change(input, { target: { files: [] } });
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 422,
      statusText: '',
      json: async () => ({ details: 'Image illisible' }),
      text: async () => '',
    } as Response);
    fireEvent.change(input, {
      target: { files: [new File(['img'], 'awa.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(screen.getByText(/Image illisible/)).toBeInTheDocument());
    expect(screen.getByText(/Détails: Image illisible/)).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 502,
      statusText: '',
      json: async () => {
        throw new Error('not json');
      },
      text: async () => 'html',
    } as unknown as Response);
    fireEvent.change(input, {
      target: { files: [new File(['img'], 'awa.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(screen.getByText(/Erreur inconnue/)).toBeInTheDocument());

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    fireEvent.change(input, {
      target: { files: [new File(['img'], 'awa.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(screen.getByText(/Réponse invalide du serveur/)).toBeInTheDocument());

    fetchMock.mockRejectedValueOnce('réseau');
    fireEvent.change(input, {
      target: { files: [new File(['img'], 'awa.png', { type: 'image/png' })] },
    });
    await waitFor(() =>
      expect(screen.getByText("Erreur lors de l'upload de la photo de profil")).toBeInTheDocument(),
    );
  });

  it('détaille les échecs de suppression et montre le libellé en cours', async () => {
    mockUseAuth.mockReturnValue({ user: { avatar: '/avatars/awa.png' } });
    confirmer.mockResolvedValue(true);
    const pending: Array<(value: Response) => void> = [];
    fetchMock.mockImplementation(
      () =>
        new Promise(resolve => {
          pending.push(resolve);
        }),
    );
    const view = render(
      <ProfileSettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Supprimer la photo/ }));
    await waitFor(() => expect(screen.getByText('Suppression...')).toBeInTheDocument());
    pending.forEach(resolve => resolve(jsonResponse(200, { success: true })));
    await waitFor(() => expect(reloadSpy).toHaveBeenCalled());
    view.unmount();

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: false }));
    render(<ProfileSettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Supprimer la photo/ }));
    await waitFor(() =>
      expect(notifier.addError).toHaveBeenCalledWith('Réponse invalide du serveur'),
    );

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: 'Bad Gateway',
      json: async () => {
        throw new Error('not json');
      },
      text: async () => '',
    } as unknown as Response);
    fireEvent.click(screen.getAllByRole('button', { name: /Supprimer la photo/ })[0]!);
    await waitFor(() =>
      expect(notifier.addError).toHaveBeenCalledWith('Erreur 500: Bad Gateway'),
    );

    fetchMock.mockResolvedValueOnce(jsonResponse(400, { details: 'Fichier verrouillé' }));
    fireEvent.click(screen.getAllByRole('button', { name: /Supprimer la photo/ })[0]!);
    await waitFor(() => expect(notifier.addError).toHaveBeenCalledWith('Fichier verrouillé'));

    fetchMock.mockRejectedValueOnce('coupure');
    fireEvent.click(screen.getAllByRole('button', { name: /Supprimer la photo/ })[0]!);
    await waitFor(() =>
      expect(notifier.addError).toHaveBeenCalledWith('Erreur lors de la suppression de la photo de profil'),
    );
  });
});
