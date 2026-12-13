// @vitest-environment node
/**
 * Builders de requêtes : chaque filtre et chaque tri écrit le bon champ MongoDB.
 */
import { describe, expect, it } from 'vitest';

import {
  BeneficiaryQueryBuilder,
  BookingQueryBuilder,
  ComplaintQueryBuilder,
  InvoiceQueryBuilder,
  MessageQueryBuilder,
  NotificationQueryBuilder,
  ProviderQueryBuilder,
  QueryBuilder,
  QuoteQueryBuilder,
  SpecialityQueryBuilder,
  StatisticsQueryBuilder,
  TransactionQueryBuilder,
  UserQueryBuilder,
} from '@/builders';
import { ProviderType } from '@/lib/types/user.types';

const start = new Date('2026-01-01T00:00:00Z');
const end = new Date('2026-12-31T00:00:00Z');

/** Valeur posée par le dernier appel, la plupart des filtres écrasant le champ. */
function last<T extends QueryBuilder>(builder: T, apply: (b: T) => unknown, field: string) {
  apply(builder);
  return builder.getFilters()[field];
}

describe('QueryBuilder', () => {
  it('compose opérateurs, tris, pagination, clone et reset', () => {
    const builder = new QueryBuilder()
      .whereNotIn('role', ['ADMIN'])
      .whereNotEqual('status', 'BANNED')
      .whereExists('email')
      .whereAnd([{ a: 1 }, { b: 2 }])
      .whereRegex('name', 'awa')
      .orderByMultiple({ createdAt: 'desc', name: 'asc' })
      .orderBy('rank', -1)
      .offset(5);

    expect(builder.getFilters()).toEqual({
      role: { $nin: ['ADMIN'] },
      status: { $ne: 'BANNED' },
      email: { $exists: true },
      $and: [{ a: 1 }, { b: 2 }],
      name: { $regex: 'awa', $options: 'i' },
    });
    expect(builder.getSort()).toEqual({ createdAt: -1, name: 1, rank: -1 });
    expect(builder.getPagination()).toEqual({ offset: 5 });

    builder.page(3);
    expect(builder.getPagination()).toEqual({ page: 3, limit: 50, offset: 100 });

    const copy = builder.clone();
    builder.reset();
    expect(builder.build()).toEqual({ filters: {}, sort: {}, pagination: {} });
    expect(copy.getFilters()['status']).toEqual({ $ne: 'BANNED' });
    expect(copy.getPagination()).toEqual({ page: 3, limit: 50, offset: 100 });
  });
});

describe('StatisticsQueryBuilder', () => {
  it('filtre période, statuts, montants et catégories', () => {
    const b = new StatisticsQueryBuilder()
      .byUser('u1')
      .betweenDates(start, end)
      .byCurrency('EUR')
      .withAmountRange(10, 90)
      .byServiceType('HEALTH')
      .byCategory('SOINS')
      .groupByMonth()
      .groupByYear()
      .groupByCategory()
      .sortByDateDesc()
      .sortByAmountDesc();

    expect(b.getFilters()).toMatchObject({
      userId: 'u1',
      createdAt: { $gte: start, $lte: end },
      currency: 'EUR',
      amount: { $gte: 10, $lte: 90 },
      serviceType: 'HEALTH',
      category: 'SOINS',
    });
    expect(b.getSort()).toEqual({ createdAt: -1, amount: -1 });

    const dates = new StatisticsQueryBuilder().fromDate(start).toDate(end).withMinAmount(1).withMaxAmount(2);
    expect(dates.getFilters()).toEqual({
      createdAt: { $gte: start, $lte: end },
      amount: { $gte: 1, $lte: 2 },
    });

    const s = new StatisticsQueryBuilder();
    expect(last(s, (x) => x.completedTransactions(), 'status')).toBe('COMPLETED');
    expect(last(s, (x) => x.pendingTransactions(), 'status')).toBe('PENDING');
    expect(last(s, (x) => x.failedTransactions(), 'status')).toBe('FAILED');
    expect(last(s, (x) => x.confirmedBookings(), 'status')).toBe('CONFIRMED');
    expect(last(s, (x) => x.completedBookings(), 'status')).toBe('FINISHED');
  });
});

