import { sendEmail } from '@/lib/email/resend';
import { bookingConfirmationTemplate } from '@/lib/email/templates';
import { LEGAL_ENTITY } from '@/lib/legal/company';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { appointment, paymentData } = body;

    // Validation des données
    if (!appointment || !paymentData) {
      return NextResponse.json(
        { error: 'Données manquantes' },
        { status: 400 },
      );
    }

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

    // Génération d'un numéro de réservation unique
    const reservationNumber = `RES-${Date.now()}-${Math.random()
      .toString(36)
      .substring(2, 11)
      .toUpperCase()}`;

    const { requester, recipient, provider, selectedService } = appointment;
    const requesterName = `${requester.firstName} ${requester.lastName}`;
    const { subject, html, text } = bookingConfirmationTemplate({
      name: requesterName,
      reservationNumber,
      serviceName: selectedService?.name || 'N/A',
      providerName: provider.name || 'N/A',
      providerAddress: provider.apiGeo?.[0]?.display_name || 'Adresse non spécifiée',
      date: formattedDate,
      price: `${selectedService?.price} €`,
      cardholderName: paymentData.cardholderName,
      requester: { name: requesterName, phone: requester.phone, email: requester.email },
      beneficiary: { name: `${recipient.firstName} ${recipient.lastName}`, phone: recipient.phone },
      accountUrl: LEGAL_ENTITY.website,
      withInstructions: true,
    });

    // Envoi à contact@diaspomoney.fr
    await sendEmail({
      to: process.env['EMAIL_CONTACT'] || 'contact@diaspomoney.fr',
      subject,
      html,
      text,
    });

    // Envoi au client
    await sendEmail({
      to: appointment.requester.email,
      subject,
      html,
      text,
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Email de confirmation envoyé avec succès',
        reservationNumber,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Erreur lors de l'envoi de l'email:", error);
    return NextResponse.json(
      { error: "Erreur lors de l'envoi de l'email" },
      { status: 500 },
    );
  }
}
