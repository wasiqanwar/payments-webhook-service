import {
  OrderStatus,
  InvalidOrderTransitionError,
  assertTransition,
} from '../src/orders/order-status';

describe('order state machine', () => {
  const legal: Array<[OrderStatus, OrderStatus]> = [
    [OrderStatus.AwaitingPayment, OrderStatus.Paid],
    [OrderStatus.AwaitingPayment, OrderStatus.Failed],
    [OrderStatus.AwaitingPayment, OrderStatus.Canceled],
    [OrderStatus.Failed, OrderStatus.Paid],
  ];

  const illegal: Array<[OrderStatus, OrderStatus]> = [
    [OrderStatus.AwaitingPayment, OrderStatus.AwaitingPayment],
    [OrderStatus.Failed, OrderStatus.Failed],
    [OrderStatus.Failed, OrderStatus.Canceled],
    [OrderStatus.Failed, OrderStatus.AwaitingPayment],
    [OrderStatus.Paid, OrderStatus.Paid],
    [OrderStatus.Paid, OrderStatus.Failed],
    [OrderStatus.Paid, OrderStatus.Canceled],
    [OrderStatus.Paid, OrderStatus.AwaitingPayment],
    [OrderStatus.Canceled, OrderStatus.Canceled],
    [OrderStatus.Canceled, OrderStatus.Paid],
    [OrderStatus.Canceled, OrderStatus.Failed],
    [OrderStatus.Canceled, OrderStatus.AwaitingPayment],
  ];

  it.each(legal)('allows %s -> %s', (from, to) => {
    expect(() => assertTransition(from, to)).not.toThrow();
  });

  it.each(illegal)('refuses %s -> %s', (from, to) => {
    expect(() => assertTransition(from, to)).toThrow(InvalidOrderTransitionError);
  });
});