describe('ComplaintQueryBuilder', () => {
  it('filtre acteurs, statuts, priorités et dates', () => {
    const b = new ComplaintQueryBuilder()
      .byUser('u1')
      .byProvider('p1')
      .byAppointment('a1')
      .byType('BILLING')
      .createdBetween(start, end)
      .orderByCreatedAt()
      .orderByStatus();

    expect(b.getFilters()).toMatchObject({
      userId: 'u1',
      provider: 'p1',
      appointmentId: 'a1',
      type: 'BILLING',
      createdAt: { $gte: start, $lte: end },
    });
    expect(b.getSort()).toEqual({ createdAt: -1, status: 1 });

    expect(new ComplaintQueryBuilder().createdAfter(start).createdBefore(end).getFilters()).toEqual({
      createdAt: { $gt: start, $lt: end },
    });

    const s = new ComplaintQueryBuilder();
    expect(last(s, (x) => x.byStatus('OPEN' as never), 'status')).toBe('OPEN');
    expect(last(s, (x) => x.open(), 'status')).toBe('OPEN');
    expect(last(s, (x) => x.inProgress(), 'status')).toBe('IN_PROGRESS');
    expect(last(s, (x) => x.resolved(), 'status')).toBe('RESOLVED');
    expect(last(s, (x) => x.closed(), 'status')).toBe('CLOSED');
    expect(last(s, (x) => x.byPriority('low'), 'priority')).toBe('low');
    expect(last(s, (x) => x.highPriority(), 'priority')).toBe('high');
    expect(last(s, (x) => x.mediumPriority(), 'priority')).toBe('medium');
    expect(last(s, (x) => x.lowPriority(), 'priority')).toBe('low');
  });
});

describe('InvoiceQueryBuilder', () => {
  it('filtre statuts, montants, échéances et dates de création', () => {
    const b = new InvoiceQueryBuilder()
      .byUser('u1')
      .byTransaction('t1')
      .byBooking('b1')
      .byCurrency('eur')
      .amountBetween(10, 500)
      .dueBetween(start, end)
      .createdBetween(start, end)
      .orderByAmount()
      .orderByDueDate()
      .orderByCreatedAt('asc');

    expect(b.getFilters()).toMatchObject({
      userId: 'u1',
      transactionId: 't1',
      bookingId: 'b1',
      currency: 'EUR',
      totalAmount: { $gte: 10, $lte: 500 },
      dueDate: { $gte: start, $lte: end },
      createdAt: { $gte: start, $lte: end },
    });
    expect(b.getSort()).toEqual({ totalAmount: -1, dueDate: 1, createdAt: 1 });

    expect(
      new InvoiceQueryBuilder().dueAfter(start).dueBefore(end).createdAfter(start).createdBefore(end).getFilters(),
    ).toEqual({
      dueDate: { $gte: start, $lte: end },
      createdAt: { $gte: start, $lte: end },
    });

    const overdue = new InvoiceQueryBuilder().overdue().getFilters();
    expect(overdue['status']).toEqual({ $in: ['PENDING'] });
    expect(overdue['dueDate'].$lt).toBeInstanceOf(Date);

    const s = new InvoiceQueryBuilder();
    expect(last(s, (x) => x.byStatus('CANCELLED'), 'status')).toBe('CANCELLED');
    expect(last(s, (x) => x.draft(), 'status')).toBe('DRAFT');
    expect(last(s, (x) => x.pending(), 'status')).toBe('PENDING');
    expect(last(s, (x) => x.paid(), 'status')).toBe('PAID');
  });
});

describe('ProviderQueryBuilder', () => {
  it('filtre prestataires, spécialités, notes et lieux', () => {
    const b = new ProviderQueryBuilder()
      .providers()
      .byType(ProviderType.INSTITUTION)
      .byCategory('HEALTH')
      .byServiceType('HEALTH')
      .withMinRating(4)
      .withMinReviews(10)
      .recommended()
      .byCity('Dakar')
      .byCountry('Sénégal')
      .available()
      .byInstitution('Clinique')
      .sortByRating()
      .sortByReviewCount();

    expect(b.getFilters()).toMatchObject({
      roles: { $in: ['PROVIDER'] },
      type: 'INSTITUTION',
      category: 'HEALTH',
      serviceType: 'HEALTH',
      rating: { $gte: 4 },
      reviewCount: { $gte: 10 },
      recommended: true,
      city: { $regex: 'Dakar', $options: 'i' },
      country: { $regex: 'Sénégal', $options: 'i' },
      'availability.isAvailable': true,
      'institution.legalName': { $regex: 'Clinique', $options: 'i' },
    });
    expect(b.getSort()).toEqual({ rating: -1, reviewCount: -1 });

    const s = new ProviderQueryBuilder();
    expect(last(s, (x) => x.bySpecialty('Cardiologie'), 'specialties')).toEqual({ $in: ['Cardiologie'] });
    expect(last(s, (x) => x.bySpecialties(['A', 'B']), 'specialties')).toEqual({ $in: ['A', 'B'] });
    expect(last(s, (x) => x.verified(), 'isVerified')).toBe(true);
    expect(last(s, (x) => x.unverified(), 'isVerified')).toBe(false);
    expect(last(s, (x) => x.byStatus('SUSPENDED'), 'status')).toBe('SUSPENDED');
    expect(last(s, (x) => x.active(), 'status')).toBe('ACTIVE');
  });
});

