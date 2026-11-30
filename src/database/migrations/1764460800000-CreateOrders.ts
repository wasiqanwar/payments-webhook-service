import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateOrders1764460800000 implements MigrationInterface {
  name = 'CreateOrders1764460800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "orders" (
        "id" uuid NOT NULL,
        "sku" character varying NOT NULL,
        "product_name" character varying NOT NULL,
        "amount" integer NOT NULL,
        "currency" character varying(3) NOT NULL,
        "status" character varying NOT NULL,
        "stripe_checkout_session_id" character varying,
        "stripe_payment_intent_id" character varying,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_orders" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_orders_amount_positive" CHECK ("amount" > 0),
        CONSTRAINT "CHK_orders_status" CHECK (
          "status" IN ('awaiting_payment', 'paid', 'failed', 'canceled')
        )
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "orders"`);
  }
}
