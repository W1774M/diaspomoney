/**
 * GET /api/users/avatars/[id] — photo de profil stockée en base.
 */
import { USER_AVATARS_COLLECTION } from '@/lib/user-avatars';
import { getMongoClient } from '@/lib/mongodb';
import { ObjectId, type Binary } from 'mongodb';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> | { id: string } },
) {
  const { id } = await Promise.resolve(params);
  if (!ObjectId.isValid(id)) {
    return new NextResponse('Not found', { status: 404 });
  }

  const client = await getMongoClient();
  const avatar = await client
    .db()
    .collection(USER_AVATARS_COLLECTION)
    .findOne<{ data: Binary; contentType: string }>({ _id: new ObjectId(id) });
  if (!avatar?.data) {
    return new NextResponse('Not found', { status: 404 });
  }

  return new NextResponse(Buffer.from(avatar.data.buffer), {
    headers: {
      'Content-Type': avatar.contentType || 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
