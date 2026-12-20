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
/* ---------- sample checkout (no Stripe yet) ---------- */
// With SAMPLE_CHECKOUT=on and no Stripe key, Upgrade opens HookLine's own test payment page.
// It takes Stripe's public test cards only, and the plan it switches on lasts 7 days.
const sampleOn = deps => !deps.stripe && /^(on|true|1|yes)$/i.test(String((deps.env && deps.env.SAMPLE_CHECKOUT) || ''));
const SAMPLE_DAYS = 7, CARDS = { '4242424242424242': 'ok', '4000000000000002': 'Your card was declined.', '4000000000009995': 'Your card has insufficient funds.' };
function validPlan(plan, interval) { if (!['creator', 'studio'].includes(plan) || !['month', 'year'].includes(interval)) throw new ApiError(400, 'input', 'Pick Creator or Studio, monthly or yearly.'); }
async function sampleStart(deps, user, { plan, interval }) {
  validPlan(plan, interval);
  const id = require('crypto').randomBytes(16).toString('base64url'), now = deps.now || Date.now();
  await deps.store.set('sample_checkouts/' + id, { uid: user.uid, plan, interval, exp: now + 30 * 6e4, createdAt: now });
  return { url: deps.env.APP_URL + '#checkout/' + id, sample: true };
}
async function sampleDoc(deps, user, id) {
  if (!sampleOn(deps)) throw new ApiError(410, 'gone', 'Test checkout is switched off.');
  const doc = await deps.store.get('sample_checkouts/' + String(id).replace(/[^\w-]/g, ''));
  if (!doc || doc.uid !== user.uid || doc.exp < (deps.now || Date.now())) throw new ApiError(404, 'notfound', 'That checkout expired. Pick a plan again.');
  return doc;
}
async function sampleGet(deps, user, id) {
  const doc = await sampleDoc(deps, user, id), p = HLPlans.planOf(doc.plan);
  return { plan: p.id, planName: p.name, interval: doc.interval, amount: p.price[doc.interval], currency: 'usd', email: user.email || '', features: p.features, days: SAMPLE_DAYS };
}
async function samplePay(deps, user, id, b) {
  const doc = await sampleDoc(deps, user, id), now = deps.now || Date.now();
  const card = String(b.card || '').replace(/\D/g, ''), m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(String(b.exp || '').trim());
  if (!m || +m[1] < 1 || +m[1] > 12 || new Date(2000 + +m[2], +m[1], 1) <= new Date(now)) throw new ApiError(400, 'input', 'Enter a future expiry date as MM/YY.');
  if (!/^\d{3,4}$/.test(String(b.cvc || ''))) throw new ApiError(400, 'input', 'Enter the 3 or 4 digit security code.');
  if (!CARDS[card]) throw new ApiError(400, 'input', 'This is a test checkout. Use the test card 4242 4242 4242 4242.');
  if (CARDS[card] !== 'ok') throw new ApiError(402, 'declined', CARDS[card] + ' (Test card, nothing was charged.)');
  const p = HLPlans.planOf(doc.plan), periodEnd = now + SAMPLE_DAYS * 864e5;
  await deps.store.set('users/' + user.uid, { plan: p.id, billing: { status: 'active', interval: doc.interval, periodEnd, cancelAtPeriodEnd: false, sample: true, startedAt: now,
    lastPayment: { amount: p.price[doc.interval], currency: 'usd', at: now, test: true }, updatedAt: now } }, { merge: true });
  await deps.store.del('sample_checkouts/' + String(id).replace(/[^\w-]/g, ''));
  return { ok: true, plan: p.id, planName: p.name, interval: doc.interval, periodEnd };
}
async function sampleCancel(deps, user) {
  if (!user.billing || !user.billing.sample || user.billing.status !== 'active') throw new ApiError(400, 'input', 'There\'s no test plan to cancel.');
  const now = deps.now || Date.now();
  await deps.store.set('users/' + user.uid, { plan: 'free', billing: { ...user.billing, status: 'canceled', endedAt: now, updatedAt: now } }, { merge: true });
  return { ok: true };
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
  if (sampleOn(deps)) return sampleStart(deps, user, { plan, interval });
  const stripe = needStripe(deps);
  validPlan(plan, interval);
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
  if (sampleOn(deps)) return { url: deps.env.APP_URL + '#plans', sample: true };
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

module.exports = { checkout, portal, webhook, applySubscription, priceMap, PLANS: HLPlans.PLANS , sampleOn, sampleGet, samplePay, sampleCancel };
