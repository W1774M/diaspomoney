'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_PRESENCE_COUNTRIES, type PresenceCountry } from '@/lib/presence-countries';
import type { ProfessionalAddressInput } from '@/lib/users/provider-info';

export type ProviderAddressValue = Required<ProfessionalAddressInput>;

export const EMPTY_PROVIDER_ADDRESS: ProviderAddressValue = {
  street: '',
  district: '',
  city: '',
  country: '',
  postalCode: '',
};

export function toProviderAddressValue(address: ProfessionalAddressInput | null | undefined): ProviderAddressValue {
  return {
    street: address?.street ?? '',
    district: address?.district ?? '',
    city: address?.city ?? '',
    country: (address?.country ?? '').toUpperCase(),
    postalCode: address?.postalCode ?? '',
  };
}

/** Message d'erreur si la ville ou le pays manque, sinon null. */
export function providerAddressError(address: ProviderAddressValue): string | null {
  if (!address.city.trim() || !address.country.trim()) {
    return 'La ville et le pays de l\'adresse professionnelle sont obligatoires pour un prestataire';
  }
  return null;
}

type CountryOption = Pick<PresenceCountry, 'iso' | 'name'>;

/** Pays de présence gérés par l'admin, liste par défaut tant qu'ils ne sont pas chargés. */
function usePresenceCountryOptions(): CountryOption[] {
  const [countries, setCountries] = useState<CountryOption[]>(DEFAULT_PRESENCE_COUNTRIES);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/presence-countries', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { countries?: CountryOption[] } | null) => {
        if (Array.isArray(data?.countries) && data.countries.length > 0) setCountries(data.countries);
      })
      .catch(() => {
        // Liste par défaut conservée.
      });
    return () => controller.abort();
  }, []);

  return countries;
}

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-lg focus-visible:ring-2 focus-visible:ring-brand-600 focus:border-transparent';

interface ProviderAddressFieldsProps {
  idPrefix: string;
  value: ProviderAddressValue;
  onChange: (value: ProviderAddressValue) => void;
}

export function ProviderAddressFields({ idPrefix, value, onChange }: ProviderAddressFieldsProps) {
  const countries = usePresenceCountryOptions();
  const options =
    value.country && !countries.some((c) => c.iso === value.country)
      ? [...countries, { iso: value.country, name: value.country }]
      : countries;
  const set = (field: keyof ProviderAddressValue) => (
    event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => onChange({ ...value, [field]: event.target.value });

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="md:col-span-2">
        <label htmlFor={`${idPrefix}-street`} className="block text-sm font-medium text-gray-700 mb-2">
          Adresse
        </label>
        <input
          id={`${idPrefix}-street`}
          type="text"
          value={value.street}
          onChange={set('street')}
          className={inputClass}
          placeholder="Rue, numéro, repère"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-district`} className="block text-sm font-medium text-gray-700 mb-2">
          Quartier
        </label>
        <input
          id={`${idPrefix}-district`}
          type="text"
          value={value.district}
          onChange={set('district')}
          className={inputClass}
          placeholder="Bonapriso"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-city`} className="block text-sm font-medium text-gray-700 mb-2">
          Ville *
        </label>
        <input
          id={`${idPrefix}-city`}
          type="text"
          value={value.city}
          onChange={set('city')}
          className={inputClass}
          placeholder="Douala"
          required
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-postal-code`} className="block text-sm font-medium text-gray-700 mb-2">
          Code postal
        </label>
        <input
          id={`${idPrefix}-postal-code`}
          type="text"
          value={value.postalCode}
          onChange={set('postalCode')}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-country`} className="block text-sm font-medium text-gray-700 mb-2">
          Pays *
        </label>
        <select
          id={`${idPrefix}-country`}
          value={value.country}
          onChange={set('country')}
          className={inputClass}
          required
        >
          <option value="">Choisir un pays</option>
          {options.map((country) => (
            <option key={country.iso} value={country.iso}>
              {country.name}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-gray-500">
          Le pays sert au filtre par pays des cliniques sur la page d&apos;accueil.
        </p>
      </div>
    </div>
  );
}
