import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { AppLogger } from '../common/logger';
import type { AppConfig } from '../config/env';
import { APP_CONFIG } from '../config/tokens';
import { backoffDelayMs } from './backoff';
import { EventApplyService, outcomeLabel } from './event-apply.service';
import { InboxStatus } from './inbox-status';
import { ProcessedEvent } from './processed-event.entity';

export type ProcessNextResult =
  { claimed: false } | { claimed: true; failed: boolean; stripeEventId: string };

@Injectable()
export class InboxWorker implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ProcessedEvent)
    private readonly events: Repository<ProcessedEvent>,
    private readonly applyService: EventApplyService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly logger: AppLogger,
  ) {}

  onModuleInit(): void {
    if (!this.config.workerEnabled) {
      return;
    }
    this.timer = setInterval(() => {
      void this.tick();
    }, this.config.workerPollIntervalMs);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async tick(): Promise<void> {
    if (this.ticking) {
      return;
    }
    this.ticking = true;
    try {
      await this.processAvailable();
    } catch (error) {
      this.logger.error({
        event: 'inbox.tick_failed',
        outcome: 'error',
        err: error instanceof Error ? error.message : 'unknown error',
      });
    } finally {
      this.ticking = false;
    }
  }

  async processAvailable(limit = 25): Promise<number> {
    let processed = 0;
    for (let index = 0; index < limit; index += 1) {
      const result = await this.processNext();
      if (!result.claimed) {
        break;
      }
      processed += 1;
    }
    return processed;
  }

  async processNext(): Promise<ProcessNextResult> {
    const claimed: { row: ProcessedEvent | null; attemptsAtClaim: number } = {
      row: null,
      attemptsAtClaim: 0,
    };
    try {
      const applied = await this.dataSource.transaction(async (manager) => {
        const row = await this.claimDueEvent(manager);
        if (!row) {
          return null;
        }
        claimed.row = row;
        claimed.attemptsAtClaim = row.attempts;
        const outcome = await this.applyService.apply(manager, row);
        row.status = InboxStatus.Processed;
        row.attempts = claimed.attemptsAtClaim + 1;
        row.outcome = outcomeLabel(outcome);
        row.orderId = outcome.orderId;
        row.lastError = null;
        row.processedAt = new Date();
        await manager.save(row);
        return outcome;
      });

      if (!applied || !claimed.row) {
        return { claimed: false };
      }

      this.logger.log({
        event: 'inbox.processed',
        stripeEventId: claimed.row.stripeEventId,
        orderId: applied.orderId,
        attempt: claimed.row.attempts,
        outcome: claimed.row.outcome,
        correlationId: claimed.row.correlationId,
      });
      return { claimed: true, failed: false, stripeEventId: claimed.row.stripeEventId };
    } catch (error) {
      if (!claimed.row) {
        throw error;
      }
      await this.recordFailure(claimed.row, claimed.attemptsAtClaim, error);
      return { claimed: true, failed: true, stripeEventId: claimed.row.stripeEventId };
    }
  }

  private async claimDueEvent(manager: EntityManager): Promise<ProcessedEvent | null> {
    const rows: Array<{ id: string }> = await manager.query(
      `SELECT id
       FROM processed_events
       WHERE status = $1
         AND next_attempt_at <= now()
       ORDER BY next_attempt_at ASC, created_at ASC
       FOR UPDATE SKIP LOCKED
       LIMIT 1`,
      [InboxStatus.Pending],
    );
    if (rows.length === 0) {
      return null;
    }
    return manager.findOneBy(ProcessedEvent, { id: rows[0].id });
  }

  // The apply transaction has already rolled back. Record the attempt separately
  // so a handler failure is durable and Stripe is not asked to redeliver it.
  private async recordFailure(
    row: ProcessedEvent,
    attemptsAtClaim: number,
    error: unknown,
  ): Promise<void> {
    const attempts = attemptsAtClaim + 1;
    const deadLettered = attempts >= this.config.webhookMaxAttempts;
    const message = (error instanceof Error ? error.message : 'unknown error').slice(0, 500);
    const nextAttemptAt = deadLettered
      ? row.nextAttemptAt
      : new Date(Date.now() + backoffDelayMs(attempts, this.config.webhookBackoffMs));

    await this.events.update(row.id, {
      attempts,
      status: deadLettered ? InboxStatus.DeadLettered : InboxStatus.Pending,
      nextAttemptAt,
      lastError: message,
      updatedAt: new Date(),
    });

    this.logger.warn({
      event: deadLettered ? 'inbox.dead_lettered' : 'inbox.retry_scheduled',
      stripeEventId: row.stripeEventId,
      orderId: row.orderId,
      attempt: attempts,
      outcome: deadLettered ? 'dead_lettered' : 'retry',
      err: message,
      correlationId: row.correlationId,
    });
  }
}
