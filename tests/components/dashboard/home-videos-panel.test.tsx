/**
 * Panneau admin des vidéos de l'accueil : liste, création, édition,
 * téléversements (vidéo et miniature), activation, suppression et erreurs.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { HomeVideoRecord } from '../../../lib/home-content';

const notify = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  addWarning: vi.fn(),
  addInfo: vi.fn(),
}));

vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));

import { VideosPanel } from '../../../app/dashboard/home-content/_components/VideosPanel';

const fetchMock = vi.mocked(global.fetch);

const video = (extra: Partial<HomeVideoRecord>): HomeVideoRecord => ({
  id: 'v1',
  kind: 'campaign',
  title: 'Campagne santé',
  detail: 'Soins pour vos proches',
  duration: '1:45',
  thumbnail: '/api/home-announcements/images/t1',
  videoUrl: '/api/home-videos/files/f1',
  isActive: true,
  order: 1,
  ...extra,
});

let videos: HomeVideoRecord[];
let calls: { url: string; method: string; body: unknown }[];
let uploadQueue: string[];
let failures: Record<string, { status: number; data: unknown }>;

const json = (data: unknown, ok = true) => ({ ok, json: async () => data }) as Response;

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  calls = [];
  uploadQueue = ['/api/home-videos/files/f2', '/api/home-videos/files/f3'];
  failures = {};
  videos = [
    video({}),
    video({
      id: 'v2',
      kind: 'testimonial',
      title: 'Témoignage Awa',
      duration: '',
      thumbnail: '',
      videoUrl: 'https://www.youtube.com/watch?v=abc',
      isActive: false,
      order: 2,
    }),
    video({ id: 'v3', title: 'Vimeo', videoUrl: 'https://vimeo.com/123', order: 3 }),
    video({ id: 'v4', title: 'Hébergée', videoUrl: 'https://cdn.example.com/v.mp4', order: 4 }),
    video({ id: 'v5', title: 'Bientôt', videoUrl: '', order: 5 }),
  ];
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body =
      init?.body instanceof FormData ? 'form-data' : init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method, body });
    const failure = failures[`${method} ${url}`];
    if (failure) return json(failure.data, false);
    if (url === '/api/home-videos' && method === 'GET') return json({ videos });
    if (url === '/api/home-videos/files' && method === 'POST') return json({ url: uploadQueue.shift() });
    if (url === '/api/home-announcements/images') return json({ url: '/api/home-announcements/images/t9' });
    return json({ success: true });
  });
});

async function renderPanel() {
  render(<VideosPanel />);
  await screen.findByText('Campagne santé');
}

const videoInput = () => document.querySelector('input[type="file"][accept*="video"]') as HTMLInputElement;
const imageInput = () => document.querySelector('input[type="file"][accept*="image"]') as HTMLInputElement;
const save = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' })));

describe('VideosPanel — liste', () => {
  it('affiche le chargement puis les vidéos avec leur type, source, durée et statut', async () => {
    render(<VideosPanel />);
    expect(screen.getByText('Chargement…')).toBeInTheDocument();
    await screen.findByText('Campagne santé');

    expect(screen.getByText('Campagne · Fichier téléversé · 1:45')).toBeInTheDocument();
    expect(screen.getByText('Témoignage · YouTube')).toBeInTheDocument();
    expect(screen.getByText('Campagne · Vimeo · 1:45')).toBeInTheDocument();
    expect(screen.getByText('Campagne · Lien hébergé · 1:45')).toBeInTheDocument();
    expect(screen.getByText('Campagne · Vidéo à venir · 1:45')).toBeInTheDocument();
    expect(screen.getAllByText('En ligne')).toHaveLength(4);
    expect(screen.getByText('Désactivée')).toBeInTheDocument();
    expect(document.querySelector('img[src="/api/home-announcements/images/t1"]')).not.toBeNull();
  });

  it('affiche « Aucune vidéo. » quand la liste est vide', async () => {
    videos = [];
    render(<VideosPanel />);
    expect(await screen.findByText('Aucune vidéo.')).toBeInTheDocument();
  });

  it('signale un échec de chargement', async () => {
    failures['GET /api/home-videos'] = { status: 500, data: { error: 'Base indisponible' } };
    render(<VideosPanel />);
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Chargement impossible : Base indisponible'));
    expect(screen.getByText('Aucune vidéo.')).toBeInTheDocument();
  });
});

describe('VideosPanel — activation et suppression', () => {
  it('désactive puis active une vidéo et recharge la liste', async () => {
    await renderPanel();

    await act(async () => fireEvent.click(screen.getAllByRole('button', { name: 'Désactiver la vidéo' })[0]!));
    expect(calls).toContainEqual({ url: '/api/home-videos/v1', method: 'PATCH', body: { isActive: false } });
    expect(notify.addSuccess).toHaveBeenCalledWith('Vidéo désactivée');

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Activer la vidéo' })));
    expect(calls).toContainEqual({ url: '/api/home-videos/v2', method: 'PATCH', body: { isActive: true } });
    expect(notify.addSuccess).toHaveBeenCalledWith('Vidéo activée');
    expect(calls.filter((c) => c.url === '/api/home-videos' && c.method === 'GET')).toHaveLength(3);
  });

  it('remonte l’erreur du serveur lors d’une activation refusée', async () => {
    failures['PATCH /api/home-videos/v2'] = { status: 403, data: { message: 'Accès refusé' } };
    await renderPanel();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Activer la vidéo' })));
    expect(notify.addError).toHaveBeenCalledWith('Accès refusé');
    expect(notify.addSuccess).not.toHaveBeenCalled();
  });

  it('annule puis confirme la suppression d’une vidéo', async () => {
    await renderPanel();

    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer la vidéo' })[1]!);
    expect(screen.getByRole('dialog', { name: 'Supprimer cette vidéo ?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog', { name: 'Supprimer cette vidéo ?' })).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer la vidéo' })[1]!);
    const dialog = screen.getByRole('dialog', { name: 'Supprimer cette vidéo ?' });
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' })));

    expect(calls).toContainEqual({ url: '/api/home-videos/v2', method: 'DELETE', body: undefined });
    expect(notify.addSuccess).toHaveBeenCalledWith('Vidéo supprimée');
    expect(screen.queryByRole('dialog', { name: 'Supprimer cette vidéo ?' })).not.toBeInTheDocument();
  });

  it('ferme la confirmation même si la suppression échoue', async () => {
    failures['DELETE /api/home-videos/v1'] = { status: 404, data: { error: 'Vidéo introuvable' } };
    await renderPanel();

    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer la vidéo' })[0]!);
    const dialog = screen.getByRole('dialog', { name: 'Supprimer cette vidéo ?' });
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' })));

    expect(notify.addError).toHaveBeenCalledWith('Vidéo introuvable');
    expect(screen.queryByRole('dialog', { name: 'Supprimer cette vidéo ?' })).not.toBeInTheDocument();
  });
});

describe('VideosPanel — création', () => {
  it('crée une vidéo avec fichier et miniature téléversés', async () => {
    await renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle vidéo' }));
    expect(screen.getByRole('heading', { name: 'Nouvelle vidéo' })).toBeInTheDocument();
    expect(screen.getByText('Sans fichier, la carte affiche « Vidéo à venir ».')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'testimonial' } });
    fireEvent.change(screen.getByLabelText('Ordre'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Témoignage Moussa' } });
    fireEvent.change(screen.getByLabelText('Sous-titre'), { target: { value: 'Paris → Dakar' } });
    fireEvent.change(screen.getByLabelText('Durée'), { target: { value: '2:10' } });

    const file = new File(['data'], 'x.mp4', { type: 'video/mp4' });
    await act(async () => fireEvent.change(videoInput(), { target: { files: [file] } }));
    expect(calls).toContainEqual({ url: '/api/home-videos/files', method: 'POST', body: 'form-data' });
    expect(screen.getByText('Fichier prêt. MP4, WebM, Ogg ou MOV, 80 Mo maximum.')).toBeInTheDocument();
    expect(screen.getByText('Remplacer le fichier')).toBeInTheDocument();

    const image = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'mini.jpg', { type: 'image/jpeg' });
    await act(async () => fireEvent.change(imageInput(), { target: { files: [image] } }));
    expect(screen.getByLabelText('Adresse de la miniature')).toHaveValue('/api/home-announcements/images/t9');
    expect(screen.getByText('Remplacer la miniature')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Visible sur l’accueil'));
    await save();

    const post = calls.find((c) => c.url === '/api/home-videos' && c.method === 'POST');
    expect(post?.body).toEqual({
      kind: 'testimonial',
      title: 'Témoignage Moussa',
      detail: 'Paris → Dakar',
      duration: '2:10',
      thumbnail: '/api/home-announcements/images/t9',
      videoUrl: '/api/home-videos/files/f2',
      isActive: false,
      order: 7,
    });
    expect(notify.addSuccess).toHaveBeenCalledWith('Vidéo créée');
    expect(screen.queryByRole('heading', { name: 'Nouvelle vidéo' })).not.toBeInTheDocument();
  });

  it('crée une vidéo par lien hébergé sans ordre ni miniature téléversée', async () => {
    await renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle vidéo' }));

    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Campagne AWS' } });
    fireEvent.click(screen.getByLabelText('Lien hébergé'));
    fireEvent.change(screen.getByLabelText('Adresse de la vidéo'), {
      target: { value: 'https://cdn.example.com/c.mp4' },
    });
    fireEvent.change(screen.getByLabelText('Adresse de la miniature'), {
      target: { value: 'https://cdn.example.com/c.jpg' },
    });
    await save();

    const post = calls.find((c) => c.url === '/api/home-videos' && c.method === 'POST');
    expect(post?.body).toEqual({
      kind: 'campaign',
      title: 'Campagne AWS',
      detail: '',
      duration: '',
      thumbnail: 'https://cdn.example.com/c.jpg',
      videoUrl: 'https://cdn.example.com/c.mp4',
      isActive: true,
    });
  });

  it('refuse un ordre non entier', async () => {
    await renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle vidéo' }));
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Vidéo test' } });
    fireEvent.change(screen.getByLabelText('Ordre'), { target: { value: '1.5' } });
    await save();

    expect(notify.addError).toHaveBeenCalledWith('L’ordre doit être un nombre entier');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('garde le formulaire ouvert si la création échoue', async () => {
    failures['POST /api/home-videos'] = {
      status: 400,
      data: { error: 'Erreur de validation', details: { issues: [{ message: 'Adresse https:// attendue' }] } },
    };
    await renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle vidéo' }));
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Vidéo test' } });
    await save();

    expect(notify.addError).toHaveBeenCalledWith('Erreur de validation : Adresse https:// attendue');
    expect(screen.getByRole('heading', { name: 'Nouvelle vidéo' })).toBeInTheDocument();
  });

  it('ferme le formulaire par la croix, le bouton Annuler ou la fermeture native', async () => {
    await renderPanel();
    const heading = () => screen.queryByRole('heading', { name: 'Nouvelle vidéo' });

    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle vidéo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(heading()).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle vidéo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(heading()).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle vidéo' }));
    fireEvent(document.querySelector('dialog')!, new Event('close'));
    expect(heading()).not.toBeInTheDocument();
  });
});

describe('VideosPanel — téléversements', () => {
  async function openCreate() {
    await renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle vidéo' }));
  }

  it('refuse une vidéo de plus de 80 Mo sans l’envoyer', async () => {
    await openCreate();
    const big = new File(['x'], 'x.mp4', { type: 'video/mp4' });
    Object.defineProperty(big, 'size', { value: 80 * 1024 * 1024 + 1 });
    await act(async () => fireEvent.change(videoInput(), { target: { files: [big] } }));

    expect(notify.addError).toHaveBeenCalledWith('Vidéo trop lourde (80 Mo maximum)');
    expect(calls.some((c) => c.url === '/api/home-videos/files')).toBe(false);
  });

  it('ignore une sélection de fichier vide', async () => {
    await openCreate();
    await act(async () => fireEvent.change(videoInput(), { target: { files: [] } }));
    await act(async () => fireEvent.change(imageInput(), { target: { files: [] } }));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    expect(notify.addError).not.toHaveBeenCalled();
  });

  it('affiche « Envoi… » pendant le téléversement puis signale l’échec', async () => {
    let reject!: (reason: Error) => void;
    await openCreate();
    fetchMock.mockImplementationOnce(() => new Promise<Response>((_, r) => (reject = r)));

    fireEvent.change(videoInput(), { target: { files: [new File(['data'], 'x.mp4', { type: 'video/mp4' })] } });
    expect(screen.getByText('Envoi…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();

    await act(async () => reject(new Error('Réseau coupé')));
    expect(notify.addError).toHaveBeenCalledWith('Réseau coupé');
    expect(screen.getByText('Choisir un fichier')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeEnabled();
  });

  it('supprime le fichier précédent non enregistré lors d’un remplacement', async () => {
    await openCreate();
    await act(async () =>
      fireEvent.change(videoInput(), { target: { files: [new File(['a'], 'a.mp4', { type: 'video/mp4' })] } }),
    );
    await act(async () =>
      fireEvent.change(videoInput(), { target: { files: [new File(['b'], 'b.mp4', { type: 'video/mp4' })] } }),
    );

    expect(calls).toContainEqual({ url: '/api/home-videos/files/f2', method: 'DELETE', body: undefined });
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Vidéo remplacée' } });
    await save();
    const post = calls.find((c) => c.url === '/api/home-videos' && c.method === 'POST');
    expect(post?.body).toMatchObject({ videoUrl: '/api/home-videos/files/f3' });
  });

  it('ignore l’échec de suppression du fichier abandonné', async () => {
    failures['DELETE /api/home-videos/files/f2'] = { status: 500, data: {} };
    await openCreate();
    await act(async () =>
      fireEvent.change(videoInput(), { target: { files: [new File(['a'], 'a.mp4', { type: 'video/mp4' })] } }),
    );
    await act(async () => fireEvent.click(screen.getByLabelText('Lien hébergé')));

    expect(calls).toContainEqual({ url: '/api/home-videos/files/f2', method: 'DELETE', body: undefined });
    expect(notify.addError).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Adresse de la vidéo')).toHaveValue('');
  });

  it('refuse une miniature au mauvais format ou trop lourde, et signale un échec d’envoi', async () => {
    await openCreate();

    const svg = new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' });
    await act(async () => fireEvent.change(imageInput(), { target: { files: [svg] } }));
    expect(notify.addError).toHaveBeenCalledWith('Format non pris en charge (JPEG, PNG, WebP ou GIF)');

    const big = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 2 * 1024 * 1024 + 1 });
    await act(async () => fireEvent.change(imageInput(), { target: { files: [big] } }));
    expect(notify.addError).toHaveBeenCalledWith('Image trop lourde (2 Mo maximum)');
    expect(calls.some((c) => c.url === '/api/home-announcements/images')).toBe(false);

    failures['POST /api/home-announcements/images'] = { status: 413, data: { error: 'Fichier refusé' } };
    const png = new File(['png'], 'ok.png', { type: 'image/png' });
    await act(async () => fireEvent.change(imageInput(), { target: { files: [png] } }));
    expect(notify.addError).toHaveBeenCalledWith('Fichier refusé');
    expect(screen.getByLabelText('Adresse de la miniature')).toHaveValue('');
  });
});

describe('VideosPanel — édition', () => {
  it('pré-remplit le formulaire et enregistre les modifications', async () => {
    await renderPanel();
    fireEvent.click(screen.getAllByRole('button', { name: 'Modifier la vidéo' })[0]!);

    expect(screen.getByRole('heading', { name: 'Modifier la vidéo' })).toBeInTheDocument();
    expect(screen.getByLabelText('Titre')).toHaveValue('Campagne santé');
    expect(screen.getByLabelText('Ordre')).toHaveValue('1');
    expect(screen.getByLabelText('Fichier de l’ordinateur')).toBeChecked();
    expect(screen.getByText('Fichier prêt. MP4, WebM, Ogg ou MOV, 80 Mo maximum.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Campagne santé 2027' } });
    fireEvent.change(screen.getByLabelText('Ordre'), { target: { value: '' } });
    await save();

    expect(calls).toContainEqual({
      url: '/api/home-videos/v1',
      method: 'PATCH',
      body: {
        kind: 'campaign',
        title: 'Campagne santé 2027',
        detail: 'Soins pour vos proches',
        duration: '1:45',
        thumbnail: '/api/home-announcements/images/t1',
        videoUrl: '/api/home-videos/files/f1',
        isActive: true,
      },
    });
    expect(notify.addSuccess).toHaveBeenCalledWith('Vidéo modifiée');
    expect(screen.queryByRole('heading', { name: 'Modifier la vidéo' })).not.toBeInTheDocument();
  });

  it('conserve le fichier d’origine quand on le remplace ou passe sur un lien', async () => {
    await renderPanel();
    fireEvent.click(screen.getAllByRole('button', { name: 'Modifier la vidéo' })[0]!);

    await act(async () =>
      fireEvent.change(videoInput(), { target: { files: [new File(['a'], 'a.mp4', { type: 'video/mp4' })] } }),
    );
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);

    await act(async () => fireEvent.click(screen.getByLabelText('Lien hébergé')));
    expect(calls).toContainEqual({ url: '/api/home-videos/files/f2', method: 'DELETE', body: undefined });
    expect(calls.some((c) => c.url === '/api/home-videos/files/f1' && c.method === 'DELETE')).toBe(false);
  });

  it('ouvre une vidéo YouTube en mode lien et vide l’adresse en repassant sur fichier', async () => {
    await renderPanel();
    fireEvent.click(screen.getAllByRole('button', { name: 'Modifier la vidéo' })[1]!);

    expect(screen.getByLabelText('Lien hébergé')).toBeChecked();
    expect(screen.getByLabelText('Adresse de la vidéo')).toHaveValue('https://www.youtube.com/watch?v=abc');
    expect(screen.getByLabelText('Type')).toHaveValue('testimonial');
    expect(screen.getByLabelText('Visible sur l’accueil')).not.toBeChecked();

    fireEvent.click(screen.getByLabelText('Fichier de l’ordinateur'));
    expect(screen.getByText('Choisir un fichier')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Lien hébergé'));
    expect(screen.getByLabelText('Adresse de la vidéo')).toHaveValue('');
  });

  it('ouvre une vidéo sans adresse en mode fichier', async () => {
    await renderPanel();
    fireEvent.click(screen.getAllByRole('button', { name: 'Modifier la vidéo' })[4]!);
    expect(screen.getByLabelText('Fichier de l’ordinateur')).toBeChecked();
    expect(screen.getByText('Sans fichier, la carte affiche « Vidéo à venir ».')).toBeInTheDocument();
  });

  it('refuse un fichier interne saisi comme lien hébergé (validation native contournée)', async () => {
    await renderPanel();
    fireEvent.click(screen.getAllByRole('button', { name: 'Modifier la vidéo' })[3]!);
    fireEvent.change(screen.getByLabelText('Adresse de la vidéo'), {
      target: { value: '/api/home-videos/files/f1' },
    });
    await act(async () => fireEvent.submit(document.querySelector('form')!));

    expect(notify.addError).toHaveBeenCalledWith('Indiquez une adresse https, ou passez sur un fichier');
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('garde le formulaire ouvert si la modification échoue', async () => {
    failures['PATCH /api/home-videos/v3'] = { status: 500, data: {} };
    await renderPanel();
    fireEvent.click(screen.getAllByRole('button', { name: 'Modifier la vidéo' })[2]!);
    await save();

    expect(notify.addError).toHaveBeenCalledWith('Erreur inattendue');
    expect(screen.getByRole('heading', { name: 'Modifier la vidéo' })).toBeInTheDocument();
  });
});
