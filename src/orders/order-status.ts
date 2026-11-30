export enum OrderStatus {
  AwaitingPayment = 'awaiting_payment',
  Paid = 'paid',
  Failed = 'failed',
  Canceled = 'canceled',
}

export class InvalidOrderTransitionError extends Error {
  constructor(
    readonly from: OrderStatus,
    readonly to: OrderStatus,
  ) {
    super(`Refused order transition from ${from} to ${to}`);
    this.name = 'InvalidOrderTransitionError';
  }
}

function allowedTargets(from: OrderStatus): readonly OrderStatus[] {
  switch (from) {
    case OrderStatus.AwaitingPayment:
      return [OrderStatus.Paid, OrderStatus.Failed, OrderStatus.Canceled];
    case OrderStatus.Failed:
      return [OrderStatus.Paid];
    case OrderStatus.Paid:
    case OrderStatus.Canceled:
      return [];
    default: {
      const unexpected: never = from;
      throw new Error(`Unexpected order status: ${String(unexpected)}`);
    }
  }
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!allowedTargets(from).includes(to)) {
    throw new InvalidOrderTransitionError(from, to);
  }
}
