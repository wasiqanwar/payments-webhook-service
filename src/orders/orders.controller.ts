import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateOrderDto } from './dto/create-order.dto';
import {
  CreateOrderResponseDto,
  OrderResponseDto,
  toOrderResponse,
} from './dto/order-response.dto';
import { OrdersService } from './orders.service';

@ApiTags('orders')
@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post('orders')
  @ApiOperation({
    summary: 'Create an order and a Stripe test-mode Checkout Session',
  })
  @ApiCreatedResponse({ type: CreateOrderResponseDto })
  async create(@Body() body: CreateOrderDto): Promise<CreateOrderResponseDto> {
    const created = await this.orders.create(body.sku);
    return {
      ...toOrderResponse(created.order),
      checkoutUrl: created.checkoutUrl,
    };
  }

  @Get('orders/:id')
  @ApiOperation({ summary: 'Fetch an order and its payment status' })
  @ApiOkResponse({ type: OrderResponseDto })
  async get(@Param('id', new ParseUUIDPipe()) id: string): Promise<OrderResponseDto> {
    return toOrderResponse(await this.orders.getById(id));
  }

  @Get('checkout/success')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @ApiOperation({
    summary: 'Landing page after Checkout. Payment status still comes from the webhook.',
  })
  success(): string {
    return 'Payment submitted. The order is marked paid only after a verified webhook is applied.';
  }

  @Get('checkout/cancel')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @ApiOperation({ summary: 'Landing page when the customer cancels Checkout' })
  cancel(): string {
    return 'Checkout was canceled. The order stays awaiting payment until a webhook says otherwise.';
  }
}
