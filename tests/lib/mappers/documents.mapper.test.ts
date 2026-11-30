import { describe, expect, it } from 'vitest';
import { InvoiceStatus } from '@/lib/types/invoices.types';
import { ProviderType } from '@/lib/types/user.types';
import { PaymentStatus, TransactionStatus, TransactionType } from '@/lib/types/transaction.types';
import { beneficiaryMapper, mapBeneficiaryToResponse } from '@/lib/mappers/beneficiary.mapper';
import { complaintMapper, mapComplaintToResponse } from '@/lib/mappers/complaint.mapper';
import { invoiceMapper, mapInvoiceToResponse } from '@/lib/mappers/invoice.mapper';
import { conversationMapper, mapConversationToResponse, mapMessageToResponse, messageMapper } from '@/lib/mappers/message.mapper';
import { mapNotificationToResponse, notificationMapper } from '@/lib/mappers/notification.mapper';
import { mapPaymentIntentToResponse, mapPaymentToResponse, paymentMapper } from '@/lib/mappers/payment.mapper';
import { mapProviderToResponse, providerMapper } from '@/lib/mappers/provider.mapper';
import { mapSpecialityToResponse, specialityMapper } from '@/lib/mappers/speciality.mapper';
import { mapStatisticsToResponse, statisticsMapper } from '@/lib/mappers/statistics.mapper';
import { mapTransactionToResponse, transactionMapper } from '@/lib/mappers/transaction.mapper';

const when = new Date('2026-03-01T12:00:00.000Z');
const badDate = {} as unknown as Date;

