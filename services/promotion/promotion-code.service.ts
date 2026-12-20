import dbConnect from '@/lib/mongodb';
import PromotionCode from '@/models/PromotionCode';

export interface ApplicablePromotionCode {
  id: string;
  label: string;
  percentage: number;
  /** Le nombre maximum d'utilisations est-il atteint ? */
  isExhausted: boolean;
  /** Le code était-il dans sa période de validité à cette date ? */
  isActiveAt(_date: Date): boolean;
}

/**
 * Relit un code promotionnel en base. Renvoie null s'il est inconnu ou désactivé.
 * La limite et la période se vérifient à part : un code qui s'épuise ou expire entre le
 * paiement et la réservation reste dû au client. Le statut `expired` n'est donc pas un
 * refus, puisque la validation le pose dès que la date est passée.
 */
export async function findPromotionCode(label: string): Promise<ApplicablePromotionCode | null> {
  await dbConnect();
  const code = await PromotionCode.findOne({ label: label.toUpperCase().trim() });

  if (!code || code.status === 'invalid') return null;

  return {
    id: String(code._id),
    label: code.label,
    percentage: code.percentage,
    isExhausted: !!code.maxUsage && code.usageCount >= code.maxUsage,
    isActiveAt: date => code.validFrom <= date && date <= code.validUntil,
  };
}

/**
 * Compte une utilisation, une seule fois par paiement même si la demande est renvoyée.
 * Le test et l'incrément forment une seule opération MongoDB, donc sans perte entre
 * réservations simultanées. Le compteur peut dépasser `maxUsage` : un client qui a déjà
 * payé avec la remise la conserve.
 */
export async function recordPromotionCodeUsage(id: string, paymentId: string): Promise<void> {
  await dbConnect();
  await PromotionCode.updateOne(
    { _id: id, usedByPayments: { $ne: paymentId } },
    { $inc: { usageCount: 1 }, $push: { usedByPayments: paymentId } },
  );
}
