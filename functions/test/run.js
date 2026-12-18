/* Offline end-to-end tests for the HookLine API: plans and limits, the scan cache, AI packs, OAuth
   with PKCE, the MCP connector (driven by the official MCP SDK client), personal tokens and the
   Stripe webhook. YouTube, Gemini, Firebase Auth and Stripe are faked. Run: npm test */
'use strict';
const assert = require('assert/strict');
const crypto = require('crypto');
const { createApp } = require('../src/api');
const { MemoryStore } = require('../src/store');

const ENV = { YOUTUBE_API_KEY: 'yt', GEMINI_API_KEY: 'gm', STRIPE_WEBHOOK_SECRET: 'whsec', APP_URL: 'https://app.test/hookline/v2/', PUBLIC_URL: '', ALLOWED_ORIGINS: 'https://app.test',
  PRICE_CREATOR_MONTH: 'price_cm', PRICE_CREATOR_YEAR: 'price_cy', PRICE_STUDIO_MONTH: 'price_sm', PRICE_STUDIO_YEAR: 'price_sy' };
const { fakeFetch, fakeStripe, vid, counts } = require('./fakes');

(async () => {
  const store = new MemoryStore();
  const users = { tokA: { uid: 'alice', email: 'a@x.test', email_verified: true, firebase: { sign_in_provider: 'password' } }, tokU: { uid: 'unver', email: 'u@x.test', email_verified: false, firebase: { sign_in_provider: 'password' } }, tokAdm: { uid: 'boss', email: 'b@x.test', email_verified: true, firebase: { sign_in_provider: 'google.com' } } };
  await store.set('users/boss', { email: 'b@x.test', role: 'admin', plan: 'free' });
  const app = createApp({ env: ENV, store, fetch: fakeFetch, stripe: fakeStripe, verifyIdToken: async t => { if (!users[t]) throw new Error('bad token'); return users[t]; } });
  const srv = app.listen(0); await new Promise(r => srv.once('listening', r));
  const B = 'http://127.0.0.1:' + srv.address().port;
  const call = async (method, path, { token, body, form, headers = {} } = {}) => {
    const h = { ...headers }; if (token) h.authorization = 'Bearer ' + token;
    let b; if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; b = new URLSearchParams(form).toString(); } else if (body !== undefined) { h['content-type'] = 'application/json'; b = typeof body === 'string' ? body : JSON.stringify(body); }
    const r = await fetch(B + path, { method, headers: h, body: b, redirect: 'manual' });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* not json */ }
    return { status: r.status, json, text, headers: r.headers };
  };
  let n = 0; const ok = (name) => { n++; console.log('  ok', name); };

  // health, plans, auth
  assert.equal((await call('GET', '/api/health')).json.ok, true); ok('health');
  assert.equal((await call('GET', '/api/plans')).json.plans.length, 3); ok('plans catalog');
  assert.equal((await call('GET', '/api/me')).status, 401); ok('me needs sign-in');
  assert.equal((await call('GET', '/api/me', { token: 'tokU' })).json.error, 'verify'); ok('unverified email is stopped');
  let me = (await call('GET', '/api/me', { token: 'tokA' })).json;
  assert.equal(me.plan, 'free'); assert.equal(me.limits.scans, 5); assert.equal(me.used.scans, 0); ok('new user starts on Free');
  const adm = (await call('GET', '/api/me', { token: 'tokAdm' })).json;
  assert.equal(adm.unlimited, true); assert.equal(adm.limits.scans, null); assert.ok(adm.quotaToday); ok('admin is unlimited and sees quota');

  // scans: cache, metering, limits
  let r = await call('POST', '/api/scan', { token: 'tokA', body: { q: 'stickman animation', days: 30 } });
  assert.equal(r.status, 200, r.text); assert.ok(r.json.scan.videos.length > 5); assert.equal(r.json.cached, false); ok('scan returns videos');
  const ytAfterFirst = counts().ytCalls;
  r = await call('POST', '/api/scan', { token: 'tokA', body: { q: 'Stickman  Animation', days: 30 } });
  assert.equal(r.json.cached, true); assert.equal(counts().ytCalls, ytAfterFirst); ok('same niche is served from cache');
  me = (await call('GET', '/api/me', { token: 'tokA' })).json; assert.equal(me.used.scans, 1); ok('repeat scan within 6h is free');
  r = await call('POST', '/api/scan', { token: 'tokAdm', body: { q: 'stickman animation', days: 30 } });
  assert.equal(r.json.cached, true); assert.equal(counts().ytCalls, ytAfterFirst); ok('cache is shared across users');
  for (const q of ['a1 niche', 'a2 niche', 'a3 niche', 'a4 niche']) assert.equal((await call('POST', '/api/scan', { token: 'tokA', body: { q } })).status, 200);
  r = await call('POST', '/api/scan', { token: 'tokA', body: { q: 'a5 niche' } });
  assert.equal(r.status, 402); assert.equal(r.json.error, 'limit'); assert.equal(r.json.meter, 'scans'); ok('6th scan on Free is blocked with 402');
  const q = await store.get('system/quota-' + new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }));
  assert.ok(q.units >= 1500, 'quota ledger ' + q.units); ok('YouTube quota ledger counts units');

  // video + AI
  r = await call('POST', '/api/video', { token: 'tokA', body: { url: 'https://youtu.be/' + vid(1).id } });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.video.id, vid(1).id); ok('video lookup');
  const scan = (await call('POST', '/api/scan', { token: 'tokA', body: { q: 'stickman animation', days: 30 } })).json.scan;
  const HLE = require('../shared/engine.js');
  const ctx = HLE.scanContext(scan, 'short', { chan: 'stickman battles' });
  r = await call('POST', '/api/ai', { token: 'tokA', body: { kind: 'pack', ctxs: [ctx, { ...ctx, fmt: 'long' }] } });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.packs.length, 2); ok('AI pack (both formats)');
  me = (await call('GET', '/api/me', { token: 'tokA' })).json; assert.equal(me.used.packs, 2); ok('both formats count as 2 packs');
  r = await call('POST', '/api/ai', { token: 'tokA', body: { kind: 'brief', data: HLE.briefData(scan) } }); assert.equal(r.json.brief.headline, 'Robots win'); ok('AI brief');
  r = await call('POST', '/api/ai', { token: 'tokA', body: { kind: 'breakdown', video: scan.videos[0] } }); assert.ok(r.json.breakdown.verdict); ok('AI breakdown');
  r = await call('POST', '/api/ai', { token: 'tokA', body: { kind: 'prompt', prompt: 'write me a poem' } }); assert.equal(r.status, 400); ok('free-form prompts are refused');

  // OAuth: register -> authorize -> consent -> token
  r = await call('POST', '/oauth/register', { body: { client_name: 'Claude', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] } });
  assert.equal(r.status, 201); const clientId = r.json.client_id; ok('dynamic client registration');
  assert.equal((await call('POST', '/oauth/register', { body: { redirect_uris: ['javascript:alert(1)'] } })).status, 400); ok('unsafe redirect refused');
  const meta = (await call('GET', '/.well-known/oauth-authorization-server')).json;
  assert.equal(meta.issuer, B); assert.deepEqual(meta.code_challenge_methods_supported, ['S256']); ok('server metadata');
  const prm = (await call('GET', '/.well-known/oauth-protected-resource/mcp')).json; assert.equal(prm.resource, B + '/mcp'); ok('protected resource metadata');
  const verifier = crypto.randomBytes(32).toString('base64url'), challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const authQ = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz', scope: 'hookline' });
  r = await call('GET', '/oauth/authorize?' + authQ);
  assert.equal(r.status, 302); const loc = r.headers.get('location'); assert.ok(loc.startsWith(ENV.APP_URL + '#connect/')); ok('authorize sends the user to the consent screen');
  const evil = await call('GET', '/oauth/authorize?' + new URLSearchParams({ ...Object.fromEntries(authQ), redirect_uri: 'https://evil.test/cb' }));
  assert.equal(evil.status, 400); ok('mismatched redirect is stopped');
  const reqId = loc.split('#connect/')[1];
  r = await call('GET', '/api/oauth/request/' + reqId, { token: 'tokA' }); assert.equal(r.json.clientName, 'Claude'); assert.equal(r.json.redirectHost, 'claude.ai'); ok('consent screen details');
  r = await call('POST', '/api/oauth/approve', { token: 'tokA', body: { id: reqId, allow: true } });
  const cb = new URL(r.json.redirect); assert.equal(cb.searchParams.get('state'), 'xyz'); const code = cb.searchParams.get('code'); assert.ok(code); ok('approve returns a code');
  r = await call('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code, client_id: clientId, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_verifier: 'wrong' } });
  assert.equal(r.json.error, 'invalid_grant'); ok('wrong PKCE verifier is refused (and burns the code)');
  // second round for a real token
  r = await call('GET', '/oauth/authorize?' + authQ); const reqId2 = r.headers.get('location').split('#connect/')[1];
  const code2 = new URL((await call('POST', '/api/oauth/approve', { token: 'tokA', body: { id: reqId2, allow: true } })).json.redirect).searchParams.get('code');
  r = await call('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code: code2, client_id: clientId, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_verifier: verifier } });
  assert.equal(r.status, 200, r.text); const tok = r.json; assert.ok(tok.access_token.startsWith('hlo_')); assert.ok(tok.refresh_token.startsWith('hlr_')); ok('token exchange with PKCE');
  r = await call('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code: code2, client_id: clientId, code_verifier: verifier } }); assert.equal(r.json.error, 'invalid_grant'); ok('codes are single-use');

  // MCP: 401 challenge, then the official SDK client
  r = await call('POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  assert.equal(r.status, 401); assert.match(r.headers.get('www-authenticate'), /resource_metadata="http:\/\/127\.0\.0\.1:\d+\/\.well-known\/oauth-protected-resource\/mcp"/); ok('MCP without a token gets the OAuth challenge');
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const mcp = new Client({ name: 'test', version: '1.0.0' });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(B + '/mcp'), { requestInit: { headers: { authorization: 'Bearer ' + tok.access_token } } }));
  const tools = (await mcp.listTools()).tools.map(t => t.name);
  assert.ok(['scan_niche', 'get_breakouts', 'get_best_post_times', 'analyze_video', 'generate_content_pack', 'list_saved_packs', 'update_pack', 'get_usage'].every(t => tools.includes(t))); ok('SDK client lists ' + tools.length + ' tools');
  let res = await mcp.callTool({ name: 'scan_niche', arguments: { niche: 'stickman animation', timezone: 'America/Chicago' } });
  assert.ok(!res.isError, JSON.stringify(res)); assert.equal(res.structuredContent.niche, 'stickman animation'); assert.ok(res.structuredContent.bestPostTimes.length); ok('scan_niche over MCP');
  res = await mcp.callTool({ name: 'get_best_post_times', arguments: { niche: 'stickman animation', timezone: 'America/Chicago', format: 'short' } });
  assert.ok(res.structuredContent.best[0].next); ok('get_best_post_times with time zone');
  res = await mcp.callTool({ name: 'generate_content_pack', arguments: { niche: 'stickman animation', format: 'short', channel_topic: 'stickman battles' } });
  assert.ok(!res.isError, JSON.stringify(res.content)); const pid = res.structuredContent.packs[0].id; assert.ok(res.structuredContent.packs[0].prompt.includes('STYLE')); ok('generate_content_pack writes and saves a pack');
  res = await mcp.callTool({ name: 'list_saved_packs', arguments: {} }); assert.equal(res.structuredContent.packs[0].id, pid); ok('list_saved_packs');
  res = await mcp.callTool({ name: 'update_pack', arguments: { id: pid, post_at: '2026-12-20T18:00:00Z', status: 'scripted' } }); assert.equal(res.structuredContent.status, 'scripted'); assert.equal(res.structuredContent.postAt, '2026-12-20T18:00:00.000Z'); ok('update_pack moves it in the planner');
  res = await mcp.callTool({ name: 'get_usage', arguments: {} }); assert.equal(res.structuredContent.plan, 'Free'); ok('get_usage');
  for (let i = 0; i < 8; i++) await mcp.callTool({ name: 'generate_content_pack', arguments: { niche: 'stickman animation', save: false } });
  res = await mcp.callTool({ name: 'generate_content_pack', arguments: { niche: 'stickman animation' } });
  assert.equal(res.isError, true); assert.match(res.content[0].text, /Upgrade at/); ok('plan limit reaches the AI tool with an upgrade link');
  await mcp.close();

  // refresh rotation, personal tokens, revoke
  r = await call('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id: clientId } }); assert.equal(r.status, 200); const tok2 = r.json; ok('refresh token works');
  r = await call('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id: clientId } }); assert.equal(r.json.error, 'invalid_grant'); ok('refresh tokens rotate');
  r = await call('POST', '/api/connections/tokens', { token: 'tokA', body: { name: 'Claude Code' } }); const pat = r.json.token; assert.ok(pat.startsWith('hlp_')); ok('personal token created');
  r = await call('POST', '/mcp', { token: pat, body: { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'get_usage', arguments: {} } } }); assert.equal(r.json.result.structuredContent.plan, 'Free'); ok('personal token works on MCP');
  r = await call('POST', '/api/connections/tokens', { token: pat, body: { name: 'x' } }); assert.equal(r.status, 403); ok('tokens cannot manage connections');
  const conns = (await call('GET', '/api/connections', { token: 'tokA' })).json; assert.equal(conns.apps[0].name, 'Claude'); assert.equal(conns.tokens.length, 1); assert.equal(conns.mcpUrl, B + '/mcp'); ok('connections list');
  await call('DELETE', '/api/connections/apps/' + clientId, { token: 'tokA' });
  r = await call('POST', '/mcp', { token: tok2.access_token, body: { jsonrpc: '2.0', id: 1, method: 'ping' } }); assert.equal(r.status, 401); ok('removing the app revokes its tokens');
  r = await call('POST', '/mcp', { token: pat, body: { jsonrpc: '2.0', method: 'notifications/initialized' } }); assert.equal(r.status, 202); ok('notifications get 202');

  // billing
  r = await call('POST', '/api/billing/checkout', { token: 'tokA', body: { plan: 'creator', interval: 'month' } }); assert.equal(r.json.url, 'https://checkout.stripe.test/price_cm'); ok('checkout session');
  const ev = { type: 'checkout.session.completed', data: { object: { mode: 'subscription', customer: 'cus_1', client_reference_id: 'alice', subscription: 'sub_1' } } };
  assert.equal((await call('POST', '/api/stripe/webhook', { body: JSON.stringify(ev), headers: { 'stripe-signature': 'bad' } })).status, 400); ok('webhook signature checked');
  r = await call('POST', '/api/stripe/webhook', { body: JSON.stringify(ev), headers: { 'stripe-signature': 'good' } }); assert.equal(r.json.received, true);
  me = (await call('GET', '/api/me', { token: 'tokA' })).json; assert.equal(me.plan, 'creator'); assert.equal(me.limits.scans, 60); assert.equal(me.billing.status, 'active'); ok('webhook upgrades the plan');
  r = await call('POST', '/api/billing/checkout', { token: 'tokA', body: { plan: 'studio', interval: 'year' } }); assert.equal(r.json.url, 'https://billing.stripe.test/portal'); ok('subscribers change plans in the portal');
  const del = { type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled', metadata: {}, items: { data: [{ price: { id: 'price_cm' } }] } } } };
  await call('POST', '/api/stripe/webhook', { body: JSON.stringify(del), headers: { 'stripe-signature': 'good' } });
  me = (await call('GET', '/api/me', { token: 'tokA' })).json; assert.equal(me.plan, 'free'); ok('cancellation returns to Free');

  // CORS
  r = await call('OPTIONS', '/api/me', { headers: { origin: 'https://app.test', 'access-control-request-method': 'GET' } }); assert.equal(r.headers.get('access-control-allow-origin'), 'https://app.test'); ok('CORS for the app');
  r = await call('OPTIONS', '/api/me', { headers: { origin: 'https://evil.test' } }); assert.equal(r.headers.get('access-control-allow-origin'), null); ok('CORS refuses other sites');

  srv.close();
  console.log(`\n${n} checks passed`);
})().catch(e => { console.error('\nFAILED:', e); process.exit(1); });
