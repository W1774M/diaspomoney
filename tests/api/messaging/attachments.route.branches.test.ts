/**
 * Branches restantes de GET/POST/DELETE /api/messaging/attachments.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';

const USER = '507f1f77bcf86cd799439011';
const ATT_ID = '507f1f77bcf86cd799439013';
const MSG = '507f1f77bcf86cd799439015';

const h = vi.hoisted(() => {
  const save = vi.fn(async () => undefined);
  const AttachmentCtor = vi.fn(function (
    this: Record<string, unknown>,
    data: Record<string, unknown>,
  ) {
    Object.assign(this, data, {
      _id: new ObjectId(ATT_ID),
      createdAt: new Date('2026-02-01'),
      save,
    });
  });
  return {
    auth: vi.fn(async (): Promise<unknown> => ({ user: { id: USER } })),
    find: vi.fn(),
    findOne: vi.fn(),
    findOneAndDelete: vi.fn(async () => ({})),
    save,
    AttachmentCtor,
    existsSync: vi.fn((_path?: string) => true),
    mkdir: vi.fn(async () => undefined),
    writeFile: vi.fn(async () => undefined),
    unlink: vi.fn(async () => undefined),
  };
});

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/mongodb', () => ({ default: vi.fn(async () => undefined) }));
vi.mock('@/models/Attachment', () => ({
  default: Object.assign(h.AttachmentCtor, {
    find: h.find,
    findOne: h.findOne,
    findOneAndDelete: h.findOneAndDelete,
  }),
}));
vi.mock('fs', () => ({ existsSync: h.existsSync }));
vi.mock('fs/promises', () => ({
  mkdir: h.mkdir,
  writeFile: h.writeFile,
  unlink: h.unlink,
}));

import { DELETE, GET, POST } from '@/app/api/messaging/attachments/route';

function chain(docs: unknown[]) {
  const lean = vi.fn(async () => docs);
  const populate = vi.fn(() => ({ lean }));
  const sort = vi.fn(() => ({ populate }));
  h.find.mockReturnValue({ sort });
  return { lean, populate, sort };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: USER } });
  h.existsSync.mockReturnValue(true);
  h.mkdir.mockResolvedValue(undefined);
  h.writeFile.mockResolvedValue(undefined);
  h.unlink.mockResolvedValue(undefined);
  h.save.mockResolvedValue(undefined);
  h.findOneAndDelete.mockResolvedValue({});
});

describe('branches restantes /api/messaging/attachments', () => {
  it('GET filtre document/message et retombe sur Utilisateur', async () => {
    chain([
      {
        _id: new ObjectId(ATT_ID),
        name: 'doc.pdf',
        type: 'application/pdf',
        size: 10,
        url: '/uploads/attachments/a.pdf',
        uploadedBy: {},
        createdAt: new Date('2026-01-01'),
        messageId: new ObjectId(MSG),
      },
    ]);

    const docRes = await GET(
      new NextRequest(
        `http://localhost/api/messaging/attachments?messageId=${MSG}&type=document`,
      ),
    );
    const body = await docRes.json();

    expect(docRes.status).toBe(200);
    expect(body.attachments[0].uploadedBy).toBe('Utilisateur');
    expect(body.attachments[0].messageId).toBe(MSG);
    expect(h.find).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: expect.anything(),
        type: { $not: { $regex: /^image\// } },
      }),
    );
    const query = h.find.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(query['conversationId']).toBeUndefined();
  });

  it('GET sans filtre type/search et type=all', async () => {
    chain([]);
    const res = await GET(
      new NextRequest(`http://localhost/api/messaging/attachments?type=all`),
    );
    expect(res.status).toBe(200);
    const query = h.find.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(query['type']).toBeUndefined();
    expect(query['name']).toBeUndefined();
    expect(query['conversationId']).toBeUndefined();
  });

  it('GET répond 500 si la lecture échoue', async () => {
    h.find.mockImplementation(() => {
      throw new Error('db');
    });
    const res = await GET(new NextRequest('http://localhost/api/messaging/attachments'));
    expect(res.status).toBe(500);
  });

  it('POST répond 401 sans session', async () => {
    h.auth.mockResolvedValueOnce(null);
    const form = new FormData();
    form.append('file', new File(['x'], 'a.pdf', { type: 'application/pdf' }));
    const res = await POST(
      new NextRequest('http://localhost/api/messaging/attachments', {
        method: 'POST',
        body: form,
      }),
    );
    expect(res.status).toBe(401);
  });

  it('POST upload avec dossier existant et messageId', async () => {
    h.existsSync.mockReturnValue(true);
    const form = new FormData();
    form.append('file', new File(['hello'], 'note.txt', { type: 'text/plain' }));
    form.append('messageId', MSG);

    const res = await POST(
      new NextRequest('http://localhost/api/messaging/attachments', {
        method: 'POST',
        body: form,
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(h.mkdir).not.toHaveBeenCalled();
    expect(h.AttachmentCtor).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: expect.anything(),
        conversationId: undefined,
      }),
    );
    expect(body.attachment.messageId).toBe(MSG);
  });

  it('POST répond 500 si l’écriture échoue', async () => {
    h.writeFile.mockRejectedValueOnce(new Error('disk'));
    const form = new FormData();
    form.append('file', new File(['x'], 'a.png', { type: 'image/png' }));
    const res = await POST(
      new NextRequest('http://localhost/api/messaging/attachments', {
        method: 'POST',
        body: form,
      }),
    );
    expect(res.status).toBe(500);
  });

  it('DELETE répond 401 sans session', async () => {
    h.auth.mockResolvedValueOnce(null);
    const res = await DELETE(
      new NextRequest(`http://localhost/api/messaging/attachments?id=${ATT_ID}`, {
        method: 'DELETE',
      }),
    );
    expect(res.status).toBe(401);
  });

  it('DELETE ignore un fichier absent et une url vide', async () => {
    h.existsSync.mockReturnValue(false);
    h.findOne.mockResolvedValue({
      uploadedBy: { toString: () => USER },
      url: undefined,
    });
    const res = await DELETE(
      new NextRequest(`http://localhost/api/messaging/attachments?id=${ATT_ID}`, {
        method: 'DELETE',
      }),
    );
    expect(res.status).toBe(200);
    expect(h.unlink).not.toHaveBeenCalled();
    expect(h.findOneAndDelete).toHaveBeenCalled();
  });

  it('DELETE répond 500 si la suppression échoue', async () => {
    h.findOne.mockRejectedValueOnce(new Error('db'));
    const res = await DELETE(
      new NextRequest(`http://localhost/api/messaging/attachments?id=${ATT_ID}`, {
        method: 'DELETE',
      }),
    );
    expect(res.status).toBe(500);
  });
});
