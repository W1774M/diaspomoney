/**
 * Comptage des utilisations sur la base MongoDB de test, et contrôle du code avant le débit.
 */
import { NextRequest } from 'next/server';
import mongoose from 'mongoose';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';

const createPaymentIntent = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: vi.fn().mockResolvedValue(null) }));
vi.mock('@/services/payment/payment.service', () => ({ paymentService: { createPaymentIntent } }));
vi.mock('@/lib/mongodb', async original => ({
  ...(await original<object>()),
  default: async () => {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(process.env['MONGODB_URI']!, { dbName: process.env['MONGODB_DB']! });
    }
  },
}));

import { POST as createIntent } from '@/app/api/payments/create-intent/route';
import { POST as validate } from '@/app/api/promotion-codes/validate/route';
import dbConnect from '@/lib/mongodb';
import PromotionCode from '@/models/PromotionCode';
import { findPromotionCode, recordPromotionCodeUsage } from '@/services/promotion/promotion-code.service';

const DAY = 86_400_000;
const create = (over = {}) =>
  PromotionCode.create({
    label: 'ECOLE', percentage: 10, maxUsage: 2,
    validFrom: new Date(Date.now() - DAY), validUntil: new Date(Date.now() + DAY), ...over,
  });
const count = async () => (await PromotionCode.findOne({ label: 'ECOLE' }))!.usageCount;
const post = (handler: typeof validate, body: object) =>
  handler(new NextRequest('http://localhost/api', { method: 'POST', body: JSON.stringify(body) }));
const pay = (promotionCode: string) =>
  post(createIntent, { amount: 9000, currency: 'eur', metadata: { promotionCode } });

beforeEach(async () => {
  vi.clearAllMocks();
  createPaymentIntent.mockResolvedValue({ id: 'pi_1', clientSecret: 'pi_1_secret_x', amount: 90, currency: 'EUR' });
  await dbConnect();
});
afterAll(() => mongoose.disconnect());

it('compte une fois par paiement, même si la demande est renvoyée en parallèle', async () => {
  const id = String((await create())._id);
  await Promise.all([1, 2, 3, 4].map(() => recordPromotionCodeUsage(id, 'pi_1')));
  expect(await count()).toBe(1);
});

it('ne perd aucune utilisation simultanée et peut dépasser la limite pour des clients débités', async () => {
  const id = String((await create())._id);
  await Promise.all(['pi_1', 'pi_2', 'pi_3'].map(pi => recordPromotionCodeUsage(id, pi)));
  expect(await count()).toBe(3);
});

it('refuse le code à la saisie et avant le débit dès que la limite est atteinte', async () => {
  const id = String((await create())._id);
  await recordPromotionCodeUsage(id, 'pi_1');
  expect(await (await post(validate, { label: 'ecole', amount: 100 })).json()).toMatchObject({ valid: true });

  await recordPromotionCodeUsage(id, 'pi_2');
  expect(await findPromotionCode('ecole')).toMatchObject({ isExhausted: true });
  expect(await (await post(validate, { label: 'ecole', amount: 100 })).json()).toMatchObject({ valid: false });
  expect((await pay('ECOLE')).status).toBe(409);
  expect(createPaymentIntent).not.toHaveBeenCalled();
});

it('inscrit sur le paiement le code accepté', async () => {
  await create();
  expect((await pay(' ecole ')).status).toBe(200);
  expect(createPaymentIntent.mock.calls[0]![3]).toMatchObject({ promotionCode: 'ECOLE' });
});

it.each([
  ['inconnu', null],
  ['désactivé', { status: 'invalid' }],
  ['expiré', { validUntil: new Date(Date.now() - 1000) }],
])('refuse un code %s avant le débit', async (_label, over) => {
  if (over) await create(over);
  expect((await pay('ECOLE')).status).toBe(409);
  expect(createPaymentIntent).not.toHaveBeenCalled();
});

it('un code sans limite n’est jamais épuisé', async () => {
  const id = String((await create({ maxUsage: null }))._id);
  await Promise.all(['pi_1', 'pi_2', 'pi_3'].map(pi => recordPromotionCodeUsage(id, pi)));
  expect(await findPromotionCode('ECOLE')).toMatchObject({ isExhausted: false });
});
