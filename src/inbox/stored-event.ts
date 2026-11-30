import type Stripe from 'stripe';
import { OrderStatus } from '../orders/order-status';

export interface StoredEventObject {
  id?: string;
  object?: string;
  metadata?: Record<string, string>;
  payment_status?: string;
  payment_intent?: string | null;
  status?: string;
  client_reference_id?: string | null;
}

export interface StoredEvent {
  id: string;
  type: string;
  created: number;
  data: {
    object: StoredEventObject;
  };
}

const HANDLED_EVENT_TYPES = [
  'checkout.session.completed',
  'payment_intent.payment_failed',
  'checkout.session.expired',
] as const;

type HandledEventType = (typeof HANDLED_EVENT_TYPES)[number];

export type IgnoreReason =
  | 'unhandled_event_type'
  | 'missing_order_reference'
  | 'payment_not_collected'
  | 'invalid_transition';

export type MappedEvent =
  | {
      action: 'ignore';
      reason: Exclude<IgnoreReason, 'invalid_transition'>;
      orderId: string | null;
    }
  | {
      action: 'transition';
      to: OrderStatus;
      orderId: string;
      checkoutSessionId: string | null;
      paymentIntentId: string | null;
    };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function toStoredEvent(event: Stripe.Event): StoredEvent {
  const source = event.data.object as unknown as Record<string, unknown>;
  return {
    id: event.id,
    type: event.type,
    created: event.created,
    data: {
      object: {
        id: typeof source.id === 'string' ? source.id : undefined,
        object: typeof source.object === 'string' ? source.object : undefined,
        metadata: readMetadata(source.metadata),
        payment_status:
          typeof source.payment_status === 'string' ? source.payment_status : undefined,
        payment_intent: readPaymentIntentId(source.payment_intent),
        status: typeof source.status === 'string' ? source.status : undefined,
        client_reference_id:
          typeof source.client_reference_id === 'string' ? source.client_reference_id : null,
      },
    },
  };
}

export function mapStoredEvent(stored: StoredEvent): MappedEvent {
  if (!isHandledEventType(stored.type)) {
    return { action: 'ignore', reason: 'unhandled_event_type', orderId: null };
  }
  return mapHandledEvent(stored.type, stored);
}

function mapHandledEvent(type: HandledEventType, stored: StoredEvent): MappedEvent {
  switch (type) {
    case 'checkout.session.completed':
      return mapCheckoutCompleted(stored);
    case 'payment_intent.payment_failed':
      return mapPaymentFailed(stored);
    case 'checkout.session.expired':
      return mapCheckoutExpired(stored);
    default: {
      const unexpected: never = type;
      throw new Error(`Unexpected Stripe event type: ${String(unexpected)}`);
    }
  }
}

function mapCheckoutCompleted(stored: StoredEvent): MappedEvent {
  const object = stored.data.object;
  const orderId = readOrderId(object);
  if (!orderId) {
    return { action: 'ignore', reason: 'missing_order_reference', orderId: null };
  }
  if (object.payment_status !== 'paid' && object.payment_status !== 'no_payment_required') {
    return { action: 'ignore', reason: 'payment_not_collected', orderId };
  }
  return {
    action: 'transition',
    to: OrderStatus.Paid,
    orderId,
    checkoutSessionId: object.id ?? null,
    paymentIntentId: object.payment_intent ?? null,
  };
}

function mapPaymentFailed(stored: StoredEvent): MappedEvent {
  const object = stored.data.object;
  const orderId = readOrderId(object);
  if (!orderId) {
    return { action: 'ignore', reason: 'missing_order_reference', orderId: null };
  }
  return {
    action: 'transition',
    to: OrderStatus.Failed,
    orderId,
    checkoutSessionId: null,
    paymentIntentId: object.id ?? null,
  };
}

function mapCheckoutExpired(stored: StoredEvent): MappedEvent {
  const object = stored.data.object;
  const orderId = readOrderId(object);
  if (!orderId) {
    return { action: 'ignore', reason: 'missing_order_reference', orderId: null };
  }
  return {
    action: 'transition',
    to: OrderStatus.Canceled,
    orderId,
    checkoutSessionId: object.id ?? null,
    paymentIntentId: object.payment_intent ?? null,
  };
}

export function readOrderId(object: StoredEventObject): string | null {
  const fromMetadata = object.metadata?.orderId;
  if (fromMetadata && UUID_PATTERN.test(fromMetadata)) {
    return fromMetadata;
  }
  if (object.client_reference_id && UUID_PATTERN.test(object.client_reference_id)) {
    return object.client_reference_id;
  }
  return null;
}

function isHandledEventType(type: string): type is HandledEventType {
  return (HANDLED_EVENT_TYPES as readonly string[]).includes(type);
}

function readMetadata(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const metadata: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') {
      metadata[key] = entry;
    }
  }
  return metadata;
}

function readPaymentIntentId(value: unknown): string | null {
  if (typeof value === 'string') {
    return value;
  }
  if (value && typeof value === 'object' && 'id' in value && typeof value.id === 'string') {
    return value.id;
  }
  return null;
}
