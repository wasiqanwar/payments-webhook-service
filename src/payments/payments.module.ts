import { Module } from '@nestjs/common';
import Stripe from 'stripe';
import type { AppConfig } from '../config/env';
import { APP_CONFIG } from '../config/tokens';
import { CHECKOUT_CLIENT, STRIPE_CLIENT } from './checkout-client';
import { StripeCheckoutClient } from './stripe-checkout.client';

@Module({
  providers: [
    {
      provide: STRIPE_CLIENT,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        new Stripe(config.stripeSecretKey, {
          typescript: true,
        }),
    },
    StripeCheckoutClient,
    {
      provide: CHECKOUT_CLIENT,
      useExisting: StripeCheckoutClient,
    },
  ],
  exports: [CHECKOUT_CLIENT],
})
export class PaymentsModule {}
