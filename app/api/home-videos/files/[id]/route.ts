/**
 * GET    /api/home-videos/files/[id] — vidéo téléversée (publique, avec plages pour la lecture).
 * DELETE /api/home-videos/files/[id] — admin : retire un fichier qui n'est plus utilisé.
 */
import { handleApiRoute } from '@/lib/api/error-handler';
import { requireApiRoles } from '@/lib/api/auth';
import { ROLES } from '@/lib/constants';
import { HOME_VIDEO_FILE_PATH } from '@/lib/home-content';
import { parseByteRange } from '@/lib/home-video-file';
import { deleteHomeVideoFileIfUnused, openHomeVideoFile } from '@/lib/home-videos.server';
import { childLogger } from '@/lib/logger';
import { Readable } from 'node:stream';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

const log = childLogger({ route: 'api/home-videos/files/[id]' });

type Params = { params: Promise<{ id: string }> | { id: string } };

export async function GET(request: NextRequest, { params }: Params) {
  const { id } = await Promise.resolve(params);
  const file = await openHomeVideoFile(id);
  if (!file) return new NextResponse('Not found', { status: 404 });

  const range = parseByteRange(request.headers.get('range'), file.size);
  if (range === 'invalid') {
    return new NextResponse('Range not satisfiable', {
      status: 416,
      headers: { 'Content-Range': `bytes */${file.size}` },
    });
  }

  const start = range?.start ?? 0;
  const end = range?.end ?? file.size - 1;
  const nodeStream = file.open(range ?? undefined);
  const body = Readable.toWeb(nodeStream as Readable) as ReadableStream;

  return new NextResponse(body, {
    status: range ? 206 : 200,
    headers: {
      'Content-Type': file.contentType,
      'Content-Length': String(end - start + 1),
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${file.size}` } : {}),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function DELETE(request: NextRequest, { params }: Params) {
  return handleApiRoute(request, async () => {
    const session = await requireApiRoles([ROLES.ADMIN, ROLES.SUPERADMIN]);
    const { id } = await Promise.resolve(params);
    const url = `${HOME_VIDEO_FILE_PATH}${id}`;
    const result = await deleteHomeVideoFileIfUnused(url);
    if (result === 'kept') {
      return NextResponse.json({ error: 'Ce fichier est encore utilisé' }, { status: 409 });
    }
    if (result === 'skipped') {
      return NextResponse.json({ error: 'Fichier non trouvé' }, { status: 404 });
    }
    log.info({ id, userId: session.user.id }, 'Home video file deleted');
    return NextResponse.json({ success: true });
  }, 'api/home-videos/files/[id]');
}
