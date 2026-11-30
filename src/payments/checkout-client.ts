import type Stripe from 'stripe';

export interface CreatedCheckoutSession {
  id: string;
  url: string;
  paymentIntentId: string | null;
}

export interface CheckoutClient {
  createSession(params: Stripe.Checkout.SessionCreateParams): Promise<CreatedCheckoutSession>;
}

export const CHECKOUT_CLIENT = Symbol('CHECKOUT_CLIENT');
export const STRIPE_CLIENT = Symbol('STRIPE_CLIENT');
