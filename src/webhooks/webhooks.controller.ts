import { BadRequestException, Controller, Headers, HttpCode, Post, RawBody } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { InboxService } from '../inbox/inbox.service';
import { StripeSignatureService } from './stripe-signature.service';

class WebhookAckDto {
  @ApiProperty({ example: true })
  received!: true;

  @ApiProperty({
    description: 'True when this Stripe event id was already stored.',
  })
  duplicate!: boolean;
}

@ApiTags('webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(
    private readonly signatures: StripeSignatureService,
    private readonly inbox: InboxService,
  ) {}

  @Post('stripe')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Accept a Stripe webhook after verifying the signature against the raw body',
  })
  @ApiHeader({ name: 'Stripe-Signature', required: true })
  @ApiOkResponse({ type: WebhookAckDto })
  async receive(
    @RawBody() rawBody: Buffer | undefined,
    @Headers('stripe-signature') signature?: string | string[],
  ): Promise<WebhookAckDto> {
    const event = this.signatures.constructEvent(rawBody, signature);
    if (event.livemode) {
      throw new BadRequestException('Live mode events are not accepted');
    }
    const result = await this.inbox.receive(event);
    return { received: true, duplicate: result.duplicate };
  }
}
