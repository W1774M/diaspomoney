/**
 * Payment Service - DiaspoMoney
 *
 * Point d'entrée unique pour les paiements (Stripe / PayPal via Strategy Pattern).
 * Remplace l'ancienne double stack (payment.service Stripe-direct + payment.service.strategy).
 */

import { Money, PaymentProof } from '@/domain/payment';
import { Cacheable } from '@/lib/decorators/cache.decorator';
import { Log } from '@/lib/decorators/log.decorator';
import { Validate } from '@/lib/decorators/validate.decorator';
import { CreatePaymentIntentServiceSchema, ProcessPaymentServiceSchema } from '@/lib/validations/payment-service.schema';
import { paymentEvents } from '@/lib/events';
import { childLogger } from '@/lib/logger';
import { PAYMENT_METHODS, CURRENCIES } from '@/lib/constants';
import { getStripe } from '@/lib/stripe-server';
import type { PaymentIntent } from '@/lib/types';
import type {
  IPaymentStrategy,
  PaymentData,
  PaymentProvider,
  PaymentResult,
  RefundData,
  RefundResult,
} from '@/strategies/payment';
import { PaymentStrategyFactory } from '@/strategies/payment';
import * as Sentry from '@sentry/nextjs';

export interface VerifyPaymentProofOptions {
  /** Montant attendu en unité majeure (ex: euros) */
  expectedAmount?: number;
  expectedCurrency?: string;
  /** Autoriser le statut Stripe `processing` (virements, etc.) */
  acceptProcessing?: boolean;
}

export type { PaymentIntent };

/**
 * PaymentService — orchestration multi-provider via PaymentStrategyFactory
 */
export class PaymentService {
  private static instance: PaymentService;
  private currentStrategy: IPaymentStrategy | null = null;
  private defaultProvider: PaymentProvider = PAYMENT_METHODS.STRIPE;
  private readonly log = childLogger({
    component: 'PaymentService',
  });

  static getInstance(): PaymentService {
    if (!PaymentService.instance) {
      PaymentService.instance = new PaymentService();
    }
    return PaymentService.instance;
  }

  /**
   * Définir le provider de paiement à utiliser
   */
  setProvider(provider: PaymentProvider): void {
    this.currentStrategy = PaymentStrategyFactory.getStrategy(provider);
    this.defaultProvider = provider;
  }

  /**
   * Obtenir la stratégie actuelle ou la stratégie par défaut
   */
  private getStrategy(): IPaymentStrategy {
    if (!this.currentStrategy) {
      this.currentStrategy = PaymentStrategyFactory.getStrategy(
        this.defaultProvider,
      );
    }
    return this.currentStrategy;
  }

  /**
   * Obtenir automatiquement la meilleure stratégie pour un paiement
   */
  private getBestStrategy(
    currency: string,
    country?: string,
  ): IPaymentStrategy {
    const bestStrategy = PaymentStrategyFactory.getBestStrategy(
      currency,
      country,
    );
    if (!bestStrategy) {
      // Fallback sur la stratégie par défaut
      return this.getStrategy();
    }
    return bestStrategy;
  }

