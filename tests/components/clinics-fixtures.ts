/**
 * Cliniques renvoyées par GET /api/clinics dans les tests : les six cliniques de
 * data/health-clinics.json, telles que créées par le script d'import.
 */
import { vi } from 'vitest';

import seed from '../../data/health-clinics.json';
import { toClinicOption, type ClinicOption } from '../../lib/clinics';
import { buildClinicProviderDocument } from '../../scripts/seed-health-clinics.mjs';

export const SEEDED_CLINICS: ClinicOption[] = seed.map((clinic, index) =>
  toClinicOption({ _id: `prov-${index + 1}`, ...buildClinicProviderDocument(clinic) }),
);

const json = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body }) as Response;

/** Simule /api/clinics (filtre ?country) et, si fourni, /api/presence-countries. */
export function mockClinicsApi(options: { countries?: unknown[]; clinics?: ClinicOption[] } = {}) {
  const clinics = options.clinics ?? SEEDED_CLINICS;
  vi.mocked(global.fetch).mockImplementation(async (input) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname === '/api/clinics') {
      const country = url.searchParams.get('country');
      return json({ success: true, clinics: country ? clinics.filter((c) => c.country === country) : clinics });
    }
    if (url.pathname === '/api/presence-countries' && options.countries) {
      return json({ countries: options.countries });
    }
    return json({}, false);
  });
}
