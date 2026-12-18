/**
 * Annuaire d'un établissement : qui a le droit d'écrire dans quelle liste.
 * Aucune personne n'est inventée ici. Une ligne n'existe que si l'établissement l'a enregistrée.
 */

const SECTIONS_BY_CATEGORY: Record<string, readonly string[]> = {
  HEALTH: ['doctors', 'nurses', 'patients', 'appointments'],
  BTP: ['freelancers', 'clients', 'missions'],
  EDUCATION: ['teachers', 'students', 'classes'],
};

const DEFAULT_SECTIONS = ['teams', 'clients'] as const;

export const DIRECTORY_NAME_MAX = 120;
export const DIRECTORY_NOTE_MAX = 240;

export function sectionsForInstitution(category?: string | null): readonly string[] {
  if (category && SECTIONS_BY_CATEGORY[category]) {
    return SECTIONS_BY_CATEGORY[category];
  }
  return DEFAULT_SECTIONS;
}

export function canManageSection(category: string | null | undefined, section: string): boolean {
  return sectionsForInstitution(category).includes(section);
}

/** Nom affiché, ou null si vide ou trop long. */
export function parseDirectoryName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  if (name.length < 1 || name.length > DIRECTORY_NAME_MAX) return null;
  return name;
}

/** Précision facultative. null = refusée, undefined = absente. */
export function parseDirectoryNote(value: unknown): string | undefined | null {
  if (value == null || value === '') return undefined;
  if (typeof value !== 'string') return null;
  const note = value.trim().replace(/\s+/g, ' ');
  if (!note) return undefined;
  if (note.length > DIRECTORY_NOTE_MAX) return null;
  return note;
}
