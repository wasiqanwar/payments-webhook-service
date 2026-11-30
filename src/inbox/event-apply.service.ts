import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Order } from '../orders/order.entity';
import { InvalidOrderTransitionError, OrderStatus, assertTransition } from '../orders/order-status';
import { ProcessedEvent } from './processed-event.entity';
import { mapStoredEvent, type IgnoreReason } from './stored-event';

export class RetryableEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RetryableEventError';
  }
}

export type ApplyOutcome =
  | { kind: 'applied'; orderId: string; toStatus: OrderStatus }
  | { kind: 'ignored'; reason: IgnoreReason; orderId: string | null };

export function outcomeLabel(outcome: ApplyOutcome): string {
  if (outcome.kind === 'applied') {
    return `applied:${outcome.toStatus}`;
  }
  return `ignored:${outcome.reason}`;
}

@Injectable()
export class EventApplyService {
  async apply(manager: EntityManager, event: ProcessedEvent): Promise<ApplyOutcome> {
    const mapped = mapStoredEvent(event.payload);
    if (mapped.action === 'ignore') {
      return { kind: 'ignored', reason: mapped.reason, orderId: mapped.orderId };
    }

    const order = await manager
      .createQueryBuilder(Order, 'ord')
      .setLock('pessimistic_write')
      .where('ord.id = :id', { id: mapped.orderId })
      .getOne();
    if (!order) {
      throw new RetryableEventError(`Order ${mapped.orderId} was not found`);
    }

    try {
      assertTransition(order.status, mapped.to);
    } catch (error) {
      if (error instanceof InvalidOrderTransitionError) {
        return { kind: 'ignored', reason: 'invalid_transition', orderId: order.id };
      }
      throw error;
    }

    order.status = mapped.to;
    if (mapped.checkoutSessionId) {
      order.stripeCheckoutSessionId = mapped.checkoutSessionId;
    }
    if (mapped.paymentIntentId) {
      order.stripePaymentIntentId = mapped.paymentIntentId;
    }
    await manager.save(order);
    return { kind: 'applied', orderId: order.id, toStatus: mapped.to };
  }
}
