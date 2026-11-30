// Llama Inc. premium subscription demo, built on Stripe Checkout (sandbox).
// Required env vars: STRIPE_SECRET_KEY (sk_test_...), STRIPE_WEBHOOK_SECRET (whsec_...)
// Price: set PRICE_ID (price_...) or PRICE_LOOKUP_KEY (defaults to llama_plus_monthly)
// Optional: TRIAL_DAYS (for example 7), PORT

const express = require('express');
const path = require('path');

if (!process.env.STRIPE_SECRET_KEY) {
  console.error('Missing STRIPE_SECRET_KEY. Set it to your sandbox secret key (sk_test_...).');
  process.exit(1);
}

const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY, { apiVersion: '2025-03-31.basil' });
const PRICE_ID = process.env.PRICE_ID;
const PRICE_LOOKUP_KEY = process.env.PRICE_LOOKUP_KEY || 'llama_plus_monthly';
const TRIAL_DAYS = parseInt(process.env.TRIAL_DAYS || '0', 10);

async function getPrice() {
  if (PRICE_ID) return stripe.prices.retrieve(PRICE_ID, { expand: ['product'] });
  const prices = await stripe.prices.list({ lookup_keys: [PRICE_LOOKUP_KEY], expand: ['data.product'] });
  return prices.data[0];
}
const app = express();

// In-memory record of recent webhook events, shown on the demo page so reviewers can
// see the subscription lifecycle. A real app would persist entitlements in a database.
const recentEvents = [];
const entitlements = new Map(); // customer id -> 'active' | 'past_due' | 'canceled'

function baseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  return `${proto}://${req.get('host')}`;
}

// Webhook needs the raw body for signature verification, so register it before express.json().
app.post('/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error(`Webhook signature check failed: ${err.message}`);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  const obj = event.data.object;
  switch (event.type) {
    case 'checkout.session.completed':
      // Payment can still be pending for delayed methods, so access is granted on invoice.paid.
      break;
    case 'invoice.paid':
      if (obj.customer) entitlements.set(obj.customer, 'active');
      break;
    case 'invoice.payment_failed':
      if (obj.customer) entitlements.set(obj.customer, 'past_due');
      break;
    case 'customer.subscription.deleted':
      if (obj.customer) entitlements.set(obj.customer, 'canceled');
      break;
    default:
      break;
  }

  recentEvents.unshift({ type: event.type, created: event.created });
  recentEvents.splice(20);
  res.json({ received: true });
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/config', async (req, res) => {
  try {
    const price = await getPrice();
    if (!price) return res.status(404).json({ error: 'Price not found. Set PRICE_ID or PRICE_LOOKUP_KEY.' });
    res.json({
      trial_days: TRIAL_DAYS,
      product: price.product.name,
      amount: price.unit_amount,
      currency: price.currency,
      interval: price.recurring && price.recurring.interval,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/create-checkout-session', async (req, res) => {
  try {
    const price = await getPrice();
    if (!price) return res.status(500).send('Price not found. Set PRICE_ID or PRICE_LOOKUP_KEY.');
    const domain = baseUrl(req);
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: price.id, quantity: 1 }],
      ...(TRIAL_DAYS > 0 ? { subscription_data: { trial_period_days: TRIAL_DAYS } } : {}),
      allow_promotion_codes: true,
      billing_address_collection: 'auto',
      success_url: `${domain}/success.html?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${domain}/?canceled=true`,
    });
    res.redirect(303, session.url);
  } catch (err) {
    console.error(err);
    res.status(500).send(err.message);
  }
});

app.get('/session-status', async (req, res) => {
  try {
    const session = await stripe.checkout.sessions.retrieve(req.query.session_id, {
      expand: ['subscription'],
    });
    res.json({
      status: session.status,
      payment_status: session.payment_status,
      subscription_status: session.subscription && session.subscription.status,
      currency: session.currency,
      amount_total: session.amount_total,
      access: entitlements.get(session.customer) || 'pending webhook',
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/create-portal-session', async (req, res) => {
  try {
    const session = await stripe.checkout.sessions.retrieve(req.body.session_id);
    const portal = await stripe.billingPortal.sessions.create({
      customer: session.customer,
      return_url: `${baseUrl(req)}/`,
    });
    res.redirect(303, portal.url);
  } catch (err) {
    console.error(err);
    res.status(500).send(err.message);
  }
});

app.get('/events', (req, res) => res.json(recentEvents));

const port = process.env.PORT || 4242;
app.listen(port, () => console.log(`Llama Inc. demo running on port ${port}`));
