import dbConnect from '@/lib/mongodb';
import PromotionCode from '@/models/PromotionCode';

export interface ApplicablePromotionCode {
  id: string;
  label: string;
  percentage: number;
  /** Le code était-il dans sa période de validité à cette date ? */
  isActiveAt(_date: Date): boolean;
}

/**
 * Relit un code promotionnel en base. Renvoie null s'il est inconnu, désactivé ou épuisé.
 * La période se vérifie à part, à la date de création du paiement : un code qui expire
 * entre le paiement et la réservation doit rester dû au client. Le statut `expired` n'est
 * donc pas un refus, puisque la validation le pose dès que la date est passée.
 */
export async function findPromotionCode(label: string): Promise<ApplicablePromotionCode | null> {
  await dbConnect();
  const code = await PromotionCode.findOne({ label: label.toUpperCase().trim() });

  if (!code || code.status === 'invalid') return null;
  if (code.maxUsage && code.usageCount >= code.maxUsage) return null;

  return {
    id: String(code._id),
    label: code.label,
    percentage: code.percentage,
    isActiveAt: date => code.validFrom <= date && date <= code.validUntil,
  };
}
