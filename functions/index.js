/* HookLine Cloud Functions entry. One HTTPS function, "api", serves the web app API, OAuth,
   the Stripe webhook and the MCP connector; "relearn" retrains every linked channel's learning daily.
   Setup steps: docs/LAUNCH.md. */
'use strict';
const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { createApp } = require('./src/api');
const { FirestoreStore } = require('./src/store');

initializeApp();
const YOUTUBE_API_KEY = defineSecret('YOUTUBE_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const STRIPE_SECRET_KEY = defineSecret('STRIPE_SECRET_KEY');
const STRIPE_WEBHOOK_SECRET = defineSecret('STRIPE_WEBHOOK_SECRET');
const GOOGLE_CLIENT_SECRET = defineSecret('GOOGLE_CLIENT_SECRET');
const TOKEN_KEY = defineSecret('TOKEN_KEY');

let app;
function deps() {
  const sk = STRIPE_SECRET_KEY.value();
  const stripe = /^(sk|rk)_(live|test)_/.test(sk || '') ? new (require('stripe'))(sk) : null;
  const env = {
    YOUTUBE_API_KEY: YOUTUBE_API_KEY.value(), GEMINI_API_KEY: GEMINI_API_KEY.value(), STRIPE_WEBHOOK_SECRET: STRIPE_WEBHOOK_SECRET.value(),
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '', GOOGLE_CLIENT_SECRET: GOOGLE_CLIENT_SECRET.value(), TOKEN_KEY: TOKEN_KEY.value(), UPLOADS_DAILY: process.env.UPLOADS_DAILY || '100',
    SAMPLE_CHECKOUT: process.env.SAMPLE_CHECKOUT || '', SEARCH_DAILY: process.env.SEARCH_DAILY || '100', YT_UNITS_DAILY: process.env.YT_UNITS_DAILY || '10000',
    APP_URL: process.env.APP_URL || 'https://treliasocial.github.io/hookline/v2/',
    PUBLIC_URL: process.env.PUBLIC_URL || '',
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || 'https://treliasocial.github.io',
    PRICE_CREATOR_MONTH: process.env.PRICE_CREATOR_MONTH, PRICE_CREATOR_YEAR: process.env.PRICE_CREATOR_YEAR,
    PRICE_STUDIO_MONTH: process.env.PRICE_STUDIO_MONTH, PRICE_STUDIO_YEAR: process.env.PRICE_STUDIO_YEAR
  };
  return { env, stripe, store: new FirestoreStore(getFirestore()), verifyIdToken: t => getAuth().verifyIdToken(t), fetch: globalThis.fetch };
}

exports.api = onRequest({ region: 'us-central1', secrets: [YOUTUBE_API_KEY, GEMINI_API_KEY, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, GOOGLE_CLIENT_SECRET, TOKEN_KEY], memory: '512MiB', timeoutSeconds: 540, concurrency: 40, invoker: 'public' },
  (req, res) => { app = app || createApp(deps()); return app(req, res); });

// Daily relearn: every linked channel is re-read and its model retrained overnight, so the learning follows the
// channel even when nobody opens the app. It only reads niche scans already made (no new YouTube searches).
exports.relearn = onSchedule({ schedule: 'every day 03:17', timeZone: 'America/Chicago', region: 'us-central1', secrets: [YOUTUBE_API_KEY, GEMINI_API_KEY, GOOGLE_CLIENT_SECRET, TOKEN_KEY, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET], memory: '512MiB', timeoutSeconds: 540 },
  async () => { const r = await require('./src/learn').relearnAll(deps()); console.log('relearn', JSON.stringify(r)); });
