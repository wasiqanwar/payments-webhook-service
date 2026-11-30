# payments-webhook-service

NestJS service that creates Stripe test-mode checkouts, verifies signed webhooks, and applies payment events to orders idempotently, with retries and a dead-letter path.

Built by [Wasiq Anwar](https://wasiq-anwar.vercel.app). [LinkedIn](https://www.linkedin.com/in/wasiq-anwar).

## Disclaimer

This is a personal demo, written from scratch, for a fictional orders catalog. It talks to Stripe in test mode through Stripe's public API. It is not a Stripe product, and it is not client work. There is no production traffic behind it.

## Problem

Payment providers retry webhooks. A handler that is not idempotent can mark an order paid twice, or apply a later event on top of a state that should have stayed put. A handler that trusts an unsigned body can be forged. A handler that fails and forgets the event loses the payment update.

This service treats those three failures as the main problem:

1. Every webhook is verified with Stripe's signature, using the raw body.
2. Every accepted event is stored under a unique Stripe event id and applied at most once.
3. A failed apply is retried with backoff, and then kept in a dead-letter list.

## Architecture

```mermaid
flowchart LR
  Client[Client] -->|POST /orders| API[Orders API]
  API -->|Checkout Session| Stripe[Stripe test mode]
  Stripe -->|signed POST| Hook[Webhook endpoint]
  Hook --> Verify[Signature check]
  Verify --> Inbox[(processed_events)]
  Inbox --> Worker[Worker]
  Worker --> Orders[(orders)]
  Worker -->|failure| Retry[Backoff]
  Retry --> Inbox
  Worker -->|max attempts| Dead[Dead letter]
```

```mermaid
sequenceDiagram
  participant Stripe
  participant API
  participant Inbox as processed_events
  participant Worker
  participant Orders as orders
  Stripe->>API: POST /webhooks/stripe plus Stripe-Signature
  API->>API: Verify the signature over the raw body
  API->>Inbox: INSERT stripe_event_id
  alt event id already stored
    API-->>Stripe: 200 duplicate true
  else insert committed
    API-->>Stripe: 200 duplicate false
    Worker->>Inbox: Claim one due row with FOR UPDATE SKIP LOCKED
    Worker->>Orders: Transition status
    Worker->>Inbox: Mark the row processed
    Note over Worker,Inbox: Order update and processed mark commit together
  end
```

The webhook returns as soon as the event is durable. The worker applies it. Stripe is asked to redeliver only when the insert itself fails.

## Order state machine

```mermaid
stateDiagram-v2
  [*] --> awaiting_payment
  awaiting_payment --> paid
  awaiting_payment --> failed
  awaiting_payment --> canceled
  failed --> paid
```

`paid` and `canceled` are terminal. `failed` can still become `paid` when a later, different Stripe event says the payment succeeded. The same event is never applied twice.

| Stripe event                                                                       | Effect             |
| ---------------------------------------------------------------------------------- | ------------------ |
| `checkout.session.completed` with `payment_status` `paid` or `no_payment_required` | `paid`             |
| `checkout.session.completed` while still unpaid                                    | Stored and ignored |
| `payment_intent.payment_failed`                                                    | `failed`           |
| `checkout.session.expired`                                                         | `canceled`         |
| Anything else                                                                      | Stored and ignored |

An ignored event is marked processed so the worker does not retry it. An illegal transition is also ignored: the order row stays as it was, and the inbox outcome is `ignored:invalid_transition`.

## How to run

You need Docker, a Stripe test-mode secret key, and the [Stripe CLI](https://docs.stripe.com/stripe-cli) if you want to forward live test webhooks. `npm test` on the host needs Node.js 24.9 or newer. `docker compose up` uses the Node 24 image and does not need Node on the host.

```bash
cp .env.example .env
```

Edit `.env` and set:

- `STRIPE_SECRET_KEY` to a key that starts with `sk_test_`
- `STRIPE_WEBHOOK_SECRET` to the signing secret from `stripe listen` (below)

Live keys (`sk_live_...`) are refused at startup. Do not commit `.env`.

```bash
docker compose up --build
```

- API: `http://localhost:3000`
- Swagger: `http://localhost:3000/docs`
- Health: `http://localhost:3000/health`
- Postgres on the host: `localhost:5432`, database `payments`, user and password `payments`

The Compose file also creates `payments_test` for the test suite.

Create an order. The price comes from the catalog, not from the request.

```bash
curl -s -X POST http://localhost:3000/orders \
  -H 'content-type: application/json' \
  -d '{"sku":"blue-notebook"}'
```

Catalog skus: `blue-notebook` (1200 usd), `desk-lamp` (4500 usd), `ceramic-mug` (1800 usd). Amounts are in the smallest currency unit.

Open `checkoutUrl` from the response. In another terminal:

```bash
stripe listen --forward-to localhost:3000/webhooks/stripe
```

Copy the `whsec_...` value into `STRIPE_WEBHOOK_SECRET` and restart the app container so verification uses that secret. Pay with Stripe's test card `4242424242424242`, any future expiry, and any CVC.

The order stays `awaiting_payment` until the worker applies `checkout.session.completed`. Then:

```bash
curl -s http://localhost:3000/orders/<order-id>
```

`scripts/demo.sh` calls health and creates one order. It does not complete payment for you.

Replay the same Stripe event:

```bash
stripe events resend evt_...
```

The second delivery is acknowledged and does not change the order again. The log line is `inbox.duplicate`. You can also read the inbox in Postgres:

```sql
SELECT stripe_event_id, type, status, attempts, outcome, order_id
FROM processed_events
ORDER BY created_at DESC;
```

To watch a failure reach the dead-letter list, shorten the backoff for a local run (`WEBHOOK_BACKOFF_MS=1000,1000,1000,1000`) and post a signed event whose order does not exist:

```bash
STRIPE_WEBHOOK_SECRET=whsec_... node scripts/post-signed-event.cjs
curl -s http://localhost:3000/inbox/dead-letters
curl -s -X POST http://localhost:3000/inbox/dead-letters/evt_.../replay
```

Replay queues the stored event again. It does not call Stripe. With the default schedule the retries are 10 seconds, 30 seconds, 2 minutes, and 10 minutes, and the fifth failure is the dead letter.

### Tests

Tests truncate the database in `DATABASE_URL`. Point that at `payments_test`, not at a database you want to keep.

```bash
docker compose up -d postgres
npm test
```

`npm test` runs unit tests and end-to-end tests. End-to-end tests use Postgres. They mock the Checkout client and sign webhook fixtures with `Stripe.webhooks.generateTestHeaderString`. No Stripe network call is required.

GitHub Actions runs lint, `tsc`, and `npm test` on pull requests and on `main`, with a Postgres service container.

## API

Interactive docs: `http://localhost:3000/docs`.

| Method | Path                                        | Purpose                                                   |
| ------ | ------------------------------------------- | --------------------------------------------------------- |
| `GET`  | `/health`                                   | Process is up and Postgres answers                        |
| `POST` | `/orders`                                   | Create an `awaiting_payment` order and a Checkout Session |
| `GET`  | `/orders/:id`                               | Read the order                                            |
| `GET`  | `/checkout/success`                         | Plain-text page Checkout redirects to                     |
| `GET`  | `/checkout/cancel`                          | Plain-text page when the customer leaves Checkout         |
| `POST` | `/webhooks/stripe`                          | Verify and store a Stripe event                           |
| `GET`  | `/inbox/dead-letters`                       | List events that exhausted retries                        |
| `POST` | `/inbox/dead-letters/:stripeEventId/replay` | Queue a dead-lettered event again                         |

`POST /orders` returns `201` with `checkoutUrl`. `POST /webhooks/stripe` returns `200` with `{ "received": true, "duplicate": false }`. Invalid signatures return `400` and write no row. A failed insert returns `500` so Stripe will retry.

Send `x-request-id` if you want a fixed correlation id. The response echoes it.

## Design decisions

**Inbox.** Stripe calls this service. The durable record of that delivery is an inbox (`processed_events`). An outbox is the opposite shape: a row this service would publish to someone else. v1 does not publish onward, so there is no outbox.

**Acknowledge after the insert.** Returning 200 before the insert would let a crash drop the event while Stripe thinks it was accepted. Returning 200 only after the order is updated would make Stripe retry whenever the apply step fails, and those retries would race the in-process worker. The split is: Stripe retries delivery until the row exists; the worker retries apply after that.

**The idempotency key is the Stripe event id.** A unique constraint makes the duplicate check atomic. Two different event ids for one order are both supposed to apply (a failure, then a later success). Keying only on the order id would drop the second one.

**One transaction for the apply.** The order transition and the `processed` mark commit together. If the transition throws, the order change rolls back with it. The attempt counter is saved in a following transaction, because writing it inside the failed transaction would roll it back too.

**Claim with `FOR UPDATE SKIP LOCKED`.** The worker polls `status = pending AND next_attempt_at <= now()`. The lock lets a second process skip a row that is already being applied. Redis is not required for that. A delay queue or a cache would be a later choice if the poll loop were the wrong tool. It is the right tool at this size.

**Backoff.** Failures wait 10 seconds, 30 seconds, 2 minutes, and then 10 minutes. The fifth failure sets `dead_lettered`. Nothing is deleted. `GET /inbox/dead-letters` shows the row, including the reduced payload and `last_error`. `POST .../replay` sets it back to `pending` with `attempts = 0`.

**What is stored.** The inbox keeps the event id, type, object id, metadata, payment status, and related ids. It does not keep `customer_details` or the raw HTTP body. Logs carry `event`, `stripeEventId`, `orderId`, `attempt`, `outcome`, and `correlationId`. They do not carry the webhook secret, the API key, or the raw payload.

**Prices.** `POST /orders` accepts a sku. Amount and currency are copied from a three-item catalog. The caller does not choose the price.

**Test mode guardrails.** Startup rejects a secret key that contains `_live_`. A verified event with `livemode: true` is rejected and not stored.

**No authentication in v1.** The dead-letter routes are open. Keep this process off the public internet, or put a gateway in front of it, before anyone but you can reach it.

**Checkout creation sits outside the database transaction.** The order row is inserted, then Stripe is called, then the session id is saved. If Stripe errors, the order row is deleted and the API returns 502. A crash in the gap can leave `awaiting_payment` with no session id. A sweep for that is listed below.

## Testing

The suite proves the four behaviors that are easy to get wrong:

1. **Bad signatures are rejected.** Missing, wrong-secret, stale, and tampered `Stripe-Signature` headers return 400 and leave `processed_events` empty. A header from `generateTestHeaderString` is accepted. A `livemode` event is rejected after verification.
2. **Replaying the same event is a no-op.** Two posts of one event id store one row. The worker moves the order to `paid` once. A second claim finds nothing left. Two overlapping posts still leave one row. Two overlapping workers apply the event once.
3. **Repeated failures dead-letter.** A completed checkout for an order id that is not in the database increments `attempts`, sets `next_attempt_at` about 10 seconds out, and after five failures is `dead_lettered`. The list endpoint returns it. Replay clears the error and queues it again.
4. **Invalid transitions are refused.** `awaiting_payment -> canceled` applies. A later completion does not move that order to `paid`. `paid` does not move to `failed`. `failed` does move to `paid` when the second event has a new id. Unit tests cover the rest of the allowed and refused pairs.

Unknown event types are stored and marked `ignored:unhandled_event_type` so they are not retried forever.

## What I would add next

- Authentication on the dead-letter routes.
- An outbox for an "order paid" notification to another service.
- Refunds and disputes as more inbound events.
- A sweep for orders stuck in `awaiting_payment` with no Checkout Session id.
- An `Idempotency-Key` on `POST /orders`.
- Metrics and tracing around the worker.

## Stack and license

NestJS, TypeScript (strict), PostgreSQL, TypeORM migrations, the official Stripe SDK in test mode, Jest, Swagger at `/docs`, pino JSON logs, Docker Compose, GitHub Actions.

MIT License. Copyright (c) 2026 Wasiq Anwar.
