/**
 * Vidéos de l'accueil (admin).
 * GET  /api/home-videos — liste complète
 * POST /api/home-videos — crée une vidéo (fichier déjà téléversé, ou lien https)
 */
import { handleApiRoute, validateBody } from '@/lib/api/error-handler';
import { requireApiRoles } from '@/lib/api/auth';
import { ROLES } from '@/lib/constants';
import { HomeVideoCreateSchema } from '@/lib/home-content';
import { invalidateHomeContent } from '@/lib/home-content.server';
import { listHomeVideos, nextHomeVideoOrder, toHomeVideoRecord } from '@/lib/home-videos.server';
import { childLogger } from '@/lib/logger';
import dbConnect from '@/lib/mongodb';
import { HomeVideoModel } from '@/models/HomeContent';
import { NextRequest, NextResponse } from 'next/server';

const log = childLogger({ route: 'api/home-videos' });
const ADMIN_ROLES = [ROLES.ADMIN, ROLES.SUPERADMIN];

export async function GET(request: NextRequest) {
  return handleApiRoute(request, async () => {
    await requireApiRoles(ADMIN_ROLES);
    const videos = await listHomeVideos();
    return NextResponse.json({ success: true, videos });
  }, 'api/home-videos');
}

export async function POST(request: NextRequest) {
  return handleApiRoute(request, async () => {
    const session = await requireApiRoles(ADMIN_ROLES);
    const data = validateBody(await request.json(), HomeVideoCreateSchema);
    const order = data.order ?? (await nextHomeVideoOrder());

    await dbConnect();
    const created = await HomeVideoModel.create({ ...data, order });

    invalidateHomeContent();
    log.info({ id: created.id, userId: session.user.id }, 'Home video created');
    return NextResponse.json(
      { success: true, video: toHomeVideoRecord(created.toObject()) },
      { status: 201 },
    );
  }, 'api/home-videos');
}
