// @vitest-environment node
/**
 * Branches encore ouvertes de GET/POST /api/messaging/conversations.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const USER = '507f1f77bcf86cd799439011';
const OTHER = '507f1f77bcf86cd799439012';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({
    user: { id: USER, roles: ['CUSTOMER'] },
  })),
  conversations: vi.fn(async (): Promise<unknown> => []),
  findExisting: vi.fn(async (_query: Record<string, unknown>) => null as { _id: { toString(): string } } | null),
  save: vi.fn(async () => undefined),
  userById: vi.fn(async (_id: string): Promise<{ roles?: string[] } | null> => null),
  lastMessage: vi.fn(async () => null as { text?: string; createdAt?: Date } | null),
  unread: vi.fn(async (_query: Record<string, unknown>) => 0),
  allowMessage: false,
  forcePerson: false,
  schemaParticipants: null as string[] | null,
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/mongodb', () => ({ default: vi.fn(async () => undefined) }));
vi.mock('@/lib/messaging/conversation-policy', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/messaging/conversation-policy')>();
  return {
    canUsersMessage: (
      left: Parameters<typeof actual.canUsersMessage>[0],
      right: Parameters<typeof actual.canUsersMessage>[1],
    ) => (h.allowMessage ? true : actual.canUsersMessage(left, right)),
    isPersonToPersonConversation: (
      conv: Parameters<typeof actual.isPersonToPersonConversation>[0],
    ) => (h.forcePerson ? true : actual.isPersonToPersonConversation(conv)),
  };
});
vi.mock('@/lib/api/error-handler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/error-handler')>();
  return {
    ...actual,
    validateBody: (body: unknown, schema: { parse: (data: unknown) => unknown }) => {
      if (h.schemaParticipants) {
        return { participants: h.schemaParticipants, type: 'user' };
      }
      return actual.validateBody(body, schema);
    },
  };
});
vi.mock('@/models/Conversation', () => {
  class ConversationModel {
    _id = { toString: () => 'conv-new' };
    constructor(_data: Record<string, unknown>) {}
    save() {
      return h.save();
    }
    static find(_query: Record<string, unknown>) {
      return {
        sort: (_spec: Record<string, number>) => ({
          populate: (_path: string, _fields: string) => ({
            lean: () => h.conversations(),
          }),
        }),
      };
    }
    static findOne(query: Record<string, unknown>) {
      return h.findExisting(query);
    }
  }
  return { default: ConversationModel };
});
vi.mock('@/models/Message', () => ({
  default: {
    findOne: (_query: Record<string, unknown>) => ({
      sort: (_spec: Record<string, number>) => ({
        lean: () => h.lastMessage(),
      }),
    }),
    countDocuments: (query: Record<string, unknown>) => h.unread(query),
  },
}));
vi.mock('@/models/User', () => ({
  default: {
    findById: (id: unknown) => ({
      select: (_fields: string) => ({
        lean: () => h.userById(String(id)),
      }),
    }),
  },
}));

import { GET, POST } from '@/app/api/messaging/conversations/route';

function get(withHeaders: boolean) {
  if (withHeaders) {
    return GET(
      new NextRequest('http://localhost/api/messaging/conversations', {
        headers: { 'x-request-id': 'req-msg' },
      }),
    );
  }
  return GET(new NextRequest('http://localhost/api/messaging/conversations'));
}

function post(body: unknown, withHeaders: boolean) {
  const payload = JSON.stringify(body);
  if (withHeaders) {
    return POST(
      new NextRequest('http://localhost/api/messaging/conversations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: payload,
      }),
    );
  }
  return POST(
    new NextRequest('http://localhost/api/messaging/conversations', {
      method: 'POST',
      body: payload,
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  h.allowMessage = false;
  h.forcePerson = false;
  h.schemaParticipants = null;
  h.auth.mockResolvedValue({ user: { id: USER, roles: ['CUSTOMER'] } });
  h.conversations.mockResolvedValue([]);
  h.findExisting.mockResolvedValue(null);
  h.save.mockResolvedValue(undefined);
  h.lastMessage.mockResolvedValue(null);
  h.unread.mockResolvedValue(0);
  h.userById.mockImplementation(async (id: string) => {
    if (id === USER) return { roles: ['CUSTOMER'] };
    if (id === OTHER) return { roles: ['PROVIDER'] };
    return null;
  });
});

describe('branches restantes /api/messaging/conversations', () => {
  it('ignore une conversation vide et complète le nom manquant', async () => {
    h.forcePerson = true;
    h.allowMessage = true;
    h.conversations.mockResolvedValueOnce([
      { _id: { toString: () => 'vide' }, type: 'user', participants: null },
      {
        _id: { toString: () => 'c1' },
        type: 'user',
        participants: [
          { _id: { toString: () => USER } },
          { _id: { toString: () => OTHER }, name: '', roles: [] },
        ],
        unreadCount: {},
      },
    ]);

    const response = await get(true);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.conversations).toEqual([
      expect.objectContaining({
        participant: expect.objectContaining({ name: 'Utilisateur', role: 'USER' }),
      }),
    ]);
  });

  it('répond 500 si la lecture des conversations échoue', async () => {
    h.conversations.mockRejectedValueOnce(new Error('mongo'));
    const response = await get(false);
    expect(response.status).toBe(500);
    expect((await response.json()).error).toMatch(/récupération/);
  });

  it('refuse une création sans session', async () => {
    h.auth.mockResolvedValueOnce(null);
    expect((await post({ participantId: OTHER }, false)).status).toBe(401);

    h.auth.mockResolvedValueOnce({ user: {} });
    expect((await post({ participantId: OTHER }, true)).status).toBe(401);
  });

  it('choisit l’autre participant dans la liste, ou le premier', async () => {
    const created = await post({ participants: [USER, OTHER] }, true);
    expect(created.status).toBe(200);
    expect((await created.json()).conversation.id).toBe('conv-new');

    const self = await post({ participants: [USER, USER] }, false);
    expect(self.status).toBe(400);
    expect((await self.json()).error).toMatch(/vous-même/);
  });

  it('passe par le schéma quand la liste brute est inutilisable', async () => {
    h.schemaParticipants = [OTHER, USER];
    const created = await post({ type: 'user' }, false);
    expect(created.status).toBe(200);

    h.schemaParticipants = [''];
    const empty = await post({ type: 'user' }, true);
    expect(empty.status).toBe(400);
    expect((await empty.json()).error).toMatch(/participant/i);
  });

  it('retombe sur les rôles de session, y compris absents', async () => {
    h.userById.mockImplementation(async (id: string) => {
      if (id === OTHER) return { roles: ['PROVIDER'] };
      return { roles: [] };
    });
    h.auth.mockResolvedValue({ user: { id: USER } });
    const denied = await post({ participantId: OTHER }, true);
    expect(denied.status).toBe(403);

    h.auth.mockResolvedValue({ user: { id: USER, roles: ['CUSTOMER'] } });
    const allowed = await post({ participantId: OTHER }, false);
    expect(allowed.status).toBe(200);
  });
});
