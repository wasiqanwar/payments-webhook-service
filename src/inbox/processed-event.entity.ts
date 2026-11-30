import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { InboxStatus } from './inbox-status';
import type { StoredEvent } from './stored-event';

@Entity({ name: 'processed_events' })
export class ProcessedEvent {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'stripe_event_id', unique: true })
  stripeEventId!: string;

  @Column()
  type!: string;

  @Column({ type: 'jsonb' })
  payload!: StoredEvent;

  @Column({ type: 'varchar' })
  status!: InboxStatus;

  @Column({ type: 'integer' })
  attempts!: number;

  @Column({ name: 'next_attempt_at', type: 'timestamptz' })
  nextAttemptAt!: Date;

  @Column({ name: 'last_error', type: 'varchar', length: 500, nullable: true })
  lastError!: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  outcome!: string | null;

  @Column({ name: 'order_id', type: 'uuid', nullable: true })
  orderId!: string | null;

  @Column({ name: 'correlation_id', type: 'varchar', length: 128, nullable: true })
  correlationId!: string | null;

  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true })
  processedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
