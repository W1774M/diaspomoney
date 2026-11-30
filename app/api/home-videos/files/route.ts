/**
 * POST /api/home-videos/files — admin : téléverse une vidéo (MP4, WebM, Ogg, MOV).
 * Le fichier est stocké en base pour être servi par toutes les instances.
 */
import { handleApiRoute } from '@/lib/api/error-handler';
import { requireApiRoles } from '@/lib/api/auth';
import { ROLES } from '@/lib/constants';
import { HOME_VIDEO_FILE_TYPES, HOME_VIDEO_MAX_BYTES } from '@/lib/home-content';
import { sniffVideoType } from '@/lib/home-video-file';
import { storeHomeVideoFile } from '@/lib/home-videos.server';
import { childLogger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

const log = childLogger({ route: 'api/home-videos/files' });

export async function POST(request: NextRequest) {
  return handleApiRoute(request, async () => {
    const session = await requireApiRoles([ROLES.ADMIN, ROLES.SUPERADMIN]);

    const incomplete = 'La vidéo n’est pas arrivée en entier (80 Mo maximum).';
    let formData: FormData | null = null;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: incomplete }, { status: 400 });
    }
    const file = formData.get('video');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Aucune vidéo fournie' }, { status: 400 });
    }
    if (file.size > HOME_VIDEO_MAX_BYTES) {
      return NextResponse.json({ error: 'Vidéo trop lourde (80 Mo maximum)' }, { status: 400 });
    }
    // Le proxy coupe le corps au-delà de sa limite sans erreur HTTP : Content-Length
    // reste celui du fichier entier, le fichier lu est bien plus court.
    const declared = Number(request.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > file.size + 65_536) {
      return NextResponse.json({ error: incomplete }, { status: 400 });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const contentType = sniffVideoType(bytes);
    if (!contentType || !HOME_VIDEO_FILE_TYPES.includes(contentType as (typeof HOME_VIDEO_FILE_TYPES)[number])) {
      return NextResponse.json(
        { error: 'Format non pris en charge (MP4, WebM, Ogg ou MOV)' },
        { status: 400 },
      );
    }

    const url = await storeHomeVideoFile(bytes, contentType, session.user.id);
    log.info({ url, size: bytes.byteLength, userId: session.user.id }, 'Home video file uploaded');
    return NextResponse.json({ success: true, url }, { status: 201 });
  }, 'api/home-videos/files');
}
