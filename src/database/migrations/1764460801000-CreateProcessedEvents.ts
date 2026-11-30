import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProcessedEvents1764460801000 implements MigrationInterface {
  name = 'CreateProcessedEvents1764460801000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "processed_events" (
        "id" uuid NOT NULL,
        "stripe_event_id" character varying NOT NULL,
        "type" character varying NOT NULL,
        "payload" jsonb NOT NULL,
        "status" character varying NOT NULL,
        "attempts" integer NOT NULL,
        "next_attempt_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "last_error" character varying(500),
        "outcome" character varying(64),
        "order_id" uuid,
        "correlation_id" character varying(128),
        "processed_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_processed_events" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_processed_events_stripe_event_id" UNIQUE ("stripe_event_id"),
        CONSTRAINT "CHK_processed_events_attempts" CHECK ("attempts" >= 0),
        CONSTRAINT "CHK_processed_events_status" CHECK (
          "status" IN ('pending', 'processed', 'dead_lettered')
        )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_processed_events_due"
      ON "processed_events" ("status", "next_attempt_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "processed_events"`);
  }
}
