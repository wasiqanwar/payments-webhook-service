import { EnvironmentError, loadConfig, parseBackoffSchedule } from '../src/config/env';

const baseEnv = {
  DATABASE_URL: 'postgres://payments:payments@localhost:5432/payments',
  STRIPE_SECRET_KEY: 'sk_test_placeholder',
  STRIPE_WEBHOOK_SECRET: 'whsec_placeholder',
};

describe('loadConfig', () => {
  it('applies defaults for a minimal test-mode environment', () => {
    const config = loadConfig(baseEnv);

    expect(config.port).toBe(3000);
    expect(config.databaseUrl).toBe(baseEnv.DATABASE_URL);
    expect(config.webhookMaxAttempts).toBe(5);
    expect(config.webhookBackoffMs).toEqual([10_000, 30_000, 120_000, 600_000]);
    expect(config.workerEnabled).toBe(true);
    expect(config.stripeSuccessUrl).toContain('{CHECKOUT_SESSION_ID}');
  });

  it('refuses a live mode Stripe secret key', () => {
    expect(() =>
      loadConfig({
        ...baseEnv,
        STRIPE_SECRET_KEY: 'sk_live_not_allowed',
      }),
    ).toThrow(EnvironmentError);
  });

  it('rejects an empty webhook secret', () => {
    expect(() =>
      loadConfig({
        ...baseEnv,
        STRIPE_WEBHOOK_SECRET: '',
      }),
    ).toThrow(EnvironmentError);
  });
});

describe('parseBackoffSchedule', () => {
  it('parses comma-separated millisecond delays', () => {
    expect(parseBackoffSchedule('1000, 2000,3000')).toEqual([1000, 2000, 3000]);
  });

  it('rejects a schedule that is not a list of integers', () => {
    expect(() => parseBackoffSchedule('10s,30s')).toThrow(EnvironmentError);
  });
});
