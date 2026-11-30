import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../orders/order.entity';
import { EventApplyService } from './event-apply.service';
import { InboxController } from './inbox.controller';
import { InboxService } from './inbox.service';
import { InboxWorker } from './inbox.worker';
import { ProcessedEvent } from './processed-event.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ProcessedEvent, Order])],
  controllers: [InboxController],
  providers: [InboxService, InboxWorker, EventApplyService],
  exports: [InboxService, InboxWorker],
})
export class InboxModule {}