describe('BookingQueryBuilder', () => {
  it('filtre acteurs, statuts, dates et paiement', () => {
    const b = new BookingQueryBuilder()
      .byRequester('r1')
      .byProviders(['p1', 'p2'])
      .byService('s1')
      .byConsultationMode('video')
      .betweenDates(start, end)
      .orderByAppointmentDate()
      .orderByCreatedAt()
      .orderByReservationNumber('desc')
      .orderByAmount()
      .orderByCompletionRate('asc');

    expect(b.getFilters()).toMatchObject({
      requesterId: 'r1',
      providerId: { $in: ['p1', 'p2'] },
      serviceId: 's1',
      consultationMode: 'video',
      appointmentDate: { $gte: start, $lte: end },
    });
    expect(b.getSort()).toEqual({
      appointmentDate: 1,
      createdAt: -1,
      reservationNumber: -1,
      'metadata.totalAmount': -1,
      'metadata.currentStep': 1,
    });

    const s = new BookingQueryBuilder();
    expect(last(s, (x) => x.confirmed(), 'status')).toBe('CONFIRMED');
    expect(last(s, (x) => x.finished(), 'status')).toBe('FINISHED');
    expect(last(s, (x) => x.cancelled(), 'status')).toBe('CANCELLED');
    expect(last(s, (x) => x.byPaymentStatus('COMPLETED'), 'metadata.paymentStatus')).toBe('confirmed');
    expect(last(s, (x) => x.byPaymentStatus('REFUNDED'), 'metadata.paymentStatus')).toBe('refunded');
    expect(last(s, (x) => x.byPaymentStatus('Disputed'), 'metadata.paymentStatus')).toBe('disputed');

    const upcoming = new BookingQueryBuilder().upcoming().getFilters();
    expect(upcoming['status']).toEqual({ $in: ['PENDING', 'CONFIRMED'] });
    expect(upcoming['appointmentDate'].$gte).toBeInstanceOf(Date);
    expect(new BookingQueryBuilder().past().getFilters()['appointmentDate'].$lt).toBeInstanceOf(Date);

    const day = new BookingQueryBuilder().onDate(new Date(2026, 5, 15, 14, 30)).getFilters()['appointmentDate'];
    expect([day.$gte.getHours(), day.$gte.getMinutes()]).toEqual([0, 0]);
    expect([day.$lte.getHours(), day.$lte.getMinutes(), day.$lte.getMilliseconds()]).toEqual([23, 59, 999]);
    expect(day.$gte.getDate()).toBe(15);
  });
});

describe('BeneficiaryQueryBuilder', () => {
  it('filtre payeur, relation, recherche et trie par nom', () => {
    const b = new BeneficiaryQueryBuilder()
      .byPayer('u1')
      .byRelationship('PARENT')
      .byCountry('CI')
      .byEmail('  Awa@Diaspo.FR ')
      .createdBetween(start, end)
      .updatedAfter(start)
      .orderByCreatedAt()
      .orderByName()
      .orderByRelationship()
      .orderByCountry('desc');

    expect(b.getFilters()).toMatchObject({
      payerId: 'u1',
      relationship: 'PARENT',
      country: 'CI',
      email: 'awa@diaspo.fr',
      createdAt: { $gte: start, $lte: end },
      updatedAt: { $gt: start },
    });
    expect(b.getSort()).toEqual({ createdAt: -1, lastName: 1, firstName: 1, relationship: 1, country: -1 });

    const search = new BeneficiaryQueryBuilder().search('awa').getFilters()['$or'];
    expect(search).toHaveLength(3);
    expect(search[0].firstName.$regex.test('AWA')).toBe(true);

    expect(new BeneficiaryQueryBuilder().createdAfter(start).createdBefore(end).getFilters()).toEqual({
      createdAt: { $gt: start, $lt: end },
    });

    const s = new BeneficiaryQueryBuilder();
    expect(last(s, (x) => x.active(), 'isActive')).toBe(true);
    expect(last(s, (x) => x.inactive(), 'isActive')).toBe(false);
  });
});

