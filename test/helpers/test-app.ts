import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { CHECKOUT_CLIENT, type CheckoutClient } from '../../src/payments/checkout-client';
import { setupHttpApp } from '../../src/setup-app';

export function checkoutDouble(): CheckoutClient & {
  createSession: jest.Mock;
} {
  return {
    createSession: jest.fn().mockResolvedValue({
      id: 'cs_test_123',
      url: 'https://checkout.stripe.com/c/pay/cs_test_123',
      paymentIntentId: 'pi_test_123',
    }),
  };
}

export async function createTestApp(
  checkout: CheckoutClient = checkoutDouble(),
): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(CHECKOUT_CLIENT)
    .useValue(checkout)
    .compile();

  const app = moduleRef.createNestApplication({ rawBody: true });
  setupHttpApp(app);
  await app.init();
  return app;
}

export async function resetDatabase(app: INestApplication): Promise<void> {
  await app
    .get(DataSource)
    .query('TRUNCATE TABLE processed_events, orders RESTART IDENTITY CASCADE');
}
