/* Stripe subscriptions: Checkout for upgrades, the Customer Portal for changes and cancellation,
   and a webhook that is the only thing allowed to change a user's plan. */
'use strict';
const { ApiError, HLPlans } = require('./core');

function priceMap(env) {
  const m = {};
  for (const plan of ['creator', 'studio']) for (const iv of ['month', 'year']) {
    const id = env[`PRICE_${plan.toUpperCase()}_${iv.toUpperCase()}`];
    if (id) m[id] = { plan, interval: iv };
  }
  return m;
}
function needStripe(deps) { if (!deps.stripe) throw new ApiError(503, 'config', 'Payments aren\'t switched on yet. Try again soon.'); return deps.stripe; }

async function customerFor(deps, user) {
  const stripe = needStripe(deps);
  if (user.billing && user.billing.customerId) return user.billing.customerId;
  const c = await stripe.customers.create({ email: user.email || undefined, metadata: { uid: user.uid } });
  await deps.store.set('users/' + user.uid, { billing: { customerId: c.id } }, { merge: true });
  await deps.store.set('customers/' + c.id, { uid: user.uid });
  return c.id;
}
async function checkout(deps, user, { plan, interval }) {
  const stripe = needStripe(deps);
  if (!['creator', 'studio'].includes(plan) || !['month', 'year'].includes(interval)) throw new ApiError(400, 'input', 'Pick Creator or Studio, monthly or yearly.');
  const price = deps.env[`PRICE_${plan.toUpperCase()}_${interval.toUpperCase()}`];
  if (!price) throw new ApiError(503, 'config', 'That plan isn\'t set up in Stripe yet.');
  const active = user.billing && ['active', 'trialing', 'past_due'].includes(user.billing.status);
  const customer = await customerFor(deps, user);
  if (active) return portal(deps, user, { flow: true }); // plan changes go through the portal so proration is handled
  const s = await stripe.checkout.sessions.create({
    mode: 'subscription', customer, client_reference_id: user.uid, line_items: [{ price, quantity: 1 }],
    subscription_data: { metadata: { uid: user.uid } }, allow_promotion_codes: true, billing_address_collection: 'auto',
    success_url: deps.env.APP_URL + '#billing?upgraded=1', cancel_url: deps.env.APP_URL + '#plans'
  });
  return { url: s.url };
}
async function portal(deps, user) {
  const stripe = needStripe(deps);
  const customer = await customerFor(deps, user);
  const s = await stripe.billingPortal.sessions.create({ customer, return_url: deps.env.APP_URL + '#billing' });
  return { url: s.url };
}

async function applySubscription(deps, sub) {
  let uid = sub.metadata && sub.metadata.uid;
  if (!uid) { const c = await deps.store.get('customers/' + sub.customer); uid = c && c.uid; }
  if (!uid) { console.warn('stripe: no user for customer', sub.customer); return; }
  const item = sub.items && sub.items.data && sub.items.data[0];
  const info = (item && priceMap(deps.env)[item.price.id]) || null;
  const live = ['active', 'trialing', 'past_due'].includes(sub.status);
  const periodEnd = (sub.current_period_end || (item && item.current_period_end) || 0) * 1000;
  const plan = live && info ? info.plan : 'free';
  await deps.store.set('users/' + uid, { plan, billing: { customerId: sub.customer, subscriptionId: sub.id, status: sub.status, interval: info ? info.interval : null, periodEnd, cancelAtPeriodEnd: !!sub.cancel_at_period_end, updatedAt: deps.now || Date.now() } }, { merge: true });
  await deps.store.set('customers/' + sub.customer, { uid });
}
async function webhook(deps, rawBody, signature) {
  const stripe = needStripe(deps);
  let event;
  try { event = stripe.webhooks.constructEvent(rawBody, signature, deps.env.STRIPE_WEBHOOK_SECRET); }
  catch (e) { throw new ApiError(400, 'signature', 'Webhook signature check failed.'); }
  const o = event.data.object;
  if (event.type === 'checkout.session.completed' && o.mode === 'subscription') {
    if (o.client_reference_id) await deps.store.set('customers/' + o.customer, { uid: o.client_reference_id });
    if (o.subscription) await applySubscription(deps, await stripe.subscriptions.retrieve(o.subscription));
  } else if (/^customer\.subscription\.(created|updated|deleted|paused|resumed)$/.test(event.type)) {
    await applySubscription(deps, o);
  }
  return { received: true, type: event.type };
}

module.exports = { checkout, portal, webhook, applySubscription, priceMap, PLANS: HLPlans.PLANS };
