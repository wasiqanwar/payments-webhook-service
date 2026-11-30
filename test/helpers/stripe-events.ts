import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import Stripe from 'stripe';
import { DataSource } from 'typeorm';
import type { StoredEvent } from '../../src/inbox/stored-event';

export const TEST_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? 'whsec_test_secret';

export function signPayload(
  payload: string,
  secret = TEST_WEBHOOK_SECRET,
  timestamp?: number,
): string {
  return Stripe.webhooks.generateTestHeaderString({ payload, secret, timestamp });
}

interface EventOptions {
  id?: string;
  orderId?: string;
  type?: string;
  paymentStatus?: string;
  sessionId?: string;
  paymentIntentId?: string;
  livemode?: boolean;
}

export function stripeEvent(options: EventOptions = {}): Stripe.Event {
  const orderId = options.orderId;
  const type = options.type ?? 'checkout.session.completed';
  const objectId =
    type === 'payment_intent.payment_failed'
      ? (options.paymentIntentId ?? 'pi_test_123')
      : (options.sessionId ?? 'cs_test_123');

  return {
    id: options.id ?? `evt_${randomUUID()}`,
    object: 'event',
    api_version: '2024-06-20',
    created: Math.floor(Date.now() / 1000),
    livemode: options.livemode ?? false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type,
    data: {
      object: {
        id: objectId,
        object: type.startsWith('payment_intent') ? 'payment_intent' : 'checkout.session',
        metadata: orderId ? { orderId } : {},
        client_reference_id: orderId ?? null,
        payment_status: options.paymentStatus ?? 'paid',
        payment_intent: options.paymentIntentId ?? 'pi_test_123',
        status: type === 'checkout.session.expired' ? 'expired' : 'complete',
        customer_details: { email: 'person@example.com' },
      },
    },
  } as unknown as Stripe.Event;
}

export function postSigned(
  app: INestApplication,
  event: Stripe.Event,
  secret = TEST_WEBHOOK_SECRET,
): request.Test {
  const payload = JSON.stringify(event);
  return request(app.getHttpServer())
    .post('/webhooks/stripe')
    .set('Content-Type', 'application/json')
    .set('Stripe-Signature', signPayload(payload, secret))
    .send(payload);
}

export interface EventRow {
  stripe_event_id: string;
  type: string;
  status: string;
  attempts: number;
  outcome: string | null;
  last_error: string | null;
  order_id: string | null;
  payload: StoredEvent;
  next_attempt_at: Date | string;
}

export async function eventRow(app: INestApplication, stripeEventId: string): Promise<EventRow> {
  const rows = (await app.get(DataSource).query(
    `SELECT stripe_event_id, type, status, attempts, outcome, last_error, order_id, payload, next_attempt_at
     FROM processed_events WHERE stripe_event_id = $1`,
    [stripeEventId],
  )) as EventRow[];
  if (rows.length !== 1) {
    throw new Error(`Expected one inbox row for ${stripeEventId}, found ${rows.length}`);
  }
  return rows[0];
}

export async function makeDue(app: INestApplication, stripeEventId: string): Promise<void> {
  await app
    .get(DataSource)
    .query(
      `UPDATE processed_events SET next_attempt_at = now() - interval '1 second' WHERE stripe_event_id = $1`,
      [stripeEventId],
    );
}
