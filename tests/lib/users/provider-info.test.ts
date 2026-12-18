// @vitest-environment node
/**
 * Adresse professionnelle des prestataires : normalisation, fusion dans le
 * providerInfo existant, et PUT /api/users/[id] qui ne doit plus l'écraser.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  getCollection: vi.fn(),
  findOne: vi.fn(),
  updateUserProfile: vi.fn(),
  getAuthorizationContext: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: h.auth }));
vi.mock('@/lib/mongodb', () => ({ getCollection: h.getCollection }));
vi.mock('@/services/user/user.service', () => ({
  userService: { updateUserProfile: h.updateUserProfile, getAuthorizationContext: h.getAuthorizationContext },
}));

import { PUT } from '@/app/api/users/[id]/route';
import { mergeProviderInfo, normalizeProfessionalAddress } from '@/lib/users/provider-info';

const CLINIC_ID = '6b03aaaa0000000000001234';
const ADMIN_ID = '6b03aaaa0000000000009999';

const seededClinicInfo = {
  type: 'INSTITUTION',
  category: 'HEALTH',
  slug: 'clinique-de-bonapriso',
  specialties: ['Médecine Générale'],
  rating: 4.5,
  reviewCount: 12,
  institution: { legalName: 'Clinique de Bonapriso', certifications: [] },
  professionalAddress: {
    district: 'Bonapriso',
    city: 'Douala',
    country: 'CM',
    coordinates: { latitude: 4.03, longitude: 9.69 },
  },
  consultationPrices: { generalist: 19, specialist: 29, currency: 'EUR' },
};

describe('normalizeProfessionalAddress', () => {
  it('nettoie les champs texte et met le pays en majuscules', () => {
    expect(
      normalizeProfessionalAddress({ street: ' 12 rue ', district: ' Akwa ', city: ' Douala ', country: ' cm ', postalCode: '', extra: 'x' }),
    ).toEqual({ street: '12 rue', district: 'Akwa', city: 'Douala', country: 'CM', postalCode: '' });
  });

  it('ignore les valeurs absentes ou non textuelles', () => {
    expect(normalizeProfessionalAddress({ city: 'Lomé', country: 42 })).toEqual({ city: 'Lomé' });
    expect(normalizeProfessionalAddress(null)).toEqual({});
    expect(normalizeProfessionalAddress('Douala')).toEqual({});
  });
});

describe('mergeProviderInfo', () => {
  it('conserve slug, tarifs, note et coordonnées lors d’une modification depuis l’admin', () => {
    const merged = mergeProviderInfo(seededClinicInfo, {
      type: 'INSTITUTION',
      category: 'HEALTH',
      specialties: ['Médecine Générale', 'Pédiatrie'],
      institution: { legalName: 'Clinique de Bonapriso', registrationNumber: 'RC-1' },
      professionalAddress: { street: '', district: 'Bonapriso', city: 'Douala', country: 'cm', postalCode: '' },
    });

    expect(merged).toMatchObject({
      slug: 'clinique-de-bonapriso',
      rating: 4.5,
      reviewCount: 12,
      consultationPrices: { generalist: 19, specialist: 29, currency: 'EUR' },
      specialties: ['Médecine Générale', 'Pédiatrie'],
      institution: { legalName: 'Clinique de Bonapriso', registrationNumber: 'RC-1' },
    });
    expect(merged.professionalAddress).toEqual({
      street: '',
      district: 'Bonapriso',
      city: 'Douala',
      country: 'CM',
      postalCode: '',
      coordinates: { latitude: 4.03, longitude: 9.69 },
    });
  });

  it('garde l’adresse existante si la mise à jour n’en contient pas, et part de rien sinon', () => {
    expect(mergeProviderInfo(seededClinicInfo, { recommended: true }).professionalAddress).toBe(
      seededClinicInfo.professionalAddress,
    );
    expect(mergeProviderInfo(null, { type: 'INDIVIDUAL', professionalAddress: { city: 'Brazzaville', country: 'cg' } })).toEqual({
      type: 'INDIVIDUAL',
      professionalAddress: { city: 'Brazzaville', country: 'CG' },
    });
    expect(mergeProviderInfo({ professionalAddress: 'texte libre' }, { professionalAddress: { city: 'Douala' } })).toEqual({
      professionalAddress: { city: 'Douala' },
    });
  });
});

describe('PUT /api/users/[id] (providerInfo)', () => {
  const put = (body: Record<string, unknown>) =>
    PUT(
      new NextRequest(`http://localhost/api/users/${CLINIC_ID}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
      { params: { id: CLINIC_ID } },
    );

  beforeEach(() => {
    vi.clearAllMocks();
    h.auth.mockResolvedValue({ user: { id: ADMIN_ID, roles: ['ADMIN'] } });
    h.getAuthorizationContext.mockResolvedValue({ roles: ['ADMIN'] });
    h.findOne.mockResolvedValue({ providerInfo: seededClinicInfo });
    h.getCollection.mockResolvedValue({ findOne: h.findOne });
    h.updateUserProfile.mockResolvedValue({ email: 'clinique@a-completer.invalid' });
  });

  it('fusionne le providerInfo envoyé avec celui en base', async () => {
    const response = await put({
      providerInfo: {
        type: 'INSTITUTION',
        category: 'HEALTH',
        specialties: ['Médecine Générale'],
        professionalAddress: { street: 'Rue Njo-Njo', district: 'Bonapriso', city: 'Douala', country: 'CM', postalCode: '' },
      },
    });

    expect(response.status).toBe(200);
    expect(h.getCollection).toHaveBeenCalledWith('users');
    expect(String(h.findOne.mock.calls[0]![0]._id)).toBe(CLINIC_ID);
    expect(h.findOne.mock.calls[0]![1]).toEqual({ projection: { providerInfo: 1 } });
    const saved = h.updateUserProfile.mock.calls[0]![1].providerInfo;
    expect(saved).toMatchObject({
      slug: 'clinique-de-bonapriso',
      consultationPrices: { generalist: 19, specialist: 29, currency: 'EUR' },
      professionalAddress: { street: 'Rue Njo-Njo', city: 'Douala', country: 'CM', coordinates: { latitude: 4.03, longitude: 9.69 } },
    });
  });

  it('ne lit pas la base quand la mise à jour ne touche pas au providerInfo', async () => {
    const response = await put({ phone: '+237600000000' });
    expect(response.status).toBe(200);
    expect(h.getCollection).not.toHaveBeenCalled();
    expect(h.updateUserProfile.mock.calls[0]![1]).not.toHaveProperty('providerInfo');
  });
});
