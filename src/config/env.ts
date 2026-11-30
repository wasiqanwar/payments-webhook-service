import { z } from 'zod';

const logLevels = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

export type LogLevel = (typeof logLevels)[number];

export interface AppConfig {
  port: number;
  databaseUrl: string;
  stripeSecretKey: string;
  stripeWebhookSecret: string;
  stripeSuccessUrl: string;
  stripeCancelUrl: string;
  webhookMaxAttempts: number;
  webhookBackoffMs: number[];
  workerEnabled: boolean;
  workerPollIntervalMs: number;
  logLevel: LogLevel;
}

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  STRIPE_SECRET_KEY: z.string().min(1),
  STRIPE_WEBHOOK_SECRET: z.string().min(1),
  STRIPE_SUCCESS_URL: z
    .string()
    .min(1)
    .default('http://localhost:3000/checkout/success?session_id={CHECKOUT_SESSION_ID}'),
  STRIPE_CANCEL_URL: z.string().min(1).default('http://localhost:3000/checkout/cancel'),
  WEBHOOK_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
  WEBHOOK_BACKOFF_MS: z.string().default('10000,30000,120000,600000'),
  WORKER_ENABLED: z.enum(['true', 'false']).default('true'),
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(2000),
  LOG_LEVEL: z.enum(logLevels).default('info'),
});

export class EnvironmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EnvironmentError';
  }
}

export function parseBackoffSchedule(value: string): number[] {
  const parts = value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    throw new EnvironmentError('WEBHOOK_BACKOFF_MS must list at least one delay');
  }
  return parts.map((part) => {
    if (!/^\d+$/.test(part)) {
      throw new EnvironmentError(`WEBHOOK_BACKOFF_MS contains a non-integer delay: ${part}`);
    }
    return Number(part);
  });
}

function assertHttpUrl(name: string, value: string): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new EnvironmentError(`${name} must be an absolute http(s) URL`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new EnvironmentError(`${name} must be an absolute http(s) URL`);
  }
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new EnvironmentError(`Invalid environment: ${details}`);
  }

  const env = parsed.data;
  if (env.STRIPE_SECRET_KEY.includes('_live_')) {
    throw new EnvironmentError(
      'STRIPE_SECRET_KEY must be a test mode key. Live mode keys are refused.',
    );
  }

  const successUrl = env.STRIPE_SUCCESS_URL;
  const cancelUrl = env.STRIPE_CANCEL_URL;
  assertHttpUrl('STRIPE_SUCCESS_URL', successUrl.replace('{CHECKOUT_SESSION_ID}', 'cs_test'));
  assertHttpUrl('STRIPE_CANCEL_URL', cancelUrl);

  return {
    port: env.PORT,
    databaseUrl: env.DATABASE_URL,
    stripeSecretKey: env.STRIPE_SECRET_KEY,
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
    stripeSuccessUrl: successUrl,
    stripeCancelUrl: cancelUrl,
    webhookMaxAttempts: env.WEBHOOK_MAX_ATTEMPTS,
    webhookBackoffMs: parseBackoffSchedule(env.WEBHOOK_BACKOFF_MS),
    workerEnabled: env.WORKER_ENABLED === 'true',
    workerPollIntervalMs: env.WORKER_POLL_INTERVAL_MS,
    logLevel: env.LOG_LEVEL,
  };
}
