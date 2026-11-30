/**
 * Posts one signed checkout.session.completed event for an order that does not exist.
 * The worker retries it and then dead-letters it. No Stripe API call is made.
 *
 * Usage:
 *   STRIPE_WEBHOOK_SECRET=whsec_... node scripts/post-signed-event.cjs
 */
const Stripe = require('stripe');

const secret = process.env.STRIPE_WEBHOOK_SECRET;
const baseUrl = process.env.BASE_URL || 'http://localhost:3000';

if (!secret) {
  process.stderr.write('Set STRIPE_WEBHOOK_SECRET to the value the app is using.\n');
  process.exit(1);
}

const orderId = '99999999-9999-4999-8999-999999999999';
const event = {
  id: `evt_missing_${Date.now()}`,
  object: 'event',
  api_version: '2024-06-20',
  created: Math.floor(Date.now() / 1000),
  livemode: false,
  pending_webhooks: 1,
  request: { id: null, idempotency_key: null },
  type: 'checkout.session.completed',
  data: {
    object: {
      id: 'cs_test_missing_order',
      object: 'checkout.session',
      metadata: { orderId },
      client_reference_id: orderId,
      payment_status: 'paid',
      payment_intent: 'pi_test_missing_order',
      status: 'complete',
    },
  },
};

const payload = JSON.stringify(event);
const header = Stripe.webhooks.generateTestHeaderString({ payload, secret });

fetch(`${baseUrl}/webhooks/stripe`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'stripe-signature': header,
  },
  body: payload,
})
  .then(async (response) => {
    const body = await response.text();
    process.stdout.write(`${response.status} ${body}\n`);
    if (!response.ok) {
      process.exitCode = 1;
      return;
    }
    process.stdout.write(`Stored ${event.id} for missing order ${orderId}.\n`);
    process.stdout.write('The worker will retry, then dead-letter the event.\n');
    process.stdout.write(`curl -s ${baseUrl}/inbox/dead-letters\n`);
  })
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'request failed'}\n`);
    process.exitCode = 1;
  });
