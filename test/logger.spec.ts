import { correlationStorage } from '../src/common/correlation';
import { createRootLogger, memoryLogStream } from '../src/common/logger';

describe('structured logger', () => {
  it('emits JSON with the correlation id and drops secret fields', () => {
    const lines: string[] = [];
    const logger = createRootLogger('info', memoryLogStream(lines));

    correlationStorage.run({ correlationId: 'req-123' }, () => {
      logger.info({
        event: 'inbox.processed',
        stripeEventId: 'evt_123',
        orderId: 'ord-1',
        attempt: 1,
        outcome: 'applied:paid',
        stripeWebhookSecret: 'whsec_do_not_log',
        payload: { email: 'person@example.com' },
      });
    });

    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]) as Record<string, unknown>;
    expect(entry.service).toBe('payments-webhook-service');
    expect(entry.correlationId).toBe('req-123');
    expect(entry.event).toBe('inbox.processed');
    expect(entry.stripeEventId).toBe('evt_123');
    expect(entry.orderId).toBe('ord-1');
    expect(entry.attempt).toBe(1);
    expect(entry.outcome).toBe('applied:paid');
    expect(entry.stripeWebhookSecret).toBeUndefined();
    expect(entry.payload).toBeUndefined();
  });
});
