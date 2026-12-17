/**
 * Branches restantes de GET/POST /api/messaging/messages.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const USER = '507f1f77bcf86cd799439011';
const OTHER = '507f1f77bcf86cd799439012';
const CONV = '507f1f77bcf86cd799439013';
const FILE = '507f1f77bcf86cd799439014';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  dbConnect: vi.fn(async () => undefined),
  lean: vi.fn(),
  findById: vi.fn(),
  updateOne: vi.fn(async (_filter?: unknown, _update?: unknown) => ({ modifiedCount: 1 })),
  saveConversation: vi.fn(async () => undefined),
  messages: vi.fn(),
  updateMany: vi.fn(async (_filter?: unknown, _update?: unknown) => ({ modifiedCount: 1 })),
  countDocuments: vi.fn(async (_filter?: unknown) => 1),
  saveMessage: vi.fn(),
  stampCreatedAt: false,
  invalidate: vi.fn(async (_prefix?: string) => undefined),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/mongodb', () => ({ default: () => h.dbConnect() }));
vi.mock('@/lib/cache/redis', () => ({ invalidateAppCache: (prefix: string) => h.invalidate(prefix) }));
vi.mock('@/lib/api/error-handler', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/error-handler')>('@/lib/api/error-handler');
  return { ...actual, validateBody: <T>(body: T) => body };
});

vi.mock('@/models/Conversation', () => ({
  default: {
    findOne: () => ({ lean: () => h.lean() }),
    findById: (id: unknown) => h.findById(id),
    updateOne: (filter: unknown, update: unknown) => h.updateOne(filter, update),
  },
}));

vi.mock('@/models/Message', () => {
  class Message {
    text: string;
    senderId: { toString(): string };
    createdAt?: Date;
    attachments?: Array<{ toString(): string }>;
    _id = { toString: () => 'msg-1' };

    constructor(data: {
      text: string;
      senderId: { toString(): string };
      attachments?: Array<{ toString(): string }>;
    }) {
      this.text = data.text;
      this.senderId = data.senderId;
      if (data.attachments) this.attachments = data.attachments;
    }

    async save() {
      await h.saveMessage();
      if (h.stampCreatedAt) this.createdAt = new Date('2026-04-01T00:00:00.000Z');
      return this;
    }

    static updateMany(filter: unknown, update: unknown) {
      return h.updateMany(filter, update);
    }

    static countDocuments(filter: unknown) {
      return h.countDocuments(filter);
    }

    static find() {
      const chain = {
        sort: () => chain,
        limit: () => chain,
        skip: () => chain,
        populate: () => chain,
        lean: () => h.messages(),
      };
      return chain;
    }
  }
  return { default: Message };
});

import { GET, POST } from '@/app/api/messaging/messages/route';

function session(impersonated = false) {
  const value: { user: { id: string }; impersonation?: { expiresAt: number } } = {
    user: { id: USER },
  };
  if (impersonated) value.impersonation = { expiresAt: Date.now() + 60_000 };
  h.auth.mockResolvedValue(value);
}

function participant(id: string) {
  return { toString: () => id };
}

function conversation(participants: unknown, unreadCount?: Record<string, number>) {
  const doc: {
    participants: unknown;
    unreadCount?: Record<string, number>;
    lastMessage?: string;
    lastMessageAt?: Date;
    save: () => Promise<void>;
  } = {
    participants,
    save: () => h.saveConversation(),
  };
  if (unreadCount) doc.unreadCount = unreadCount;
  return doc;
}

beforeEach(() => {
  vi.clearAllMocks();
  session();
  h.stampCreatedAt = false;
  h.lean.mockResolvedValue({ participants: [participant(USER), participant(OTHER)] });
  h.messages.mockResolvedValue([
    {
      _id: { toString: () => 'msg-1' },
      text: 'Bonjour',
      senderId: participant(OTHER),
      createdAt: new Date('2026-04-01T00:00:00.000Z'),
      read: false,
      attachments: [{ _id: { toString: () => 'att-1' } }],
    },
    {
      _id: { toString: () => 'msg-0' },
      text: 'Sans pièce',
      senderId: participant(USER),
      createdAt: new Date('2026-03-01T00:00:00.000Z'),
      read: true,
    },
  ]);
  h.findById.mockImplementation(async () =>
    conversation([participant(USER), participant(OTHER)], { [OTHER]: 2 }),
  );
});

describe('GET /api/messaging/messages — branches', () => {
  it('pagine, joint les pièces et n’écrit rien pendant une consultation', async () => {
    const res = await GET(
      new NextRequest(`http://localhost/api/messaging/messages?conversationId=${CONV}&page=2&limit=10`),
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.pagination).toMatchObject({ page: 2, limit: 10 });
    expect(body.messages[0].attachments).toEqual([]);
    expect(body.messages[1].attachments).toEqual(['att-1']);
    expect(h.updateMany).toHaveBeenCalled();

    session(true);
    h.updateMany.mockClear();
    const watched = await GET(
      new NextRequest(`http://localhost/api/messaging/messages?conversationId=${CONV}`),
    );
    expect(watched.status).toBe(200);
    expect(h.updateMany).not.toHaveBeenCalled();
  });

  it('refuse une session, une conversation absente, ou un participant hors liste', async () => {
    h.auth.mockResolvedValueOnce(null);
    expect((await GET(new NextRequest(`http://localhost/api/messaging/messages?conversationId=${CONV}`))).status).toBe(401);

    h.lean.mockResolvedValueOnce(null);
    expect((await GET(new NextRequest(`http://localhost/api/messaging/messages?conversationId=${CONV}`))).status).toBe(404);

    h.lean.mockResolvedValueOnce({ participants: 'pas-une-liste' });
    expect((await GET(new NextRequest(`http://localhost/api/messaging/messages?conversationId=${CONV}`))).status).toBe(403);

    h.lean.mockResolvedValueOnce({ participants: [participant(OTHER)] });
    expect((await GET(new NextRequest(`http://localhost/api/messaging/messages?conversationId=${CONV}`))).status).toBe(403);

    h.lean.mockRejectedValueOnce(new Error('mongo'));
    expect((await GET(new NextRequest(`http://localhost/api/messaging/messages?conversationId=${CONV}`))).status).toBe(500);
  });
});

describe('POST /api/messaging/messages — branches', () => {
  function send(body: Record<string, unknown>) {
    return POST(
      new NextRequest('http://localhost/api/messaging/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  }

  it('crée un message avec pièce jointe, compteur existant et date posée à l’enregistrement', async () => {
    h.stampCreatedAt = true;
    const res = await send({
      conversationId: CONV,
      senderId: USER,
      text: 'Hello',
      type: 'IMAGE',
      attachments: [FILE],
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.message.attachments).toEqual([FILE]);
    expect(body.message.timestamp).toBe('2026-04-01T00:00:00.000Z');
    const saved = await h.findById.mock.results.at(-1)?.value;
    expect(saved.unreadCount[OTHER]).toBe(3);
  });

  it('incrémente depuis zéro, sans type ni pièce, et ignore l’expéditeur seul', async () => {
    h.findById.mockResolvedValueOnce(conversation([participant(USER), participant(OTHER)]));
    const created = await send({ conversationId: CONV, senderId: USER, text: 'Hello' });
    const body = await created.json();
    expect(created.status).toBe(200);
    expect(body.message.attachments).toEqual([]);
    expect(body.message.timestamp).toEqual(expect.any(String));

    const aloneDoc = conversation([participant(USER)]);
    h.findById.mockResolvedValueOnce(aloneDoc);
    const alone = await send({ conversationId: CONV, senderId: USER, text: 'Seul' });
    expect(alone.status).toBe(200);
    expect(aloneDoc.unreadCount).toBeUndefined();
  });

  it('refuse les accès et remonte une panne de lecture', async () => {
    h.auth.mockResolvedValueOnce(null);
    expect((await send({ conversationId: CONV, senderId: USER, text: 'x' })).status).toBe(401);

    h.findById.mockResolvedValueOnce(null);
    expect((await send({ conversationId: CONV, senderId: USER, text: 'x' })).status).toBe(404);

    h.findById.mockResolvedValueOnce(conversation('pas-une-liste'));
    expect((await send({ conversationId: CONV, senderId: USER, text: 'x' })).status).toBe(403);

    h.findById.mockResolvedValueOnce(conversation([participant(OTHER)]));
    expect((await send({ conversationId: CONV, senderId: USER, text: 'x' })).status).toBe(403);

    h.findById.mockRejectedValueOnce(new Error('mongo'));
    expect((await send({ conversationId: CONV, senderId: USER, text: 'x' })).status).toBe(500);
  });
});
