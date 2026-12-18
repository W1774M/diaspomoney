import { describe, expect, it } from 'vitest';

import { CreateComplaintSchema } from '@/lib/validations/complaint.schema';

const provider = '507f1f77bcf86cd799439011';
const booking = '507f1f77bcf86cd799439012';

const base = {
  title: 'Délai trop long',
  type: 'DELAY' as const,
  priority: 'HIGH' as const,
  description: 'Le rendez-vous a été reporté sans explication.',
  provider,
};

describe('CreateComplaintSchema', () => {
  it('accepte une réclamation rattachée à une réservation', () => {
    expect(CreateComplaintSchema.parse({ ...base, bookingId: booking })).toMatchObject({
      title: 'Délai trop long',
      bookingId: booking,
    });
  });

  it('refuse une réclamation sans réservation', () => {
    const result = CreateComplaintSchema.safeParse(base);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.message === 'bookingId or appointmentId is required')).toBe(true);
    }
  });
});