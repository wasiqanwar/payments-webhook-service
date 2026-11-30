import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import type { AppConfig } from '../config/env';
import { APP_CONFIG } from '../config/tokens';

@Injectable()
export class StripeSignatureService {
  private readonly stripe: Stripe;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.stripe = new Stripe(config.stripeSecretKey, { typescript: true });
  }

  constructEvent(
    rawBody: Buffer | undefined,
    signature: string | string[] | undefined,
  ): Stripe.Event {
    if (!rawBody || rawBody.length === 0) {
      throw new BadRequestException('Missing raw request body');
    }
    const header = Array.isArray(signature) ? signature[0] : signature;
    if (!header) {
      throw new BadRequestException('Missing Stripe-Signature header');
    }
    try {
      return this.stripe.webhooks.constructEvent(rawBody, header, this.config.stripeWebhookSecret);
    } catch (error) {
      if (error instanceof Stripe.errors.StripeSignatureVerificationError) {
        throw new BadRequestException('Invalid Stripe signature');
      }
      if (error instanceof SyntaxError) {
        throw new BadRequestException('Invalid webhook payload');
      }
      throw error;
    }
  }
}
