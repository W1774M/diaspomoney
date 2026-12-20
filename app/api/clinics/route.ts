/**
 * Cliniques partenaires affichées sur la page d'accueil.
 * GET /api/clinics?country=CM — public
 */
import { handleApiRoute } from '@/lib/api/error-handler';
import { listHealthClinics } from '@/lib/clinics.server';
import { NextRequest, NextResponse } from 'next/server';

const ISO_COUNTRY = /^[A-Za-z]{2}$/;

export async function GET(request: NextRequest) {
  return handleApiRoute(request, async () => {
    const country = request.nextUrl.searchParams.get('country');
    if (country && !ISO_COUNTRY.test(country)) {
      return NextResponse.json({ error: 'Code pays invalide' }, { status: 400 });
    }

    const clinics = await listHealthClinics({ country });
    return NextResponse.json(
      { success: true, clinics },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    );
  }, 'api/clinics');
}
