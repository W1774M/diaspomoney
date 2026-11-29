'use client';

import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { NativeModal } from '@/components/ui/NativeModal';
import { useNotificationManager } from '@/components/ui/Notification';
import {
  ANNOUNCEMENT_IMAGE_MAX_BYTES,
  ANNOUNCEMENT_IMAGE_TYPES,
  HOME_VIDEO_FILE_PATH,
  HOME_VIDEO_FILE_TYPES,
  HOME_VIDEO_MAX_BYTES,
  type HomeVideoKind,
  type HomeVideoRecord,
} from '@/lib/home-content';
import { Eye, EyeOff, Film, ImageUp, Link2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest, iconButtonClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from './shared';

const KIND_LABEL: Record<HomeVideoKind, string> = {
  campaign: 'Campagne',
  testimonial: 'Témoignage',
};

interface FormValues {
  kind: HomeVideoKind;
  title: string;
  detail: string;
  duration: string;
  thumbnail: string;
  videoUrl: string;
  source: 'file' | 'url';
  isActive: boolean;
  order: string;
}

const EMPTY_FORM: FormValues = {
  kind: 'campaign',
  title: '',
  detail: '',
  duration: '',
  thumbnail: '',
  videoUrl: '',
  source: 'file',
  isActive: true,
  order: '',
};

function toForm(video: HomeVideoRecord): FormValues {
  const file = video.videoUrl.startsWith(HOME_VIDEO_FILE_PATH);
  return {
    kind: video.kind,
    title: video.title,
    detail: video.detail,
    duration: video.duration,
    thumbnail: video.thumbnail,
    videoUrl: video.videoUrl,
    source: file || !video.videoUrl ? 'file' : 'url',
    isActive: video.isActive,
    order: String(video.order),
  };
}

function sourceLabel(videoUrl: string): string {
  if (!videoUrl) return 'Vidéo à venir';
  if (videoUrl.startsWith(HOME_VIDEO_FILE_PATH)) return 'Fichier téléversé';
  if (/youtu\.?be/.test(videoUrl)) return 'YouTube';
  if (/vimeo\.com/.test(videoUrl)) return 'Vimeo';
  return 'Lien hébergé';
}

export function VideosPanel() {
  const notify = useNotificationManager();
  const [videos, setVideos] = useState<HomeVideoRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [originalUrl, setOriginalUrl] = useState('');
  const [form, setForm] = useState<FormValues>(EMPTY_FORM);
  const [toDelete, setToDelete] = useState<HomeVideoRecord | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<{ videos: HomeVideoRecord[] }>('/api/home-videos');
      setVideos(data.videos);
    } catch (error) {
      notify.addError(`Chargement impossible : ${(error as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (action: () => Promise<unknown>, success: string): Promise<boolean> => {
    setBusy(true);
    try {
      await action();
      notify.addSuccess(success);
      await load();
      return true;
    } catch (error) {
      notify.addError((error as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const discardUnusedFile = async (url: string) => {
    if (!url.startsWith(HOME_VIDEO_FILE_PATH) || url === originalUrl) return;
    const id = url.slice(HOME_VIDEO_FILE_PATH.length);
    await apiRequest(`/api/home-videos/files/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => undefined);
  };

  const handleVideoUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > HOME_VIDEO_MAX_BYTES) {
      notify.addError('Vidéo trop lourde (80 Mo maximum)');
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.append('video', file);
      const { url } = await apiRequest<{ url: string }>('/api/home-videos/files', {
        method: 'POST',
        body,
      });
      const previous = form.videoUrl;
      setForm((current) => ({ ...current, videoUrl: url, source: 'file' }));
      await discardUnusedFile(previous);
    } catch (error) {
      notify.addError((error as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const handleThumbnail = async (file: File | undefined) => {
    if (!file) return;
    if (!ANNOUNCEMENT_IMAGE_TYPES.includes(file.type)) {
      notify.addError('Format non pris en charge (JPEG, PNG, WebP ou GIF)');
      return;
    }
    if (file.size > ANNOUNCEMENT_IMAGE_MAX_BYTES) {
      notify.addError('Image trop lourde (2 Mo maximum)');
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.append('image', file);
      const { url } = await apiRequest<{ url: string }>('/api/home-announcements/images', {
        method: 'POST',
        body,
      });
      setForm((current) => ({ ...current, thumbnail: url }));
    } catch (error) {
      notify.addError((error as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const switchSource = (source: 'file' | 'url') => {
    const leavingFile = source === 'url' && form.videoUrl.startsWith(HOME_VIDEO_FILE_PATH);
    setForm((current) => ({
      ...current,
      source,
      videoUrl:
        source === 'url'
          ? current.videoUrl.startsWith(HOME_VIDEO_FILE_PATH)
            ? ''
            : current.videoUrl
          : current.videoUrl.startsWith(HOME_VIDEO_FILE_PATH)
            ? current.videoUrl
            : '',
    }));
    if (leavingFile) void discardUnusedFile(form.videoUrl);
  };

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setOriginalUrl('');
    setEditing('new');
  };

  const openEdit = (video: HomeVideoRecord) => {
    setForm(toForm(video));
    setOriginalUrl(video.videoUrl);
    setEditing(video.id);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (form.source === 'file' && form.videoUrl && !form.videoUrl.startsWith(HOME_VIDEO_FILE_PATH)) {
      notify.addError('Téléversez le fichier, ou passez sur un lien hébergé');
      return;
    }
    if (form.source === 'url' && form.videoUrl.startsWith(HOME_VIDEO_FILE_PATH)) {
      notify.addError('Indiquez une adresse https, ou passez sur un fichier');
      return;
    }
    const order = form.order.trim() === '' ? undefined : Number(form.order);
    if (order !== undefined && !Number.isInteger(order)) {
      notify.addError('L’ordre doit être un nombre entier');
      return;
    }
    const payload = {
      kind: form.kind,
      title: form.title,
      detail: form.detail,
      duration: form.duration,
      thumbnail: form.thumbnail,
      videoUrl: form.videoUrl,
      isActive: form.isActive,
      ...(order !== undefined ? { order } : {}),
    };
    const ok =
      editing === 'new'
        ? await run(
            () => apiRequest('/api/home-videos', { method: 'POST', body: JSON.stringify(payload) }),
            'Vidéo créée',
          )
        : await run(
            () =>
              apiRequest(`/api/home-videos/${encodeURIComponent(editing as string)}`, {
                method: 'PATCH',
                body: JSON.stringify(payload),
              }),
            'Vidéo modifiée',
          );
    if (ok) setEditing(null);
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    const { id } = toDelete;
    await run(
      () => apiRequest(`/api/home-videos/${encodeURIComponent(id)}`, { method: 'DELETE' }),
      'Vidéo supprimée',
    );
    setToDelete(null);
  };

  return (
    <section aria-labelledby="videos-admin-title" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="videos-admin-title" className="text-lg font-semibold text-gray-900">
            Vidéos de l’accueil
          </h2>
          <p className="max-w-2xl text-sm text-gray-600">
            Campagnes et témoignages. Ajoutez un fichier de votre ordinateur (MP4, WebM, Ogg ou MOV, 80 Mo
            maximum) ou un lien https : YouTube, Vimeo, AWS ou un autre hébergement.
          </p>
        </div>
        <button type="button" onClick={openCreate} className={primaryButtonClass}>
          <Plus className="h-4 w-4" aria-hidden />
          Nouvelle vidéo
        </button>
      </div>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow">
        {loading ? (
          <p className="p-6 text-center text-gray-600">Chargement…</p>
        ) : videos.length === 0 ? (
          <p className="p-6 text-center text-gray-600">Aucune vidéo.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {videos.map((video) => (
              <li key={video.id} className="flex flex-wrap items-center gap-4 p-4">
                <div className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-orange-100 bg-orange-50">
                  {video.thumbnail ? (
                    <img src={video.thumbnail} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Film className="h-5 w-5 text-brand-700" aria-hidden />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-gray-900">{video.title}</p>
                  <p className="text-xs text-gray-500">
                    {KIND_LABEL[video.kind]} · {sourceLabel(video.videoUrl)}
                    {video.duration ? ` · ${video.duration}` : ''}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                    video.isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-500'
                  }`}
                >
                  {video.isActive ? 'En ligne' : 'Désactivée'}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      void run(
                        () =>
                          apiRequest(`/api/home-videos/${encodeURIComponent(video.id)}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isActive: !video.isActive }),
                          }),
                        video.isActive ? 'Vidéo désactivée' : 'Vidéo activée',
                      )
                    }
                    disabled={busy}
                    className={iconButtonClass}
                    aria-label={video.isActive ? 'Désactiver la vidéo' : 'Activer la vidéo'}
                  >
                    {video.isActive ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                  </button>
                  <button type="button" onClick={() => openEdit(video)} className={iconButtonClass} aria-label="Modifier la vidéo">
                    <Pencil className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => setToDelete(video)}
                    disabled={busy}
                    className={`${iconButtonClass} hover:bg-red-50 hover:text-red-600`}
                    aria-label="Supprimer la vidéo"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <NativeModal
        open={editing !== null}
        onClose={() => setEditing(null)}
        labelledBy="video-form-title"
        className="w-full max-w-2xl rounded-2xl shadow-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          <div className="flex items-start justify-between gap-4">
            <h3 id="video-form-title" className="text-lg font-semibold text-gray-900">
              {editing === 'new' ? 'Nouvelle vidéo' : 'Modifier la vidéo'}
            </h3>
            <button type="button" onClick={() => setEditing(null)} className={iconButtonClass} aria-label="Fermer">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>
              Type
              <select
                value={form.kind}
                onChange={(event) => setForm((current) => ({ ...current, kind: event.target.value as HomeVideoKind }))}
                className={`${inputClass} mt-1`}
              >
                <option value="campaign">Campagne</option>
                <option value="testimonial">Témoignage</option>
              </select>
            </label>
            <label className={labelClass}>
              Ordre
              <input
                inputMode="numeric"
                value={form.order}
                onChange={(event) => setForm((current) => ({ ...current, order: event.target.value }))}
                placeholder="Automatique"
                className={`${inputClass} mt-1`}
              />
            </label>
          </div>

          <label className={labelClass}>
            Titre
            <input
              required
              minLength={2}
              maxLength={120}
              value={form.title}
              onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
              className={`${inputClass} mt-1`}
            />
          </label>

          <label className={labelClass}>
            Sous-titre
            <input
              maxLength={200}
              value={form.detail}
              onChange={(event) => setForm((current) => ({ ...current, detail: event.target.value }))}
              className={`${inputClass} mt-1`}
            />
          </label>

          <label className={labelClass}>
            Durée
            <input
              maxLength={16}
              value={form.duration}
              placeholder="1:45"
              onChange={(event) => setForm((current) => ({ ...current, duration: event.target.value }))}
              className={`${inputClass} mt-1`}
            />
          </label>

          <fieldset>
            <legend className="text-sm font-medium text-gray-700">Source de la vidéo</legend>
            <div className="mt-2 flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 text-sm text-gray-800">
                <input
                  type="radio"
                  name="video-source"
                  checked={form.source === 'file'}
                  onChange={() => switchSource('file')}
                />
                Fichier de l’ordinateur
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-gray-800">
                <input
                  type="radio"
                  name="video-source"
                  checked={form.source === 'url'}
                  onChange={() => switchSource('url')}
                />
                Lien hébergé
              </label>
            </div>
            {form.source === 'file' ? (
              <div className="mt-3 space-y-2">
                <label className={`${secondaryButtonClass} cursor-pointer`}>
                  <Film className="h-4 w-4" aria-hidden />
                  {uploading ? 'Envoi…' : form.videoUrl ? 'Remplacer le fichier' : 'Choisir un fichier'}
                  <input
                    type="file"
                    accept={[...HOME_VIDEO_FILE_TYPES, '.mp4', '.webm', '.ogg', '.mov'].join(',')}
                    className="sr-only"
                    onChange={(event) => {
                      void handleVideoUpload(event.target.files?.[0]);
                      event.target.value = '';
                    }}
                  />
                </label>
                <p className="text-xs text-gray-500">
                  {form.videoUrl.startsWith(HOME_VIDEO_FILE_PATH)
                    ? 'Fichier prêt. MP4, WebM, Ogg ou MOV, 80 Mo maximum.'
                    : 'Sans fichier, la carte affiche « Vidéo à venir ».'}
                </p>
              </div>
            ) : (
              <label className={`${labelClass} mt-3`}>
                Adresse de la vidéo
                <span className="mt-1 flex items-center gap-2">
                  <Link2 className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
                  <input
                    type="url"
                    value={form.videoUrl}
                    placeholder="https://www.youtube.com/watch?v=… ou lien AWS"
                    onChange={(event) => setForm((current) => ({ ...current, videoUrl: event.target.value }))}
                    className={inputClass}
                  />
                </span>
              </label>
            )}
          </fieldset>

          <div>
            <span className={labelClass}>Miniature (facultative)</span>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <label className={`${secondaryButtonClass} cursor-pointer`}>
                <ImageUp className="h-4 w-4" aria-hidden />
                {form.thumbnail ? 'Remplacer la miniature' : 'Choisir une image'}
                <input
                  type="file"
                  accept={ANNOUNCEMENT_IMAGE_TYPES.join(',')}
                  className="sr-only"
                  onChange={(event) => {
                    void handleThumbnail(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
              </label>
              <input
                aria-label="Adresse de la miniature"
                value={form.thumbnail}
                placeholder="ou une adresse https"
                onChange={(event) => setForm((current) => ({ ...current, thumbnail: event.target.value }))}
                className={`${inputClass} min-w-0 flex-1`}
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-gray-800">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => setForm((current) => ({ ...current, isActive: event.target.checked }))}
            />
            Visible sur l’accueil
          </label>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className={secondaryButtonClass}>
              Annuler
            </button>
            <button type="submit" disabled={busy || uploading} className={primaryButtonClass}>
              Enregistrer
            </button>
          </div>
        </form>
      </NativeModal>

      <ConfirmDialog
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        title="Supprimer cette vidéo ?"
        message="La vidéo sera retirée de l’accueil. Un fichier téléversé qui n’est plus utilisé est supprimé aussi."
        confirmText="Supprimer"
        variant="danger"
        isLoading={busy}
      />
    </section>
  );
}
