'use client';

import { notFound } from 'next/navigation';

import { AuthorizedRoute } from '@/components/auth';
import { InstitutionDirectory } from '@/components/institution/InstitutionDirectory';
import { useAuth } from '@/hooks/auth/useAuth';
import { ROLES } from '@/lib/constants';
import { canManageSection } from '@/lib/institution/directory';
import type { InstitutionSection } from '@/lib/institution/sections';

export function InstitutionSectionScreen({ section }: { section: InstitutionSection }) {
  const { user, isLoading } = useAuth();
  const isProvider = user?.roles?.includes(ROLES.PROVIDER) ?? false;
  const allowed =
    user?.providerInfo?.type === 'INSTITUTION' &&
    canManageSection(user.providerInfo.category, section.slug);

  // Le menu ne montre que les listes de la catégorie. L'adresse reste ouvrable :
  // un BTP ne doit pas voir l'écran des médecins, ni un indépendant un annuaire d'établissement.
  if (!isLoading && isProvider && !allowed) {
    notFound();
  }

  return (
    <AuthorizedRoute roles={[ROLES.PROVIDER]} redirectTo="/dashboard">
      {allowed ? <InstitutionDirectory section={section} /> : null}
    </AuthorizedRoute>
  );
}
