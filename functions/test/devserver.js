/* Local HookLine API for trying the v2 app offline: fake YouTube, Gemini and Stripe, in-memory store.
   node test/devserver.js 8790   (the app's test harness signs in with the token "tokA") */
'use strict';
const { createApp } = require('../src/api');
const { MemoryStore } = require('../src/store');
const { fakeFetch, fakeStripe } = require('./fakes');
const port = +process.argv[2] || 8790;
const store = new MemoryStore();
const users = { tokA: { uid: 'alice', email: 'alice@example.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } }, tokAdm: { uid: 'boss', email: 'owner@example.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } } };
store.set('users/boss', { email: 'owner@example.com', role: 'admin', plan: 'free' });
const env = { YOUTUBE_API_KEY: 'yt', GEMINI_API_KEY: 'gm', STRIPE_WEBHOOK_SECRET: 'whsec', APP_URL: 'http://localhost:8765/hookline/v2/index.html', PUBLIC_URL: '', ALLOWED_ORIGINS: 'http://localhost:8765',
  PRICE_CREATOR_MONTH: 'price_cm', PRICE_CREATOR_YEAR: 'price_cy', PRICE_STUDIO_MONTH: 'price_sm', PRICE_STUDIO_YEAR: 'price_sy',
  GOOGLE_CLIENT_ID: 'dev', GOOGLE_CLIENT_SECRET: 'dev', TOKEN_KEY: 'dev', GOOGLE_AUTH_URL: 'http://localhost:' + port + '/fake-google/auth' };
// Stand-in for Google's sign-in screen: sends the browser straight back with a code for the test channel.
const outer = require('express')();
outer.get('/fake-google/auth', (req, res) => { const u = new URL(req.query.redirect_uri); u.searchParams.set('state', req.query.state); u.searchParams.set('code', 'ch:UCredlion0000000000000a'); res.redirect(u.toString()); });
outer.use(createApp({ env: process.env.DEV_SAMPLE ? { ...env, SAMPLE_CHECKOUT: 'on' } : env, store, fetch: fakeFetch, stripe: process.env.DEV_SAMPLE ? null : fakeStripe, verifyIdToken: async t => { if (!users[t]) throw new Error('bad'); return users[t]; } }));
outer.listen(port, () => console.log('dev API on http://localhost:' + port));
