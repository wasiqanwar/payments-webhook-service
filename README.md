# payments-webhook-service

NestJS service that creates Stripe test-mode checkouts, verifies signed webhooks, and applies payment events to orders idempotently, with retries and a dead-letter path.
