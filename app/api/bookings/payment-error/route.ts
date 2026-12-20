/**
 * API Route - Booking Payment Error
 * Endpoint pour envoyer un email d'erreur de paiement
 * Utilise EmailService (Service Layer Pattern)
 */

import { auth } from '@/auth';
import { handleApiRoute, ApiErrors, validateBody } from '@/lib/api/error-handler';
import { PaymentErrorSchema, type PaymentErrorInput } from '@/lib/validations/booking-payment.schema';
import { emailService } from '@/services/email/email.service';
import { paymentErrorTemplate } from '@/lib/email/templates';
import { logger } from '@/lib/logger';
import { NextRequest } from 'next/server';

/**
 * POST /api/bookings/payment-error - Envoyer un email d'erreur de paiement
 */
export async function POST(request: NextRequest) {
  return handleApiRoute(
    request,
    async () => {
      const session = await auth();
      if (!session?.user?.email) {
        throw ApiErrors.UNAUTHORIZED;
      }

      // Validation avec Zod
      const body = await request.json();
      const validatedData: PaymentErrorInput = validateBody(body, PaymentErrorSchema);

      const { appointment, paymentData, errorMessage } = validatedData;

      // Générer un lien de retry (valide 15 minutes)
      const retryToken = Buffer.from(
        JSON.stringify({
          appointmentId: appointment._id || appointment.id,
          timestamp: Date.now(),
        }),
      ).toString('base64');

      const { cleanUrl } = await import('@/lib/utils');
      const baseUrl = cleanUrl(process.env['NEXT_PUBLIC_APP_URL']);
      const retryUrl = `${baseUrl}/retry-payment?token=${retryToken}`;

      // Formatage de la date
      const formattedDate = appointment.timeslot
        ? new Date(appointment.timeslot).toLocaleDateString('fr-FR', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'Non spécifié';

      const requesterName = appointment.requester
        ? `${appointment.requester.firstName} ${appointment.requester.lastName}`
        : 'Client';

      const email = paymentErrorTemplate({
        subject: 'Erreur de paiement - Action requise - DiaspoMoney',
        name: requesterName,
        booking: {
          serviceName: appointment.selectedService?.name || 'N/A',
          providerName: appointment.provider?.name || 'N/A',
          date: formattedDate,
          price: `${paymentData.amount} ${paymentData.currency}`,
        },
        retryUrl,
        errorMessage,
      });

      // Envoyer les emails via EmailService
      const contactEmail = process.env['EMAIL_CONTACT'] || 'contact@diaspomoney.fr';
      const requesterEmail = appointment.requester?.email;

      const emailPromises: Promise<boolean>[] = [];

      // Email à contact@diaspomoney.fr
      if (contactEmail) {
        emailPromises.push(
          emailService.sendCustomEmail(
            contactEmail,
            email.subject,
            email.html,
            email.text,
          ),
        );
      }

      // Email au client
      if (requesterEmail) {
        emailPromises.push(
          emailService.sendCustomEmail(
            requesterEmail,
            email.subject,
            email.html,
            email.text,
          ),
        );
      }

      // Envoyer tous les emails en parallèle
      await Promise.all(emailPromises);

      logger.info(
        {
          appointmentId: appointment._id || appointment.id,
          requesterEmail,
          errorMessage,
        },
        'Payment error email sent successfully',
      );

      return {
        success: true,
        message: "Email d'erreur envoyé avec succès",
      };
    },
    'api/bookings/payment-error',
  );
}

