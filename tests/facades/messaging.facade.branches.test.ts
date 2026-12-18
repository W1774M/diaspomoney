/**
 * Branches restantes de MessagingFacade, y compris le prédicat de retry.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  capture: vi.fn((_error?: unknown, _extra?: unknown) => undefined),
  dispatch: vi.fn(async (_payload?: unknown) => true),
  auditCreate: vi.fn(async (_entry?: unknown) => undefined),
}));

vi.mock('@/services/messaging/messaging.service');
vi.mock('@/lib/mappers');
vi.mock('@/lib/logger');
vi.mock('@sentry/nextjs', () => ({ captureException: (error: unknown, extra?: unknown) => h.capture(error, extra) }));
vi.mock('@/facades/_shared/dispatchNotification', () => ({
  dispatchFacadeNotification: (payload: unknown) => h.dispatch(payload),
}));
vi.mock('@/repositories', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/repositories')>();
  return {
    ...actual,
    getAuditLogRepository: () => ({ create: (entry: unknown) => h.auditCreate(entry) }),
  };
});

import { messagingFacade } from '@/facades/messaging.facade';
import { messagingService } from '@/services/messaging/messaging.service';
import { messageMapper } from '@/lib/mappers';

const conversation = { id: 'conv-1' };
const message = { id: 'msg-1', text: 'Hello' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  h.dispatch.mockResolvedValue(true);
  vi.mocked(messagingService.getConversations).mockResolvedValue([conversation] as never);
  vi.mocked(messagingService.createConversation).mockResolvedValue(conversation as never);
  vi.mocked(messagingService.sendMessage).mockResolvedValue(message as never);
  vi.mocked(messageMapper.map).mockReturnValue({ id: 'msg-1' } as never);
});

describe('MessagingFacade — branches', () => {
  it('utilise l’utilisateur des métadonnées et un type par défaut', async () => {
    const result = await messagingFacade.sendMessage({
      participants: ['user-1', 'user-2'],
      text: 'Bonjour',
      metadata: { userId: 'user-1' },
    });
    expect(result.success).toBe(true);
    expect(messagingService.createConversation).toHaveBeenCalledWith({
      participants: ['user-1', 'user-2'],
      type: 'user',
    });
    expect(messagingService.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ attachments: [], conversationId: 'conv-1' }),
      'user-1',
    );
  });

  it('échoue si la conversation est introuvable, trop courte, ou non créée', async () => {
    vi.mocked(messagingService.getConversations).mockResolvedValueOnce([] as never);
    const missing = await messagingFacade.sendMessage({
      conversationId: 'absente',
      text: 'x',
      userId: 'user-1',
    });
    expect(missing.success).toBe(false);
    expect(missing.error).toContain('not found');

    const short = await messagingFacade.sendMessage({
      participants: ['seul'],
      text: 'x',
      userId: 'seul',
    });
    expect(short.error).toContain('conversationId or participants');

    vi.mocked(messagingService.createConversation).mockResolvedValueOnce(null as never);
    const empty = await messagingFacade.sendMessage({
      participants: ['a', 'b'],
      text: 'x',
      userId: 'a',
      type: 'support',
    });
    expect(empty.error).toContain('Failed to get or create');
  });

  it('n’envoie pas de notification si on le demande, ou si personne d’autre n’est destinataire', async () => {
    const silent = await messagingFacade.sendMessage({
      conversationId: 'conv-1',
      text: 'x',
      userId: 'user-1',
      sendNotification: false,
      participants: ['user-1', 'user-2'],
    });
    expect(silent.notificationSent).toBe(false);
    expect(h.dispatch).not.toHaveBeenCalled();

    h.dispatch.mockResolvedValueOnce(false);
    const partial = await messagingFacade.sendMessage({
      participants: ['user-1', 'user-2'],
      text: 'x'.repeat(120),
      userId: 'user-1',
    });
    expect(partial.notificationSent).toBe(false);

    const alone = await messagingFacade.sendMessage({
      participants: ['user-1', 'user-1'],
      text: 'x',
      userId: 'user-1',
    });
    expect(alone.notificationSent).toBe(false);
  });

  it('remplace un message d’erreur vide et une conversation sans id', async () => {
    vi.mocked(messagingService.getConversations).mockRejectedValueOnce('panne');
    const blank = await messagingFacade.sendMessage({
      conversationId: 'conv-1',
      text: 'x',
      userId: 'user-1',
    });
    expect(blank.error).toBe("Erreur lors de l'envoi du message");

    vi.mocked(messagingService.createConversation).mockResolvedValueOnce({ id: '' } as never);
    const noId = await messagingFacade.sendMessage({
      participants: ['user-1', 'user-2'],
      text: 'x',
      userId: 'user-1',
      attachments: ['file-1'],
      sendNotification: false,
    });
    expect(noId.success).toBe(true);
    expect(messagingService.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: '', attachments: ['file-1'] }),
      'user-1',
    );
  });

  it('évalue le retry : réseau, message exclu, ou erreur définitive', async () => {
    vi.useFakeTimers();
    const network = Object.assign(new Error('network down'), { code: 'ETIMEDOUT' });
    h.capture.mockImplementation(() => {
      throw network;
    });
    vi.mocked(messagingService.getConversations).mockRejectedValue(new Error('lecture'));
    const pending = messagingFacade.sendMessage({ conversationId: 'conv-1', text: 'x', userId: 'u' });
    const rejected = expect(pending).rejects.toThrow(/network down/);
    await vi.runAllTimersAsync();
    await rejected;

    h.capture.mockImplementation(() => {
      throw Object.assign(new Error('élément non trouvé'), { code: 'ECONNREFUSED' });
    });
    await expect(
      messagingFacade.sendMessage({ conversationId: 'conv-1', text: 'x', userId: 'u' }),
    ).rejects.toThrow(/non trouvé/);

    h.capture.mockImplementation(() => {
      throw Object.assign(new Error('donnée invalide'), { code: 'ECONNREFUSED' });
    });
    await expect(
      messagingFacade.sendMessage({ conversationId: 'conv-1', text: 'x', userId: 'u' }),
    ).rejects.toThrow(/invalide/);

    h.capture.mockImplementation(() => {
      throw { code: 'ECONNREFUSED' };
    });
    const refused = messagingFacade.sendMessage({ conversationId: 'conv-1', text: 'x', userId: 'u' });
    const refusedExpectation = expect(refused).rejects.toEqual({ code: 'ECONNREFUSED' });
    await vi.runAllTimersAsync();
    await refusedExpectation;

    h.capture.mockImplementation(() => {
      throw new Error('métier');
    });
    await expect(
      messagingFacade.sendMessage({ conversationId: 'conv-1', text: 'x', userId: 'u' }),
    ).rejects.toThrow(/métier/);
  });
});
