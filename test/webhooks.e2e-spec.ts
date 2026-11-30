import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp, resetDatabase } from './helpers/test-app';
import {
  TEST_WEBHOOK_SECRET,
  eventRow,
  postSigned,
  signPayload,
  stripeEvent,
} from './helpers/stripe-events';

describe('Stripe webhook signature', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects a missing signature and stores nothing', async () => {
    const payload = JSON.stringify(stripeEvent());
    await request(app.getHttpServer())
      .post('/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .send(payload)
      .expect(400);

    const rows = await app.get(DataSource).query('SELECT id FROM processed_events');
    expect(rows).toEqual([]);
  });

  it('rejects a signature signed with the wrong secret', async () => {
    const event = stripeEvent();
    const payload = JSON.stringify(event);
    await request(app.getHttpServer())
      .post('/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', signPayload(payload, 'whsec_wrong_secret'))
      .send(payload)
      .expect(400);

    const rows = await app.get(DataSource).query('SELECT id FROM processed_events');
    expect(rows).toEqual([]);
  });

  it('rejects a stale signature', async () => {
    const event = stripeEvent();
    const payload = JSON.stringify(event);
    const header = signPayload(
      payload,
      TEST_WEBHOOK_SECRET,
      Math.floor(Date.now() / 1000) - 60 * 60,
    );
    await request(app.getHttpServer())
      .post('/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', header)
      .send(payload)
      .expect(400);
  });

  it('rejects a body that does not match the signature', async () => {
    const payload = JSON.stringify(stripeEvent());
    const header = signPayload(payload);
    const tampered = payload.replace('checkout.session.completed', 'payment_intent.payment_failed');
    await request(app.getHttpServer())
      .post('/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', header)
      .send(tampered)
      .expect(400);
  });

  it('stores a valid test-mode event and refuses a live-mode event', async () => {
    const event = stripeEvent({ orderId: '22222222-2222-4222-8222-222222222222' });
    const response = await postSigned(app, event).expect(200);
    expect(response.body).toEqual({ received: true, duplicate: false });

    const row = await eventRow(app, event.id);
    expect(row.status).toBe('pending');
    expect(JSON.stringify(row.payload)).not.toContain('person@example.com');

    const live = stripeEvent({ livemode: true });
    await postSigned(app, live).expect(400);
    const count = (await app
      .get(DataSource)
      .query('SELECT count(*)::int AS count FROM processed_events')) as Array<{ count: number }>;
    expect(Number(count[0].count)).toBe(1);
  });
});
