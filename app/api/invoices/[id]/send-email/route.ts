import { auth } from '@/auth';
import { childLogger } from '@/lib/logger';
import { invoiceService } from '@/services/invoice/invoice.service';
import { PDFGeneratorService } from '@/services/invoice/pdf-generator.service';
import { getUserRepository } from '@/repositories';
import { sendEmail } from '@/lib/email/resend';
import { invoiceTemplate } from '@/lib/email/templates';
import * as Sentry from '@sentry/nextjs';
import { NextRequest, NextResponse } from 'next/server';

/**
 * API Route pour envoyer une facture par email
 * Implémente les design patterns :
 * - Service Layer Pattern (via invoiceService)
 * - Logger Pattern (structured logging avec childLogger)
 * - Error Handling Pattern (Sentry)
 */

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const reqId = request.headers.get('x-request-id') || undefined;
  const log = childLogger({
    requestId: reqId,
    route: 'api/invoices/[id]/send-email',
  });

  try {
    const session = await auth();
    if (!session?.user?.id) {
      log.warn({ msg: 'Unauthorized access attempt' });
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const invoiceId = params.id;
    const userId = session.user.id;

    log.debug({ invoiceId, userId }, 'Sending invoice by email');

    // Utiliser le service pour récupérer la facture
    const invoice = await invoiceService.getInvoiceById(invoiceId);

    // Vérifier les permissions
    const isOwner = invoice.userId === userId;
    const isAdmin =
      session.user.roles?.includes('ADMIN') ||
      session.user.roles?.includes('SUPERADMIN');

    if (!isOwner && !isAdmin) {
      log.warn({
        userId,
        invoiceId,
        msg: 'Unauthorized access to invoice email',
      });
      return NextResponse.json(
        { error: 'Accès non autorisé' },
        { status: 403 },
      );
    }

    // Récupérer l'utilisateur pour obtenir son email
    const userRepository = getUserRepository();
    const user = await userRepository.findById(invoice.userId);
    
    if (!user || !user.email) {
      log.warn({ invoiceId, userId: invoice.userId }, 'User not found or no email');
      return NextResponse.json(
        { error: 'Utilisateur non trouvé ou email manquant' },
        { status: 404 },
      );
    }

    // Générer le PDF de la facture
    log.debug({ invoiceId }, 'Generating invoice PDF');
    const pdfGeneratorService = PDFGeneratorService.getInstance();
    const pdfBuffer = await pdfGeneratorService.generateInvoicePDF(invoice);

    // Préparer le nom du fichier PDF
    const fileName = `facture-${invoice.invoiceNumber}.pdf`;

    // Préparer le contenu de l'email
    const userName = user.name || 
      `${user.firstName || ''} ${user.lastName || ''}`.trim() || 
      'Client';
    
    const invoiceDate = invoice.issueDate 
      ? new Date(invoice.issueDate).toLocaleDateString('fr-FR', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })
      : new Date().toLocaleDateString('fr-FR');

    const { subject, html, text } = invoiceTemplate({
      name: userName,
      invoiceNumber: invoice.invoiceNumber,
      issueDate: invoiceDate,
      dueDate: invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString('fr-FR') : undefined,
      status: invoice.status,
      amount: `${invoice.amount.toFixed(2)} ${invoice.currency || 'EUR'}`,
    });

    // Envoyer l'email avec le PDF en pièce jointe
    log.debug({ invoiceId, userEmail: user.email }, 'Sending invoice email');
    const emailSent = await sendEmail({
      to: user.email,
      subject,
      html,
      text,
      tags: [
        { name: 'type', value: 'invoice' },
        { name: 'invoice_number', value: invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_') },
        { name: 'user_email', value: user.email.replace(/[^a-zA-Z0-9_-]/g, '_') },
      ],
      attachments: [
        {
          filename: fileName,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    if (!emailSent) {
      log.error({ invoiceId, userEmail: user.email }, 'Failed to send invoice email');
      return NextResponse.json(
        { error: "Erreur lors de l'envoi de l'email" },
        { status: 500 },
      );
    }

    log.info({ invoiceId, userId, userEmail: user.email }, 'Invoice sent by email successfully');
    return NextResponse.json({ 
      success: true,
      message: 'Facture envoyée par email avec succès',
    });
  } catch (error) {
    log.error({ error, invoiceId: params.id }, 'Error sending invoice email');
    Sentry.captureException(error, {
      tags: {
        component: 'InvoiceEmailAPI',
        action: 'send-email',
      },
      extra: { invoiceId: params.id },
    });
    return NextResponse.json(
      { error: "Erreur lors de l'envoi de la facture par email" },
      { status: 500 },
    );
  }
}
