import { describe, expect, it } from 'vitest';

import imageLoader from '@/lib/image-loader';

describe('imageLoader', () => {
  it('sert une image locale telle quelle', () => {
    expect(imageLoader({ src: '/images/logo.png', width: 64 })).toBe('/images/logo.png');
  });

  it('passe une image externe par l’optimiseur, avec la qualité si elle est fournie', () => {
    expect(imageLoader({ src: 'https://cdn.example/a.png', width: 128 })).toBe(
      '/_next/image?url=https%3A%2F%2Fcdn.example%2Fa.png&w=128',
    );
    expect(imageLoader({ src: 'https://cdn.example/a.png', width: 128, quality: 75 })).toBe(
      '/_next/image?url=https%3A%2F%2Fcdn.example%2Fa.png&w=128&q=75',
    );
  });
});
