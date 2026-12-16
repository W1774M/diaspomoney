/**
 * Branches de userService sur une vraie base : filtres, profil, bénéficiaires, KYC, export.
 */
import { MongoClient, ObjectId } from 'mongodb';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { auth } from '@/auth';
import { userService } from '@/services/user/user.service';
import { UserRole, UserStatus } from '@/lib/types';

const db = () =>
  ((globalThis as any).__DIASPOMONEY_TEST_MONGO__ as MongoClient).db(process.env['MONGODB_DB']);

const authMock = vi.mocked(auth);

async function seedUser(overrides: Record<string, unknown> = {}): Promise<string> {
  const _id = new ObjectId();
  await db().collection('users').insertOne({
    _id,
    email: `user-${_id.toString()}@test.fr`,
    firstName: 'Awa',
    lastName: 'Diallo',
    name: 'Awa Diallo',
    roles: ['CUSTOMER'],
    status: 'ACTIVE',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
  return _id.toString();
}

const location = { address: 'Rue Joss', city: 'Douala', country: 'CM' };

describe('userService — branches', () => {
  afterEach(() => {
    authMock.mockResolvedValue(null as never);
  });

  it('projette les profils riches, partiels et de repli', async () => {
    const richEmail = `rich-${Date.now()}@test.fr`;
    const fallbackEmail = `fallback-${Date.now()}@test.fr`;
    const minimalEmail = `minimal-${Date.now()}@test.fr`;

    const richId = await seedUser({
      email: richEmail,
      roles: ['PROVIDER'],
      status: 'ACTIVE',
      isEmailVerified: true,
      kycStatus: 'APPROVED',
      specialty: 'Généraliste',
      phone: '+237600000000',
      city: 'Douala',
      country: 'CM',
      company: 'Diaspo',
      address: 'Rue Joss',
      clientNotes: 'VIP',
      recommended: true,
      rating: 1,
      reviewCount: 1,
      specialties: ['ignoré'],
      services: ['ignoré'],
      selectedServices: ['a', 'b'],
      providerInfo: {
        rating: 4.5,
        reviewCount: 3,
        specialties: ['cardio'],
        services: [
          { id: 's1', name: 'Consult' },
          { name: 'SansId' },
          'string-service',
          {},
        ],
      },
      preferences: { language: 'en', timezone: 'Africa/Douala', notifications: false },
      createdAt: new Date('2020-01-01T00:00:00.000Z'),
      updatedAt: new Date('2020-06-01T00:00:00.000Z'),
    });

    const fallbackId = await seedUser({
      email: fallbackEmail,
      status: 'INACTIVE',
      isEmailVerified: 'yes',
      emailVerified: false,
      kycStatus: null,
      rating: 2,
      reviewCount: 4,
      specialties: ['dent'],
      services: ['svc'],
      selectedServices: 'a, b',
      providerInfo: { services: 'pas-un-tableau' },
      targetCity: 'Yaoundé',
      country: null,
      countryOfResidence: 'SN',
      createdAt: '2021-02-03T00:00:00.000Z',
      updatedAt: '2021-03-04T00:00:00.000Z',
      phone: 237,
      preferences: { language: '', timezone: '', notifications: true },
    });

    await seedUser({
      email: minimalEmail,
      firstName: undefined,
      lastName: undefined,
      name: undefined,
      roles: undefined,
      status: undefined,
      kycStatus: null,
      selectedServices: 5,
      providerInfo: null,
      createdAt: undefined,
      updatedAt: undefined,
    });

    const listed = await userService.getUsers();
    const rich = listed.data.find((user) => user.email === richEmail);
    const fallback = listed.data.find((user) => user.email === fallbackEmail);
    const minimal = listed.data.find((user) => user.email === minimalEmail);

    expect(rich).toMatchObject({
      firstName: 'Awa',
      lastName: 'Diallo',
      rating: 4.5,
      reviewCount: 3,
      specialties: ['cardio'],
      isActive: true,
      isEmailVerified: true,
      kycStatus: 'APPROVED',
      city: 'Douala',
      country: 'CM',
      phone: '+237600000000',
      specialty: 'Généraliste',
      selectedServices: ['a', 'b'],
      status: 'ACTIVE',
    });
    expect(rich?.createdAt).toBeInstanceOf(Date);
    expect(rich?.providerInfo).toMatchObject({ rating: 4.5 });

    expect(fallback).toMatchObject({
      rating: 2,
      reviewCount: 4,
      specialties: ['dent'],
      services: ['svc'],
      selectedServices: ['a', 'b'],
      isActive: false,
      isEmailVerified: false,
      status: 'INACTIVE',
      city: 'Yaoundé',
      country: 'SN',
    });
    expect(fallback?.createdAt).toBeInstanceOf(Date);
    expect(fallback?.updatedAt).toBeInstanceOf(Date);
    expect(fallback?.phone).toBeUndefined();
    expect(fallback?.specialty).toBeUndefined();

    expect(minimal).toMatchObject({
      firstName: '',
      lastName: '',
      name: '',
      roles: [],
      rating: 0,
      reviewCount: 0,
      specialties: [],
      services: [],
      selectedServices: [],
      isActive: false,
      isEmailVerified: false,
      kycStatus: 'PENDING',
    });
    expect(minimal?.status).toBeUndefined();
    expect(minimal?.createdAt).toBeUndefined();

    const providers = await userService.getUsers({
      roles: [UserRole.PROVIDER],
      status: [UserStatus.ACTIVE],
    });
    expect(providers.data.every((user) => user.roles?.includes('PROVIDER'))).toBe(true);
    expect(providers.data.every((user) => user.status === 'ACTIVE')).toBe(true);
    expect(providers.limit).toBe(50);
    expect(providers.data.some((user) => user.email === richEmail)).toBe(true);
    expect(providers.data.some((user) => user.email === fallbackEmail)).toBe(false);

    const richProfile = await userService.getUserProfile(richId);
    expect(richProfile.providerInfo?.services).toEqual(['s1', 'SansId', 'string-service', '']);
    expect(richProfile.preferences).toEqual({
      language: 'en',
      timezone: 'Africa/Douala',
      notifications: false,
    });
    expect(richProfile.company).toBe('Diaspo');
    expect(richProfile.address).toBe('Rue Joss');
    expect(richProfile.clientNotes).toBe('VIP');
    expect(richProfile.recommended).toBe(true);

    const fallbackProfile = await userService.getUserProfile(fallbackId);
    expect(fallbackProfile.preferences).toEqual({
      language: 'fr',
      timezone: 'Europe/Paris',
      notifications: true,
    });
    expect(fallbackProfile.providerInfo).toMatchObject({ services: [] });
    expect(fallbackProfile.isEmailVerified).toBe(false);
    expect(fallbackProfile.country).toBe('SN');

    const minimalProfile = await userService.getUserProfile(
      listed.data.find((user) => user.email === minimalEmail)!.id,
    );
    expect(minimalProfile.status).toBe('PENDING');
    expect(minimalProfile.preferences).toEqual({
      language: 'fr',
      timezone: 'Europe/Paris',
      notifications: true,
    });
    expect(minimalProfile.company).toBeUndefined();
  });

  it('signale un profil absent ou un identifiant invalide', async () => {
    await expect(userService.getUserProfile('')).rejects.toThrow(/User ID is required/);
    await expect(userService.getUserProfile(new ObjectId().toString())).rejects.toThrow(
      'Utilisateur non trouvé',
    );
    await expect(userService.getUserProfile('pas-un-objectid')).rejects.toThrow(
      'Utilisateur non trouvé',
    );
  });

  it('refuse un profil invalide et enregistre une mise à jour complète', async () => {
    const userId = await seedUser({
      rating: 2,
      reviewCount: 4,
      specialties: ['dent'],
      services: ['svc'],
      selectedServices: 'a, b',
      city: 'Lille',
      emailVerified: true,
      providerInfo: { rating: 9, reviewCount: 8, specialties: ['ophtalmo'], services: ['consult'] },
      createdAt: '2019-01-01T00:00:00.000Z',
      updatedAt: new Date('2019-05-01T00:00:00.000Z'),
    });

    await expect(userService.updateUserProfile(userId, { phone: 'abc' })).rejects.toThrow(
      'Numéro de téléphone invalide',
    );
    await expect(userService.updateUserProfile(userId, { phone: '+12' })).rejects.toThrow(
      'Numéro de téléphone invalide',
    );
    await expect(userService.updateUserProfile(userId, { phone: '012345678' })).rejects.toThrow(
      'Numéro de téléphone invalide',
    );
    await expect(userService.updateUserProfile(userId, { phone: '00123' })).rejects.toThrow(
      'Numéro de téléphone invalide',
    );
    await expect(userService.updateUserProfile(userId, { phone: '1234567890123456' })).rejects.toThrow(
      'Numéro de téléphone invalide',
    );
    await expect(userService.updateUserProfile(userId, { country: 'US' })).rejects.toThrow(
      'Pays invalide',
    );
    await expect(userService.updateUserProfile(userId, { email: 'pas-un-email' } as never)).rejects.toThrow(
      /Invalid email address/,
    );
    await expect(userService.updateUserProfile('', { firstName: 'A' })).rejects.toThrow(
      /User ID is required/,
    );
    await expect(
      userService.updateUserProfile(new ObjectId().toString(), { firstName: 'Inconnu' }),
    ).rejects.toThrow('Utilisateur non trouvé');

    const updated = await userService.updateUserProfile(userId, {
      firstName: 'Aminata',
      lastName: 'Sow',
      phone: '+33612345678',
      country: 'fr',
      roles: ['CUSTOMER', 'PROVIDER'],
      status: 'ACTIVE',
      specialty: 'Cardio',
      recommended: true,
      clientNotes: 'Note',
      preferences: { language: 'en' },
      providerInfo: { rating: 9, reviewCount: 8, specialties: ['ophtalmo'], services: ['consult'] },
      name: 'Aminata Sow',
      email: `amine-${userId}@test.fr`,
    } as never);

    expect(updated.firstName).toBe('Aminata');
    expect(updated.lastName).toBe('Sow');
    expect(updated.phone).toBe('+33612345678');
    expect(updated.country).toBe('fr');
    expect(updated.roles).toEqual(['CUSTOMER', 'PROVIDER']);
    expect(updated.specialty).toBe('Cardio');
    expect(updated.isActive).toBe(true);
    expect(updated.isEmailVerified).toBe(true);
    expect(updated.rating).toBe(9);
    expect(updated.reviewCount).toBe(8);
    expect(updated.specialties).toEqual(['ophtalmo']);
    expect(updated.services).toEqual(['consult']);
    expect(updated.selectedServices).toEqual(['a', 'b']);
    expect(updated.city).toBe('Lille');
    expect(updated.createdAt).toBeInstanceOf(Date);
    expect(updated.name).toBe('Aminata Sow');

    const national = await userService.updateUserProfile(userId, { phone: '0612345678' });
    expect(national.phone).toBe('0612345678');
    const international = await userService.updateUserProfile(userId, { phone: '00237676531118' });
    expect(international.phone).toBe('00237676531118');
    const bare = await userService.updateUserProfile(userId, { phone: '676531118', country: 'CM' });
    expect(bare.phone).toBe('676531118');
    expect(bare.country).toBe('CM');

    const cleared = await userService.updateUserProfile(userId, {
      phone: '',
      name: '',
      preferences: { notifications: false, timezone: 'UTC' },
      providerInfo: null,
    } as never);
    expect(cleared.phone).toBe('');

    const otherId = await seedUser({
      rating: 3,
      reviewCount: 1,
      providerInfo: { services: 'non' },
      specialties: ['sage'],
      services: ['suivi'],
      selectedServices: ['x'],
      targetCity: 'Dakar',
      country: null,
      countryOfResidence: 'SN',
      status: 'SUSPENDED',
    });
    const other = await userService.updateUserProfile(otherId, { clientNotes: 'seul' });
    expect(other.rating).toBe(3);
    expect(other.specialties).toEqual(['sage']);
    expect(other.services).toEqual(['suivi']);
    expect(other.city).toBe('Dakar');
    expect(other.country).toBe('SN');
    expect(other.isActive).toBe(false);
    const reread = await userService.getUserProfile(otherId);
    expect(reread?.clientNotes).toBe('seul');
  });

  it('refuse la suppression sans session admin et anonymise le compte autorisé', async () => {
    const userId = await seedUser();
    await expect(userService.deleteUserAccount(userId)).rejects.toThrow(
      'Non autorisé - Session requise',
    );

    authMock.mockResolvedValue({ user: { id: userId, roles: ['CUSTOMER'] } } as never);
    await expect(userService.deleteUserAccount(userId)).rejects.toThrow(/Accès non autorisé/);

    authMock.mockResolvedValue({ user: { id: oidAdmin(), roles: ['ADMIN'] } } as never);
    await expect(userService.deleteUserAccount('')).rejects.toThrow(
      'ID de ressource requis pour vérifier la propriété',
    );

    const target = await seedUser();
    await userService.addBeneficiary(target, {
      firstName: 'Mamadou',
      lastName: 'Diallo',
      relationship: 'PARENT',
      location,
    } as never);
    await userService.submitKYCDocuments(target, [
      { type: 'PASSPORT', fileUrl: 'https://exemple.test/passeport.pdf', status: 'PENDING', uploadedAt: new Date() },
    ] as never);
    await db().collection('notifications').insertOne({
      _id: new ObjectId(),
      recipientId: target,
      recipient: target,
      type: 'INFO',
      createdAt: new Date(),
    });

    await userService.deleteUserAccount(target);

    const stored = await db().collection('users').findOne({ _id: new ObjectId(target) });
    expect(stored?.['email']).toBe(`deleted_${target}@anonymized.com`);
    expect(stored?.['firstName']).toBe('[DELETED]');
    expect(stored?.['gdprDeleted']).toBe(true);
    expect(await userService.getBeneficiaries(target)).toEqual([]);
    expect(await userService.getKYCStatus(target)).toBeNull();
    expect(await db().collection('notifications').countDocuments({ recipientId: target })).toBe(0);

    const bare = await seedUser();
    await userService.deleteUserAccount(bare);
    const bareStored = await db().collection('users').findOne({ _id: new ObjectId(bare) });
    expect(bareStored?.['lastName']).toBe('[DELETED]');
  });

  it('ajoute, liste et retire un bénéficiaire, et refuse les données incomplètes', async () => {
    const userId = await seedUser();
    const otherId = await seedUser();

    await expect(
      userService.addBeneficiary(userId, { firstName: ' ', lastName: 'Diallo' } as never),
    ).rejects.toThrow('Beneficiary firstName and lastName are required');
    await expect(
      userService.addBeneficiary(userId, { firstName: 'Mamadou', lastName: 'Diallo' } as never),
    ).rejects.toThrow('Relation requise');
    await expect(
      userService.addBeneficiary(userId, {
        firstName: 'Mamadou',
        lastName: 'Diallo',
        relationship: 'PARENT',
      } as never),
    ).rejects.toThrow('Localisation requise');
    await expect(
      userService.addBeneficiary(userId, {
        firstName: 'Mamadou',
        lastName: 'Diallo',
        relationship: 'PARENT',
        location: { address: '', city: 'Douala', country: 'CM' },
      } as never),
    ).rejects.toThrow('Adresse, ville et pays requis');

    const created = await userService.addBeneficiary(userId, {
      firstName: ' Mamadou ',
      lastName: ' Diallo ',
      relationship: 'PARENT',
      location,
      email: ' fils@test.fr ',
      phone: ' +237600000001 ',
    } as never);
    expect(created.firstName).toBe('Mamadou');
    expect(created.email).toBe('fils@test.fr');
    expect(created.phone).toBe('+237600000001');

    const blank = await userService.addBeneficiary(userId, {
      firstName: 'Awa',
      lastName: 'Ba',
      relationship: 'CHILD',
      location,
      email: '   ',
      phone: '   ',
    } as never);
    expect(blank.email || '').toBe('');

    expect((await userService.getBeneficiaries(userId)).length).toBe(2);
    expect(await userService.getBeneficiaries(otherId)).toEqual([]);

    await expect(userService.removeBeneficiary(userId, new ObjectId().toString())).rejects.toThrow(
      "Bénéficiaire non trouvé ou n'appartient pas à cet utilisateur",
    );
    await expect(userService.removeBeneficiary(otherId, created.id)).rejects.toThrow(
      /n'appartient pas/,
    );

    await userService.removeBeneficiary(userId, created.id);
    const remaining = await userService.getBeneficiaries(userId);
    expect(remaining.map((item) => item.id)).not.toContain(created.id);

    await db().collection('beneficiaries').insertMany(
      Array.from({ length: 9 }, () => ({
        payerId: new ObjectId(userId),
        userId: new ObjectId(userId),
        firstName: 'X',
        lastName: 'Y',
        relationship: 'PARENT',
        location,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    );
    await expect(
      userService.addBeneficiary(userId, {
        firstName: 'Trop',
        lastName: 'Plein',
        relationship: 'PARENT',
        location,
      } as never),
    ).rejects.toThrow('Limite de bénéficiaires atteinte (10 max)');
  });

  it('enregistre le KYC ou refuse un dossier incomplet', async () => {
    const userId = await seedUser();
    await expect(userService.submitKYCDocuments(userId, [])).rejects.toThrow(
      'Au moins un document requis',
    );
    await expect(
      userService.submitKYCDocuments(userId, [
        { type: 'PROOF_OF_ADDRESS', fileUrl: 'https://exemple.test/justif.pdf', status: 'PENDING', uploadedAt: new Date() },
      ] as never),
    ).rejects.toThrow(/pièce d'identité/);

    const kyc = await userService.submitKYCDocuments(userId, [
      { type: 'ID_CARD', fileUrl: 'https://exemple.test/id.pdf', status: 'PENDING', uploadedAt: new Date() },
    ] as never);
    expect(kyc.status).toBe('PENDING');

    const status = await userService.getKYCStatus(userId);
    expect(status?.documents?.[0]?.type).toBe('ID_CARD');
    const profile = await userService.getUserProfile(userId);
    expect(profile.kycStatus).toBe('IN_REVIEW');

    const empty = await seedUser();
    expect(await userService.getKYCStatus(empty)).toBeNull();
  });

  it('exporte les données personnelles, y compris les listes vides', async () => {
    const userId = await seedUser({ phone: '+33600000000', country: 'FR' });
    await userService.addBeneficiary(userId, {
      firstName: 'Mamadou',
      lastName: 'Diallo',
      relationship: 'PARENT',
      location,
    } as never);
    await userService.submitKYCDocuments(userId, [
      { type: 'PASSPORT', fileUrl: 'https://exemple.test/p.pdf', status: 'PENDING', uploadedAt: new Date() },
    ] as never);
    await db().collection('transactions').insertOne({
      _id: new ObjectId(),
      payerId: userId,
      beneficiaryId: new ObjectId().toString(),
      amount: 19,
      currency: 'EUR',
      status: 'COMPLETED',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const exported = await userService.exportUserData(userId);
    const personal = exported['personal_info'] as Record<string, unknown>;
    expect(personal['email']).toContain('@test.fr');
    expect(personal['phone']).toBe('+33600000000');
    expect(personal['country']).toBe('FR');
    expect(exported['transactions']).toEqual([
      expect.objectContaining({ amount: 19, currency: 'EUR', status: 'COMPLETED' }),
    ]);
    expect(exported['beneficiaries']).toEqual([
      expect.objectContaining({ firstName: 'Mamadou', email: '' }),
    ]);
    expect(exported['kyc']).toMatchObject({ status: 'PENDING' });
    expect(exported['exported_at']).toEqual(expect.any(String));

    const bare = await seedUser();
    const empty = await userService.exportUserData(bare);
    expect(empty['transactions']).toEqual([]);
    expect(empty['beneficiaries']).toEqual([]);
    expect(empty['kyc']).toBeNull();

    const odd = await seedUser();
    await db().collection('kyc').insertOne({
      _id: new ObjectId(),
      userId: new ObjectId(odd),
      documents: 'pas-un-tableau',
      status: 'PENDING',
      submittedAt: new Date(),
    });
    const oddExport = await userService.exportUserData(odd);
    expect((oddExport['kyc'] as { documents: unknown }).documents).toEqual([]);

    await expect(userService.exportUserData(new ObjectId().toString())).rejects.toThrow(
      'Utilisateur non trouvé',
    );
  });

  it('lit le contexte d’autorisation sans passer par le cache du profil', async () => {
    const userId = await seedUser({ roles: ['ADMIN', 'CSM'], status: 'SUSPENDED' });
    const context = await userService.getAuthorizationContext(userId);
    expect(context).toEqual({ id: userId, roles: ['ADMIN', 'CSM'], status: 'SUSPENDED' });

    const bare = await seedUser({ roles: undefined, status: undefined });
    const fallback = await userService.getAuthorizationContext(bare);
    expect(fallback.roles).toEqual([]);
    expect(fallback.status).toBe('PENDING');
    expect(fallback.id).toBe(bare);

    await expect(userService.getAuthorizationContext(new ObjectId().toString())).rejects.toThrow(
      'Utilisateur non trouvé',
    );
    await expect(userService.getAuthorizationContext('')).rejects.toThrow('Utilisateur non trouvé');
  });
});

function oidAdmin() {
  return new ObjectId().toString();
}
