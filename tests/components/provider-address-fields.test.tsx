import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  EMPTY_PROVIDER_ADDRESS,
  ProviderAddressFields,
  providerAddressError,
  toProviderAddressValue,
  type ProviderAddressValue,
} from '../../components/users/ProviderAddressFields';

function Harness({ initial, onValue }: { initial: ProviderAddressValue; onValue: (v: ProviderAddressValue) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <ProviderAddressFields
      idPrefix="t"
      value={value}
      onChange={(next) => {
        setValue(next);
        onValue(next);
      }}
    />
  );
}

const countryOptions = () =>
  Array.from((screen.getByLabelText('Pays *') as HTMLSelectElement).options).map((o) => o.value);

describe('ProviderAddressFields', () => {
  beforeEach(() => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ countries: [{ iso: 'CM', name: 'Cameroun' }, { iso: 'CG', name: 'Congo' }] }),
    } as Response);
  });

  it('saisit adresse, quartier, ville, code postal et pays parmi les pays de présence', async () => {
    const onValue = vi.fn();
    render(<Harness initial={EMPTY_PROVIDER_ADDRESS} onValue={onValue} />);

    // Liste par défaut, puis celle de l'admin.
    expect(countryOptions()).toEqual(['', 'CM', 'CG', 'CI', 'SN', 'CD', 'RW']);
    await waitFor(() => expect(countryOptions()).toEqual(['', 'CM', 'CG']));
    expect(global.fetch).toHaveBeenCalledWith('/api/presence-countries', expect.anything());

    fireEvent.change(screen.getByLabelText('Adresse'), { target: { value: 'Rue Njo-Njo' } });
    fireEvent.change(screen.getByLabelText('Quartier'), { target: { value: 'Bonapriso' } });
    fireEvent.change(screen.getByLabelText('Ville *'), { target: { value: 'Douala' } });
    fireEvent.change(screen.getByLabelText('Code postal'), { target: { value: 'BP 1' } });
    fireEvent.change(screen.getByLabelText('Pays *'), { target: { value: 'CM' } });

    expect(onValue).toHaveBeenLastCalledWith({
      street: 'Rue Njo-Njo',
      district: 'Bonapriso',
      city: 'Douala',
      postalCode: 'BP 1',
      country: 'CM',
    });
    expect(screen.getByLabelText('Ville *')).toBeRequired();
    expect(screen.getByLabelText('Pays *')).toBeRequired();
  });

  it('garde un pays enregistré hors de la liste et la liste par défaut si l’API échoue', async () => {
    vi.mocked(global.fetch).mockRejectedValue(new Error('réseau'));
    render(<Harness initial={toProviderAddressValue({ city: 'Paris', country: 'fr' })} onValue={vi.fn()} />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(countryOptions()).toEqual(['', 'CM', 'CG', 'CI', 'SN', 'CD', 'RW', 'FR']);
    expect(screen.getByLabelText('Pays *')).toHaveValue('FR');
  });
});

describe('helpers d’adresse', () => {
  it('prépare la valeur du formulaire depuis l’adresse enregistrée', () => {
    expect(toProviderAddressValue(undefined)).toEqual(EMPTY_PROVIDER_ADDRESS);
    expect(toProviderAddressValue({ district: 'Akwa', city: 'Douala', country: 'cm' })).toEqual({
      street: '',
      district: 'Akwa',
      city: 'Douala',
      country: 'CM',
      postalCode: '',
    });
  });

  it('exige la ville et le pays', () => {
    const message = "La ville et le pays de l'adresse professionnelle sont obligatoires pour un prestataire";
    expect(providerAddressError(EMPTY_PROVIDER_ADDRESS)).toBe(message);
    expect(providerAddressError({ ...EMPTY_PROVIDER_ADDRESS, city: 'Douala' })).toBe(message);
    expect(providerAddressError({ ...EMPTY_PROVIDER_ADDRESS, city: ' ', country: 'CM' })).toBe(message);
    expect(providerAddressError({ ...EMPTY_PROVIDER_ADDRESS, city: 'Douala', country: 'CM' })).toBeNull();
  });
});
