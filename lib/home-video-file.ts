/** Reconnaissance des fichiers vidéo et lecture par plages (sans dépendance serveur). */

const VIDEO_TYPES = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogg: 'video/ogg',
} as const;

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.slice(start, start + length));
}

/**
 * Type réel d'après la signature. MP4 et MOV partagent `ftyp` et sont lus comme MP4.
 * WebM est distingué de Matroska, qui ne se lit pas dans le navigateur.
 */
export function sniffVideoType(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  if (ascii(bytes, 4, 4) === 'ftyp') return VIDEO_TYPES.mp4;
  if (ascii(bytes, 0, 4) === 'OggS') return VIDEO_TYPES.ogg;
  const ebml = bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  if (ebml && ascii(bytes, 0, Math.min(bytes.length, 256)).includes('webm')) return VIDEO_TYPES.webm;
  return null;
}

export interface ByteRange {
  start: number;
  end: number;
}

/**
 * En-tête HTTP Range. `null` s'il est absent, `'invalid'` s'il est illisible.
 * `end` est inclusif, comme l'attend GridFS.
 */
export function parseByteRange(
  header: string | null,
  size: number,
): ByteRange | 'invalid' | null {
  if (!header) return null;
  if (size <= 0 || !header.startsWith('bytes=')) return 'invalid';
  const part = header.slice('bytes='.length).split(',')[0] ?? '';
  const [rawStart, rawEnd] = part.split('-');
  if (rawStart === '' && rawEnd) {
    const suffix = Number(rawEnd);
    if (!Number.isInteger(suffix) || suffix <= 0) return 'invalid';
    return { start: Math.max(size - suffix, 0), end: size - 1 };
  }
  const start = Number(rawStart);
  const end = rawEnd === undefined || rawEnd === '' ? size - 1 : Number(rawEnd);
  if (!Number.isInteger(start) || !Number.isInteger(end)) return 'invalid';
  if (start < 0 || end < start || start >= size) return 'invalid';
  return { start, end: Math.min(end, size - 1) };
}
