import { NextRequest, NextResponse } from 'next/server';
import { handleApiRoute } from '@/lib/api/error-handler';
import { childLogger } from '@/lib/logger';
import { z } from 'zod';
import { getMongoClient } from '@/lib/database/mongodb';
import { sendEmail } from '@/lib/email/resend';
import { roadmapSubscriptionTemplate } from '@/lib/email/templates';

const log = childLogger({ route: 'api/roadmap/subscribe' });

// Schéma de validation
const SubscribeSchema = z.object({
  email: z.string().email('Email invalide').toLowerCase().trim(),
});

// Interface pour un document d'abonnement roadmap
interface RoadmapSubscription {
  _id?: string;
  email: string;
  subscribedAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export async function POST(request: NextRequest) {
  return handleApiRoute(
    request,
    async () => {
      const body = await request.json();
      const { email } = SubscribeSchema.parse(body);

      log.info({ email }, 'Tentative d\'inscription aux notifications roadmap');

      // Connexion à MongoDB
      const client = await getMongoClient();
      const db = client.db();
      const subscriptionsCollection = db.collection<RoadmapSubscription>(
        'roadmap_subscriptions',
      );

      // Créer un index unique sur l'email si ce n'est pas déjà fait
      try {
        await subscriptionsCollection.createIndex({ email: 1 }, { unique: true });
      } catch (error) {
        // L'index existe peut-être déjà, on continue
        log.debug({ error }, 'Index creation (may already exist)');
      }

      // Vérifier si l'email est déjà inscrit
      const existing = await subscriptionsCollection.findOne({ email });

      if (existing) {
        log.info({ email }, 'Email déjà inscrit');
        return NextResponse.json(
          {
            success: true,
            message: 'Vous êtes déjà inscrit aux notifications de roadmap',
            alreadySubscribed: true,
          },
          { status: 200 },
        );
      }

      // Créer l'inscription
      await subscriptionsCollection.insertOne({
        email,
        subscribedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      log.info({ email }, 'Inscription réussie');

      // Envoyer un email de confirmation
      try {
        await sendEmail({ to: email, ...roadmapSubscriptionTemplate() });

        log.info({ email }, 'Email de confirmation envoyé');
      } catch (emailError) {
        // Ne pas faire échouer l'inscription si l'email échoue
        log.warn(
          { email, error: emailError },
          'Échec envoi email de confirmation (inscription quand même enregistrée)',
        );
      }

      return NextResponse.json(
        {
          success: true,
          message: 'Inscription réussie ! Vous recevrez un email de confirmation.',
        },
        { status: 201 },
      );
    },
    'api/roadmap/subscribe',
  );
}
