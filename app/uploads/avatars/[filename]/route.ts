/**
 * GET /uploads/avatars/[filename] — anciennes photos écrites sur le disque.
 * Next ne les sert pas s'ils ont été créés après le démarrage du serveur.
 */
import { diskAvatarContentType, diskAvatarFileName, diskAvatarPath } from '@/lib/user-avatars';
import { readFile } from 'fs/promises';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string }> | { filename: string } },
) {
  const { filename } = await Promise.resolve(params);
  const name = diskAvatarFileName(decodeURIComponent(filename));
  const filePath = name ? diskAvatarPath(name) : null;
  if (!name || !filePath) {
    return new NextResponse('Not found', { status: 404 });
  }

  try {
    const bytes = await readFile(filePath);
    return new NextResponse(bytes, {
      headers: {
        'Content-Type': diskAvatarContentType(name),
        'Cache-Control': 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new NextResponse('Not found', { status: 404 });
  }
}
