/**
 * Branches restantes du modèle Conversation (méthodes et validateur).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';

import Conversation from '@/models/Conversation';

type ConversationMethods = {
  getOtherParticipant(userId: string): string | null;
  incrementUnreadCount(userId: string): void;
  resetUnreadCount(userId: string): void;
  unreadCount?: Record<string, number> | null;
  participants: unknown;
};

function asMethods(doc: unknown) {
  return doc as ConversationMethods;
}

describe('Conversation — branches', () => {
  const left = new mongoose.Types.ObjectId();
  const right = new mongoose.Types.ObjectId();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('valide qu’il faut au moins deux participants', () => {
    const path = (Conversation.schema as unknown as {
      path: (name: string) => { validators: Array<{ validator: (value: unknown) => boolean }> };
    }).path('participants');
    const outcomes = path.validators.map((rule) => rule.validator([left]));
    expect(outcomes).toContain(false);
    expect(path.validators.some((rule) => rule.validator([left, right]))).toBe(true);
  });

  it('retrouve l’autre participant, y compris sans toString', () => {
    const doc = asMethods(new Conversation({ participants: [left, right], type: 'support' }));
    expect(doc.getOtherParticipant(left.toString())).toBe(right.toString());

    const other = Conversation.schema.methods['getOtherParticipant'] as (
      this: { participants: unknown[] },
      userId: string,
    ) => string | null;
    const bare = Object.create(null) as { id: string };
    bare.id = 'bare';
    const host = { participants: [bare, 'autre', ''] };
    expect(other.call(host, 'autre')).toBe(bare);
    expect(other.call(host, 'bare-id')).toBe(bare);
    expect(other.call({ participants: ['moi', 'moi'] }, 'moi')).toBeNull();
    expect(other.call({ participants: ['', 'moi'] }, 'moi')).toBeNull();
    expect(other.call({ participants: ['moi', 'eux'] }, { toString: () => 'moi' } as unknown as string)).toBe('eux');
  });

  it('incrémente et remet à zéro le compteur, même s’il est absent', () => {
    const doc = asMethods(new Conversation({ participants: [left, right] }));
    doc.unreadCount = null;
    doc.incrementUnreadCount(left.toString());
    expect(doc.unreadCount?.[left.toString()]).toBe(1);
    doc.incrementUnreadCount(left.toString());
    expect(doc.unreadCount?.[left.toString()]).toBe(2);

    doc.unreadCount = null;
    doc.resetUnreadCount(left.toString());
    expect(doc.unreadCount).toBeNull();

    doc.unreadCount = { [right.toString()]: 4 };
    doc.resetUnreadCount(right.toString());
    expect(doc.unreadCount[right.toString()]).toBe(0);
  });

  it('réutilise le modèle déjà compilé', async () => {
    if (mongoose.models['Conversation']) mongoose.deleteModel('Conversation');
    vi.resetModules();
    const created = await import('@/models/Conversation');
    expect(created.default.modelName).toBe('Conversation');

    vi.resetModules();
    const reused = await import('@/models/Conversation');
    expect(reused.default).toBe(mongoose.models['Conversation']);
  });
});
