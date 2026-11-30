import { Module } from '@nestjs/common';
import { InboxModule } from '../inbox/inbox.module';
import { StripeSignatureService } from './stripe-signature.service';
import { WebhooksController } from './webhooks.controller';

@Module({
  imports: [InboxModule],
  controllers: [WebhooksController],
  providers: [StripeSignatureService],
})
export class WebhooksModule {}
