import { BadRequestException } from '@nestjs/common';
import Stripe from 'stripe';
import type { AppConfig } from '../src/config/env';
import { StripeSignatureService } from '../src/webhooks/stripe-signature.service';

const secret = 'whsec_unit_test_secret';

function service(): StripeSignatureService {
  return new StripeSignatureService({
    stripeSecretKey: 'sk_test_unit',
    stripeWebhookSecret: secret,
  } as AppConfig);
}

const payload = JSON.stringify({
  id: 'evt_signature',
  object: 'event',
  type: 'checkout.session.completed',
  data: { object: { id: 'cs_signature' } },
});

describe('StripeSignatureService', () => {
  it('accepts a signature from the Stripe test header helper', () => {
    const header = Stripe.webhooks.generateTestHeaderString({ payload, secret });
    const event = service().constructEvent(Buffer.from(payload), header);
    expect(event.id).toBe('evt_signature');
  });

  it('rejects a signature from a different secret', () => {
    const header = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: 'whsec_other_secret',
    });
    expect(() => service().constructEvent(Buffer.from(payload), header)).toThrow(
      BadRequestException,
    );
  });

  it('rejects a stale timestamp', () => {
    const header = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret,
      timestamp: Math.floor(Date.now() / 1000) - 60 * 60,
    });
    expect(() => service().constructEvent(Buffer.from(payload), header)).toThrow(
      BadRequestException,
    );
  });

  it('rejects a missing signature header', () => {
    expect(() => service().constructEvent(Buffer.from(payload), undefined)).toThrow(
      'Missing Stripe-Signature header',
    );
  });

  it('rejects a signed body that is not JSON', () => {
    const raw = 'not-json';
    const header = Stripe.webhooks.generateTestHeaderString({ payload: raw, secret });
    expect(() => service().constructEvent(Buffer.from(raw), header)).toThrow(
      'Invalid webhook payload',
    );
  });
});
