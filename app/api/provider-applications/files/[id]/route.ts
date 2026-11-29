/**
 * GET /api/provider-applications/files/[id]
 * Pièce justificative : le candidat qui l'a déposée, ou un admin.
 */
import { auth } from '@/auth';
import { hasAnyRole } from '@/lib/api/auth';
import { ROLES } from '@/lib/constants';
import { getMongoClient } from '@/lib/mongodb';
import { PROVIDER_APPLICATION_FILES_COLLECTION } from '@/lib/provider-applications';
import { ObjectId, type Binary } from 'mongodb';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> | { id: string } },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
  }

  const { id } = await Promise.resolve(params);
  if (!ObjectId.isValid(id)) {
    return new NextResponse('Not found', { status: 404 });
  }

  const client = await getMongoClient();
  const file = await client
    .db()
    .collection(PROVIDER_APPLICATION_FILES_COLLECTION)
    .findOne<{ data: Binary; contentType: string; fileName?: string; ownerId?: string }>({
      _id: new ObjectId(id),
    });
  if (!file) {
    return new NextResponse('Not found', { status: 404 });
  }

  const roles = session.user.roles || [];
  const isAdmin = hasAnyRole(roles, [ROLES.ADMIN, ROLES.SUPERADMIN]);
  if (file.ownerId !== session.user.id && !isAdmin) {
    return NextResponse.json({ error: 'Accès non autorisé' }, { status: 403 });
  }

  const fileName = (file.fileName || 'document').replace(/["\r\n]/g, '');
  return new NextResponse(Buffer.from(file.data.buffer), {
    headers: {
      'Content-Type': file.contentType || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
