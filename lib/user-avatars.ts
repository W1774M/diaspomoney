/**
 * Photos de profil.
 * En production, Next ne sert que les fichiers de `public/` présents au démarrage :
 * une photo écrite ensuite répond 404. On les enregistre donc en base.
 * Les anciennes adresses `/uploads/avatars/…` restent lisibles tant que le fichier
 * est encore sur le disque.
 */
import { ObjectId } from 'mongodb';
import { join } from 'path';

export const USER_AVATARS_COLLECTION = 'user_avatars';
export const USER_AVATAR_API_PATH = '/api/users/avatars/';

const DISK_PREFIX = '/uploads/avatars/';
const FILE_NAME = /^[a-f0-9]{24}-\d+\.(?:jpe?g|png|webp|gif)$/i;

const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

export function userAvatarUrl(id: string): string {
  return `${USER_AVATAR_API_PATH}${id}`;
}

/** Identifiant Mongo d'une photo servie par l'API, ou null. */
export function avatarApiId(url: string): string | null {
  if (!url.startsWith(USER_AVATAR_API_PATH)) return null;
  const id = url.slice(USER_AVATAR_API_PATH.length);
  return ObjectId.isValid(id) && id.length === 24 ? id : null;
}

/** Nom de fichier disque sûr, ou null si l'adresse sort du dossier des avatars. */
export function diskAvatarFileName(urlOrName: string): string | null {
  const name = urlOrName.startsWith(DISK_PREFIX) ? urlOrName.slice(DISK_PREFIX.length) : urlOrName;
  if (name.includes('/') || name.includes('\\') || !FILE_NAME.test(name)) return null;
  return name;
}

export function diskAvatarPath(urlOrName: string): string | null {
  const name = diskAvatarFileName(urlOrName);
  if (!name) return null;
  return join(process.cwd(), 'public', 'uploads', 'avatars', name);
}

export function diskAvatarContentType(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return CONTENT_TYPES[ext] ?? 'application/octet-stream';
}
