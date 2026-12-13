// @vitest-environment node
/**
 * lib/provider-applications : libellés, détection du type de pièce, schéma de mise à jour
 * et conversion d'un document Mongo.
 */
import { describe, expect, it } from 'vitest';

import {
  normalizeApplicationStatus,
  providerApplicationDocumentLabel,
  ProviderApplicationUpdateSchema,
  sniffApplicationDocument,
  toProviderApplication,
} from '@/lib/provider-applications';

const bytes = (...values: number[]) => new Uint8Array(values);

describe('lib/provider-applications', () => {
  it('donne le libellé d’une pièce, avec repli', () => {
    expect(providerApplicationDocumentLabel('identity')).toBe("Pièce d'identité");
    expect(providerApplicationDocumentLabel('insurance')).toBe('Assurance responsabilité civile');
    expect(providerApplicationDocumentLabel('autre')).toBe('Pièce jointe');
  });

  it('reconnaît PDF, JPEG, PNG et WebP d’après la signature', () => {
    expect(sniffApplicationDocument(bytes(0x25, 0x50, 0x44, 0x46, 0x2d))).toBe('application/pdf');
    expect(sniffApplicationDocument(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffApplicationDocument(bytes(0x89, 0x50, 0x4e, 0x47))).toBe('image/png');
    const webp = bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, ...Array.from('WEBP', (c) => c.charCodeAt(0)));
    expect(sniffApplicationDocument(webp)).toBe('image/webp');
    const wav = bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, ...Array.from('WAVE', (c) => c.charCodeAt(0)));
    expect(sniffApplicationDocument(wav)).toBeNull();
    expect(sniffApplicationDocument(bytes(0x52, 0x49, 0x46, 0x46))).toBeNull();
    expect(sniffApplicationDocument(bytes(0xff))).toBeNull();
  });

  it('valide une mise à jour', () => {
    expect(ProviderApplicationUpdateSchema.safeParse({ status: 'accepted' }).success).toBe(true);
    expect(ProviderApplicationUpdateSchema.parse({ note: '  rappel  ' })).toEqual({ note: 'rappel' });
    expect(ProviderApplicationUpdateSchema.safeParse({}).success).toBe(false);
    expect(ProviderApplicationUpdateSchema.safeParse({ status: 'archived' }).success).toBe(false);
  });

  it('normalise un statut inconnu en « new »', () => {
    expect(normalizeApplicationStatus('contacted')).toBe('contacted');
    expect(normalizeApplicationStatus(undefined)).toBe('new');
  });

  it('convertit un document complet proposé par un CSM', () => {
    expect(
      toProviderApplication({
        _id: 'a1',
        name: 'Awa',
        email: 'awa@d.fr',
        phone: '+221',
        status: 'rejected',
        note: 'Incomplet',
        documents: [
          { kind: 'identity', fileId: 'f1', fileName: 'cni.pdf', contentType: 'application/pdf' },
          { kind: 'address', fileId: 'f2' },
          { kind: 'autre', fileId: 'f3' },
          { kind: 'skills', fileId: '' },
          null,
          'texte',
        ],
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: new Date('2026-11-02T10:00:00.000Z'),
        source: 'csm',
        csmName: 'Fatou',
        providerUserId: { toString: () => 'u9' },
      }),
    ).toEqual({
      id: 'a1',
      name: 'Awa',
      email: 'awa@d.fr',
      phone: '+221',
      status: 'rejected',
      note: 'Incomplet',
      documents: [
        { kind: 'identity', fileId: 'f1', fileName: 'cni.pdf', contentType: 'application/pdf' },
        { kind: 'address', fileId: 'f2', fileName: 'document', contentType: 'application/octet-stream' },
      ],
      submittedAt: '2026-11-01T10:00:00.000Z',
      updatedAt: '2026-11-02T10:00:00.000Z',
      source: 'csm',
      proposedBy: 'Fatou',
      providerUserId: 'u9',
    });
  });

  it('applique les replis d’un document minimal', () => {
    expect(toProviderApplication({ _id: 'a2', submittedAt: 'pas une date', csmName: '' })).toEqual({
      id: 'a2',
      name: '',
      email: '',
      phone: '',
      status: 'new',
      note: '',
      documents: [],
      submittedAt: null,
      updatedAt: null,
      source: 'roadmap',
    });
  });
});
