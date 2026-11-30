import { ApiProperty } from '@nestjs/swagger';
import { Order } from '../order.entity';
import { OrderStatus } from '../order-status';

export class OrderResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'blue-notebook' })
  sku!: string;

  @ApiProperty({ example: 'Blue Notebook' })
  productName!: string;

  @ApiProperty({
    example: 1200,
    description: 'Amount in the smallest currency unit. 1200 usd is 12.00 USD.',
  })
  amount!: number;

  @ApiProperty({ example: 'usd' })
  currency!: string;

  @ApiProperty({ enum: OrderStatus })
  status!: OrderStatus;

  @ApiProperty({ nullable: true, example: 'cs_test_123' })
  stripeCheckoutSessionId!: string | null;

  @ApiProperty({ nullable: true, example: 'pi_test_123' })
  stripePaymentIntentId!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class CreateOrderResponseDto extends OrderResponseDto {
  @ApiProperty({ example: 'https://checkout.stripe.com/c/pay/cs_test_123' })
  checkoutUrl!: string;
}

export function toOrderResponse(order: Order): OrderResponseDto {
  return {
    id: order.id,
    sku: order.sku,
    productName: order.productName,
    amount: order.amount,
    currency: order.currency,
    status: order.status,
    stripeCheckoutSessionId: order.stripeCheckoutSessionId,
    stripePaymentIntentId: order.stripePaymentIntentId,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}