describe('mappers documents', () => {
  it('projette un prestataire complet, un minimal, et une date illisible', () => {
    const full = mapProviderToResponse({
      _id: { toString: () => 'p1' },
      firstName: 'Awa',
      lastName: 'Diallo',
      phone: '+221',
      company: 'Cabinet',
      address: 'Dakar',
      specialty: 'Dentaire',
      providerInfo: { kind: 'institution' },
      avatar: { image: '/a.png', name: 'Awa' },
      type: ['institution', 'individual'],
      profileImage: '/p.png',
      images: ['/1.png'],
      services: [{ id: 's1', name: 'Soin', description: 'Détail', price: 40 }, { name: 'Sans prix' }],
      availability: { monday: [] },
      rating: 4,
      reviewCount: 2,
      specialties: ['radio'],
      city: 'Dakar',
      metadata: { source: 'web' },
      createdAt: when,
      updatedAt: '2026-03-02T00:00:00.000Z',
    });
    expect(full.id).toBe('p1');
    expect(full.name).toBe('Awa Diallo');
    expect(full.type).toEqual([ProviderType.INSTITUTION, ProviderType.INDIVIDUAL]);
    expect(full.avatar?.image).toBe('/a.png');
    expect(full.services?.[0]?.price).toBe(40);
    expect(full.services?.[1]?.description).toBeUndefined();
    expect(full.createdAt).toBe('2026-03-01T12:00:00.000Z');

    const minimal = providerMapper.map({ avatar: '/photo.png', email: 'a@b.c' });
    expect(minimal.type).toBe(ProviderType.INDIVIDUAL);
    expect(minimal.name).toBe('a@b.c');
    expect(minimal.avatar).toEqual({ image: '/photo.png', name: 'a@b.c' });
    expect(minimal.recommended).toBe(false);

    const broken = mapProviderToResponse({ createdAt: badDate, updatedAt: badDate, type: 'clinic' });
    expect(broken.createdAt).toMatch(/^\d{4}-/);
    expect(broken.type).toBe('CLINIC');

    expect(providerMapper.mapMany([{ id: 'a' }, { id: 'b' }])).toHaveLength(2);
  });

  it('projette une facture payée et une facture vide', () => {
    const paid = mapInvoiceToResponse({
      id: 'i1',
      invoiceNumber: 'F-1',
      userId: 'u1',
      providerId: 'p1',
      transactionId: 't1',
      bookingId: 'b1',
      amount: 100,
      tax: 20,
      status: 'paid',
      issueDate: when,
      dueDate: '2026-04-01',
      paidAt: when,
      items: [{ description: 'Soin', quantity: 2, unitPrice: 50 }],
      notes: 'Merci',
      metadata: { k: 1 },
      billingAddress: { city: 'Dakar' },
      createdAt: '2026-03-01',
      updatedAt: when,
    });
    expect(paid.status).toBe(InvoiceStatus.PAID);
    expect(paid.totalAmount).toBe(120);
    expect(paid.tax).toBe(20);
    expect(paid.items[0]?.total).toBe(100);
    expect(paid.customerId).toBe('u1');
    expect(paid.paidDate).toBe('2026-03-01T12:00:00.000Z');

    const empty = invoiceMapper.map({ status: 'nope', items: [{ unitPrice: 3 }] });
    expect(empty.status).toBe(InvoiceStatus.PENDING);
    expect(empty.totalAmount).toBe(0);
    expect(empty.items[0]?.total).toBe(3);
    expect(empty.currency).toBe('EUR');
    expect(invoiceMapper.mapMany([{ status: 'canceled' }, { status: 'overdue' }]).map((row) => row.status)).toEqual([
      InvoiceStatus.CANCELLED,
      InvoiceStatus.OVERDUE,
    ]);
  });

  it('projette une notification et ses canaux', () => {
    const full = mapNotificationToResponse({
      _id: { toString: () => 'n1' },
      recipient: 'a@b.c',
      type: 'BOOKING',
      subject: 'Sujet',
      content: 'Texte',
      template: 'booking',
      channels: [
        { type: 'sms', enabled: false, priority: 'high' },
        { type: 'in_app' },
        { type: 'inconnu' },
      ],
      status: 'delivered',
      priority: 'urgent',
      locale: 'fr',
      sentAt: when,
      deliveredAt: '2026-03-01',
      failedAt: when,
      failureReason: 'rejet',
      scheduledAt: when,
      expiresAt: when,
      metadata: { k: 1 },
      data: { id: '1' },
      createdAt: when,
      updatedAt: when,
    });
    expect(full.channels.map((channel) => channel.type)).toEqual(['SMS', 'IN_APP', 'INCONNU']);
    expect(full.channels[0]?.priority).toBe('HIGH');
    expect(full.status).toBe('DELIVERED');
    expect(full.priority).toBe('URGENT');
    expect(full.failureReason).toBe('rejet');

    const empty = notificationMapper.map({});
    expect(empty.channels).toEqual([{ type: 'EMAIL', enabled: true, priority: 'MEDIUM' }]);
    expect(empty.status).toBe('PENDING');
    expect(notificationMapper.mapMany([{ status: 'SENT' }])).toHaveLength(1);
  });

  it('projette un message et une conversation', () => {
    const message = mapMessageToResponse({
      id: 'm1',
      conversationId: 'c1',
      senderId: 'u1',
      text: 'Bonjour',
      attachments: ['/a.pdf'],
      read: true,
      readAt: when,
      metadata: { k: 1 },
      createdAt: when,
      updatedAt: '2026-03-02',
    });
    expect(message.attachments).toHaveLength(1);
    expect(message.readAt).toBe('2026-03-01T12:00:00.000Z');

    const bare = messageMapper.map({ createdAt: badDate, updatedAt: badDate });
    expect(bare.read).toBe(false);
    expect(bare.attachments).toBeUndefined();
    expect(bare.createdAt).toMatch(/^\d{4}-/);
    expect(messageMapper.mapMany([{}])).toHaveLength(1);

    const conversation = mapConversationToResponse({
      _id: { toString: () => 'c1' },
      participants: ['u1'],
      lastMessage: 'Salut',
      lastMessageAt: when,
      unreadCount: { u1: 2 },
      metadata: { k: 1 },
      createdAt: when,
      updatedAt: when,
    });
    expect(conversation.lastMessage).toBe('Salut');
    expect(conversation.unreadCount).toEqual({ u1: 2 });
    expect(conversationMapper.map({}).type).toBe('user');
    expect(conversationMapper.mapMany([{}, {}])).toHaveLength(2);
  });

  it('projette un paiement et une intention Stripe', () => {
    const card = mapPaymentToResponse({
      id: 'pay1',
      userId: 'u1',
      transactionId: 't1',
      amount: 114,
      method: 'mobile_money',
      status: 'succeeded',
      paymentIntentId: 'pi_1',
      clientSecret: 'sec',
      metadata: { k: 1 },
      createdAt: when,
      updatedAt: when,
    });
    expect(card.method).toBe('MOBILE_MONEY');
    expect(card.status).toBe(PaymentStatus.SUCCEEDED);
    expect(card.clientSecret).toBe('sec');

    expect(paymentMapper.map({ method: 'inconnu', status: 'refunded' }).method).toBe('CARD');
    expect(paymentMapper.map({}).status).toBe(PaymentStatus.PENDING);
    expect(paymentMapper.mapMany([{ method: 'paypal' }, { method: 'bank_transfer' }]).map((row) => row.method)).toEqual([
      'PAYPAL',
      'BANK_TRANSFER',
    ]);

    const intent = mapPaymentIntentToResponse({
      id: 'pi_2',
      status: 'processing',
      amount: 50,
      currency: 'eur',
      clientSecret: 'sec2',
      metadata: { userId: 'u2', transactionId: 't2' },
    });
    expect(intent.status).toBe(PaymentStatus.PROCESSING);
    expect(intent.userId).toBe('u2');
    const intentFields = { clientSecret: 'sec', metadata: {} as Record<string, string> };
    expect(mapPaymentIntentToResponse({ id: 'pi_3', status: 'canceled', amount: 1, currency: 'eur', ...intentFields }).status).toBe(
      PaymentStatus.CANCELLED,
    );
    expect(mapPaymentIntentToResponse({ id: 'pi_4', status: 'requires_payment_method', amount: 1, currency: 'eur', ...intentFields }).status).toBe(
      PaymentStatus.PENDING,
    );
    expect(mapPaymentIntentToResponse({ id: 'pi_5', status: 'succeeded', amount: 1, currency: 'eur', ...intentFields }).status).toBe(
      PaymentStatus.SUCCEEDED,
    );
  });

  it('projette une transaction complète et une transaction vide', () => {
    const full = mapTransactionToResponse({
      id: 't1',
      payerId: 'u1',
      beneficiaryId: 'b1',
      amount: 100,
      fees: 14,
      exchangeRate: 655,
      serviceId: 's1',
      description: 'Soin',
      status: 'completed',
      type: 'refund',
      paymentMethod: 'card',
      paymentProvider: 'stripe',
      metadata: { k: 1 },
      paymentIntentId: 'pi',
      refundId: 're',
      completedAt: when,
      failedAt: when,
      failureReason: 'aucun',
      createdAt: when,
      updatedAt: when,
    });
    expect(full.totalAmount).toBe(114);
    expect(full.status).toBe(TransactionStatus.COMPLETED);
    expect(full.type).toBe(TransactionType.REFUND);
    expect(full.completedAt).toBe('2026-03-01T12:00:00.000Z');

    const empty = transactionMapper.map({ status: 'nope', type: 'autre' });
    expect(empty.status).toBe(TransactionStatus.PENDING);
    expect(empty.type).toBe(TransactionType.PAYMENT);
    expect(empty.serviceType).toBe('HEALTH');
    expect(transactionMapper.mapMany([{ status: 'canceled' }, { type: 'fee' }])).toHaveLength(2);
  });

  it('projette une réclamation', () => {
    const full = mapComplaintToResponse({
      id: 'c1',
      title: 'Retard',
      type: 'delay',
      priority: 'high',
      status: 'in_progress',
      description: 'Trop long',
      provider: 'p1',
      appointmentId: 'a1',
      userId: 'u1',
      comments: [{ userId: 'u1', text: 'Vu', createdAt: when }],
      metadata: { k: 1 },
      createdAt: when,
      updatedAt: when,
    });
    expect(full.type).toBe('DELAY');
    expect(full.priority).toBe('HIGH');
    expect(full.status).toBe('IN_PROGRESS');
    expect(full.comments?.[0]?.text).toBe('Vu');

    const empty = complaintMapper.map({ type: 'autre', priority: 'basse', status: 'mystere' });
    expect(empty.type).toBe('AUTRE');
    expect(empty.priority).toBe('BASSE');
    expect(empty.status).toBe('MYSTERE');
    expect(empty.comments).toBeUndefined();
    expect(complaintMapper.mapMany([{}])).toHaveLength(1);
  });

  it('projette un bénéficiaire avec lieu hérité ou lieu structuré', () => {
    const legacy = mapBeneficiaryToResponse({
      _id: { toString: () => 'b1' },
      firstName: 'Moussa',
      lastName: 'Diop',
      email: 'm@d.c',
      phone: '+221',
      relationship: 'child',
      address: 'Rue 1',
      country: 'SN',
      hasAccount: false,
      status: 'ACTIVE',
      metadata: { k: 1 },
      createdAt: when,
      updatedAt: when,
    });
    expect(legacy.name).toBe('Moussa Diop');
    expect(legacy.relationship).toBe('CHILD');
    expect(legacy.location).toEqual({ address: 'Rue 1', city: '', country: 'SN' });

    const placed = beneficiaryMapper.map({
      name: 'Awa',
      relationship: 'inconnu',
      location: { address: 'A', city: 'Dakar', country: 'SN', postalCode: '10000' },
    });
    expect(placed.relationship).toBe('INCONNU');
    expect(placed.location.postalCode).toBe('10000');
    expect(beneficiaryMapper.map({}).relationship).toBe('OTHER');
    expect(beneficiaryMapper.mapMany([{ relationship: 'spouse' }])).toHaveLength(1);
  });

  it('projette une spécialité', () => {
    const full = mapSpecialityToResponse({
      _id: { toString: () => 's1' },
      name: 'Dentaire',
      description: 'Soins',
      group: 'Santé',
      isActive: false,
      metadata: { k: 1 },
      createdAt: when,
      updatedAt: '2026-03-02',
    });
    expect(full.id).toBe('s1');
    expect(full.isActive).toBe(false);
    const empty = specialityMapper.map({});
    expect(empty.name).toBe('');
    expect(empty.isActive).toBe(true);
    expect(specialityMapper.mapMany([{ name: 'A' }])).toHaveLength(1);
  });

  it('projette des statistiques fournies ou des statistiques vides', () => {
    const empty = mapStatisticsToResponse({});
    expect(empty.budget.monthly.spent).toBe(0);
    expect(empty.services.mostUsed).toEqual([]);
    expect(empty.savings.currency).toBe('EUR');
    expect(empty.providers.favorites).toEqual([]);
    expect(empty.period.start).toMatch(/^\d{4}-/);

    const full = statisticsMapper.map({
      period: { start: '2026-01-01', end: when },
      budget: empty.budget,
      services: empty.services,
      savings: empty.savings,
      providers: { favorites: [], mostUsed: [], bySpecialty: [] } as never,
    });
    expect(full.period.start).toBe('2026-01-01');
    expect(full.period.end).toBe('2026-03-01T12:00:00.000Z');
    expect(statisticsMapper.map({ providers: [] }).providers.favorites).toEqual([]);
    expect(statisticsMapper.mapMany([{}])).toHaveLength(1);
  });
});
