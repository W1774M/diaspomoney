import { describe, expect, it } from 'vitest';

import {
  canManageSection,
  parseDirectoryName,
  parseDirectoryNote,
  sectionsForInstitution,
} from '@/lib/institution/directory';

describe('annuaire institution', () => {
  it('ouvre les listes de la catégorie, et équipes plus clients sans catégorie', () => {
    expect(sectionsForInstitution('HEALTH')).toEqual(['doctors', 'nurses', 'patients', 'appointments']);
    expect(sectionsForInstitution('BTP')).toContain('missions');
    expect(sectionsForInstitution('EDUCATION')).toContain('classes');
    expect(sectionsForInstitution(undefined)).toEqual(['teams', 'clients']);
    expect(sectionsForInstitution('AUTRE')).toEqual(['teams', 'clients']);
  });

  it('refuse une liste d’une autre catégorie', () => {
    expect(canManageSection('HEALTH', 'doctors')).toBe(true);
    expect(canManageSection('HEALTH', 'teams')).toBe(false);
    expect(canManageSection('BTP', 'clients')).toBe(true);
    expect(canManageSection(null, 'clients')).toBe(true);
  });

  it('accepte un nom et une précision facultative', () => {
    expect(parseDirectoryName('  Awa   Diallo ')).toBe('Awa Diallo');
    expect(parseDirectoryName('')).toBeNull();
    expect(parseDirectoryName('x'.repeat(121))).toBeNull();
    expect(parseDirectoryNote('  ')).toBeUndefined();
    expect(parseDirectoryNote('Cardiologie')).toBe('Cardiologie');
    expect(parseDirectoryNote('x'.repeat(241))).toBeNull();
    expect(parseDirectoryNote(4)).toBeNull();
  });
});