describe('QuoteQueryBuilder', () => {
  it('filtre type, statut, budget et dates', () => {
    const b = new QuoteQueryBuilder()
      .byType('BTP')
      .byProvider('p1')
      .bySchool('e1')
      .byContactEmail('a@b.fr')
      .byUrgency('HIGH')
      .budgetBetween(100, 900)
      .createdBetween(start, end)
      .orderByCreatedAt()
      .orderByBudget('asc');

    expect(b.getFilters()).toMatchObject({
      type: 'BTP',
      providerId: 'p1',
      schoolId: 'e1',
      'contact.email': 'a@b.fr',
      urgency: 'HIGH',
      budget: { $gte: 100, $lte: 900 },
      createdAt: { $gte: start, $lte: end },
    });
    expect(b.getSort()).toEqual({ createdAt: -1, budget: 1 });
    expect(new QuoteQueryBuilder().createdAfter(start).createdBefore(end).getFilters()).toEqual({
      createdAt: { $gte: start, $lte: end },
    });

    const s = new QuoteQueryBuilder();
    expect(last(s, (x) => x.byStatus('EXPIRED'), 'status')).toBe('EXPIRED');
    expect(last(s, (x) => x.pending(), 'status')).toBe('PENDING');
    expect(last(s, (x) => x.approved(), 'status')).toBe('APPROVED');
    expect(last(s, (x) => x.rejected(), 'status')).toBe('REJECTED');
    expect(last(s, (x) => x.expired(), 'status')).toBe('EXPIRED');
  });
});

describe('NotificationQueryBuilder', () => {
  it('filtre destinataire, statut, canal, lecture et dates', () => {
    const b = new NotificationQueryBuilder()
      .byRecipient('a@b.fr')
      .byType('BOOKING')
      .byChannel('EMAIL')
      .byPriority('HIGH')
      .byUser('u1')
      .sentAfter(start)
      .deliveredAfter(end)
      .scheduled()
      .withExpiration();

    expect(b.getFilters()).toEqual({
      recipient: 'a@b.fr',
      type: 'BOOKING',
      'channels.type': 'EMAIL',
      priority: 'HIGH',
      userId: 'u1',
      sentAt: { $gt: start },
      deliveredAt: { $gt: end },
      scheduledAt: { $exists: true },
      expiresAt: { $exists: true },
    });

    const s = new NotificationQueryBuilder();
    expect(last(s, (x) => x.byStatus('SENT'), 'status')).toBe('SENT');
    expect(last(s, (x) => x.pending(), 'status')).toBe('PENDING');
    expect(last(s, (x) => x.sent(), 'status')).toBe('SENT');
    expect(last(s, (x) => x.delivered(), 'status')).toBe('DELIVERED');
    expect(last(s, (x) => x.failed(), 'status')).toBe('FAILED');
    expect(last(s, (x) => x.expired(), 'status')).toBe('EXPIRED');
    expect(last(s, (x) => x.read(), 'read')).toBe(true);
    expect(last(s, (x) => x.unread(), 'read')).toBe(false);
  });
});

describe('MessageQueryBuilder', () => {
  it('filtre conversation, type, lecture et dates', () => {
    const b = new MessageQueryBuilder()
      .byConversation('c1')
      .withAttachments()
      .unreadByUser('u1')
      .readAfter(start)
      .between(start, end);

    expect(b.getFilters()).toEqual({
      conversationId: 'c1',
      attachments: { $exists: true },
      read: false,
      senderId: { $ne: 'u1' },
      readAt: { $gt: start },
      createdAt: { $gte: start, $lte: end },
    });
    expect(new MessageQueryBuilder().after(start).before(end).getFilters()).toEqual({
      createdAt: { $gt: start, $lt: end },
    });

    const s = new MessageQueryBuilder();
    expect(last(s, (x) => x.bySender('u2'), 'senderId')).toBe('u2');
    expect(last(s, (x) => x.byType('IMAGE'), 'type')).toBe('IMAGE');
    expect(last(s, (x) => x.text(), 'type')).toBe('TEXT');
    expect(last(s, (x) => x.read(), 'read')).toBe(true);
    expect(last(s, (x) => x.unread(), 'read')).toBe(false);
  });
});

