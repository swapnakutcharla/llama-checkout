# Llama Inc. subscription demo (Stripe Checkout, sandbox)

A small Node and Express app that sells the Llama Premium subscription through a Stripe hosted Checkout page.

What it shows

- A pricing page that reads the plan name and price from Stripe
- `POST /create-checkout-session` creates a Checkout Session in `subscription` mode and redirects to Stripe
- A success page that confirms the session and waits for `invoice.paid` before unlocking access
- A Manage billing button that opens the Stripe customer portal
- `POST /webhook` verifies signatures and tracks `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed` and `customer.subscription.deleted`
- A live list of recent webhook events on the home page, so reviewers can watch the lifecycle

## Environment variables

| Name | Value |
| --- | --- |
| `STRIPE_SECRET_KEY` | Sandbox secret key, `sk_test_...` |
| `STRIPE_WEBHOOK_SECRET` | Signing secret from the webhook destination, `whsec_...` |
| `PRICE_ID` | The recurring price to sell. Llama Premium in the sandbox is `price_1Uh35oF6hR0ph9wxyxOysYxl` |
| `TRIAL_DAYS` | Optional, for example `7` |

## Deploy on Render

1. Push this folder to a GitHub repo.
2. In Render, create a Web Service from the repo. Build command `npm install`, start command `npm start`.
3. Add `STRIPE_SECRET_KEY`, `PRICE_ID` and `TRIAL_DAYS` as environment variables and deploy.
4. In the Stripe Dashboard, open Workbench, then Webhooks, then Add destination. Point it at `https://<your-app>.onrender.com/webhook` and select the four events above.
5. Copy the signing secret into `STRIPE_WEBHOOK_SECRET` and redeploy.
6. In the Dashboard, turn on the customer portal (Settings, Billing, Customer portal) so Manage billing works.

## Run locally

```
npm install
STRIPE_SECRET_KEY=sk_test_... PRICE_ID=price_... npm start
stripe listen --forward-to localhost:4242/webhook
```

Use test card 4242 4242 4242 4242 with any future date and any CVC.
