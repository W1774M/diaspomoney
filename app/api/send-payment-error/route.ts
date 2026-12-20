import { config } from "@/config/env";
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import type { EmailTemplate } from '@/lib/types';
import { paymentErrorAlertTemplate, paymentErrorTemplate } from '@/lib/email/templates';
import { logger } from '@/lib/logger';

// Configuration du transporteur email
const transporter = nodemailer.createTransport({
  host: config.smtp.host,
  port: config.smtp.port,
  secure: false,
  auth: {
    user: config.smtp.user,
    pass: config.smtp.pass,
  },
  tls: {
    rejectUnauthorized: false, // Ignorer les certificats auto-signés
  },
});

// Fonction pour générer un token de retry valide 15 minutes
const generateRetryToken = () => {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
  return { token, expiresAt };
};

// Fonction pour envoyer un email
const sendEmail = async (to: string, { subject, html, text }: EmailTemplate) => {
  // En mode développement, simuler l'envoi d'email
  if (config.isDevelopment) {
    logger.debug({ to, subject, htmlPreview: html.substring(0, 200) }, 'Email simulé en mode développement');
    return { messageId: `dev-${  Date.now()}` };
  }

  return await transporter.sendMail({
    from: config.smtp.user,
    to,
    subject,
    html,
    text,
  });
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      appointment,
      paymentData,
      errorMessage = "Erreur lors du traitement du paiement",
    } = body;

    // Validation des données
    if (!appointment || !paymentData) {
      return NextResponse.json(
        { error: "Données manquantes" },
        { status: 400 },
      );
    }

    // Génération du token de retry
    const { token, expiresAt } = generateRetryToken();

    // URL de retry (à adapter selon votre structure)
    const { cleanUrl } = await import('@/lib/utils');
    const baseUrl = cleanUrl(process.env["NEXT_PUBLIC_APP_URL"]);
    const retryUrl = `${baseUrl}/providers/${
      appointment.provider.id
    }?retry=${token}&expires=${expiresAt.getTime()}`;

    // Formatage de la date
    const formattedDate = appointment.timeslot
      ? new Date(appointment.timeslot).toLocaleDateString("fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "Non spécifié";

    const { requester, recipient, provider, selectedService } = appointment;
    const requesterName = `${requester.firstName} ${requester.lastName}`;
    const booking = {
      serviceName: selectedService?.name || "N/A",
      providerName: provider.name || "N/A",
      providerAddress: provider.apiGeo?.[0]?.display_name || "Adresse non spécifiée",
      date: formattedDate,
      price: `${selectedService?.price} €`,
    };

    // Le client ne voit pas le message technique, réservé à l'équipe.
    const clientEmail = paymentErrorTemplate({
      subject: "⚠️ Problème de paiement - Réessayez votre réservation - DiaspoMoney",
      name: requesterName,
      booking,
      retryUrl,
      expiresAt: expiresAt.toLocaleString("fr-FR"),
    });
    const teamEmail = paymentErrorAlertTemplate({
      booking,
      errorMessage,
      requester: { name: requesterName, phone: requester.phone, email: requester.email },
      beneficiary: { name: `${recipient.firstName} ${recipient.lastName}`, phone: recipient.phone },
      cardholderName: paymentData.cardholderName,
      providerId: provider.id,
      serviceId: selectedService?.id,
    });

    // Envoi à l'équipe DiaspoMoney
    await sendEmail(
      process.env["EMAIL_CONTACT"] || "contact@diaspomoney.fr",
      teamEmail,
    );

    // Envoi au client
    await sendEmail(requester.email, clientEmail);

    // Ne pas renvoyer le token / URL de retry au client : le lien est dans l'email uniquement.
    return NextResponse.json(
      {
        success: true,
        message: "Emails d'erreur de paiement envoyés avec succès",
        expiresAt: expiresAt.toISOString(),
      },
      { status: 200 },
    );
  } catch (error) {
    logger.error({ error }, "Erreur lors de l'envoi des emails d'erreur");
    return NextResponse.json(
      { error: "Erreur lors de l'envoi des emails d'erreur" },
      { status: 500 },
    );
  }
}
