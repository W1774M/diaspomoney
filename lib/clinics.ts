/**
 * Cliniques partenaires : prestataires santé de type institution, actifs.
 * Les données viennent de la base (voir lib/clinics.server.ts et GET /api/clinics).
 */

export interface ClinicOption {
  /** Slug de la clinique, ou identifiant du prestataire à défaut. */
  id: string;
  /** Identifiant du compte prestataire. */
  providerId: string;
  name: string;
  image: string;
  location: string;
  /** Code ISO 3166-1 alpha-2 du pays (ex. « CM »). */
  country: string;
  specialties: string[];
  generalistPrice?: string;
  specialistPrice?: string;
}

/** Champs d'un document prestataire utiles à l'affichage d'une clinique. */
export interface ClinicProviderDocument {
  _id: unknown;
  name?: string;
  avatar?: string;
  images?: string[];
  providerInfo?: {
    slug?: string;
    specialties?: string[];
    institution?: { legalName?: string };
    professionalAddress?: { district?: string; city?: string; country?: string };
    consultationPrices?: { generalist?: number; specialist?: number; currency?: string };
  };
}

export function formatConsultationPrice(amount: number | undefined, currency = 'EUR'): string | undefined {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return undefined;
  const code = currency.toUpperCase();
  return code === 'EUR' ? `${amount}€` : `${amount} ${code}`;
}

export function toClinicOption(doc: ClinicProviderDocument): ClinicOption {
  const info = doc.providerInfo ?? {};
  const address = info.professionalAddress ?? {};
  const prices = info.consultationPrices ?? {};
  const providerId = String(doc._id);
  const generalistPrice = formatConsultationPrice(prices.generalist, prices.currency);
  const specialistPrice = formatConsultationPrice(prices.specialist, prices.currency);

  return {
    id: info.slug || providerId,
    providerId,
    name: doc.name || info.institution?.legalName || 'Clinique partenaire',
    image: doc.avatar || doc.images?.[0] || '',
    location: [address.district, address.city].filter(Boolean).join(' - '),
    country: (address.country ?? '').toUpperCase(),
    specialties: info.specialties ?? [],
    ...(generalistPrice ? { generalistPrice } : {}),
    ...(specialistPrice ? { specialistPrice } : {}),
  };
}
