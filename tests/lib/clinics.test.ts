// @vitest-environment node
/**
 * Cliniques partenaires : données d'import, script de création des prestataires,
 * conversion en carte clinique, accès base et routes publiques.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ getCollection: vi.fn() }));
vi.mock('@/lib/mongodb', () => ({ getCollection: h.getCollection }));

import { GET as getClinic } from '@/app/api/clinics/[id]/route';
import { GET as listClinicsRoute } from '@/app/api/clinics/route';
import seed from '@/data/health-clinics.json';
import { formatConsultationPrice, toClinicOption } from '@/lib/clinics';
import { findHealthClinic, listHealthClinics } from '@/lib/clinics.server';
import {
  buildClinicProviderDocument,
  loadClinics,
  placeholderEmailFor,
  seedHealthClinics,
} from '../../scripts/seed-health-clinics.mjs';

const ACTIVE_HEALTH_INSTITUTION = {
  roles: 'PROVIDER',
  status: 'ACTIVE',
  'providerInfo.type': 'INSTITUTION',
  'providerInfo.category': 'HEALTH',
};

describe('data/health-clinics.json', () => {
  it('décrit six cliniques complètes à Douala, aux slugs et images uniques', async () => {
    expect(seed).toHaveLength(6);
    expect(await loadClinics()).toEqual(seed);
    expect(new Set(seed.map((c) => c.slug)).size).toBe(seed.length);
    expect(new Set(seed.map((c) => placeholderEmailFor(c.slug))).size).toBe(seed.length);
    for (const clinic of seed) {
      expect(clinic.country).toBe('CM');
      expect(clinic.city).toBe('Douala');
      expect(clinic.specialties.length).toBeGreaterThan(0);
      expect(clinic.consultationPrices.specialist).toBe(29);
      expect(existsSync(path.join(process.cwd(), 'public', clinic.image))).toBe(true);
    }
  });
});

describe('scripts/seed-health-clinics.mjs', () => {
  const clinic = seed[0]!;
  const now = new Date('2026-12-13T20:00:00Z');

  it('construit un prestataire institution santé actif, sans mot de passe', () => {
    const doc = buildClinicProviderDocument(clinic, now);
    expect(doc).toMatchObject({
      email: 'prestataire-cliniquesaintpetersbourg@a-completer.invalid',
      name: 'CLINIQUE SAINT PETERSBOURG',
      roles: ['PROVIDER'],
      status: 'ACTIVE',
      avatar: clinic.image,
      category: 'HEALTH',
      city: 'Douala',
      providerInfo: {
        type: 'INSTITUTION',
        category: 'HEALTH',
        slug: 'clinique-saint-petersbourg',
        institution: { legalName: 'CLINIQUE SAINT PETERSBOURG' },
        professionalAddress: { district: 'Bonaberi', city: 'Douala', country: 'CM' },
        consultationPrices: { generalist: 19, specialist: 29, currency: 'EUR' },
      },
      createdAt: now,
      updatedAt: now,
    });
    expect(doc).not.toHaveProperty('password');
  });

  it('crée seulement les cliniques absentes, et n’écrit rien sans --apply', async () => {
    const users = {
      findOne: vi.fn(async (query: { $or: Array<Record<string, string>> }) =>
        query.$or[0]!['providerInfo.slug'] === 'clinique-house-health' ? { _id: 'existant' } : null,
      ),
      insertOne: vi.fn(),
    };
    const twoClinics = seed.slice(0, 2);

    expect(await seedHealthClinics(users, twoClinics)).toEqual({
      created: ['clinique-saint-petersbourg'],
      skipped: ['clinique-house-health'],
    });
    expect(users.insertOne).not.toHaveBeenCalled();
    expect(users.findOne).toHaveBeenCalledWith(
      { $or: [{ 'providerInfo.slug': 'clinique-saint-petersbourg' }, { email: placeholderEmailFor('clinique-saint-petersbourg') }] },
      { projection: { _id: 1 } },
    );

    await seedHealthClinics(users, twoClinics, { apply: true, now });
    expect(users.insertOne).toHaveBeenCalledTimes(1);
    expect(users.insertOne).toHaveBeenCalledWith(buildClinicProviderDocument(twoClinics[0], now));
  });
});

describe('toClinicOption', () => {
  it('convertit un prestataire importé en carte clinique', () => {
    expect(toClinicOption({ _id: 'p1', ...buildClinicProviderDocument(seed[3]!) })).toEqual({
      id: 'clinique-dentaire-yosam',
      providerId: 'p1',
      name: 'Clinique Dentaire Yosam',
      image: '/img/partners/image-yosam.png',
      location: 'New-belle - Douala',
      country: 'CM',
      specialties: ['Chirurgie dentaire', 'Ortho dentiste'],
      specialistPrice: '29€',
    });
  });

  it('se rabat sur l’identifiant, la raison sociale et les images pour une clinique saisie dans l’admin', () => {
    expect(
      toClinicOption({
        _id: { toString: () => '6b03aaaa0000000000001234' },
        images: ['/uploads/a.png'],
        providerInfo: { institution: { legalName: 'Polyclinique' }, professionalAddress: { city: 'Brazzaville', country: 'cg' } },
      }),
    ).toEqual({
      id: '6b03aaaa0000000000001234',
      providerId: '6b03aaaa0000000000001234',
      name: 'Polyclinique',
      image: '/uploads/a.png',
      location: 'Brazzaville',
      country: 'CG',
      specialties: [],
    });
    expect(toClinicOption({ _id: 'x' })).toMatchObject({ name: 'Clinique partenaire', image: '', location: '', country: '' });
  });

  it('formate les tarifs en euros ou avec le code devise', () => {
    expect(formatConsultationPrice(19)).toBe('19€');
    expect(formatConsultationPrice(19, 'eur')).toBe('19€');
    expect(formatConsultationPrice(10000, 'XAF')).toBe('10000 XAF');
    expect(formatConsultationPrice(undefined)).toBeUndefined();
    expect(formatConsultationPrice(Number.NaN)).toBeUndefined();
  });
});

describe('lib/clinics.server', () => {
  const docs = seed.slice(0, 2).map((c, i) => ({ _id: `p${i}`, ...buildClinicProviderDocument(c) }));
  let users: { find: ReturnType<typeof vi.fn>; findOne: ReturnType<typeof vi.fn> };
  let sort: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sort = vi.fn(() => ({ toArray: async () => docs }));
    users = { find: vi.fn(() => ({ sort })), findOne: vi.fn(async () => docs[1]) };
    h.getCollection.mockReset().mockResolvedValue(users);
  });

  it('liste les institutions santé actives, sans champs privés', async () => {
    const clinics = await listHealthClinics();
    expect(h.getCollection).toHaveBeenCalledWith('users');
    expect(users.find).toHaveBeenCalledWith(ACTIVE_HEALTH_INSTITUTION, { projection: expect.any(Object) });
    const projection = users.find.mock.calls[0]![1].projection;
    expect(projection).not.toHaveProperty('email');
    expect(projection).not.toHaveProperty('phone');
    expect(sort).toHaveBeenCalledWith({ _id: 1 });
    expect(clinics.map((c) => c.id)).toEqual(['clinique-saint-petersbourg', 'clinique-house-health']);
  });

  it('filtre par code pays de l’adresse professionnelle', async () => {
    await listHealthClinics({ country: 'cm' });
    expect(users.find).toHaveBeenCalledWith(
      { ...ACTIVE_HEALTH_INSTITUTION, 'providerInfo.professionalAddress.country': 'CM' },
      expect.anything(),
    );
  });

  it('retrouve une clinique par slug, ou par identifiant de prestataire', async () => {
    expect(await findHealthClinic('clinique-house-health')).toMatchObject({ name: 'CLINIQUE House Health' });
    expect(users.findOne).toHaveBeenLastCalledWith(
      { ...ACTIVE_HEALTH_INSTITUTION, $or: [{ 'providerInfo.slug': 'clinique-house-health' }] },
      { projection: expect.any(Object) },
    );

    await findHealthClinic('6b03aaaa0000000000001234');
    const query = users.findOne.mock.calls.at(-1)![0];
    expect(query.$or).toHaveLength(2);
    expect(String(query.$or[1]._id)).toBe('6b03aaaa0000000000001234');

    users.findOne.mockResolvedValueOnce(null);
    expect(await findHealthClinic('inconnue')).toBeNull();
  });
});

describe('routes /api/clinics', () => {
  const docs = seed.map((c, i) => ({ _id: `p${i}`, ...buildClinicProviderDocument(c) }));
  let users: { find: ReturnType<typeof vi.fn>; findOne: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    users = {
      find: vi.fn(() => ({ sort: () => ({ toArray: async () => docs }) })),
      findOne: vi.fn(async () => docs[0]),
    };
    h.getCollection.mockReset().mockResolvedValue(users);
  });

  it('GET /api/clinics renvoie les cliniques, filtrées par pays, sans cache', async () => {
    const response = await listClinicsRoute(new NextRequest('http://localhost/api/clinics?country=CM'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.clinics).toHaveLength(6);
    expect(users.find.mock.calls[0]![0]['providerInfo.professionalAddress.country']).toBe('CM');

    await listClinicsRoute(new NextRequest('http://localhost/api/clinics'));
    expect(users.find.mock.calls[1]![0]).not.toHaveProperty('providerInfo.professionalAddress.country');
  });

  it('GET /api/clinics refuse un code pays invalide', async () => {
    const response = await listClinicsRoute(new NextRequest('http://localhost/api/clinics?country=Cameroun'));
    expect(response.status).toBe(400);
    expect(users.find).not.toHaveBeenCalled();
  });

  it('GET /api/clinics/[id] renvoie la clinique ou 404', async () => {
    const ok = await getClinic(new NextRequest('http://localhost/api/clinics/clinique-saint-petersbourg'), {
      params: Promise.resolve({ id: 'clinique-saint-petersbourg' }),
    });
    expect(ok.status).toBe(200);
    expect((await ok.json()).clinic).toMatchObject({ id: 'clinique-saint-petersbourg', providerId: 'p0' });

    users.findOne.mockResolvedValueOnce(null);
    const missing = await getClinic(new NextRequest('http://localhost/api/clinics/x'), { params: { id: 'x' } });
    expect(missing.status).toBe(404);

    const tooLong = await getClinic(new NextRequest('http://localhost/api/clinics/long'), { params: { id: 'a'.repeat(101) } });
    expect(tooLong.status).toBe(404);
    expect(users.findOne).toHaveBeenCalledTimes(2);
  });
});
