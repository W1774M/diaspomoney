/**
 * Adresse professionnelle et informations prestataire envoyées par les formulaires admin.
 */

export interface ProfessionalAddressInput {
  street?: string;
  district?: string;
  city?: string;
  /** Code ISO 3166-1 alpha-2 (filtre par pays de la page d'accueil). */
  country?: string;
  postalCode?: string;
}

type ProviderInfoLike = Record<string, unknown> & { professionalAddress?: unknown };

const ADDRESS_FIELDS = ['street', 'district', 'city', 'country', 'postalCode'] as const;

/** Champs texte nettoyés, pays en majuscules ; les champs absents ne sont pas ajoutés. */
export function normalizeProfessionalAddress(address: unknown): ProfessionalAddressInput {
  if (!address || typeof address !== 'object') return {};
  const source = address as Record<string, unknown>;
  const normalized: ProfessionalAddressInput = {};
  for (const field of ADDRESS_FIELDS) {
    const value = source[field];
    if (typeof value !== 'string') continue;
    normalized[field] = field === 'country' ? value.trim().toUpperCase() : value.trim();
  }
  return normalized;
}

/**
 * Fusionne la mise à jour dans le providerInfo existant : les champs que le
 * formulaire ne gère pas (slug, tarifs, note, disponibilités, documents…) et
 * les coordonnées de l'adresse sont conservés.
 */
export function mergeProviderInfo(existing: unknown, incoming: ProviderInfoLike): ProviderInfoLike {
  const current = existing && typeof existing === 'object' ? (existing as ProviderInfoLike) : {};
  const merged: ProviderInfoLike = { ...current, ...incoming };
  if (incoming.professionalAddress !== undefined) {
    const currentAddress =
      current.professionalAddress && typeof current.professionalAddress === 'object'
        ? (current.professionalAddress as Record<string, unknown>)
        : {};
    merged.professionalAddress = {
      ...currentAddress,
      ...normalizeProfessionalAddress(incoming.professionalAddress),
    };
  }
  return merged;
}
