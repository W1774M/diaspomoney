import { describe, expect, it } from 'vitest';
import {
  avatarApiId,
  diskAvatarContentType,
  diskAvatarFileName,
  diskAvatarPath,
  userAvatarUrl,
} from '@/lib/user-avatars';

const NAME = '507f1f77bcf86cd799439011-1700000000000.jpg';

describe('photos de profil', () => {
  it('construit l’adresse servie par l’API', () => {
    expect(userAvatarUrl('507f1f77bcf86cd799439012')).toBe(
      '/api/users/avatars/507f1f77bcf86cd799439012',
    );
    expect(avatarApiId('/api/users/avatars/507f1f77bcf86cd799439012')).toBe(
      '507f1f77bcf86cd799439012',
    );
    expect(avatarApiId('/api/users/avatars/pas-un-id')).toBeNull();
    expect(avatarApiId('/uploads/avatars/a.jpg')).toBeNull();
  });

  it('n’accepte qu’un nom de fichier dans le dossier des avatars', () => {
    expect(diskAvatarFileName(NAME)).toBe(NAME);
    expect(diskAvatarFileName(`/uploads/avatars/${NAME}`)).toBe(NAME);
    expect(diskAvatarFileName('/uploads/avatars/../secret.jpg')).toBeNull();
    expect(diskAvatarFileName('old.png')).toBeNull();
    expect(diskAvatarPath(`/uploads/avatars/${NAME}`)).toMatch(/public[\\/]uploads[\\/]avatars[\\/]/);
    expect(diskAvatarContentType(NAME)).toBe('image/jpeg');
  });
});
