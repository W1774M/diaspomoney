/**
 * Profil : champs, avatar (upload / suppression / erreurs), sauvegarde.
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
  default: ({
    alt,
    onError,
    src,
  }: {
    alt: string;
    onError?: () => void;
    src: string;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={alt} src={src} onError={onError} />
  ),
}));
vi.mock('@/lib/image-loader', () => ({ default: ({ src }: { src: string }) => src }));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (v: string) => void;
  }) => (
    <input
      aria-label="Téléphone"
      value={value}
      onChange={e => onChange(e.target.value)}
    />
  ),
}));

import ProfileSettings from '@/components/settings/ProfileSettings';

const fetchMock = vi.mocked(global.fetch);

const data = {
  name: 'Awa Diop',
  firstName: 'Awa',
  lastName: 'Diop',
  email: 'awa@example.com',
  phone: '+33600000000',
  company: '',
  address: '',
  dateOfBirth: '',
  countryOfResidence: '',
  targetCountry: '',
  targetCity: '',
  monthlyBudget: '',
  specialty: '',
};

function jsonResponse(status: number, body: unknown, text = '') {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    json: async () => body,
    text: async () => text,
  } as Response;
}

describe('ProfileSettings', () => {
  const reloadSpy = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    confirmer.mockReset();
    notifier.addWarning.mockReset();
    notifier.addError.mockReset();
    reloadSpy.mockReset();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: reloadSpy },
    });
    mockUseAuth.mockReturnValue({ user: { email: 'awa@example.com' } });
  });

  it('affiche les champs et laisse l’email non modifiable', () => {
    const setData = vi.fn();
    const onSave = vi.fn();
    render(<ProfileSettings data={data} setData={setData} onSave={onSave} saving={false} />);

    expect(screen.getByDisplayValue('Awa Diop')).toBeInTheDocument();
    expect(screen.getByLabelText(/Email \(non modifiable\)/)).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Nom complet/), { target: { value: 'Awa Ndiaye' } });
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ name: 'Awa Ndiaye' }));
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '+221770000000' } });
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ phone: '+221770000000' }));
    fireEvent.click(screen.getAllByRole('button', { name: /Sauvegarder/ }).at(0)!);
    expect(onSave).toHaveBeenCalled();
  });

  it('affiche l’avatar string et l’avatar objet image', () => {
    mockUseAuth.mockReturnValue({ user: { avatar: '/avatars/awa.png' } });
    const { rerender } = render(
      <ProfileSettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />,
    );
    expect(screen.getByAltText('Photo de profil')).toHaveAttribute('src', '/avatars/awa.png');

    mockUseAuth.mockReturnValue({ user: { avatar: { image: '/avatars/obj.png' } } });
    rerender(<ProfileSettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    expect(screen.getByAltText('Photo de profil')).toHaveAttribute('src', '/avatars/obj.png');
  });

  it('refuse un fichier non image ou trop volumineux', async () => {
    render(<ProfileSettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    const input = screen.getByLabelText(/Uploader une photo de profil/);

    fireEvent.change(input, {
      target: { files: [new File(['x'], 'doc.pdf', { type: 'application/pdf' })] },
    });
    expect(notifier.addWarning).toHaveBeenCalledWith(
      expect.stringMatching(/doit être une image/),
    );

    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [big] } });
    expect(notifier.addWarning).toHaveBeenCalledWith(
      expect.stringMatching(/trop volumineux/),
    );
  });

  it('uploade une photo avec succès et recharge', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { success: true, avatar: '/avatars/new.png' }),
    );
    render(<ProfileSettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.change(screen.getByLabelText(/Uploader une photo de profil/), {
      target: { files: [new File(['img'], 'awa.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(reloadSpy).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/users/me/avatar',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('affiche l’erreur JSON d’upload', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { error: 'Format refusé' }));
    render(<ProfileSettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.change(screen.getByLabelText(/Uploader une photo de profil/), {
      target: { files: [new File(['img'], 'awa.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(screen.getByText(/Format refusé/)).toBeInTheDocument());
  });

  it('affiche l’erreur non-JSON d’upload', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: 'Server Error',
      json: async () => {
        throw new Error('not json');
      },
      text: async () => 'boom',
    } as unknown as Response);
    render(<ProfileSettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.change(screen.getByLabelText(/Uploader une photo de profil/), {
      target: { files: [new File(['img'], 'awa.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(screen.getByText(/Erreur 500/)).toBeInTheDocument());
  });

  it('ne supprime pas l’avatar si la confirmation est annulée', async () => {
    mockUseAuth.mockReturnValue({ user: { avatar: '/avatars/awa.png' } });
    confirmer.mockResolvedValueOnce(false);
    render(<ProfileSettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Supprimer la photo/ }));
    await waitFor(() => expect(confirmer).toHaveBeenCalled());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('supprime l’avatar puis recharge', async () => {
    mockUseAuth.mockReturnValue({ user: { avatar: '/avatars/awa.png' } });
    confirmer.mockResolvedValueOnce(true);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    render(<ProfileSettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Supprimer la photo/ }));
    await waitFor(() => expect(reloadSpy).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith('/api/users/me/avatar', { method: 'DELETE' });
  });

  it('signale l’échec de suppression', async () => {
    mockUseAuth.mockReturnValue({ user: { avatar: '/avatars/awa.png' } });
    confirmer.mockResolvedValueOnce(true);
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { error: 'Suppression impossible' }));
    render(<ProfileSettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Supprimer la photo/ }));
    await waitFor(() =>
      expect(notifier.addError).toHaveBeenCalledWith('Suppression impossible'),
    );
  });

  it('repasse sur l’icône par défaut si l’image échoue', async () => {
    mockUseAuth.mockReturnValue({ user: { avatar: '/avatars/broken.png' } });
    render(<ProfileSettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.error(screen.getByAltText('Photo de profil'));
    await waitFor(() => expect(screen.queryByAltText('Photo de profil')).not.toBeInTheDocument());
  });
});
