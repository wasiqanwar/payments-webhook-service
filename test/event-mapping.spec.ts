import type Stripe from 'stripe';
import { OrderStatus } from '../src/orders/order-status';
import { mapStoredEvent, toStoredEvent } from '../src/inbox/stored-event';

const orderId = '11111111-1111-4111-8111-111111111111';

function event(partial: Record<string, unknown>): Stripe.Event {
  return partial as unknown as Stripe.Event;
}

describe('toStoredEvent', () => {
  it('keeps the fields the state machine needs and drops customer details', () => {
    const stored = toStoredEvent(
      event({
        id: 'evt_1',
        type: 'checkout.session.completed',
        created: 100,
        data: {
          object: {
            id: 'cs_1',
            object: 'checkout.session',
            metadata: { orderId },
            client_reference_id: orderId,
            payment_status: 'paid',
            payment_intent: { id: 'pi_1', object: 'payment_intent' },
            status: 'complete',
            customer_details: { email: 'person@example.com', name: 'Ada' },
            customer_email: 'person@example.com',
          },
        },
      }),
    );

    expect(stored.data.object).toEqual({
      id: 'cs_1',
      object: 'checkout.session',
      metadata: { orderId },
      client_reference_id: orderId,
      payment_status: 'paid',
      payment_intent: 'pi_1',
      status: 'complete',
    });
    expect(JSON.stringify(stored)).not.toContain('person@example.com');
    expect(JSON.stringify(stored)).not.toContain('customer_details');
  });
});

describe('mapStoredEvent', () => {
  it('maps a paid checkout session to paid', () => {
    const mapped = mapStoredEvent({
      id: 'evt_1',
      type: 'checkout.session.completed',
      created: 1,
      data: {
        object: {
          id: 'cs_1',
          payment_status: 'paid',
          payment_intent: 'pi_1',
          metadata: { orderId },
        },
      },
    });

    expect(mapped).toEqual({
      action: 'transition',
      to: OrderStatus.Paid,
      orderId,
      checkoutSessionId: 'cs_1',
      paymentIntentId: 'pi_1',
    });
  });

  it('does not treat an unpaid completion as paid', () => {
    const mapped = mapStoredEvent({
      id: 'evt_1',
      type: 'checkout.session.completed',
      created: 1,
      data: { object: { id: 'cs_1', payment_status: 'unpaid', metadata: { orderId } } },
    });
    expect(mapped).toMatchObject({ action: 'ignore', reason: 'payment_not_collected', orderId });
  });

  it('maps payment failure and session expiry', () => {
    expect(
      mapStoredEvent({
        id: 'evt_2',
        type: 'payment_intent.payment_failed',
        created: 1,
        data: { object: { id: 'pi_2', metadata: { orderId } } },
      }),
    ).toMatchObject({ action: 'transition', to: OrderStatus.Failed, paymentIntentId: 'pi_2' });

    expect(
      mapStoredEvent({
        id: 'evt_3',
        type: 'checkout.session.expired',
        created: 1,
        data: { object: { id: 'cs_3', client_reference_id: orderId } },
      }),
    ).toMatchObject({ action: 'transition', to: OrderStatus.Canceled, checkoutSessionId: 'cs_3' });
  });

  it('ignores unknown event types and events with no order id', () => {
    expect(
      mapStoredEvent({
        id: 'evt_4',
        type: 'customer.created',
        created: 1,
        data: { object: { id: 'cus_1' } },
      }),
    ).toEqual({ action: 'ignore', reason: 'unhandled_event_type', orderId: null });

    expect(
      mapStoredEvent({
        id: 'evt_5',
        type: 'checkout.session.completed',
        created: 1,
        data: {
          object: { id: 'cs_5', payment_status: 'paid', metadata: { orderId: 'not-a-uuid' } },
        },
      }),
    ).toEqual({ action: 'ignore', reason: 'missing_order_reference', orderId: null });
  });
});
