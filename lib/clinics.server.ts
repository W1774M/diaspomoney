/** Accès base des cliniques partenaires — à n'importer que depuis du code serveur. */
import { ObjectId } from 'mongodb';
import { ROLES, USER_STATUSES } from '@/lib/constants';
import { getCollection } from '@/lib/mongodb';
import { toClinicOption, type ClinicOption, type ClinicProviderDocument } from '@/lib/clinics';

const CLINIC_FILTER = {
  roles: ROLES.PROVIDER,
  status: USER_STATUSES.ACTIVE,
  'providerInfo.type': 'INSTITUTION',
  'providerInfo.category': 'HEALTH',
};

/** Seuls les champs publics sortent de la base (ni e-mail, ni téléphone). */
const CLINIC_PROJECTION = {
  name: 1,
  avatar: 1,
  images: 1,
  'providerInfo.slug': 1,
  'providerInfo.specialties': 1,
  'providerInfo.institution.legalName': 1,
  'providerInfo.professionalAddress.district': 1,
  'providerInfo.professionalAddress.city': 1,
  'providerInfo.professionalAddress.country': 1,
  'providerInfo.consultationPrices': 1,
};

export async function listHealthClinics({ country }: { country?: string | null } = {}): Promise<ClinicOption[]> {
  const users = await getCollection('users');
  const filter = country
    ? { ...CLINIC_FILTER, 'providerInfo.professionalAddress.country': country.toUpperCase() }
    : CLINIC_FILTER;
  const docs = await users
    .find(filter, { projection: CLINIC_PROJECTION })
    .sort({ _id: 1 })
    .toArray();
  return docs.map((doc) => toClinicOption(doc as ClinicProviderDocument));
}

/** Clinique par slug, ou par identifiant de prestataire. */
export async function findHealthClinic(id: string): Promise<ClinicOption | null> {
  const users = await getCollection('users');
  const byId = ObjectId.isValid(id) && /^[a-f0-9]{24}$/i.test(id) ? [{ _id: new ObjectId(id) }] : [];
  const doc = await users.findOne(
    { ...CLINIC_FILTER, $or: [{ 'providerInfo.slug': id }, ...byId] },
    { projection: CLINIC_PROJECTION },
  );
  return doc ? toClinicOption(doc as ClinicProviderDocument) : null;
}
