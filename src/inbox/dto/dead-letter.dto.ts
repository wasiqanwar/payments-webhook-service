import { ApiProperty } from '@nestjs/swagger';
import { ProcessedEvent } from '../processed-event.entity';
import type { StoredEvent } from '../stored-event';

export class DeadLetterDto {
  @ApiProperty()
  stripeEventId!: string;

  @ApiProperty()
  type!: string;

  @ApiProperty()
  attempts!: number;

  @ApiProperty({ nullable: true })
  lastError!: string | null;

  @ApiProperty({ nullable: true })
  outcome!: string | null;

  @ApiProperty({ nullable: true, format: 'uuid' })
  orderId!: string | null;

  @ApiProperty({ nullable: true })
  correlationId!: string | null;

  @ApiProperty({
    description: 'Reduced event projection. Customer fields from Stripe are not stored.',
  })
  payload!: StoredEvent;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export function toDeadLetter(event: ProcessedEvent): DeadLetterDto {
  return {
    stripeEventId: event.stripeEventId,
    type: event.type,
    attempts: event.attempts,
    lastError: event.lastError,
    outcome: event.outcome,
    orderId: event.orderId,
    correlationId: event.correlationId,
    payload: event.payload,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
  };
}
