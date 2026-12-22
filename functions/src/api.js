/* HookLine API (Express). Mounted on Cloud Functions behind Firebase Hosting, so it owns the whole
   host: /api/* for the web app, /oauth/* and /.well-known/* for sign-in, /mcp for AI tools. */
'use strict';
const express = require('express');
const core = require('./core');
const AI = require('./ai');
const OAuth = require('./oauth');
const MCP = require('./mcp');
const Billing = require('./billing');
const YouTube = require('./youtube');
const Learn = require('./learn');
const Audit = require('./audit');
const { ApiError, HLPlans } = core;

const VERSION = '2.0.0';
// What this server can do. The app only shows a feature once the live server lists it, so the app can ship before a deploy.
const FEATURES = ['insights', 'ideas', 'script', 'audit', 'audit2', 'audit3', 'learn2', 'learn3', 'learn4'];
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function createApp(deps) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  const env = deps.env;
  const allowed = new Set(String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean));

  // Cloud Functions parses bodies and keeps req.rawBody; parse here only when running elsewhere (tests).
  const keepRaw = (req, res, buf) => { req.rawBody = buf; };
  const jsonP = express.json({ limit: '1mb', verify: keepRaw }), formP = express.urlencoded({ extended: false, verify: keepRaw });
  const rawP = express.raw({ type: ['application/octet-stream', 'image/*', 'video/*'], limit: '12mb', verify: keepRaw });
  app.use((req, res, next) => req.rawBody !== undefined ? next() : rawP(req, res, e => e ? next(e) : jsonP(req, res, e2 => e2 ? next(e2) : formP(req, res, next))));
  const rawOf = req => Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

  // CORS: the app's origins for /api; anyone for the public OAuth, metadata and MCP endpoints.
  app.use((req, res, next) => {
    const origin = req.headers.origin, open = /^\/(oauth\/(token|register|revoke)|\.well-known\/|mcp)/.test(req.path);
    if (origin && (open || allowed.has(origin))) {
      res.set('Access-Control-Allow-Origin', open ? '*' : origin);
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Headers', 'authorization, content-type, content-range, mcp-protocol-version, mcp-session-id, last-event-id');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.set('Access-Control-Expose-Headers', 'www-authenticate, mcp-session-id');
      res.set('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });
  // PUBLIC_URL can be left unset: it then follows the host the request came in on (the Cloud Run URL).
  const pub = req => env.PUBLIC_URL || (req.protocol + '://' + req.get('host'));
  const d = req => ({ ...deps, env: req ? { ...env, PUBLIC_URL: pub(req) } : env, now: deps.clock ? deps.clock() : Date.now() });

  /* ---------- who is calling ---------- */
  async function identify(req) {
    const h = req.headers.authorization || '', raw = /^Bearer\s+(.+)$/i.exec(h);
    if (!raw) return null;
    const t = raw[1].trim();
    if (t.startsWith('hlo_') || t.startsWith('hlp_')) return OAuth.resolveToken(d(req), t);
    try {
      const x = await deps.verifyIdToken(t);
      const provider = x.firebase && x.firebase.sign_in_provider;
      return { uid: x.uid, email: x.email || '', name: x.name || '', via: 'app', verified: !!x.email_verified || provider !== 'password' };
    } catch (e) { return null; }
  }
  const authed = (opts = {}) => wrap(async (req, res, next) => {
    const ident = await identify(req);
    if (!ident) throw new ApiError(401, 'auth', 'Sign in to HookLine first.');
    if (opts.appOnly && ident.via !== 'app') throw new ApiError(403, 'scope', 'This needs the HookLine app.');
    if (ident.via === 'app' && !ident.verified) throw new ApiError(403, 'verify', 'Verify your email address first. Check your inbox for the link.');
    req.ident = ident;
    req.user = await core.loadUser(deps.store, ident.uid, ident, { sampleOn: Billing.sampleOn(deps) });
    next();
  });

  /* ---------- web app API ---------- */
  // API answers are per-user and live: never cached by browsers or proxies.
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.get('/api/health', (req, res) => res.json({ ok: true, version: VERSION, features: FEATURES, payments: !!deps.stripe, sampleCheckout: Billing.sampleOn(deps), youtube: !!env.YOUTUBE_API_KEY, channels: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.TOKEN_KEY), ai: !!env.GEMINI_API_KEY }));
  app.get('/api/plans', (req, res) => res.json({ plans: HLPlans.ORDER.map(id => HLPlans.PLANS[id]), meters: HLPlans.METERS }));
  app.get('/api/me', authed(), wrap(async (req, res) => {
    const x = d(req);
    const usage = await deps.store.get('usage/' + req.user.uid);
    const me = core.publicUser(req.user, usage, x.now);
    if (req.user.role === 'admin') { const q = await core.quotaDay(deps.store, x.now); me.quotaToday = { used: q.units, limit: core.unitsDaily(env), search: q.search, searchLimit: core.searchDaily(env) }; }
    me.server = { payments: !!deps.stripe, sampleCheckout: Billing.sampleOn(deps), version: VERSION, features: FEATURES };
    res.json(me);
  }));
  app.post('/api/scan', authed(), wrap(async (req, res) => {
    const b = req.body || {};
    res.json(await core.scanNiche(d(req), req.user, { q: b.q, days: b.days, region: b.region, lang: b.lang, force: !!b.force }));
  }));
  app.post('/api/video', authed(), wrap(async (req, res) => res.json({ video: await core.lookupVideo(d(req), req.user, (req.body || {}).id || (req.body || {}).url) })));
  app.post('/api/ai', authed(), wrap(async (req, res) => {
    const b = req.body || {}, x = d(req);
    if (b.kind === 'pack') return res.json(await AI.packs(x, req.user, b));
    if (b.kind === 'brief') return res.json(await AI.brief(x, req.user, b.data));
    if (b.kind === 'breakdown') return res.json(await AI.breakdown(x, req.user, b.video));
    if (b.kind === 'niche') return res.json(await AI.nicheName(x, req.user, b.video));
    if (b.kind === 'ideas') return res.json(await AI.ideas(x, req.user, b));
    if (b.kind === 'script') return res.json(await AI.script(x, req.user, b));
    throw new ApiError(400, 'input', 'Unknown AI request.');
  }));
  app.post('/api/billing/checkout', authed({ appOnly: true }), wrap(async (req, res) => res.json(await Billing.checkout(d(req), req.user, req.body || {}))));
  app.post('/api/billing/portal', authed({ appOnly: true }), wrap(async (req, res) => res.json(await Billing.portal(d(req), req.user))));
  // Sample checkout: a test payment page for trying plans before Stripe is connected (SAMPLE_CHECKOUT=on).
  app.get('/api/billing/sample/:id', authed({ appOnly: true }), wrap(async (req, res) => res.json(await Billing.sampleGet(d(req), req.user, req.params.id))));
  app.post('/api/billing/sample/:id/pay', authed({ appOnly: true }), wrap(async (req, res) => res.json(await Billing.samplePay(d(req), req.user, req.params.id, req.body || {}))));
  app.post('/api/billing/sample-cancel', authed({ appOnly: true }), wrap(async (req, res) => res.json(await Billing.sampleCancel(d(req), req.user))));
  app.post('/api/stripe/webhook', wrap(async (req, res) => res.json(await Billing.webhook(d(req), req.rawBody, req.headers['stripe-signature']))));

  app.get('/api/connections', authed({ appOnly: true }), wrap(async (req, res) => res.json({ ...(await OAuth.listConnections(d(req), req.user)), mcpUrl: pub(req) + '/mcp', tools: MCP.TOOLS.map(t => ({ name: t.name, title: t.title || '' })) })));
  app.delete('/api/connections/apps/:id', authed({ appOnly: true }), wrap(async (req, res) => { await OAuth.removeApp(d(req), req.user, req.params.id); res.json({ ok: true }); }));
  app.post('/api/connections/tokens', authed({ appOnly: true }), wrap(async (req, res) => res.json(await OAuth.createToken(d(req), req.user, (req.body || {}).name))));
  app.delete('/api/connections/tokens/:id', authed({ appOnly: true }), wrap(async (req, res) => { await OAuth.deleteToken(d(req), req.user, req.params.id); res.json({ ok: true }); }));
  app.get('/api/oauth/request/:id', authed({ appOnly: true }), wrap(async (req, res) => res.json(await OAuth.requestInfo(d(req), req.params.id))));
  app.post('/api/oauth/approve', authed({ appOnly: true }), wrap(async (req, res) => res.json(await OAuth.approve(d(req), req.user, req.body || {}))));

  const send = (res, r) => r.location ? res.redirect(r.status || 302, r.location) : r.html ? res.status(r.status).type('html').send(r.html) : res.status(r.status).json(r.json);

  /* ---------- YouTube channels (linked per HookLine account) ---------- */
  const appOrigin = req => allowed.has(req.headers.origin) ? req.headers.origin : [...allowed][0];
  app.get('/api/youtube/channels', authed({ appOnly: true }), wrap(async (req, res) => res.json(await YouTube.list(d(req), req.user))));
  app.post('/api/youtube/connect', authed({ appOnly: true }), wrap(async (req, res) => res.json(await YouTube.connect(d(req), req.user, req.body || {}))));
  app.get('/oauth/google/callback', wrap(async (req, res) => send(res, await YouTube.callback(d(req), req.query || {}))));
  app.get('/api/youtube/channels/:id', authed({ appOnly: true }), wrap(async (req, res) => res.json(await YouTube.overview(d(req), req.user, req.params.id, { fresh: req.query.fresh === '1' }))));
  app.delete('/api/youtube/channels/:id', authed({ appOnly: true }), wrap(async (req, res) => res.json(await YouTube.disconnect(d(req), req.user, req.params.id))));
  app.post('/api/youtube/channels/:id/uploads', authed({ appOnly: true }), wrap(async (req, res) => res.json(await YouTube.startUpload(d(req), req.user, req.params.id, req.body || {}, appOrigin(req)))));
  app.put('/api/youtube/uploads/:id/chunk', authed({ appOnly: true }), wrap(async (req, res) => res.json(await YouTube.relayChunk(d(req), req.user, req.params.id, rawOf(req), req.headers['content-range']))));
  app.post('/api/youtube/uploads/:id/done', authed({ appOnly: true }), wrap(async (req, res) => res.json(await YouTube.finishUpload(d(req), req.user, req.params.id, req.body || {}))));
  app.post('/api/youtube/channels/:id/videos/:vid/thumbnail', authed({ appOnly: true }), wrap(async (req, res) => res.json(await YouTube.setThumbnail(d(req), req.user, req.params.id, req.params.vid, rawOf(req), String(req.headers['content-type'] || '').split(';')[0]))));
  app.get('/api/youtube/channels/:id/audit', authed({ appOnly: true }), wrap(async (req, res) => res.json(await Audit.audit(d(req), req.user, req.params.id, { fresh: req.query.fresh === '1', cachedOnly: req.query.cached === '1' }))));
  app.post('/api/youtube/channels/:id/audit/apply', authed({ appOnly: true }), wrap(async (req, res) => { const b = req.body || {}; res.json(await Audit.apply(d(req), req.user, req.params.id, String(b.fix || ''), { value: b.value, title: b.title, description: b.description, videos: b.videos, items: b.items })); }));
  app.post('/api/youtube/channels/:id/audit/ai', authed({ appOnly: true }), wrap(async (req, res) => res.json(await Audit.aiFix(d(req), req.user, req.params.id, String((req.body || {}).kind || '')))));
  app.get('/api/youtube/channels/:id/insights', authed({ appOnly: true }), wrap(async (req, res) => res.json(await Learn.insights(d(req), req.user, req.params.id, { refresh: req.query.refresh === '1' }))));
  app.post('/api/youtube/channels/:id/ideas', authed({ appOnly: true }), wrap(async (req, res) => res.json(await Learn.insights(d(req), req.user, req.params.id, { more: true }))));
  app.get('/api/youtube/channels/:id/videos/:vid', authed({ appOnly: true }), wrap(async (req, res) => res.json(await YouTube.videoDetail(d(req), req.user, req.params.id, req.params.vid))));
  app.post('/api/youtube/channels/:id/videos/:vid/optimize', authed({ appOnly: true }), wrap(async (req, res) => res.json(await YouTube.optimize(d(req), req.user, req.params.id, req.params.vid, req.body || {}))));
  app.post('/api/youtube/channels/:id/videos/:vid', authed({ appOnly: true }), wrap(async (req, res) => res.json(await YouTube.updateVideo(d(req), req.user, req.params.id, req.params.vid, req.body || {}))));

  /* ---------- OAuth (public) ---------- */
  const meta = req => OAuth.metadata(d(req).env);
  app.get(['/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server/*rest', '/.well-known/openid-configuration'], (req, res) => res.json(meta(req).server));
  app.get(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/*rest'], (req, res) => res.json(meta(req).resource));
  app.post('/oauth/register', wrap(async (req, res) => send(res, await OAuth.register(d(req), req.body || {}))));
  app.get('/oauth/authorize', wrap(async (req, res) => send(res, await OAuth.authorize(d(req), req.query || {}))));
  app.post('/oauth/token', wrap(async (req, res) => { res.set('Cache-Control', 'no-store'); send(res, await OAuth.token(d(req), req.body || {}, req.headers)); }));
  app.post('/oauth/revoke', wrap(async (req, res) => send(res, await OAuth.revoke(d(req), req.body || {}))));

  /* ---------- MCP ---------- */
  const challenge = (req, res) => res.status(401).set('WWW-Authenticate', `Bearer resource_metadata="${pub(req)}/.well-known/oauth-protected-resource/mcp", scope="hookline"`)
    .json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Sign in to HookLine to use this connector.' } });
  app.post(['/mcp', '/mcp/'], wrap(async (req, res) => {
    const h = req.headers.authorization || '', raw = /^Bearer\s+(hl[op]_\S+)$/i.exec(h);
    const ident = raw && await OAuth.resolveToken(d(req), raw[1]);
    if (!ident) return challenge(req, res);
    const out = await MCP.handle(d(req), ident, req.body);
    if (!out) return res.status(202).end();
    res.json(out);
  }));
  app.all(['/mcp', '/mcp/'], (req, res) => res.status(405).set('Allow', 'POST, OPTIONS').json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'This MCP server answers POST requests (stateless Streamable HTTP).' } }));

  app.get('/', (req, res) => res.type('html').send(`<!doctype html><meta charset="utf-8"><title>HookLine API</title><body style="font:16px system-ui;background:#121213;color:#edebe6;padding:40px"><p>HookLine API ${VERSION}. Open the app at <a style="color:#ff6a3d" href="${env.APP_URL}">${env.APP_URL}</a>. AI tools connect to <code>${pub(req)}/mcp</code>.</p>`));

  app.use((req, res) => res.status(404).json({ error: 'notfound', message: 'Not found.' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof ApiError) return res.status(err.status).json({ error: err.code, message: err.message, ...err.extra });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'input', message: 'The request body isn\'t valid JSON.' });
    console.error(err);
    res.status(500).json({ error: 'server', message: 'Something went wrong on HookLine\'s side.' });
  });
  return app;
}

module.exports = { createApp, VERSION };
