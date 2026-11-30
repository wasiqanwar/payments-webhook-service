import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { OrderStatus } from './order-status';

@Entity({ name: 'orders' })
export class Order {
  @PrimaryColumn('uuid')
  id!: string;

  @Column()
  sku!: string;

  @Column({ name: 'product_name' })
  productName!: string;

  @Column({ type: 'integer' })
  amount!: number;

  @Column({ length: 3 })
  currency!: string;

  @Column({ type: 'varchar' })
  status!: OrderStatus;

  @Column({ name: 'stripe_checkout_session_id', type: 'varchar', nullable: true })
  stripeCheckoutSessionId!: string | null;

  @Column({ name: 'stripe_payment_intent_id', type: 'varchar', nullable: true })
  stripePaymentIntentId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
