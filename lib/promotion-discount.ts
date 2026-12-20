/**
 * Remise d'un code promotionnel, arrondie au centime.
 * Partagé entre l'assistant et le serveur : le montant affiché, celui envoyé à Stripe
 * et celui attendu à la réservation doivent tomber sur le même centime.
 */
export function computePromotionDiscount(subtotal: number, percentage: number) {
  const subtotalCents = Math.round(subtotal * 100);
  const discountCents = Math.min(
    subtotalCents,
    Math.round((subtotalCents * percentage) / 100),
  );
  return {
    discountAmount: discountCents / 100,
    totalAmount: (subtotalCents - discountCents) / 100,
  };
}
