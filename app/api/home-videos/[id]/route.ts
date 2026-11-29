/**
 * PATCH  /api/home-videos/[id] — admin : modifie une vidéo
 * DELETE /api/home-videos/[id] — admin : supprime une vidéo (et son fichier s'il n'est plus utilisé)
 */
import { handleApiRoute, validateBody } from '@/lib/api/error-handler';
import { requireApiRoles } from '@/lib/api/auth';
import { ROLES } from '@/lib/constants';
import { HomeVideoUpdateSchema } from '@/lib/home-content';
import { deleteAnnouncementImageIfUnused, invalidateHomeContent } from '@/lib/home-content.server';
import { deleteHomeVideoFileIfUnused, toHomeVideoRecord } from '@/lib/home-videos.server';
import { childLogger } from '@/lib/logger';
import dbConnect from '@/lib/mongodb';
import { HomeVideoModel } from '@/models/HomeContent';
import { isValidObjectId } from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';

const log = childLogger({ route: 'api/home-videos/[id]' });
const ADMIN_ROLES = [ROLES.ADMIN, ROLES.SUPERADMIN];

type Params = { params: Promise<{ id: string }> | { id: string } };

const notFound = () => NextResponse.json({ error: 'Vidéo non trouvée' }, { status: 404 });

export async function PATCH(request: NextRequest, { params }: Params) {
  return handleApiRoute(request, async () => {
    const { id } = await Promise.resolve(params);
    const session = await requireApiRoles(ADMIN_ROLES);
    if (!isValidObjectId(id)) return notFound();

    const data = validateBody(await request.json(), HomeVideoUpdateSchema);
    await dbConnect();

    const previous = await HomeVideoModel.findById(id).lean();
    if (!previous) return notFound();

    const updated = await HomeVideoModel.findByIdAndUpdate(id, data, {
      new: true,
      runValidators: true,
    }).lean();
    if (!updated) return notFound();

    if (data.videoUrl !== undefined && data.videoUrl !== previous.videoUrl) {
      await deleteHomeVideoFileIfUnused(previous.videoUrl);
    }
    if (data.thumbnail !== undefined && data.thumbnail !== previous.thumbnail) {
      await deleteAnnouncementImageIfUnused(previous.thumbnail);
    }

    invalidateHomeContent();
    log.info({ id, changes: Object.keys(data), userId: session.user.id }, 'Home video updated');
    return NextResponse.json({ success: true, video: toHomeVideoRecord(updated) });
  }, 'api/home-videos/[id]');
}

export async function DELETE(request: NextRequest, { params }: Params) {
  return handleApiRoute(request, async () => {
    const { id } = await Promise.resolve(params);
    const session = await requireApiRoles(ADMIN_ROLES);
    if (!isValidObjectId(id)) return notFound();

    await dbConnect();
    const deleted = await HomeVideoModel.findByIdAndDelete(id).lean();
    if (!deleted) return notFound();

    await deleteHomeVideoFileIfUnused(deleted.videoUrl);
    await deleteAnnouncementImageIfUnused(deleted.thumbnail);
    invalidateHomeContent();
    log.info({ id, userId: session.user.id }, 'Home video deleted');
    return NextResponse.json({ success: true });
  }, 'api/home-videos/[id]');
}
