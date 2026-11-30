import { describe, expect, it } from 'vitest';
import { parseByteRange, sniffVideoType } from '@/lib/home-video-file';
import { selectPublicHomeVideos, toHomeVideoCard } from '@/components/features/home/home-videos';
import type { HomeVideoRecord } from '@/lib/home-content';

const ftyp = () => {
  const bytes = new Uint8Array(16);
  bytes.set([0x66, 0x74, 0x79, 0x70], 4);
  return bytes;
};

describe('sniffVideoType', () => {
  it('reconnaît MP4, WebM et Ogg', () => {
    expect(sniffVideoType(ftyp())).toBe('video/mp4');
    const webm = new Uint8Array(16);
    webm.set([0x1a, 0x45, 0xdf, 0xa3]);
    webm.set([0x77, 0x65, 0x62, 0x6d], 8);
    expect(sniffVideoType(webm)).toBe('video/webm');
    const ogg = new Uint8Array(12);
    ogg.set([0x4f, 0x67, 0x67, 0x53]);
    expect(sniffVideoType(ogg)).toBe('video/ogg');
  });

  it('refuse un fichier trop court, Matroska ou un texte', () => {
    expect(sniffVideoType(new Uint8Array([1, 2, 3]))).toBeNull();
    const mkv = new Uint8Array(16);
    mkv.set([0x1a, 0x45, 0xdf, 0xa3]);
    expect(sniffVideoType(mkv)).toBeNull();
    expect(sniffVideoType(new Uint8Array(12).fill(0x41))).toBeNull();
  });
});

describe('parseByteRange', () => {
  it('lit une plage, un suffixe, ou l’absence d’en-tête', () => {
    expect(parseByteRange(null, 100)).toBeNull();
    expect(parseByteRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(parseByteRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseByteRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
  });

  it('refuse une plage illisible', () => {
    expect(parseByteRange('bytes=200-210', 100)).toBe('invalid');
    expect(parseByteRange('items=0-1', 100)).toBe('invalid');
    expect(parseByteRange('bytes=0-1', 0)).toBe('invalid');
  });
});

describe('vidéos publiques', () => {
  const record = (extra: Partial<HomeVideoRecord>): HomeVideoRecord => ({
    id: 'v1',
    kind: 'testimonial',
    title: 'Awa',
    detail: '',
    duration: '',
    thumbnail: '',
    videoUrl: '',
    isActive: true,
    order: 1,
    ...extra,
  });

  it('retire les champs vides et ne publie que les vidéos actives, dans l’ordre', () => {
    expect(toHomeVideoCard(record({ detail: 'Dakar', videoUrl: 'https://cdn.example.com/a.mp4' }))).toEqual({
      id: 'v1',
      kind: 'testimonial',
      title: 'Awa',
      detail: 'Dakar',
      videoUrl: 'https://cdn.example.com/a.mp4',
    });

    const visible = selectPublicHomeVideos([
      record({ id: 'off', title: 'Masquée', isActive: false, order: 0 }),
      record({ id: 'b', title: 'B', order: 2 }),
      record({ id: 'a', title: 'A', order: 2 }),
      record({ id: 'c', title: 'C', order: 1 }),
    ]);
    expect(visible.map((video) => video.id)).toEqual(['c', 'a', 'b']);
  });
});
