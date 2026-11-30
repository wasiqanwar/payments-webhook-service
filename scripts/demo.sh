#!/usr/bin/env bash
set -euo pipefail

base="${BASE_URL:-http://localhost:3000}"
sku="${SKU:-blue-notebook}"

echo "Health"
curl -fsS "${base}/health"
echo
echo
echo "Create order (${sku})"
curl -fsS -X POST "${base}/orders" \
  -H 'content-type: application/json' \
  -d "{\"sku\":\"${sku}\"}"
echo
echo
echo "Next: open the checkoutUrl above and pay with the Stripe test card 4242424242424242."
echo "Forward webhooks with: stripe listen --forward-to localhost:3000/webhooks/stripe"
echo "Use the signing secret from that command as STRIPE_WEBHOOK_SECRET, then restart the app."
