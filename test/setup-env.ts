import 'reflect-metadata';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgres://payments:payments@127.0.0.1:5432/payments_test';
process.env.STRIPE_SECRET_KEY ??= 'sk_test_ci_placeholder';
process.env.STRIPE_WEBHOOK_SECRET ??= 'whsec_test_secret';
process.env.WORKER_ENABLED = 'false';
process.env.LOG_LEVEL ??= 'silent';
