/**
 * GET /api/clinics/[id] — public : une clinique partenaire par slug ou identifiant
 */
import { handleApiRoute } from '@/lib/api/error-handler';
import { findHealthClinic } from '@/lib/clinics.server';
import { NextRequest, NextResponse } from 'next/server';

type Params = { params: Promise<{ id: string }> | { id: string } };

export async function GET(request: NextRequest, { params }: Params) {
  return handleApiRoute(request, async () => {
    const { id } = await Promise.resolve(params);
    const clinic = id.length <= 100 ? await findHealthClinic(id) : null;
    if (!clinic) {
      return NextResponse.json({ error: 'Clinique non trouvée' }, { status: 404 });
    }
    return NextResponse.json(
      { success: true, clinic },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    );
  }, 'api/clinics/[id]');
}
