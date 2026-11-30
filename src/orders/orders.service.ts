import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import type Stripe from 'stripe';
import { Repository } from 'typeorm';
import { AppLogger } from '../common/logger';
import type { AppConfig } from '../config/env';
import { APP_CONFIG } from '../config/tokens';
import { CHECKOUT_CLIENT, type CheckoutClient } from '../payments/checkout-client';
import { findProduct } from './catalog';
import { Order } from './order.entity';
import { OrderStatus } from './order-status';

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @Inject(CHECKOUT_CLIENT) private readonly checkout: CheckoutClient,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly logger: AppLogger,
  ) {}

  async create(sku: string): Promise<{ order: Order; checkoutUrl: string }> {
    const product = findProduct(sku);
    if (!product) {
      throw new BadRequestException(`Unknown sku: ${sku}`);
    }

    const order = await this.orders.save(
      this.orders.create({
        id: randomUUID(),
        sku: product.sku,
        productName: product.name,
        amount: product.amount,
        currency: product.currency,
        status: OrderStatus.AwaitingPayment,
        stripeCheckoutSessionId: null,
        stripePaymentIntentId: null,
      }),
    );

    try {
      const session = await this.checkout.createSession(this.sessionParams(order));
      order.stripeCheckoutSessionId = session.id;
      order.stripePaymentIntentId = session.paymentIntentId;
      const saved = await this.orders.save(order);
      this.logger.log({
        event: 'order.created',
        orderId: saved.id,
        outcome: saved.status,
        sku: saved.sku,
        stripeCheckoutSessionId: saved.stripeCheckoutSessionId,
      });
      return { order: saved, checkoutUrl: session.url };
    } catch (error) {
      try {
        await this.orders.delete(order.id);
      } catch (deleteError) {
        this.logger.error({
          event: 'order.checkout_failed',
          orderId: order.id,
          outcome: 'delete_failed',
          err: deleteError instanceof Error ? deleteError.message : 'unknown error',
        });
      }
      this.logger.error({
        event: 'order.checkout_failed',
        orderId: order.id,
        outcome: 'removed',
        err: error instanceof Error ? error.message : 'unknown error',
      });
      throw new BadGatewayException('Could not create a Stripe Checkout Session');
    }
  }

  async getById(id: string): Promise<Order> {
    const order = await this.orders.findOneBy({ id });
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    return order;
  }

  private sessionParams(order: Order): Stripe.Checkout.SessionCreateParams {
    return {
      mode: 'payment',
      client_reference_id: order.id,
      success_url: this.config.stripeSuccessUrl,
      cancel_url: this.config.stripeCancelUrl,
      metadata: {
        orderId: order.id,
        sku: order.sku,
      },
      payment_intent_data: {
        metadata: {
          orderId: order.id,
          sku: order.sku,
        },
      },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: order.currency,
            unit_amount: order.amount,
            product_data: {
              name: order.productName,
            },
          },
        },
      ],
    };
  }
}