  /**
   * Créer un Payment Intent
   */
  @Log({ level: 'info', logArgs: true, logExecutionTime: true })
  @Validate({
    rules: [
      {
        paramIndex: 0,
        schema: CreatePaymentIntentServiceSchema.shape.amount,
        paramName: 'amount',
      },
      {
        paramIndex: 1,
        schema: CreatePaymentIntentServiceSchema.shape.currency,
        paramName: 'currency',
      },
      {
        paramIndex: 2,
        schema: CreatePaymentIntentServiceSchema.shape.customerId,
        paramName: 'customerId',
      },
      {
        paramIndex: 3,
        schema: CreatePaymentIntentServiceSchema.shape.metadata.optional(),
        paramName: 'metadata',
      },
      {
        paramIndex: 4,
        schema: CreatePaymentIntentServiceSchema.shape.provider.optional(),
        paramName: 'provider',
      },
    ],
  })
  async createPaymentIntent(
    amount: number,
    currency: string,
    customerId: string,
    metadata: Record<string, string> = {},
    provider?: string,
  ): Promise<PaymentIntent> {
    try {

      // Sélectionner la stratégie
      const strategy = provider
        ? PaymentStrategyFactory.getStrategy(provider as PaymentProvider)
        : this.getBestStrategy(currency);

      // Préparer les données de paiement
      const paymentData: PaymentData = {
        amount,
        currency,
        customerId,
        metadata,
      };

      // Créer le Payment Intent
      const result = await strategy.createPaymentIntent(paymentData);

      if (!result.success) {
        throw new Error(
          result.error || 'Erreur lors de la création du Payment Intent',
        );
      }

      // Émettre l'événement de création de Payment Intent
      if (result.success) {
        paymentEvents
          .emitPaymentCreated({
            paymentIntentId:
              result.paymentIntentId || result.transactionId || '',
            amount,
            currency,
            userId: customerId,
            provider: provider || this.defaultProvider,
            timestamp: new Date(),
          })
          .catch(error => {
            this.log.error({ error }, 'Error emitting payment created event');
          });
      }

      // Vérifier que clientSecret est présent
      if (!result.clientSecret) {
        const error = new Error(
          `Le PaymentIntent a été créé mais aucun clientSecret n'a été retourné. ` +
          `PaymentIntentId: ${result.paymentIntentId || result.transactionId}`,
        );
        this.log.error(
          {
            result,
            paymentIntentId: result.paymentIntentId,
            transactionId: result.transactionId,
            provider: provider || this.defaultProvider,
          },
          'PaymentIntent created but no clientSecret in result',
        );
        throw error;
      }

      // Mapper le résultat vers PaymentIntent
      const paymentIntent = {
        id: result.paymentIntentId || result.transactionId || '',
        amount,
        currency,
        status: this.mapStatus(result),
        clientSecret: result.clientSecret,
        metadata: result.metadata || {},
      };
      this.log.info(
        {
          paymentIntentId: paymentIntent.id,
          amount,
          currency,
          provider: provider || this.defaultProvider,
          hasClientSecret: !!paymentIntent.clientSecret,
        },
        'Payment intent created successfully',
      );
      return paymentIntent;
    } catch (error) {
      this.log.error(
        { error, amount, currency, customerId },
        'Error in createPaymentIntent',
      );
      Sentry.captureException(error as Error, {
        tags: { component: 'PaymentService', action: 'createPaymentIntent' },
        extra: { amount, currency, provider: provider || this.defaultProvider },
      });
      throw error;
    }
  }

  /**
   * Confirmer un Payment Intent
   */
  @Log({ level: 'info', logArgs: true, logExecutionTime: true })
  async confirmPaymentIntent(
    paymentIntentId: string,
    paymentMethodId?: string,
    provider?: PaymentProvider,
  ): Promise<PaymentResult> {
    try {
      const strategy = provider
        ? PaymentStrategyFactory.getStrategy(provider)
        : this.getStrategy();

      const result = await strategy.confirmPaymentIntent(
        paymentIntentId,
        paymentMethodId,
      );

      // Émettre les événements selon le résultat
      if (result.success) {
        paymentEvents
          .emitPaymentSucceeded({
            transactionId: result.transactionId || paymentIntentId,
            amount: result.metadata?.['amount'] || 0,
            currency: result.metadata?.['currency'] || CURRENCIES.EUR.code,
            userId: result.metadata?.['userId'] || 'unknown',
            provider: provider || this.defaultProvider,
            timestamp: new Date(),
          })
          .catch(error => {
            this.log.error({ error }, 'Error emitting payment succeeded event');
          });
      } else {
        paymentEvents
          .emitPaymentFailed(
            result.transactionId || paymentIntentId,
            result.error || 'Payment confirmation failed',
          )
          .catch(error => {
            this.log.error({ error }, 'Error emitting payment failed event');
          });
      }

      this.log.info(
        {
          paymentIntentId,
          success: result.success,
          provider: provider || this.defaultProvider,
        },
        'Payment intent confirmed',
      );
      return result;
    } catch (error) {
      this.log.error(
        { error, paymentIntentId },
        'Error in confirmPaymentIntent',
      );
      Sentry.captureException(error as Error, {
        tags: { component: 'PaymentService', action: 'confirmPaymentIntent' },
        extra: { paymentIntentId, provider: provider || this.defaultProvider },
      });
      throw error;
    }
  }

