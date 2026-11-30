import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { checkoutDouble, createTestApp, resetDatabase } from './helpers/test-app';

describe('Orders', () => {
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
    await app?.close();
  });

  it('creates an awaiting_payment order and a Checkout Session for a catalog sku', async () => {
    const response = await request(app.getHttpServer())
      .post('/orders')
      .send({ sku: 'blue-notebook' })
      .expect(201);

    expect(response.body).toMatchObject({
      sku: 'blue-notebook',
      productName: 'Blue Notebook',
      amount: 1200,
      currency: 'usd',
      status: 'awaiting_payment',
      checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_123',
      stripeCheckoutSessionId: 'cs_test_123',
      stripePaymentIntentId: 'pi_test_123',
    });

    const params = checkout.createSession.mock.calls[0][0] as {
      client_reference_id: string;
      metadata: { orderId: string; sku: string };
      payment_intent_data: { metadata: { orderId: string } };
      line_items: Array<{ price_data: { currency: string; unit_amount: number } }>;
    };
    expect(params.client_reference_id).toBe(response.body.id);
    expect(params.metadata).toEqual({ orderId: response.body.id, sku: 'blue-notebook' });
    expect(params.payment_intent_data.metadata.orderId).toBe(response.body.id);
    expect(params.line_items[0].price_data).toMatchObject({ currency: 'usd', unit_amount: 1200 });

    const fetched = await request(app.getHttpServer())
      .get(`/orders/${response.body.id}`)
      .expect(200);
    expect(fetched.body.status).toBe('awaiting_payment');
    expect(fetched.body.checkoutUrl).toBeUndefined();
  });

  it('rejects an unknown sku and a client-supplied amount', async () => {
    await request(app.getHttpServer()).post('/orders').send({ sku: 'not-a-product' }).expect(400);
    await request(app.getHttpServer())
      .post('/orders')
      .send({ sku: 'desk-lamp', amount: 1 })
      .expect(400);
    expect(checkout.createSession).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown order id', async () => {
    await request(app.getHttpServer())
      .get('/orders/00000000-0000-4000-8000-000000000001')
      .expect(404);
  });

  it('removes the order when Checkout Session creation fails', async () => {
    checkout.createSession.mockRejectedValueOnce(new Error('Invalid API Key provided'));

    const response = await request(app.getHttpServer())
      .post('/orders')
      .send({ sku: 'ceramic-mug' })
      .expect(502);

    expect(response.body.message).toBe('Could not create a Stripe Checkout Session');
    expect(JSON.stringify(response.body)).not.toContain('sk_');
    const rows = await app.get(DataSource).query('SELECT id FROM orders');
    expect(rows).toEqual([]);
  });
});
