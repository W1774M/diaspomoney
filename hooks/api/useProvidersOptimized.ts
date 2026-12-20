import { useCallback, useEffect, useRef, useState } from "react";
import { parseProvidersResponse } from "../providers-response";

export interface Provider {
  _id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  status: string;
  specialties: string[];
  phone: string;
  address: string;
  city: string;
  country: string;
  rating: number;
  reviewCount: number;
  createdAt: Date;
  [key: string]: any;
}

export interface ProviderFilters {
  category?: string;
  city?: string;
  specialty?: string;
  service?: string;
  minRating?: number;
  status?: string;
  limit?: number;
  offset?: number;
}

export interface UseProvidersReturn {
  providers: Provider[];
  loading: boolean;
  error: string | null;
  total: number;
  hasResults: boolean;
  refetch: () => void;
}

// Cache global pour éviter les appels répétés
const cache = new Map<string, { data: Provider[]; timestamp: number }>();
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

export const useProvidersOptimized = (filters: ProviderFilters = {}): UseProvidersReturn => {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [hasResults, setHasResults] = useState(false);
  const [hasInitialized, setHasInitialized] = useState(false);
  
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastFiltersRef = useRef<string>("");

  // Les appelants passent souvent un objet recréé à chaque rendu : on dépend de sa
  // valeur sérialisée, sinon refetch change d'identité et relance la requête.
  const filtersKey = JSON.stringify(filters);

  const fetchProviders = useCallback(async () => {
    const currentFilters = JSON.parse(filtersKey) as ProviderFilters;

    // Vérifier si on a déjà les mêmes filtres (chargés ou en cours de chargement)
    const inFlight = abortControllerRef.current !== null && !abortControllerRef.current.signal.aborted;
    if (filtersKey === lastFiltersRef.current && (hasInitialized || inFlight)) {
      return;
    }
    
    // Vérifier le cache
    const cached = cache.get(filtersKey);
    if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
      setProviders(cached.data);
      setTotal(cached.data.length);
      setHasResults(cached.data.length > 0);
      setHasInitialized(true);
      setLoading(false);
      return;
    }

    // Annuler la requête précédente si elle existe
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    // Créer un nouveau AbortController
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);
    lastFiltersRef.current = filtersKey;

    try {
      const searchParams = new URLSearchParams();
      
      // Ajouter les paramètres de filtrage à l'URL
      Object.entries(currentFilters).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") {
          searchParams.append(key, value.toString());
        }
      });

      const response = await fetch(
        `/api/providers?${searchParams.toString()}`,
        { signal: controller.signal },
      );

      if (!response.ok) {
        throw new Error("Erreur lors de la récupération des prestataires");
      }

      const data = await response.json();
      
      if (data.success) {
        const parsed = parseProvidersResponse<Provider>(data);
        const providersData = parsed.providers;
        setProviders(providersData);
        setTotal(parsed.total);
        setHasResults(Boolean(data.hasResults) || providersData.length > 0);
        
        // Mettre en cache
        cache.set(filtersKey, {
          data: providersData,
          timestamp: Date.now(),
        });
      } else {
        throw new Error(data.error || "Erreur inconnue");
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        // Requête annulée, ne pas traiter comme une erreur
        return;
      }
      setError(error instanceof Error ? error.message : "Erreur inconnue");
      setProviders([]);
      setTotal(0);
      setHasResults(false);
    } finally {
      // Une requête remplacée par une plus récente ne doit pas clore son chargement
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setLoading(false);
        setHasInitialized(true);
      }
    }
  }, [filtersKey, hasInitialized]);

  // Effet pour déclencher le fetch initial
  useEffect(() => {
    if (!hasInitialized) {
      fetchProviders();
    }
  }, [fetchProviders, hasInitialized]);

  // Nettoyage à la destruction du composant
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  return {
    providers,
    loading,
    error,
    total,
    hasResults,
    refetch: fetchProviders,
  };
};