describe('SpecialityQueryBuilder', () => {
  it('filtre nom, groupe, description et chaque domaine', () => {
    const b = new SpecialityQueryBuilder().byName('cardio').byGroup('MED').byDescription('cœur');
    expect(b.getFilters()).toEqual({
      name: { $regex: 'cardio', $options: 'i' },
      group: 'MED',
      description: { $regex: 'cœur', $options: 'i' },
    });

    const s = new SpecialityQueryBuilder();
    expect(last(s, (x) => x.byType('LEGAL'), 'type')).toBe('LEGAL');
    expect(last(s, (x) => x.health(), 'type')).toBe('HEALTH');
    expect(last(s, (x) => x.btp(), 'type')).toBe('BTP');
    expect(last(s, (x) => x.education(), 'type')).toBe('EDUCATION');
    expect(last(s, (x) => x.legal(), 'type')).toBe('LEGAL');
    expect(last(s, (x) => x.finance(), 'type')).toBe('FINANCE');
    expect(last(s, (x) => x.technology(), 'type')).toBe('TECHNOLOGY');
    expect(last(s, (x) => x.active(), 'isActive')).toBe(true);
    expect(last(s, (x) => x.inactive(), 'isActive')).toBe(false);
  });
});

describe('TransactionQueryBuilder', () => {
  it('filtre payeur, moyen de paiement, montants et dates', () => {
    const b = new TransactionQueryBuilder()
      .byPayer('u1')
      .byBeneficiary('b1')
      .byPaymentMethod('CARD')
      .byPaymentProvider('STRIPE')
      .byServiceType('BTP')
      .byCurrency('xof')
      .createdAfter(start)
      .createdBefore(end)
      .completedAfter(start)
      .orderByAmount()
      .orderByCreatedAt('asc');

    expect(b.getFilters()).toEqual({
      payerId: 'u1',
      beneficiaryId: 'b1',
      paymentMethod: 'CARD',
      paymentProvider: 'STRIPE',
      serviceType: 'BTP',
      currency: 'XOF',
      createdAt: { $gte: start, $lte: end },
      completedAt: { $gte: start },
    });
    expect(b.getSort()).toEqual({ amount: -1, createdAt: 1 });

    const s = new TransactionQueryBuilder();
    expect(last(s, (x) => x.byStatus('REFUNDED'), 'status')).toBe('REFUNDED');
    expect(last(s, (x) => x.failed(), 'status')).toBe('FAILED');
    expect(last(s, (x) => x.completed(), 'status')).toBe('COMPLETED');
  });
});

describe('UserQueryBuilder', () => {
  it('filtre rôles, statut, vérification et trie les prestataires', () => {
    const b = new UserQueryBuilder()
      .byRoles(['CUSTOMER', 'PROVIDER'])
      .byEmail('Awa@Diaspo.FR')
      .byCountry('France')
      .byKYCStatus('VERIFIED')
      .byCity('Abidjan')
      .createdBetween(start, end)
      .minRating(4)
      .orderByRating()
      .orderByReviewCount('asc');

    expect(b.getFilters()).toMatchObject({
      roles: { $in: ['CUSTOMER', 'PROVIDER'] },
      email: 'awa@diaspo.fr',
      countryOfResidence: 'France',
      kycStatus: 'VERIFIED',
      targetCity: 'Abidjan',
      createdAt: { $gte: start, $lte: end },
      'providerInfo.rating': { $gte: 4 },
    });
    expect(b.getSort()).toEqual({ 'providerInfo.rating': -1, 'providerInfo.reviewCount': 1 });
    expect(new UserQueryBuilder().createdAfter(start).createdBefore(end).getFilters()).toEqual({
      createdAt: { $gte: start, $lte: end },
    });

    const s = new UserQueryBuilder();
    expect(last(s, (x) => x.byStatus('PENDING'), 'status')).toBe('PENDING');
    expect(new UserQueryBuilder().inactive().getFilters()['status']).toEqual({ $ne: 'ACTIVE' });
    expect(last(s, (x) => x.emailNotVerified(), 'emailVerified')).toBe(false);
  });
});