  /**
   * Traiter un paiement
   */
  @Log({ level: 'info', logArgs: true, logExecutionTime: true })
  @Validate({
    rules: [
      {
        paramIndex: 0,
        schema: ProcessPaymentServiceSchema.shape.amount,
        paramName: 'amount',
      },
      {
        paramIndex: 1,
        schema: ProcessPaymentServiceSchema.shape.currency,
        paramName: 'currency',
      },
      {
        paramIndex: 2,
        schema: ProcessPaymentServiceSchema.shape.customerId,
        paramName: 'customerId',
      },
      {
        paramIndex: 3,
        schema: ProcessPaymentServiceSchema.shape.paymentMethodId,
        paramName: 'paymentMethodId',
      },
      {
        paramIndex: 4,
        schema: ProcessPaymentServiceSchema.shape.metadata.optional(),
        paramName: 'metadata',
      },
      {
        paramIndex: 5,
        schema: ProcessPaymentServiceSchema.shape.provider.optional(),
        paramName: 'provider',
      },
    ],
  })
  async processPayment(
    amount: number,
    currency: string,
    customerId: string,
    paymentMethodId: string,
    metadata: Record<string, string> = {},
    provider?: PaymentProvider,
  ): Promise<PaymentResult> {
    try {
      // Validation
      if (amount <= 0) {
        return {
          success: false,
          error: 'Le montant doit être positif',
        };
      }

      // Sélectionner la stratégie
      const strategy = provider
        ? PaymentStrategyFactory.getStrategy(provider as PaymentProvider)
        : this.getBestStrategy(currency);

      // Préparer les données
      const paymentData: PaymentData = {
        amount,
        currency,
        customerId,
        paymentMethodId,
        metadata,
      };

      // Traiter le paiement
      const result = await strategy.processPayment(paymentData);

      // Émettre les événements selon le résultat
      if (result.success) {
        paymentEvents
          .emitPaymentSucceeded({
            transactionId: result.transactionId || '',
            amount,
            currency,
            userId: customerId,
            provider: provider || this.defaultProvider,
            timestamp: new Date(),
          })
          .catch(error => {
            this.log.error({ error }, 'Error emitting payment succeeded event');
          });
      } else {
        paymentEvents
          .emitPaymentFailed(
            result.transactionId || 'unknown',
            result.error || 'Payment processing failed',
          )
          .catch(error => {
            this.log.error({ error }, 'Error emitting payment failed event');
          });
      }

      this.log.info(
        {
          transactionId: result.transactionId,
          success: result.success,
          amount,
          currency,
          provider: provider || this.defaultProvider,
        },
        'Payment processed',
      );
      return result;
    } catch (error: any) {
      this.log.error(
        { error, amount, currency, customerId },
        'Error in processPayment',
      );
      Sentry.captureException(error as Error, {
        tags: { component: 'PaymentService', action: 'processPayment' },
        extra: { amount, currency, provider: provider || this.defaultProvider },
      });

      // Émettre l'événement d'erreur
      paymentEvents
        .emitPaymentFailed(
          'unknown',
          error.message || 'Erreur lors du traitement du paiement',
        )
        .catch(err => {
          this.log.error({ error: err }, 'Error emitting payment failed event');
        });

      return {
        success: false,
        error: error.message || 'Erreur lors du traitement du paiement',
      };
    }
  }

  /**
   * Rembourser une transaction
   */
  @Log({ level: 'info', logArgs: true, logExecutionTime: true })
  async refund(
    transactionId: string,
    amount?: number,
    reason?: string,
    provider?: PaymentProvider,
  ): Promise<RefundResult> {
    try {
      const strategy = provider
        ? PaymentStrategyFactory.getStrategy(provider)
        : this.getStrategy();

      const refundData: RefundData = {
        transactionId,
        amount: amount || 0,
        reason: reason || '',
      };

      const result = await strategy.refund(refundData);

      // Émettre l'événement de remboursement
      if (result.success) {
        paymentEvents
          .emitPaymentRefunded(transactionId, result.amount || amount || 0)
          .catch(error => {
            this.log.error({ error }, 'Error emitting payment refunded event');
          });
        this.log.info(
          {
            transactionId,
            amount: result.amount || amount,
            provider: provider || this.defaultProvider,
          },
          'Payment refunded successfully',
        );
      }

      return result;
    } catch (error: any) {
      this.log.error({ error, transactionId, amount }, 'Error in refund');
      Sentry.captureException(error as Error, {
        tags: { component: 'PaymentService', action: 'refund' },
        extra: { transactionId, provider: provider || this.defaultProvider },
      });

      return {
        success: false,
        error: error.message || 'Erreur lors du remboursement',
      };
    }
  }

  /**
   * Vérifier le statut d'une transaction
   */
  @Log({ level: 'debug', logArgs: true, logExecutionTime: true })
  @Cacheable(60, { prefix: 'PaymentService:getTransactionStatus' }) // Cache 1 minute
  async getTransactionStatus(
    transactionId: string,
    provider?: PaymentProvider,
  ): Promise<PaymentResult> {
    try {
      const strategy = provider
        ? PaymentStrategyFactory.getStrategy(provider)
        : this.getStrategy();

      const result = await strategy.getTransactionStatus(transactionId);
      this.log.debug(
        {
          transactionId,
          success: result.success,
          provider: provider || this.defaultProvider,
        },
        'Transaction status retrieved',
      );
      return result;
    } catch (error: any) {
      this.log.error({ error, transactionId }, 'Error in getTransactionStatus');
      Sentry.captureException(error as Error, {
        tags: { component: 'PaymentService', action: 'getTransactionStatus' },
        extra: { transactionId, provider: provider || this.defaultProvider },
      });

      return {
        success: false,
        error: error.message || 'Erreur lors de la récupération du statut',
      };
    }
  }

