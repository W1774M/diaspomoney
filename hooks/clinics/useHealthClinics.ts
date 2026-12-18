'use client';

import { useEffect, useState } from 'react';
import type { ClinicOption } from '@/lib/clinics';

interface ClinicsState {
  clinics: ClinicOption[];
  loading: boolean;
  error: string | null;
}

/** Cliniques partenaires actives, filtrées par code pays ISO si fourni. */
export function useHealthClinics(country: string | null): ClinicsState {
  const [state, setState] = useState<ClinicsState>({ clinics: [], loading: true, error: null });

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ ...prev, loading: true, error: null }));
    const query = country ? `?country=${encodeURIComponent(country)}` : '';

    fetch(`/api/clinics${query}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !Array.isArray(data.clinics)) {
          throw new Error(data.error || 'Impossible de charger les cliniques');
        }
        setState({ clinics: data.clinics, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          clinics: [],
          loading: false,
          error: error instanceof Error ? error.message : 'Impossible de charger les cliniques',
        });
      });

    return () => controller.abort();
  }, [country]);

  return state;
}

/** Clinique choisie depuis la page d'accueil (paramètre ?clinic=<slug>). */
export function useHealthClinic(clinicId: string | null | undefined): ClinicOption | null {
  const [clinic, setClinic] = useState<ClinicOption | null>(null);

  useEffect(() => {
    setClinic(null);
    if (!clinicId) return;
    const controller = new AbortController();

    fetch(`/api/clinics/${encodeURIComponent(clinicId)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted && data.clinic) setClinic(data.clinic);
      })
      .catch(() => {
        // Clinique introuvable ou réseau coupé : la réservation continue sans clinique.
      });

    return () => controller.abort();
  }, [clinicId]);

  return clinic;
}
