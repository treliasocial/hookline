/* One-time Stripe setup for HookLine. Creates the Creator and Studio products with monthly and
   yearly prices, a Customer Portal that lets people switch or cancel, and (with --webhook) the webhook.
   Writes the price IDs into functions/.env.

   Run on your computer, test mode first:
     STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.js --webhook https://YOUR-API-URL/api/stripe/webhook
   Then set the printed webhook secret:  firebase functions:secrets:set STRIPE_WEBHOOK_SECRET  */
'use strict';
const fs = require('fs'), path = require('path');
const Stripe = require('stripe');
const { PLANS } = require('../shared/plans.js');

const key = process.env.STRIPE_SECRET_KEY;
if (!/^sk_(test|live)_/.test(key || '')) { console.error('Set STRIPE_SECRET_KEY to your Stripe secret key (sk_test_... first).'); process.exit(1); }
const stripe = new Stripe(key);
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const appUrl = arg('--app') || 'https://treliasocial.github.io/hookline/v2/';

async function product(plan) {
  const found = await stripe.products.search({ query: `metadata['hookline_plan']:'${plan.id}' AND active:'true'` });
  if (found.data[0]) return found.data[0];
  return stripe.products.create({ name: 'HookLine ' + plan.name, description: plan.tagline, metadata: { hookline_plan: plan.id } });
}
async function price(prod, plan, interval) {
  const amount = plan.price[interval] * 100;
  const list = await stripe.prices.list({ product: prod.id, active: true, limit: 20 });
  const hit = list.data.find(p => p.recurring && p.recurring.interval === interval && p.unit_amount === amount && p.currency === 'usd');
  if (hit) return hit;
  return stripe.prices.create({ product: prod.id, currency: 'usd', unit_amount: amount, recurring: { interval }, lookup_key: `hookline_${plan.id}_${interval}`, transfer_lookup_key: true, metadata: { hookline_plan: plan.id } });
}

(async () => {
  const ids = {}, portalProducts = [];
  for (const id of ['creator', 'studio']) {
    const plan = PLANS[id], prod = await product(plan);
    const m = await price(prod, plan, 'month'), y = await price(prod, plan, 'year');
    ids[`PRICE_${id.toUpperCase()}_MONTH`] = m.id; ids[`PRICE_${id.toUpperCase()}_YEAR`] = y.id;
    portalProducts.push({ product: prod.id, prices: [m.id, y.id] });
    console.log(`${plan.name}: ${m.id} ($${plan.price.month}/mo), ${y.id} ($${plan.price.year}/yr)`);
  }
  await stripe.billingPortal.configurations.create({
    business_profile: { headline: 'Manage your HookLine plan' },
    default_return_url: appUrl + '#billing',
    features: {
      customer_update: { enabled: true, allowed_updates: ['email', 'address'] },
      invoice_history: { enabled: true }, payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: 'at_period_end' },
      subscription_update: { enabled: true, default_allowed_updates: ['price'], proration_behavior: 'create_prorations', products: portalProducts }
    }
  });
  console.log('Customer Portal configured.');
  const hook = arg('--webhook');
  if (hook) {
    const w = await stripe.webhookEndpoints.create({ url: hook, enabled_events: ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed'] });
    console.log('\nWebhook created. Run this and paste the secret below when asked:\n  firebase functions:secrets:set STRIPE_WEBHOOK_SECRET\n  ' + w.secret + '\n');
  }
  const envPath = path.join(__dirname, '..', '.env');
  let env = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  for (const [k, v] of Object.entries(ids)) env = new RegExp(`^${k}=.*$`, 'm').test(env) ? env.replace(new RegExp(`^${k}=.*$`, 'm'), `${k}=${v}`) : env + `\n${k}=${v}`;
  fs.writeFileSync(envPath, env);
  console.log('Price IDs saved to functions/.env. Deploy with: firebase deploy --only functions');
})().catch(e => { console.error(e.message); process.exit(1); });
