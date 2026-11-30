import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import type Stripe from 'stripe';
import { Repository } from 'typeorm';
import { currentCorrelationId } from '../common/correlation';
import { AppLogger } from '../common/logger';
import { InboxStatus } from './inbox-status';
import { isUniqueViolation } from './pg-errors';
import { ProcessedEvent } from './processed-event.entity';
import { toStoredEvent } from './stored-event';

@Injectable()
export class InboxService {
  constructor(
    @InjectRepository(ProcessedEvent)
    private readonly events: Repository<ProcessedEvent>,
    private readonly logger: AppLogger,
  ) {}

  async receive(event: Stripe.Event): Promise<{ duplicate: boolean }> {
    const now = new Date();
    const row = this.events.create({
      id: randomUUID(),
      stripeEventId: event.id,
      type: event.type,
      payload: toStoredEvent(event),
      status: InboxStatus.Pending,
      attempts: 0,
      nextAttemptAt: now,
      lastError: null,
      outcome: null,
      orderId: null,
      correlationId: currentCorrelationId() ?? null,
      processedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    try {
      // The unique stripe_event_id is the idempotency key. A conflict means Stripe
      // delivered an event we already stored, so the handler acknowledges it and stops.
      await this.events.insert(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        this.logger.log({
          event: 'inbox.duplicate',
          stripeEventId: event.id,
          outcome: 'already_received',
        });
        return { duplicate: true };
      }
      throw error;
    }

    this.logger.log({
      event: 'inbox.received',
      stripeEventId: event.id,
      outcome: 'stored',
    });
    return { duplicate: false };
  }

  async listDeadLetters(limit: number): Promise<ProcessedEvent[]> {
    return this.events.find({
      where: { status: InboxStatus.DeadLettered },
      order: { updatedAt: 'DESC' },
      take: limit,
    });
  }

  async replay(stripeEventId: string): Promise<ProcessedEvent> {
    const event = await this.events.findOneBy({ stripeEventId });
    if (!event) {
      throw new NotFoundException('Event not found');
    }
    if (event.status !== InboxStatus.DeadLettered) {
      throw new ConflictException('Only dead-lettered events can be replayed');
    }

    event.status = InboxStatus.Pending;
    event.attempts = 0;
    event.nextAttemptAt = new Date();
    event.lastError = null;
    event.outcome = null;
    event.processedAt = null;
    const saved = await this.events.save(event);
    this.logger.log({
      event: 'inbox.replayed',
      stripeEventId: saved.stripeEventId,
      orderId: saved.orderId,
      attempt: 0,
      outcome: 'pending',
    });
    return saved;
  }
}