  /**
   * Preuve serveur Stripe : retrieve (infra) puis évaluation domaine (PaymentProof).
   * Sans cache — utilisé avant confirmation / emails.
   */
  @Log({ level: 'info', logArgs: true, logExecutionTime: true })
  async verifyPaymentProof(
    proofId: string,
    options: VerifyPaymentProofOptions = {},
  ): Promise<PaymentResult> {
    const {
      expectedAmount,
      expectedCurrency,
      acceptProcessing = false,
    } = options;

    try {
      if (!proofId || typeof proofId !== 'string') {
        return {
          success: false,
          error: 'Identifiant de paiement manquant',
        };
      }

      const stripe = getStripe();
      let expected: Money | undefined;
      if (expectedAmount !== undefined) {
        expected = Money.of(
          expectedAmount,
          expectedCurrency || CURRENCIES.EUR.code,
        );
      }

      if (proofId.startsWith('cs_')) {
        const session = await stripe.checkout.sessions.retrieve(proofId);
        const paymentIntentId =
          typeof session.payment_intent === 'string'
            ? session.payment_intent
            : session.payment_intent?.id;

        const evaluation = PaymentProof.fromSnapshot({
          source: 'checkout_session',
          proofId,
          paymentIntentId,
          checkoutSessionId: session.id,
          providerStatus: session.payment_status || 'unpaid',
          amountMinor: session.amount_total ?? undefined,
          currency: session.currency || undefined,
        }).evaluate({ expected, acceptProcessing });

        return {
          success: evaluation.valid,
          transactionId: evaluation.paymentIntentId || session.id,
          paymentIntentId: evaluation.paymentIntentId,
          metadata: {
            status: evaluation.providerStatus,
            sessionStatus: session.status,
            amount: evaluation.amount,
            currency: evaluation.currency,
            checkoutSessionId: session.id,
            paymentStatus: evaluation.paymentStatus,
            createdAt: session.created,
          },
          ...(evaluation.error ? { error: evaluation.error } : {}),
        };
      }

      if (proofId.startsWith('pi_')) {
        const paymentIntent = await stripe.paymentIntents.retrieve(proofId);

        const evaluation = PaymentProof.fromSnapshot({
          source: 'payment_intent',
          proofId,
          paymentIntentId: paymentIntent.id,
          providerStatus: paymentIntent.status,
          amountMinor: paymentIntent.amount,
          currency: paymentIntent.currency,
        }).evaluate({ expected, acceptProcessing });

        return {
          success: evaluation.valid,
          transactionId: paymentIntent.id,
          paymentIntentId: paymentIntent.id,
          metadata: {
            status: evaluation.providerStatus,
            amount: evaluation.amount,
            currency: evaluation.currency,
            paymentStatus: evaluation.paymentStatus,
            createdAt: paymentIntent.created,
            promotionCode: paymentIntent.metadata?.['promotionCode'],
          },
          ...(evaluation.error ? { error: evaluation.error } : {}),
        };
      }

      return {
        success: false,
        error: 'Identifiant de paiement invalide (attendu pi_… ou cs_…)',
      };
    } catch (error: any) {
      this.log.error({ error, proofId }, 'Error in verifyPaymentProof');
      Sentry.captureException(error as Error, {
        tags: { component: 'PaymentService', action: 'verifyPaymentProof' },
        extra: { proofId },
      });

      return {
        success: false,
        error: error.message || 'Erreur lors de la vérification du paiement Stripe',
      };
    }
  }

  /**
   * Obtenir les providers disponibles
   */
  @Log({ level: 'debug', logArgs: false, logExecutionTime: false })
  @Cacheable(3600, { prefix: 'PaymentService:getAvailableProviders' }) // Cache 1 heure (rarement changé)
  getAvailableProviders(): PaymentProvider[] {
    const providers: PaymentProvider[] = [PAYMENT_METHODS.STRIPE, PAYMENT_METHODS.PAYPAL];
    this.log.debug({ providers }, 'Available providers retrieved');
    return providers;
  }

  /**
   * Mapper le statut du résultat vers le format PaymentIntent
   */
  private mapStatus(result: PaymentResult): PaymentIntent['status'] {
    if (result.success) {
      return 'succeeded';
    }
    if (result.requiresAction) {
      return 'requires_action';
    }
    return 'canceled';
  }
}

// Export singleton
export const paymentService = PaymentService.getInstance();
