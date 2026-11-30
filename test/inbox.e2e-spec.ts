import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppLogger } from '../src/common/logger';
import { InboxWorker } from '../src/inbox/inbox.worker';
import { checkoutDouble, createTestApp, resetDatabase } from './helpers/test-app';
import { eventRow, makeDue, postSigned, stripeEvent } from './helpers/stripe-events';

describe('inbox apply, replay, and dead letter', () => {
  let app: INestApplication;
  const checkout = checkoutDouble();

  beforeAll(async () => {
    app = await createTestApp(checkout);
  });

  beforeEach(async () => {
    checkout.createSession.mockClear();
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  async function createOrder(): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/orders')
      .send({ sku: 'desk-lamp' })
      .expect(201);
    return response.body.id as string;
  }

  it('applies a checkout completion once when the same event is delivered twice', async () => {
    const orderId = await createOrder();
    const event = stripeEvent({ orderId, id: 'evt_once' });

    const first = await postSigned(app, event).expect(200);
    const second = await postSigned(app, event).expect(200);
    expect(first.body.duplicate).toBe(false);
    expect(second.body.duplicate).toBe(true);

    const worker = app.get(InboxWorker);
    expect(await worker.processNext()).toMatchObject({ claimed: true, failed: false });
    expect(await worker.processNext()).toEqual({ claimed: false });

    const order = await request(app.getHttpServer()).get(`/orders/${orderId}`).expect(200);
    expect(order.body.status).toBe('paid');
    expect(order.body.stripePaymentIntentId).toBe('pi_test_123');

    const row = await eventRow(app, event.id);
    expect(row.status).toBe('processed');
    expect(row.outcome).toBe('applied:paid');
    expect(row.attempts).toBe(1);

    const count = (await app
      .get(DataSource)
      .query('SELECT count(*)::int AS count FROM processed_events')) as Array<{ count: number }>;
    expect(Number(count[0].count)).toBe(1);
  });

  it('treats concurrent deliveries of one event id as a single row', async () => {
    const orderId = await createOrder();
    const event = stripeEvent({ orderId, id: 'evt_race' });
    const [left, right] = await Promise.all([postSigned(app, event), postSigned(app, event)]);
    const duplicates = [left.body.duplicate, right.body.duplicate].sort();
    expect(left.status).toBe(200);
    expect(right.status).toBe(200);
    expect(duplicates).toEqual([false, true]);

    const count = (await app
      .get(DataSource)
      .query('SELECT count(*)::int AS count FROM processed_events')) as Array<{ count: number }>;
    expect(Number(count[0].count)).toBe(1);
  });

  it('stores an unknown event type and does not change the order', async () => {
    const orderId = await createOrder();
    const event = stripeEvent({ orderId, type: 'customer.created', id: 'evt_unknown' });
    await postSigned(app, event).expect(200);
    await app.get(InboxWorker).processNext();

    const row = await eventRow(app, event.id);
    expect(row.status).toBe('processed');
    expect(row.outcome).toBe('ignored:unhandled_event_type');
    const order = await request(app.getHttpServer()).get(`/orders/${orderId}`).expect(200);
    expect(order.body.status).toBe('awaiting_payment');
  });

  it('refuses an invalid transition and leaves the order unchanged', async () => {
    const orderId = await createOrder();
    const expired = stripeEvent({
      orderId,
      type: 'checkout.session.expired',
      id: 'evt_expired',
    });
    await postSigned(app, expired).expect(200);
    await app.get(InboxWorker).processNext();

    const paid = stripeEvent({ orderId, id: 'evt_too_late' });
    await postSigned(app, paid).expect(200);
    await app.get(InboxWorker).processNext();

    const order = await request(app.getHttpServer()).get(`/orders/${orderId}`).expect(200);
    expect(order.body.status).toBe('canceled');
    const row = await eventRow(app, paid.id);
    expect(row.status).toBe('processed');
    expect(row.outcome).toBe('ignored:invalid_transition');
  });

  it('allows a later success event after a payment failure', async () => {
    const orderId = await createOrder();
    const failed = stripeEvent({
      orderId,
      type: 'payment_intent.payment_failed',
      id: 'evt_failed',
    });
    const paid = stripeEvent({ orderId, id: 'evt_recovered' });
    await postSigned(app, failed).expect(200);
    await app.get(InboxWorker).processNext();
    await postSigned(app, paid).expect(200);
    await app.get(InboxWorker).processNext();

    const order = await request(app.getHttpServer()).get(`/orders/${orderId}`).expect(200);
    expect(order.body.status).toBe('paid');
  });

  it('refuses to mark a paid order failed when a different failure event arrives', async () => {
    const orderId = await createOrder();
    await postSigned(app, stripeEvent({ orderId, id: 'evt_paid_first' })).expect(200);
    await app.get(InboxWorker).processNext();
    await postSigned(
      app,
      stripeEvent({ orderId, type: 'payment_intent.payment_failed', id: 'evt_failed_late' }),
    ).expect(200);
    await app.get(InboxWorker).processNext();

    const order = await request(app.getHttpServer()).get(`/orders/${orderId}`).expect(200);
    expect(order.body.status).toBe('paid');
    expect((await eventRow(app, 'evt_failed_late')).outcome).toBe('ignored:invalid_transition');
  });

  it('dead-letters a handler that keeps failing, then accepts a replay', async () => {
    const warn = jest.spyOn(app.get(AppLogger), 'warn');
    const missingOrderId = '33333333-3333-4333-8333-333333333333';
    const event = stripeEvent({ orderId: missingOrderId, id: 'evt_missing_order' });
    await postSigned(app, event).expect(200);

    const worker = app.get(InboxWorker);
    const first = await worker.processNext();
    expect(first).toMatchObject({ claimed: true, failed: true });
    const afterFirst = await eventRow(app, event.id);
    expect(afterFirst.status).toBe('pending');
    expect(afterFirst.attempts).toBe(1);
    expect(afterFirst.last_error).toContain(missingOrderId);
    const delayMs = new Date(afterFirst.next_attempt_at).getTime() - Date.now();
    expect(delayMs).toBeGreaterThan(8_000);
    expect(delayMs).toBeLessThan(15_000);

    for (let attempt = 2; attempt <= 5; attempt += 1) {
      await makeDue(app, event.id);
      await worker.processNext();
    }

    const dead = await eventRow(app, event.id);
    expect(dead.status).toBe('dead_lettered');
    expect(dead.attempts).toBe(5);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'inbox.dead_lettered',
        stripeEventId: event.id,
        attempt: 5,
        outcome: 'dead_lettered',
      }),
    );

    const listed = await request(app.getHttpServer()).get('/inbox/dead-letters').expect(200);
    expect(listed.body).toEqual([
      expect.objectContaining({
        stripeEventId: event.id,
        attempts: 5,
        type: 'checkout.session.completed',
      }),
    ]);
    expect(JSON.stringify(listed.body)).not.toContain('person@example.com');

    await request(app.getHttpServer()).post(`/inbox/dead-letters/${event.id}/replay`).expect(200);
    const replayed = await eventRow(app, event.id);
    expect(replayed.status).toBe('pending');
    expect(replayed.attempts).toBe(0);
    expect(replayed.last_error).toBeNull();

    await worker.processNext();
    const retried = await eventRow(app, event.id);
    expect(retried.status).toBe('pending');
    expect(retried.attempts).toBe(1);
  });

  it('lets only one worker apply an event when two run at once', async () => {
    const orderId = await createOrder();
    const event = stripeEvent({ orderId, id: 'evt_workers' });
    await postSigned(app, event).expect(200);

    const worker = app.get(InboxWorker);
    const [left, right] = await Promise.all([worker.processNext(), worker.processNext()]);
    const claimed = [left, right].filter((result) => result.claimed);
    expect(claimed).toHaveLength(1);

    const order = await request(app.getHttpServer()).get(`/orders/${orderId}`).expect(200);
    expect(order.body.status).toBe('paid');
    expect((await eventRow(app, event.id)).attempts).toBe(1);
  });

  it('does not replay an event that is not dead-lettered', async () => {
    const orderId = await createOrder();
    const event = stripeEvent({ orderId, id: 'evt_not_dead' });
    await postSigned(app, event).expect(200);
    await app.get(InboxWorker).processNext();
    await request(app.getHttpServer()).post(`/inbox/dead-letters/${event.id}/replay`).expect(409);
  });
});
