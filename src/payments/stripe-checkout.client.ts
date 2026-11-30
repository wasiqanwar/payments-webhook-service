import { Inject, Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { STRIPE_CLIENT, type CheckoutClient, type CreatedCheckoutSession } from './checkout-client';

@Injectable()
export class StripeCheckoutClient implements CheckoutClient {
  constructor(@Inject(STRIPE_CLIENT) private readonly stripe: Stripe) {}

  async createSession(
    params: Stripe.Checkout.SessionCreateParams,
  ): Promise<CreatedCheckoutSession> {
    const session = await this.stripe.checkout.sessions.create(params);
    if (!session.url) {
      throw new Error('Stripe Checkout Session did not include a URL');
    }
    return {
      id: session.id,
      url: session.url,
      paymentIntentId: paymentIntentId(session.payment_intent),
    };
  }
}

function paymentIntentId(paymentIntent: Stripe.Checkout.Session['payment_intent']): string | null {
  if (typeof paymentIntent === 'string') {
    return paymentIntent;
  }
  if (paymentIntent && typeof paymentIntent === 'object' && 'id' in paymentIntent) {
    return paymentIntent.id;
  }
  return null;
}
