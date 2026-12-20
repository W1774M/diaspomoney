// @vitest-environment node
/**
 * Chemins encore ouverts de MessagingService : replis d’identité,
 * pagination à zéro, réouverture de ticket, pièces jointes incomplètes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  passThrough: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
  conv: {
    findByParticipant: vi.fn(),
    findByParticipants: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    resetUnreadCount: vi.fn(),
    updateLastMessage: vi.fn(),
    incrementUnreadCount: vi.fn(),
  },
  msg: {
    findByConversation: vi.fn(),
    countUnread: vi.fn(),
    markConversationAsRead: vi.fn(),
    create: vi.fn(),
  },
  ticket: { findByUser: vi.fn(), create: vi.fn(), addMessage: vi.fn(), update: vi.fn() },
  att: { findByUser: vi.fn(), create: vi.fn(), findById: vi.fn(), delete: vi.fn() },
  users: { findById: vi.fn() },
}));

vi.mock('@/lib/decorators/cache.decorator', () => ({ Cacheable: h.passThrough, InvalidateCache: h.passThrough }));
vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/performance.decorator', () => ({ Performance: h.passThrough }));
vi.mock('@/lib/decorators/validate.decorator', () => ({ Validate: h.passThrough }));
vi.mock('@/repositories', () => ({
  getConversationRepository: () => h.conv,
  getMessageRepository: () => h.msg,
  getSupportTicketRepository: () => h.ticket,
  getAttachmentRepository: () => h.att,
  getUserRepository: () => h.users,
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { MessagingService } from '@/services/messaging/messaging.service';

const svc = new MessagingService(h.conv as never, h.msg as never, h.ticket as never, h.att as never);
const page = <T,>(data: T[], total = data.length) => ({ data, total });
const fixed = new Date('2026-11-20T10:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  h.msg.findByConversation.mockResolvedValue(page([]));
  h.msg.countUnread.mockResolvedValue(0);
  h.users.findById.mockResolvedValue(null);
  h.conv.resetUnreadCount.mockResolvedValue(undefined);
  h.conv.updateLastMessage.mockResolvedValue(undefined);
  h.conv.incrementUnreadCount.mockResolvedValue(undefined);
  h.ticket.addMessage.mockResolvedValue(undefined);
  h.ticket.update.mockResolvedValue(undefined);
});

describe('MessagingService — branches restantes', () => {
  it('complète une conversation sans profil, sans message, ni compteur', async () => {
    h.conv.findByParticipant.mockResolvedValue(page([
      { _id: 'c1', participants: ['u1', 'u2'], unreadCount: { u1: 0 } },
      { _id: 'c2' },
      { _id: 'c3', participants: ['u1', 'ghost'] },
    ]));
    h.users.findById.mockImplementation(async (id: string) => {
      if (id === 'u1') return null;
      if (id === 'u2') return { roles: [], name: '' };
      return null;
    });

    const list = await svc.getConversations('u1', { page: 0, limit: 0 });

    expect(h.conv.findByParticipant).toHaveBeenCalledWith('u1', {
      page: 1,
      limit: 20,
      sort: { lastMessageAt: -1 },
    });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: 'c1',
      participant: { id: 'u2', name: 'Utilisateur', role: 'USER' },
      lastMessage: '',
      unreadCount: 0,
    });
    expect(list[0]?.lastMessageTime).toBeInstanceOf(Date);
    expect(h.msg.countUnread).not.toHaveBeenCalled();
  });

  it('crée sans type explicite et accepte un premier participant vide', async () => {
    h.conv.findByParticipants.mockResolvedValue(null);
    h.conv.create.mockResolvedValue({ _id: 'c-new', participants: ['u1', 'u2'] });
    h.conv.findByParticipant.mockResolvedValue(page([]));

    const created = await svc.createConversation({ participants: ['u1', 'u2'] });
    expect(created.id).toBe('c-new');
    expect(h.conv.findByParticipants).toHaveBeenCalledWith(['u1', 'u2'], 'user');
    expect(h.conv.create).toHaveBeenCalledWith({
      participants: ['u1', 'u2'],
      type: 'user',
      unreadCount: {},
    });

    h.conv.findByParticipants.mockResolvedValueOnce({ _id: 'c-old', participants: ['', 'u2'] });
    const reused = await svc.createConversation({ participants: ['', 'u2'], type: 'support' });
    expect(reused.id).toBe('c-old');
    expect(h.conv.findByParticipant).toHaveBeenCalledWith('', expect.any(Object));
  });

  it('ignore les participants vides à l’envoi et pagine les messages par défaut forcé', async () => {
    h.conv.findById.mockResolvedValue({ _id: 'c1', participants: ['u1', null, '', 'u2'] });
    h.msg.create.mockResolvedValue({ _id: 'm1', senderId: 'u1', text: 'x', attachments: 'non-tableau' });

    const sent = await svc.sendMessage({ conversationId: 'c1', text: 'x' }, 'u1');
    expect(sent.attachments).toEqual([]);
    expect(sent.timestamp).toBeInstanceOf(Date);
    expect(h.conv.incrementUnreadCount.mock.calls).toEqual([['c1', 'u2']]);
    expect(h.msg.create).toHaveBeenCalledWith(expect.objectContaining({ attachments: [] }));

    h.msg.findByConversation.mockResolvedValue(page([
      { _id: 'm2', senderId: 'u1', text: 'a', attachments: null },
    ], 1));
    const read = await svc.getMessages('c1', 'u1', { page: 0, limit: 0 });
    expect(h.msg.findByConversation).toHaveBeenCalledWith('c1', {
      page: 1,
      limit: 50,
      sort: { createdAt: -1 },
    });
    expect(read.messages[0]?.attachments).toEqual([]);
  });

  it('reconnaît un ticket ouvert et rouvre un ticket clos ou résolu', async () => {
    h.ticket.findByUser.mockResolvedValueOnce(page([{ _id: 't-open', status: 'open', priority: 'low' }]));
    h.msg.findByConversation.mockResolvedValueOnce(page([{ _id: 'm', text: 'bonjour' }]));
    const opened = await svc.getSupportTicket('u1');
    expect(opened.ticket.status).toBe('open');
    expect(opened.messages[0]).toMatchObject({ senderId: 'support', attachments: [] });
    expect(opened.messages[0]?.timestamp).toBeInstanceOf(Date);

    const ticket = vi.spyOn(svc, 'getSupportTicket');
    for (const status of ['closed', 'resolved'] as const) {
      ticket.mockResolvedValueOnce({
        ticket: { id: 't1', status, priority: 'high' },
        messages: [],
      });
      h.msg.create.mockResolvedValueOnce({
        _id: 'm5',
        senderId: 'u1',
        text: 'suite',
        createdAt: fixed,
        attachments: ['a1'],
      });
      const sent = await svc.sendSupportMessage('u1', 'suite');
      expect(sent.timestamp).toEqual(fixed);
      expect(sent.attachments).toEqual(['a1']);
      expect(h.ticket.update).toHaveBeenCalledWith('t1', { status: 'open' });
    }
    ticket.mockRestore();
  });

  it('liste et enregistre une pièce jointe sans auteur ni date', async () => {
    h.att.findByUser.mockResolvedValueOnce({
      data: [{ _id: 'a1', name: 'note.txt', type: 'text/plain', size: 0, url: 'https://f.test/note.txt' }],
      total: 0,
    });
    const listed = await svc.getAttachments('u1', undefined, { page: 0, limit: 0 });
    expect(h.att.findByUser).toHaveBeenCalledWith('u1', undefined, {
      page: 1,
      limit: 20,
      sort: { createdAt: -1 },
    });
    expect(listed.total).toBe(0);
    expect(listed.attachments[0]).toMatchObject({ size: 0, uploadedBy: 'Utilisateur' });
    expect(listed.attachments[0]?.uploadedAt).toBeInstanceOf(Date);
    expect(listed.attachments[0]).not.toHaveProperty('conversationId');

    h.att.create.mockResolvedValueOnce({
      _id: 'a2',
      name: 'note.txt',
      type: 'text/plain',
      size: 0,
      url: 'https://f.test/note.txt',
      uploadedAt: fixed,
    });
    h.users.findById.mockResolvedValueOnce({ name: 'Awa' });
    const uploaded = await svc.uploadAttachment({
      name: 'note.txt',
      type: 'text/plain',
      size: 0,
      url: 'https://f.test/note.txt',
      uploadedBy: 'u1',
    });
    expect(uploaded).toMatchObject({ size: 0, uploadedBy: 'Awa', uploadedAt: fixed });

    h.att.findById.mockResolvedValueOnce({ _id: 'a1', uploadedBy: { toString: () => '' } });
    await expect(svc.deleteAttachment('a1', 'u1')).rejects.toThrow('Accès non autorisé');
  });

  it('écarte un interlocuteur dont l’identifiant affiché est le sien', async () => {
    const masque = (reel: string) => ({
      _id: { toString: () => reel },
      toString: () => 'u1',
    });
    h.conv.findByParticipant.mockResolvedValue(page([
      { _id: 'c-self', participants: [masque('u2'), masque('u3')] },
    ]));

    await expect(svc.getConversations('u1')).resolves.toEqual([]);
  });

  it('retrouve la conversation juste créée et crée aussi avec un premier participant vide', async () => {
    h.users.findById.mockImplementation(async (id: string) => {
      if (id === 'u1') return { id, name: 'Moi', roles: ['CUSTOMER'] };
      if (id === 'u2') return { id, name: 'Awa', roles: ['PROVIDER'] };
      return null;
    });
    h.conv.findByParticipants.mockResolvedValueOnce(null);
    h.conv.create.mockResolvedValueOnce({ _id: 'c-listed', participants: ['u1', 'u2'] });
    h.conv.findByParticipant.mockResolvedValueOnce(page([
      { _id: 'c-listed', participants: ['u1', 'u2'], lastMessageAt: fixed, unreadCount: { u1: 1 } },
    ]));

    const listed = await svc.createConversation({ participants: ['u1', 'u2'], type: 'user' });
    expect(listed.participant).toMatchObject({ id: 'u2', name: 'Awa' });

    h.conv.findByParticipants.mockResolvedValueOnce(null);
    h.conv.create.mockResolvedValueOnce({ _id: 'c-blank', participants: ['', 'u2'] });
    h.conv.findByParticipant.mockResolvedValueOnce(page([]));
    const blank = await svc.createConversation({ participants: ['', 'u2'], type: 'user' });
    expect(blank.id).toBe('c-blank');
    expect(h.conv.findByParticipant).toHaveBeenCalledWith('', expect.any(Object));
  });

  it('refuse l’envoi quand la conversation n’a aucun participant', async () => {
    h.conv.findById.mockResolvedValueOnce({ _id: 'c-vide' });
    await expect(
      svc.sendMessage({ conversationId: 'c-vide', text: 'x' }, 'u1'),
    ).rejects.toThrow('Accès non autorisé');
  });

  it('renvoie un message de support sans date ni pièce jointe structurée', async () => {
    const ticket = vi.spyOn(svc, 'getSupportTicket');
    ticket.mockResolvedValueOnce({
      ticket: { id: 't2', status: 'open', priority: 'low' },
      messages: [],
    });
    h.msg.create.mockResolvedValueOnce({ _id: 'm6', senderId: 'u1', text: 'seul' });

    const sent = await svc.sendSupportMessage('u1', 'seul');
    expect(sent.attachments).toEqual([]);
    expect(sent.timestamp).toBeInstanceOf(Date);
    expect(h.ticket.update).not.toHaveBeenCalled();
    ticket.mockRestore();
  });
});
