/* Offline end-to-end tests for the HookLine API: plans and limits, the scan cache, AI packs, OAuth
   with PKCE, the MCP connector (driven by the official MCP SDK client), personal tokens and the
   Stripe webhook. YouTube, Gemini, Firebase Auth and Stripe are faked. Run: npm test */
'use strict';
const assert = require('assert/strict');
const crypto = require('crypto');
const { createApp } = require('../src/api');
const { MemoryStore } = require('../src/store');

const ENV = { YOUTUBE_API_KEY: 'yt', GEMINI_API_KEY: 'gm', STRIPE_WEBHOOK_SECRET: 'whsec', APP_URL: 'https://app.test/hookline/v2/', PUBLIC_URL: '', ALLOWED_ORIGINS: 'https://app.test',
  PRICE_CREATOR_MONTH: 'price_cm', PRICE_CREATOR_YEAR: 'price_cy', PRICE_STUDIO_MONTH: 'price_sm', PRICE_STUDIO_YEAR: 'price_sy',
  GOOGLE_CLIENT_ID: 'gid.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'gsecret', TOKEN_KEY: 'test-key' };
const { fakeFetch, fakeStripe, vid, counts, G } = require('./fakes');
const YouTube = require('../src/youtube');

(async () => {
  const store = new MemoryStore();
  const users = { tokA: { uid: 'alice', email: 'a@x.test', email_verified: true, firebase: { sign_in_provider: 'password' } }, tokU: { uid: 'unver', email: 'u@x.test', email_verified: false, firebase: { sign_in_provider: 'password' } }, tokAdm: { uid: 'boss', email: 'b@x.test', email_verified: true, firebase: { sign_in_provider: 'google.com' } } };
  await store.set('users/boss', { email: 'b@x.test', role: 'admin', plan: 'free' });
  const app = createApp({ env: ENV, store, fetch: fakeFetch, stripe: fakeStripe, verifyIdToken: async t => { if (!users[t]) throw new Error('bad token'); return users[t]; } });
  const srv = app.listen(0); await new Promise(r => srv.once('listening', r));
  const B = 'http://127.0.0.1:' + srv.address().port;
  const call = async (method, path, { token, body, form, headers = {}, base = B } = {}) => {
    const h = { ...headers }; if (token) h.authorization = 'Bearer ' + token;
    let b; if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; b = new URLSearchParams(form).toString(); } else if (Buffer.isBuffer(body)) b = body; else if (body !== undefined) { h['content-type'] = 'application/json'; b = typeof body === 'string' ? body : JSON.stringify(body); }
    const r = await fetch(base + path, { method, headers: h, body: b, redirect: 'manual' });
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
  me = (await call('GET', '/api/me', { token: 'tokA' })).json; assert.equal(me.used.scans, 1); assert.equal(me.periods.scans, 'day'); ok('the same niche again is free');
  r = await call('POST', '/api/scan', { token: 'tokA', body: { q: 'stickman animation', days: 7 } }); assert.equal(r.status, 200); assert.equal(r.json.cached, false);
  r = await call('POST', '/api/scan', { token: 'tokA', body: { q: 'stickman animation', days: 90, region: 'GB' } }); assert.equal(r.status, 200);
  assert.equal((await call('GET', '/api/me', { token: 'tokA' })).json.used.scans, 1); ok('other time ranges and regions of a scanned niche are free');
  const ytBeforeRefresh = counts().ytCalls;
  r = await call('POST', '/api/scan', { token: 'tokA', body: { q: 'stickman animation', days: 30, force: true } }); assert.equal(r.json.cached, true); assert.equal(counts().ytCalls, ytBeforeRefresh); ok('a refresh within 15 minutes shows the last fetch');
  r = await call('POST', '/api/scan', { token: 'tokAdm', body: { q: 'stickman animation', days: 30 } });
  assert.equal(r.json.cached, true); assert.equal(counts().ytCalls, ytBeforeRefresh); ok('cache is shared across users');
  for (const q of ['a1 niche', 'a2 niche', 'a3 niche', 'a4 niche']) assert.equal((await call('POST', '/api/scan', { token: 'tokA', body: { q } })).status, 200);
  r = await call('POST', '/api/scan', { token: 'tokA', body: { q: 'a5 niche' } });
  assert.equal(r.status, 402); assert.equal(r.json.error, 'limit'); assert.equal(r.json.meter, 'scans'); assert.equal(r.json.period, 'day'); assert.ok(r.json.message.includes("today's 5")); ok('6th new niche in a day on Free is blocked with 402');
  assert.equal((await call('POST', '/api/scan', { token: 'tokA', body: { q: 'a2 niche', days: 7 } })).status, 200); ok('niches already scanned today still work at the limit');
  const tomorrow = await (async () => { const st = await store.get('usage/alice'); const k = Object.keys(st).find(x => x.startsWith('d')); return { k, n: st[k].scans }; })();
  assert.equal(tomorrow.n, 5); assert.ok(/^d\d{4}-\d{2}-\d{2}$/.test(tomorrow.k)); ok('scans are counted in a daily bucket');
  const q = await store.get('system/quota-' + new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }));
  assert.ok(q.search >= 15 && q.search % 3 === 0, 'search calls ' + q.search); assert.ok(q.units > 0 && q.units < 1500, 'units ' + q.units); ok('YouTube ledger counts search calls and other units separately');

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
  for (let i = 0; i < 13; i++) await mcp.callTool({ name: 'generate_content_pack', arguments: { niche: 'stickman animation', save: false } });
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
  me = (await call('GET', '/api/me', { token: 'tokA' })).json; assert.equal(me.plan, 'creator'); assert.equal(me.limits.scans, 30); assert.equal(me.billing.status, 'active'); ok('webhook upgrades the plan');
  r = await call('POST', '/api/billing/checkout', { token: 'tokA', body: { plan: 'studio', interval: 'year' } }); assert.equal(r.json.url, 'https://billing.stripe.test/portal'); ok('subscribers change plans in the portal');
  const del = { type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled', metadata: {}, items: { data: [{ price: { id: 'price_cm' } }] } } } };
  await call('POST', '/api/stripe/webhook', { body: JSON.stringify(del), headers: { 'stripe-signature': 'good' } });
  me = (await call('GET', '/api/me', { token: 'tokA' })).json; assert.equal(me.plan, 'free'); ok('cancellation returns to Free');

  // YouTube channel linking (vidIQ-style): connect, callback, stats, upload, schedule, edit, reauth, disconnect
  r = await call('GET', '/api/youtube/channels', { token: 'tokA' }); assert.deepEqual(r.json.channels, []); assert.equal(r.json.max, 1); assert.equal(r.json.configured, true); ok('no channels yet, Free links 1');
  r = await call('POST', '/api/youtube/connect', { token: 'tokA', body: {} });
  let gurl = new URL(r.json.url);
  assert.equal(gurl.hostname, 'accounts.google.com'); assert.equal(gurl.searchParams.get('access_type'), 'offline'); assert.equal(gurl.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(gurl.searchParams.get('redirect_uri'), B + '/oauth/google/callback'); assert.ok(gurl.searchParams.get('scope').includes('yt-analytics.readonly')); assert.ok(gurl.searchParams.get('prompt').includes('consent')); ok('connect builds the Google sign-in URL');
  const st1 = gurl.searchParams.get('state');
  r = await call('GET', '/oauth/google/callback?state=' + st1 + '&code=ch:' + G.channel);
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), ENV.APP_URL + '#channels?yt=connected&ch=' + G.channel); ok('callback links the channel and returns to the app');
  r = await call('GET', '/oauth/google/callback?state=' + st1 + '&code=ch:' + G.channel); assert.ok(r.headers.get('location').endsWith('reason=expired')); ok('sign-in states work once');
  r = await call('GET', '/api/youtube/channels', { token: 'tokA' });
  assert.equal(r.json.channels.length, 1); assert.equal(r.json.channels[0].title, 'RedLion Animations'); assert.equal(r.json.channels[0].subs, 1240); assert.equal(r.json.channels[0].refresh, undefined); ok('channel list never shows tokens');
  const stored = await store.get('users/alice/youtube/' + G.channel); assert.ok(stored.refresh.startsWith('v1.') && !stored.refresh.includes('1//r.')); assert.equal(YouTube.open(ENV, stored.refresh), '1//r.' + G.channel); ok('refresh token stored encrypted');
  await store.set('users/alice/youtube/' + G.channel, { subs: 1, statsAt: Date.now() - 40 * 864e5 }, { merge: true });
  assert.equal((await call('GET', '/api/youtube/channels', { token: 'tokA' })).json.channels[0].subs, 1240); ok('stats older than 25 days are refreshed');
  r = await call('POST', '/api/youtube/connect', { token: 'tokA', body: {} }); assert.equal(r.status, 402); assert.equal(r.json.meter, 'channels'); ok('Free plan stops a second channel');
  r = await call('POST', '/api/youtube/connect', { token: 'tokA', body: { reconnect: G.channel } }); assert.equal(r.status, 200); ok('reconnecting a linked channel is allowed at the limit');
  G.scope = 'https://www.googleapis.com/auth/youtube';
  gurl = new URL((await call('POST', '/api/youtube/connect', { token: 'tokAdm', body: {} })).json.url);
  r = await call('GET', '/oauth/google/callback?state=' + gurl.searchParams.get('state') + '&code=ch:UCadmin00000000000000b'); assert.ok(r.headers.get('location').endsWith('reason=scopes')); assert.ok(G.revoked.includes('1//r.UCadmin00000000000000b')); ok('unticked permissions are refused and revoked');
  G.scope = 'https://www.googleapis.com/auth/youtube https://www.googleapis.com/auth/yt-analytics.readonly';
  gurl = new URL((await call('POST', '/api/youtube/connect', { token: 'tokAdm', body: {} })).json.url);
  r = await call('GET', '/oauth/google/callback?state=' + gurl.searchParams.get('state') + '&error=access_denied'); assert.ok(r.headers.get('location').endsWith('reason=denied')); ok('declining on Google is reported');
  G.nochannel = true; gurl = new URL((await call('POST', '/api/youtube/connect', { token: 'tokAdm', body: {} })).json.url);
  r = await call('GET', '/oauth/google/callback?state=' + gurl.searchParams.get('state') + '&code=ch:UCx'); assert.ok(r.headers.get('location').endsWith('reason=nochannel')); G.nochannel = false; ok('Google accounts without a channel are reported');

  r = await call('GET', '/api/youtube/channels/' + G.channel, { token: 'tokA' });
  assert.equal(r.json.cached, false); assert.equal(r.json.videos.length, 20); assert.ok(r.json.videos[0].publishAt); assert.equal(r.json.videos[0].privacy, 'private');
  assert.equal(r.json.analytics.views, [...Array(28)].reduce((a, _, i) => a + 100 + i * 10, 0)); assert.equal(r.json.analytics.days.length, 28); assert.equal(r.json.analytics.avgViewSec, 61); ok('overview: 28-day analytics and recent plus scheduled uploads');
  assert.equal((await call('GET', '/api/youtube/channels/' + G.channel, { token: 'tokA' })).json.cached, true); ok('overview is cached');
  r = await call('POST', '/mcp', { token: pat, body: { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'get_channel_stats', arguments: {} } } });
  assert.equal(r.json.result.structuredContent.channel.title, 'RedLion Animations'); assert.ok(r.json.result.structuredContent.uploads[0].scheduledFor); ok('AI tools can read channel stats');

  const later = new Date(Date.now() + 2 * 864e5).toISOString();
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/uploads', { token: 'tokA', body: { title: 'Robot <b>Rematch</b>', size: 20, mime: 'video/mp4', publishAt: new Date(Date.now() - 6e4).toISOString() } });
  assert.equal(r.status, 400); assert.equal((await call('GET', '/api/me', { token: 'tokA' })).json.used.uploads, 0); ok('past post times are refused before charging');
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/uploads', { token: 'tokA', headers: { origin: 'https://app.test' }, body: { title: 'Robot <b>Rematch</b>', description: 'Part 4 #stickman', tags: ['stickman', '#robot fight'], size: 20, mime: 'video/mp4', publishAt: later, synthetic: true, packId: 'p1' } });
  const up = r.json; assert.ok(up.uploadUrl.includes('upload_id=')); assert.equal(up.privacy, 'private'); assert.ok(up.publishAt); assert.equal(G.origin, 'https://app.test');
  const gm = G.uploads[new URL(up.uploadUrl).searchParams.get('upload_id')].meta; assert.equal(gm.snippet.title, 'Robot bRematch/b'); assert.deepEqual(gm.snippet.tags, ['stickman', 'robot fight']); assert.equal(gm.status.containsSyntheticMedia, true); assert.equal(gm.status.selfDeclaredMadeForKids, false);
  assert.equal((await call('GET', '/api/me', { token: 'tokA' })).json.used.uploads, 1); ok('upload opens a YouTube session with the browser origin and metadata');
  const chunk = (from, to) => call('PUT', '/api/youtube/uploads/' + up.uploadId + '/chunk', { token: 'tokA', body: Buffer.alloc(to - from + 1, 1), headers: { 'content-type': 'application/octet-stream', 'content-range': `bytes ${from}-${to}/20` } });
  r = await chunk(0, 9); assert.equal(r.json.done, false); assert.equal(r.json.range, 'bytes=0-9');
  r = await chunk(10, 19); assert.equal(r.json.done, true); const newVid = r.json.videoId; ok('chunks relay through HookLine when the browser cannot reach YouTube');
  r = await call('POST', '/api/youtube/uploads/' + up.uploadId + '/done', { token: 'tokA', body: { videoId: newVid } });
  assert.equal(r.json.url, 'https://youtu.be/' + newVid); assert.equal(r.json.publishAt, later); ok('finished upload is checked on the channel');
  assert.equal((await chunk(0, 9)).status, 409); ok('finished uploads close');
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/videos/' + newVid + '/thumbnail', { token: 'tokA', body: Buffer.from('jpegdata'), headers: { 'content-type': 'image/jpeg' } }); assert.equal(r.json.ok, true); assert.equal(G.thumbs, 1);
  assert.equal((await call('POST', '/api/youtube/channels/' + G.channel + '/videos/' + newVid + '/thumbnail', { token: 'tokA', body: Buffer.from('gif'), headers: { 'content-type': 'image/gif' } })).status, 400); ok('thumbnail is set (JPG or PNG only)');
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/videos/own1vvvvvvv', { token: 'tokA', body: { title: 'Robot Uprising 1 (Director\'s Cut)', publishAt: later } });
  assert.equal(r.json.video.title, 'Robot Uprising 1 (Director\'s Cut)'); assert.equal(r.json.video.privacy, 'private'); assert.equal(r.json.video.publishAt, later); assert.equal(G.updates, 1); ok('videos can be retitled and rescheduled');
  // AI tools upload through HookLine too: open the session, send the bytes to YouTube, finish; thumbnail; unschedule.
  { const rpc = async (name, args) => (await call('POST', '/mcp', { token: pat, body: { jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name, arguments: args } } })).json.result;
    const listed = (await call('POST', '/mcp', { token: pat, body: { jsonrpc: '2.0', id: 10, method: 'tools/list' } })).json.result.tools.map(t => t.name);
    assert.ok(['upload_video', 'finish_video_upload', 'set_video_thumbnail'].every(t => listed.includes(t))); ok('MCP lists the upload tools');
    const used0 = (await call('GET', '/api/me', { token: 'tokA' })).json.used.uploads;
    let x = await rpc('upload_video', { title: 'Stickman <i>Portal</i> Fail', file_size: 20, publish_at: later, tags: ['stickman', 'portal'], synthetic_media: true, pack_id: pid });
    assert.ok(!x.isError, JSON.stringify(x.content)); const u1 = x.structuredContent;
    assert.ok(u1.upload_url.includes('upload_id=')); assert.equal(u1.privacy, 'private'); assert.equal(u1.publishAt, later); assert.equal(G.origin, null); assert.equal(u1.channel_id, G.channel);
    const gm1 = G.uploads[new URL(u1.upload_url).searchParams.get('upload_id')].meta; assert.equal(gm1.snippet.title, 'Stickman iPortal/i Fail'); assert.equal(gm1.status.containsSyntheticMedia, true);
    assert.equal((await call('GET', '/api/me', { token: 'tokA' })).json.used.uploads, used0 + 1); ok('upload_video opens a YouTube session for the AI tool and uses one upload');
    x = await rpc('finish_video_upload', { upload_id: u1.upload_id }); assert.equal(x.structuredContent.done, false); assert.equal(x.structuredContent.bytesReceived, 0); assert.equal(x.structuredContent.upload_url, u1.upload_url);
    await fakeFetch(u1.upload_url, { method: 'PUT', headers: { 'content-range': 'bytes 0-11/20' }, body: Buffer.alloc(12, 1) });
    x = await rpc('finish_video_upload', { upload_id: u1.upload_id }); assert.equal(x.structuredContent.done, false); assert.equal(x.structuredContent.bytesReceived, 12); assert.ok(x.structuredContent.next.includes('bytes 12-19/20')); ok('finish_video_upload reports how much YouTube has so the tool can resume');
    await fakeFetch(u1.upload_url, { method: 'PUT', headers: { 'content-range': 'bytes 12-19/20' }, body: Buffer.alloc(8, 1) });
    x = await rpc('finish_video_upload', { upload_id: u1.upload_id }); const fin = x.structuredContent;
    assert.ok(!x.isError, JSON.stringify(x.content)); assert.equal(fin.done, true); assert.ok(fin.url.startsWith('https://youtu.be/')); assert.equal(fin.publishAt, later);
    assert.equal(fin.pack.status, 'scheduled'); assert.equal(fin.pack.postAt, later);
    assert.equal((await store.get('userdata/alice/packs/' + pid)).youtube.videoId, fin.videoId); ok('finish_video_upload finds the video, checks it on the channel and schedules its pack');
    assert.equal((await rpc('finish_video_upload', { upload_id: u1.upload_id })).structuredContent.videoId, fin.videoId); ok('finishing twice is safe');
    x = await rpc('upload_video', { title: 'Too soon', file_size: 20, publish_at: new Date(Date.now() + 6e4).toISOString() }); assert.equal(x.isError, true);
    assert.equal((await call('GET', '/api/me', { token: 'tokA' })).json.used.uploads, used0 + 1); ok('bad post times are refused before charging');
    x = await rpc('set_video_thumbnail', { video_id: fin.videoId, file_size: 150000 });
    assert.ok(!x.isError, JSON.stringify(x.content)); assert.ok(x.structuredContent.upload_url.includes('upload_id=')); assert.deepEqual(G.thumbOpen, { videoId: fin.videoId, size: 150000, type: 'image/jpeg' });
    assert.equal((await rpc('set_video_thumbnail', { video_id: fin.videoId, file_size: 3 * 1024 * 1024 })).isError, true);
    assert.equal((await rpc('set_video_thumbnail', { video_id: fin.videoId, file_size: 1000, mime_type: 'image/gif' })).isError, true); ok('set_video_thumbnail opens a thumbnail upload (JPG or PNG under 2 MB)');
    x = await rpc('update_video_details', { channel_id: G.channel, video_id: 'own0vvvvvvv', publish_at: null });
    assert.ok(!x.isError, JSON.stringify(x.content)); assert.equal(x.structuredContent.video.scheduledFor, null); assert.equal(x.structuredContent.video.privacy, 'private'); ok('update_video_details takes a scheduled time off');
  }
  r = await call('GET', '/api/youtube/channels/' + G.channel + '/videos/own1vvvvvvv', { token: 'tokA' });
  assert.ok(r.json.video.description.includes('robot war')); assert.equal(r.json.video.categoryId, '1'); assert.deepEqual(r.json.playlists.map(p => [p.id, p.has]), [['PLseries', true], ['PLshorts', false]]); ok('video details include description, category and playlists');
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/videos/own1vvvvvvv', { token: 'tokA', body: { description: 'New description', categoryId: '24', tags: ['robots'], playlists: ['PLshorts'] } });
  assert.equal(r.status, 200, r.text); assert.ok(G.pl.has('PLshorts|own1vvvvvvv') && !G.pl.has('PLseries|own1vvvvvvv')); assert.equal(r.json.video.categoryId, '24'); ok('category, tags and playlists can be changed');
  const insBefore = (await call('GET', '/api/me', { token: 'tokA' })).json.used.insights;
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/videos/own1vvvvvvv/optimize', { token: 'tokA', body: {} });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.titles.length, 3); assert.equal(r.json.niche, 'stickman animation'); assert.deepEqual(r.json.hashtags, ['#stickman', '#robot', '#animation']); assert.ok(r.json.tags.includes('stickman vs robot'));
  assert.equal((await call('GET', '/api/me', { token: 'tokA' })).json.used.insights, insBefore + 1); ok('AI suggestions read the niche and use one brief');
  r = await call('GET', '/api/youtube/channels/' + G.channel + '/insights', { token: 'tokA' });
  assert.equal(r.status, 200, r.text); const prof = r.json.profile;
  assert.equal(prof.n, 23); assert.equal(prof.niche, 'stickman animation'); assert.ok(prof.pillars.length >= 2, 'pillars ' + prof.pillars.length);
  assert.ok(prof.pillars.some(p => p.terms.includes('minecraft')) && prof.pillars.some(p => p.terms.includes('robot')), JSON.stringify(prof.pillars.map(p => p.terms))); ok('k-means finds the channel\'s two content pillars');
  const numEff = prof.drivers.find(d => d.key === 'num'); assert.ok(numEff && numEff.effect > 50, JSON.stringify(prof.drivers)); ok('the regression learns that number titles win on this channel');
  assert.ok(prof.breakouts.length >= 1 && prof.breakouts[0].mult >= 1.5); assert.equal(prof.formats.short.n + prof.formats.long.n, 23); assert.ok(prof.cadence.perWeek > 0); assert.equal(prof.history.length, 1); ok('breakouts, formats, rhythm and history are learned');
  assert.equal(r.json.daily.ideas.length, 3); assert.ok(r.json.daily.focus); ok('today\'s 3 ideas come with a focus');
  { const rid = r.json.daily.ideas.find(x => x.rides); assert.ok(rid && rid.rides.views > 0 && rid.rides.url.includes(rid.rides.id) && !rid.rides.id.startsWith('own'), JSON.stringify(r.json.daily.ideas)); assert.ok(r.json.daily.ideas.filter(x => x.rides).length === 1); ok('an idea that rides a trend names a real video from the niche scan, with its views and age'); }
  const insB = (await call('GET', '/api/me', { token: 'tokA' })).json.used;
  const gemB = counts().geminiCalls; r = await call('GET', '/api/youtube/channels/' + G.channel + '/insights', { token: 'tokA' }); assert.equal(counts().geminiCalls, gemB); ok('profile and ideas are cached for the day');
  { const at0 = r.json.profile.at; await new Promise(res => setTimeout(res, 5));
    const prev = await store.get('chprofiles/alice_' + G.channel); await store.set('chprofiles/alice_' + G.channel, { ...prev, at: prev.at - 3 * 6e4 });
    r = await call('GET', '/api/youtube/channels/' + G.channel + '/insights?refresh=1', { token: 'tokA' }); assert.ok(r.json.profile.at > at0 - 3 * 6e4 && r.json.profile.at !== prev.at - 3 * 6e4); assert.equal(r.json.profile.studied, 24);
    ok('Relearn re-reads the channel, and topics use every public and scheduled video'); }
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/ideas', { token: 'tokA', body: {} }); assert.equal(r.json.daily.ideas.length, 3);
  assert.equal((await call('GET', '/api/me', { token: 'tokA' })).json.used.insights, insB.insights + 1); assert.equal((await call('GET', '/api/me', { token: 'tokA' })).json.used.scans, insB.scans); ok('new ideas use one brief and no scans');
  // The learning loop: a cross-validated model, forecasts, grades on real results, the playbook, and the
  // niche learning that only ever sees public scan data.
  {
    const Learn = require('../src/learn'), Model = require('../src/model'), Global = require('../src/globalml'), Voice = require('../src/voice'), MCPm = require('../src/mcp'), HLE = require('../shared/engine.js');
    const noNested = (o, path = '') => { if (Array.isArray(o)) o.forEach((x, i) => { assert.ok(!Array.isArray(x), 'nested array at ' + path); noNested(x, path + '.' + i); }); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noNested(v, path + '.' + k); };
    const pb0 = r.json.playbook;
    const pr = await store.get('chprofiles/alice_' + G.channel);
    assert.ok(pr.model && pr.model.n === 23 && typeof pr.model.cvR2 === 'number' && pr.model.lambda > 0); ok('the channel model trains with a cross-validated ridge strength');
    assert.ok(pr.model.cvR2 > 30, 'cvR2 ' + pr.model.cvR2); ok('the model predicts views on uploads it has not seen (held-out accuracy ' + pr.model.cvR2 + '%)');
    const led = await store.get('chvids/alice_' + G.channel);
    assert.ok(led && led.v.own5vvvvvvv.snaps.length >= 1 && led.v.own0vvvvvvv.pred && led.v.own0vvvvvvv.pred.m > 0); ok('uploads get view snapshots, and the scheduled one a forecast before its results exist');
    assert.ok(pr.recent.length >= 5 && pr.recent.every(g => ['worked', 'as usual', 'underperformed'].includes(g.result) && Array.isArray(g.why) && Array.isArray(g.quality))); ok('recent uploads are graded on real results, with why');
    noNested(pr); noNested(led); ok('stored learning has no nested arrays, so Firestore can store it');
    assert.ok(pr.bestBy && Array.isArray(pr.bestBy.short) && Array.isArray(pr.bestBy.long) && pr.bestBy.short.every(b => b.fmt === 'short') && pr.bestBy.long.every(b => b.fmt === 'long')); ok('posting windows are learned separately for Shorts and longform');
    { const pbw = Learn.playbook(pr); assert.ok(pbw.windows.every(w => w.format === 'short' || w.format === 'long') && !pbw.rules.some(x => /Shorts and longform together/.test(x))); }
    { const few = Learn.playbook({ ...pr, bestBy: { short: pr.bestBy.short, long: [] }, formats: { ...pr.formats, long: { n: 2, medViews: 300 } } }); assert.ok(few.rules.some(x => /^Longform: only 2 public longform videos so far, too few/.test(x)), JSON.stringify(few.rules)); ok('a format with too few uploads says so and falls back to the niche windows'); }
    assert.ok(pb0 && pb0.rules.length >= 3 && pb0.mix.some(m => m.pillar === 'New angle') && pb0.mix.reduce((a, m) => a + m.uploads, 0) === 5, JSON.stringify(pb0 && pb0.mix)); ok('the playbook turns the learning into rules and a 5-upload mix with one test slot');
    assert.ok(pb0.rules.some(x => /number/i.test(x)), JSON.stringify(pb0.rules)); assert.ok(pb0.model && pb0.model.summary); ok('the playbook carries what the model found and how far to trust it');
    const fNum = Model.predict(pr.model, { title: 'Stickman robot fight 9 rounds', isShort: true }), fNo = Model.predict(pr.model, { title: 'Stickman robot fight tour', isShort: true });
    assert.ok(fNum.mult > fNo.mult * 1.5, JSON.stringify([fNum, fNo])); ok('forecasts follow what the channel\'s results show');
    const mi = await MCPm.HANDLERS.get_channel_insights({ store, env: ENV, fetch: fakeFetch }, { uid: 'alice', plan: 'free', role: 'user' }, {});
    assert.ok(mi.playbook && mi.playbook.rules.length && mi.nicheLearning && !mi.model && !mi.history && mi.today.ideas.length === 3); ok('the connector returns the playbook first, without the raw model');
    { const u = (await store.get('usage/alice')) || {}, mk = new Date().toISOString().slice(0, 7); u[mk] = { ...(u[mk] || {}), insights: 0, packs: 0 }; await store.set('usage/alice', u); }
    const ctxP = { niche: 'stickman animation', fmt: 'short', chan: 'stickman animation', days: [], hour: 18, style: 'stickman', kws: [], pats: [], bo: [], trend: [] };
    let rp = await call('POST', '/api/ai', { token: 'tokA', body: { kind: 'pack', ctxs: [ctxP] } }); assert.equal(rp.status, 200, rp.text);
    const pk = rp.json.packs[0];
    assert.equal(pk.learned && pk.learned.channel, 'RedLion Animations'); assert.equal(pk.titles.length, 3); ok('packs in the channel\'s niche follow its learning');
    assert.ok(pk.forecast && pk.forecast.mult > 0 && /\d/.test(pk.titles[0]), JSON.stringify([pk.titles, pk.forecast])); ok('pack titles are ranked by the channel model\'s forecast');
    assert.equal(HLE.voiceCheck(pk.description).length, 0, pk.description); assert.ok(pk.description.includes('#a') && !pk.titles.some(t => /get ready/i.test(t))); ok('AI-sounding phrases are rewritten, hashtags kept');
    assert.ok(pk.titles.every(t => [...t].length <= pk.learned.titleMax)); ok('titles fit the learned length');
    rp = await call('POST', '/api/ai', { token: 'tokA', body: { kind: 'pack', ctxs: [{ ...ctxP, niche: 'pasta cooking', chan: 'pasta cooking' }] } }); assert.equal(rp.json.packs[0].learned, null); ok('a niche that is not the channel\'s gets no channel learning');
    const vm = await Voice.polish({ store, env: ENV, fetch: fakeFetch }, [{ id: 'a', text: 'Get ready to dive into an epic journey — wow!!' }, { id: 'b', text: 'I made my stickman fight 10 robots.' }]);
    assert.equal(HLE.voiceCheck(vm.get('a')).length, 0, vm.get('a')); assert.equal(vm.get('b'), 'I made my stickman fight 10 robots.'); ok('the writing check rewrites AI-sounding lines and leaves natural ones alone');
    const gdocs = await store.list('globalml', { limit: 50 });
    assert.ok(gdocs.some(d => d.key === 'niche_stickman-animation') && gdocs.some(d => /^cat_\d+$/.test(d.key))); ok('fresh public scans feed niche and category learning');
    assert.ok(gdocs.every(d => Object.keys(d.s || {}).every(id => !id.startsWith('own')))); ok('niche learning never contains a linked channel\'s videos');
    assert.ok(gdocs.every(d => Object.values(d.s || {}).every(x => Object.keys(x).every(k => ['t', 'sh', 'd', 'sub', 'v', 'a', 'tg', 'c', 'at', 'q'].includes(k))))); ok('niche learning stores public numbers only');
    const synth = [...Array(120)].map((_, i) => ({ t: (i % 2 ? 'Top 10 ' : '') + 'cat video ' + (i % 3 ? 'funny' : 'cute'), sh: i % 4 ? 1 : 0, d: 40, sub: 1000 + i * 10, v: (i % 2 ? 3000 : 1000) * (1 + (i % 5) / 10), a: 48 + i, tg: 5 }));
    const gm = Global.train(synth, ['cat']); assert.ok(gm && gm.effects.some(e => e.key === 'num' && e.effect > 100), JSON.stringify(gm && gm.effects)); ok('the niche model learns what works across creators');
    await store.set('globalml/niche_old-test', { key: 'niche_old-test', s: { old1: { t: 'x', sh: 1, d: 30, sub: 1, v: 1, a: 1, tg: 0, at: Date.now() - 40 * 864e5 } } });
    await Global.absorb({ store, now: Date.now() }, { q: 'old test', videos: [1, 2, 3].map(i => ({ id: 'pub' + i, title: 'Video ' + i, views: 10, subs: 5, ageH: 30, dur: 30, isShort: true, tags: [], cat: '1' })) });
    const od = await store.get('globalml/niche_old-test'); assert.ok(!od.s.old1 && od.s.pub1); ok('niche samples older than 30 days are dropped');
    // Only posted and scheduled videos feed the learning: never unlisted, private or old unposted ones.
    { const mk = (id, status, title) => ({ id, snippet: { channelId: G.channel, title, description: '', publishedAt: new Date(Date.now() - 5 * 864e5).toISOString(), categoryId: '20', tags: ['fortnite', 'ninja'], thumbnails: { medium: { url: 'https://i.ytimg.com/vi/x/mq.jpg' } } }, status, statistics: { viewCount: '99999', likeCount: '1', commentCount: '1' }, contentDetails: { duration: 'PT45S' } });
      G.extra = [mk('unl0vvvvvvv', { privacyStatus: 'unlisted', uploadStatus: 'processed' }, 'Fortnite ninja stream unlisted'), mk('prv0vvvvvvv', { privacyStatus: 'private', uploadStatus: 'processed' }, 'Old Fortnite broadcast')];
      await store.set('chprofiles/alice_' + G.channel, { dirty: true }, { merge: true });
      const rx = await call('GET', '/api/youtube/channels/' + G.channel + '/insights', { token: 'tokA' }); assert.equal(rx.status, 200, rx.text);
      assert.equal(rx.json.profile.studied, 24); assert.ok(!rx.json.profile.pillars.some(p => (p.terms || []).includes('fortnite')), JSON.stringify(rx.json.profile.pillars.map(p => p.terms)));
      const lx = await store.get('chvids/alice_' + G.channel); assert.ok(!lx.v.unl0vvvvvvv && !lx.v.prv0vvvvvvv);
      G.extra = []; ok('unlisted, private and unposted videos never feed the learning'); }
    { const one = Learn.pillars([{ title: 'Tiny Bear Bakes a Cake', tags: ['animation', 'short film'] }]); assert.ok(one.clusters[0].terms.length >= 2, JSON.stringify(one)); ok('a channel with one video still gets pillar words from that video'); }
    { const cur = await store.get('chprofiles/alice_' + G.channel);
      await store.set('chprofiles/alice_' + G.channel, { ...cur, v: 3, dirty: true, pillars: [{ name: 'Fortnite Gaming', terms: ['fortnite', 'ninja'], n: 3 }] }); G.prompts.length = 0;
      await call('GET', '/api/youtube/channels/' + G.channel + '/insights', { token: 'tokA' });
      const np = G.prompts.find(x => /was clustered by the words/.test(x)); assert.ok(np && !np.includes('Fortnite Gaming') && /Never add a genre/.test(np) && /youtubeCategories/.test(np)); ok('pillar names never reuse names from a profile learned the old way, and stay on the real videos and categories');
      const c2 = await store.get('chprofiles/alice_' + G.channel);
      await store.set('chprofiles/alice_' + G.channel, { ...c2, dirty: true, pillars: c2.pillars.map((x, i) => i === 0 ? { ...x, name: 'Robot Wars Old' } : x) }); G.prompts.length = 0;
      await call('GET', '/api/youtube/channels/' + G.channel + '/insights', { token: 'tokA' });
      assert.ok(G.prompts.find(x => /was clustered by the words/.test(x)).includes('"lastName":"Robot Wars Old"')); ok('names from a profile learned the same way are kept for the same topic'); }
    { const dk = 'chdaily/alice_' + G.channel, d0 = await store.get(dk); const u0 = JSON.stringify(await store.get('usage/alice'));
      await store.set(dk, { ...d0, basis: 'old|gaming short films|Fortnite Gaming', at: 1 });
      const rb = await call('GET', '/api/youtube/channels/' + G.channel + '/insights', { token: 'tokA' }); const d1 = await store.get(dk);
      assert.ok(d1.at > 1 && d1.basis !== 'old|gaming short films|Fortnite Gaming' && rb.json.daily.ideas.length === 3); assert.equal(JSON.stringify(await store.get('usage/alice')), u0); ok('today\'s ideas are rewritten for free when the profile they were written for changed'); }
    { const w = await Learn.writeIdeas({ store, env: ENV, fetch: fakeFetch }, { uid: 'alice', plan: 'free' }, { pillars: [], niche: '', channel: { title: 'Tiny Shows' } }); assert.equal(w.ideas.length, 0); assert.ok(/Tiny Shows has no public or scheduled videos/.test(w.note)); ok('a channel with nothing posted gets no borrowed ideas, just a note'); }
    { const u0 = { uid: 'alice', plan: 'free', tz: 'UTC' }, dl = { store, env: ENV, fetch: fakeFetch };
      assert.equal((await Learn.learnedFor(dl, u0, { niche: 'stickman' })).channel.id, G.channel); assert.equal(await Learn.learnedFor(dl, u0, { niche: 'fortnite pasta cooking' }), null); ok('Studio only applies a channel\'s learning on a clear niche match'); }
    { G.nochannel = true; const rm = await call('GET', '/api/youtube/channels/' + G.channel + '?fresh=1', { token: 'tokA' }); G.nochannel = false;
      assert.equal(rm.status, 409); assert.equal(rm.json.error, 'reauth'); ok('if YouTube returns a different channel, HookLine asks to reconnect instead of showing it'); }
    const at1 = (await store.get('chprofiles/alice_' + G.channel)).at; await new Promise(res => setTimeout(res, 5));
    await store.set('chprofiles/alice_' + G.channel, { dirty: true }, { merge: true });
    r = await call('GET', '/api/youtube/channels/' + G.channel + '/insights', { token: 'tokA' }); assert.ok(r.json.profile.at > at1 && !r.json.profile.dirty); ok('a finished upload makes the next visit relearn');
    await store.set('chprofiles/alice_' + G.channel, { at: Date.now() - 13 * 36e5 }, { merge: true });
    const rr = await Learn.relearnAll({ store, env: ENV, fetch: fakeFetch, now: Date.now() }); assert.ok(rr.learned >= 1, JSON.stringify(rr)); ok('the daily job relearns linked channels');
    const rr2 = await Learn.relearnAll({ store, env: ENV, fetch: fakeFetch, now: Date.now() }); assert.equal(rr2.learned, 0); ok('channels learned in the last 12 hours are skipped');
  }
  // Studio: trend ideas, the creator's own idea checked, and a script.
  const ctxI = { niche: 'stickman animation', fmt: 'short', chan: 'stickman animation', days: [], hour: 18, style: 'talking', make: 'film', kws: ['robot'], pats: [], bo: [{ title: 'Stickman vs Giant Robot', views: 2100000, ratio: 40, ageH: 48 }], trend: [], n: 30 };
  { const u = (await store.get('usage/alice')) || {}, mk = new Date().toISOString().slice(0, 7); u[mk] = { ...(u[mk] || {}), insights: 0, packs: 0 }; await store.set('usage/alice', u); }
  let insB2 = (await call('GET', '/api/me', { token: 'tokA' })).json.used.insights;
  r = await call('POST', '/api/ai', { token: 'tokA', body: { kind: 'ideas', ctxs: [ctxI] } }); assert.equal(r.status, 200, r.text); assert.equal(r.json.ideas.length, 5); assert.equal(r.json.verdict, '');
  r = await call('POST', '/api/ai', { token: 'tokA', body: { kind: 'ideas', ctxs: [ctxI], idea: 'stickman fights 100 robots' } }); assert.equal(r.json.verdict, 'promising'); assert.equal(r.json.ideas.length, 3); assert.ok(r.json.evidence.length);
  assert.equal((await call('GET', '/api/me', { token: 'tokA' })).json.used.insights, insB2 + 2); ok('Studio ideas: trend ideas and your own idea checked, one brief each');
  r = await call('POST', '/api/ai', { token: 'tokA', body: { kind: 'ideas', ctxs: [ctxI], idea: 'x'.repeat(700) } }); assert.equal(r.status, 400);
  const packsB = (await call('GET', '/api/me', { token: 'tokA' })).json.used.packs;
  r = await call('POST', '/api/ai', { token: 'tokA', body: { kind: 'script', pack: { niche: 'stickman animation', fmt: 'short', style: 'talking', make: 'film', idea: { name: 'n', logline: 'l', hook: 'h', beats: ['0-2s · hook'] }, titles: ['t'] } } });
  assert.equal(r.status, 200, r.text); assert.ok(r.json.script.sections.length === 2 && r.json.script.shots.length && r.json.script.sections[0].say);
  assert.equal((await call('GET', '/api/me', { token: 'tokA' })).json.used.packs, packsB + 1); ok('scripts: words to read, what to show and a shot list, one AI pack');
  assert.deepEqual((await call('GET', '/api/health')).json.features, ['insights', 'ideas', 'script', 'audit', 'audit2', 'audit3', 'learn2', 'learn3', 'learn4']); assert.equal((await call('GET', '/api/me', { token: 'tokA' })).headers.get('cache-control'), 'no-store'); ok('server lists its features; API answers are never cached');
  { const cn = (await call('GET', '/api/connections', { token: 'tokA' })).json; assert.equal(cn.tools.length, require('../src/mcp').TOOLS.length); assert.ok(cn.tools.some(t => t.name === 'upload_video')); ok('AI connections lists every tool the server has'); }
  // One channel, one HookLine account: a second account can't link (or keep) a channel someone else linked first.
  { const rev0 = G.revoked.length;
    let gu = new URL((await call('POST', '/api/youtube/connect', { token: 'tokAdm', body: {} })).json.url);
    let rr = await call('GET', '/oauth/google/callback?state=' + gu.searchParams.get('state') + '&code=ch:' + G.channel);
    assert.ok(rr.headers.get('location').endsWith('reason=taken'), rr.headers.get('location')); assert.equal(G.revoked.length, rev0);
    assert.equal((await call('GET', '/api/youtube/channels', { token: 'tokAdm' })).json.channels.length, 0);
    ok('a channel already linked to another HookLine account can\'t be linked again, and the owner\'s link is untouched');
    const own = await store.get('ytowners/' + G.channel), aliceLink = await store.get('users/' + own.uid + '/youtube/' + G.channel);
    assert.equal(own.uid, 'alice');
    await store.set('users/boss/youtube/' + G.channel, { ...aliceLink, connectedAt: (aliceLink.connectedAt || 0) + 1000 });
    rr = await call('GET', '/api/youtube/channels/' + G.channel, { token: 'tokAdm' }); assert.equal(rr.status, 403);
    rr = await call('GET', '/api/youtube/channels', { token: 'tokAdm' }); assert.equal(rr.json.channels.length, 0); assert.equal(rr.json.removed.length, 1);
    assert.equal(await store.get('users/boss/youtube/' + G.channel), null); assert.equal(G.revoked.length, rev0);
    rr = await call('GET', '/api/youtube/channels', { token: 'tokA' }); assert.equal(rr.json.channels.length, 1);
    ok('an older duplicate link is blocked, then dropped from the later account; the owner keeps the channel');
  }
  // Channel analyzer: plain-rule findings, AI-written fixes, one-press apply.
  { const u = (await store.get('usage/alice')) || {}, mk = new Date().toISOString().slice(0, 7); u[mk] = { ...(u[mk] || {}), insights: 0 }; await store.set('usage/alice', u); }
  const ins0 = (await call('GET', '/api/me', { token: 'tokA' })).json.used.insights;
  r = await call('GET', '/api/youtube/channels/' + G.channel + '/audit?cached=1', { token: 'tokA' }); assert.equal(r.json.none, true);
  r = await call('GET', '/api/youtube/channels/' + G.channel + '/audit', { token: 'tokA' }); assert.equal(r.status, 200, r.text);
  const au = r.json, fid = id => au.findings.find(f => f.id === id), fx = id => au.fixes.find(f => f.id === id);
  assert.ok(fid('description') && fid('keywords') && fid('trailer') && fid('banner') && fid('orphans') && fid('pldesc') && fid('plprivate'), au.findings.map(f => f.id).join(','));
  assert.ok(!fid('language') && !fid('handle') && !fid('kids')); assert.ok(au.score < 100 && au.score > 0); assert.equal(au.findings[0].sev, 'high');
  ok('channel check finds the real gaps and none that aren\'t there');
  assert.ok(fx('description') && fx('keywords').value.includes('"stickman animation"') && fx('trailer').video.id === 'own2vvvvvvv');
  const pn = au.fixes.find(f => f.kind === 'plnew'); assert.deepEqual(pn.videos.map(v => v.id), ['own3vvvvvvv', 'own5vvvvvvv', 'own7vvvvvvv']); ok('fixes are written, invented video ids are dropped');
  assert.ok(au.fixes.find(f => f.kind === 'pladd' && f.playlistId === 'PLseries')); assert.ok(fx('plpub_PLshorts'));
  assert.equal((await call('GET', '/api/me', { token: 'tokA' })).json.used.insights, ins0 + 1);
  r = await call('GET', '/api/youtube/channels/' + G.channel + '/audit', { token: 'tokA' }); assert.equal((await call('GET', '/api/me', { token: 'tokA' })).json.used.insights, ins0 + 1); assert.equal((await call('GET', '/api/youtube/channels/' + G.channel + '/audit?cached=1', { token: 'tokA' })).json.at, au.at); ok('the check uses one brief and is cached; the last result loads for free');
  assert.ok(au.passed.some(p => p.id === 'language') && au.passed.some(p => p.id === 'handle') && au.passed.some(p => p.id === 'kids')); ok('every check is reported, passed ones too');
  const vc = fx('vcat'); assert.ok(fid('vcats') && vc && vc.value === '1' && vc.videos.length >= 4 && vc.videos.every(v => v.id !== 'own1vvvvvvv')); assert.ok(au.aiReady.vdesc === false || au.aiReady.vdesc === true);
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/audit/apply', { token: 'tokA', body: { fix: 'description' } }); assert.equal(r.status, 200, r.text);
  assert.ok(G.chPut.brandingSettings.channel.description.startsWith('I make stickman')); assert.equal(G.chPut.brandingSettings.channel.keywords, 'stickman'); assert.equal(G.chPut.brandingSettings.channel.defaultLanguage, 'en');
  assert.ok(r.json.audit.fixes.find(f => f.id === 'description').done); ok('apply: channel description updated, other settings kept');
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/audit/apply', { token: 'tokA', body: { fix: pn.id } }); assert.equal(r.status, 200, r.text);
  const nl = G.lists.find(l => l.title === 'Stickman Robot Fights'); assert.ok(nl && nl.privacy === 'public'); assert.ok(G.pl.has(nl.id + '|own3vvvvvvv') && G.pl.has(nl.id + '|own7vvvvvvv')); ok('apply: playlist created and videos added');
  // Category fix: only ticked videos move; everything else on each video stays.
  let up0 = G.updates; r = await call('POST', '/api/youtube/channels/' + G.channel + '/audit/apply', { token: 'tokA', body: { fix: 'vcat', value: '1', videos: vc.videos.slice(0, 2).map(v => v.id) } });
  assert.equal(r.status, 200, r.text); assert.equal(G.updates - up0, 2); ok('apply: chosen videos moved to the main category');
  // Fix with AI: tags from the niche research, previewed, then applied.
  { const u = (await store.get('usage/alice')) || {}, mk = new Date().toISOString().slice(0, 7); u[mk] = { ...(u[mk] || {}), insights: 0 }; await store.set('usage/alice', u); }
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/audit/ai', { token: 'tokA', body: { kind: 'vtags' } }); assert.equal(r.status, 200, r.text);
  const vt = r.json.fixes.find(f => f.id === 'vtags_ai'); assert.ok(vt && vt.items.length >= 3 && vt.items[0].tags.includes('stickman animation')); ok('Fix with AI writes tags for the flagged videos');
  up0 = G.updates; r = await call('POST', '/api/youtube/channels/' + G.channel + '/audit/apply', { token: 'tokA', body: { fix: 'vtags_ai', videos: [vt.items[0].id], items: { [vt.items[0].id]: 'my tag, another tag, third, fourth, fifth' } } });
  assert.equal(r.status, 200, r.text); assert.equal(G.updates - up0, 1); assert.ok(r.json.audit.fixes.find(f => f.id === 'vtags_ai').done); ok('apply: tags saved to YouTube, with the creator\'s edits');
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/audit/ai', { token: 'tokA', body: { kind: 'vdesc' } }); assert.equal(r.status, 200, r.text); assert.ok(r.json.fixes.find(f => f.id === 'vdesc_ai').items[0].value.includes('#stickman')); ok('Fix with AI writes descriptions');
  // A playlist HookLine just made is remembered, so YouTube's delay in listing it can't bring the same suggestion back.
  { const made = G.lists.find(l => l.title === 'Stickman Robot Fights'); G.lists.splice(G.lists.indexOf(made), 1);
    const u = (await store.get('usage/alice')) || {}, mk = new Date().toISOString().slice(0, 7); u[mk] = { ...(u[mk] || {}), insights: 0 }; await store.set('usage/alice', u);
    const re = (await call('GET', '/api/youtube/channels/' + G.channel + '/audit?fresh=1', { token: 'tokA' })).json;
    assert.ok(!re.fixes.some(f => f.kind === 'plnew' && /Stickman Robot Fights/.test(f.label)), re.fixes.map(f => f.label).join(' | '));
    G.lists.push(made); ok('a just-created playlist is not suggested again while YouTube catches up'); }
  { const Au = require('../src/audit'), V = id => ({ id, title: 'Video ' + id, privacy: 'public' });
    const data = { item: { brandingSettings: { channel: {} } }, playlists: [{ id: 'PLa', title: 'Stickman Robot Fights', videos: ['v1'], count: 1, privacy: 'public', description: 'x'.repeat(60) }], videos: ['v1', 'v2', 'v3'].map(V) };
    const ai = { playlists: [{ title: 'Stickman Robot Fights!', videoIds: ['v1', 'v2', 'v3'] }, { title: 'Unsorted Stickman Shorts', videoIds: ['v2', 'v3'] }, { title: 'Minecraft Builds', videoIds: ['v2'] }], playlistDescriptions: [{ id: 'PLa', description: 'new' }] };
    let fx2 = Au.fixesFor(data, { findings: [{ id: 'orphans' }], desc: '' }, ai);
    assert.deepEqual(fx2.map(f => f.id), ['pladd_PLa']); assert.deepEqual(fx2[0].videos.map(v => v.id), ['v2', 'v3']);
    fx2 = Au.fixesFor(data, { findings: [], desc: '' }, ai); assert.equal(fx2.length, 0);
    ok('suggestions never copy an existing playlist, skip catch-alls and 1-video lists, and only appear when there is a playlist problem'); }
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/audit/apply', { token: 'tokA', body: { fix: 'plpub_PLshorts' } }); assert.equal(G.lists.find(l => l.id === 'PLshorts').privacy, 'public');
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/audit/apply', { token: 'tokA', body: { fix: 'country', value: 'usa' } }); assert.equal(r.status, 400);
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/audit/apply', { token: 'tokA', body: { fix: 'country', value: 'us' } }); assert.equal(r.status, 200, r.text); assert.equal(G.chPut.brandingSettings.channel.country, 'US');
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/audit/apply', { token: 'tokA', body: { fix: 'banner' } }); assert.equal(r.status, 404); ok('apply: hidden playlist made public; unknown fixes refused');
  await store.set('usage/alice', { [new Date().toISOString().slice(0, 7)]: { uploads: 8 } }, { merge: true });
  r = await call('POST', '/api/youtube/channels/' + G.channel + '/uploads', { token: 'tokA', body: { title: 'One more', size: 20, mime: 'video/mp4' } }); assert.equal(r.status, 402); assert.equal(r.json.meter, 'uploads'); ok('monthly upload limit applies');
  G.dead.add(G.channel); YouTube._access.clear();
  r = await call('GET', '/api/youtube/channels/' + G.channel + '?fresh=1', { token: 'tokA' }); assert.equal(r.status, 409); assert.equal(r.json.error, 'reauth');
  assert.equal((await call('GET', '/api/youtube/channels', { token: 'tokA' })).json.channels[0].status, 'reauth'); ok('revoked access asks to reconnect');
  G.dead.delete(G.channel);
  r = await call('DELETE', '/api/youtube/channels/' + G.channel, { token: 'tokA' }); assert.equal(r.json.ok, true);
  assert.deepEqual((await call('GET', '/api/youtube/channels', { token: 'tokA' })).json.channels, []); assert.ok(G.revoked.includes('1//r.' + G.channel)); assert.equal(await store.get('ytcache/alice_' + G.channel), null); assert.equal(await store.get('chvids/alice_' + G.channel), null); assert.equal(await store.get('chprofiles/alice_' + G.channel), null); ok('disconnect revokes Google access and deletes the data, learning included');
  await assert.rejects(YouTube.connect({ env: { PUBLIC_URL: B }, store }, { uid: 'x', plan: 'free' }), e => e.code === 'config'); ok('missing Google setup gives a clear error');

  // Sample checkout (no Stripe yet): pay with a test card, plan switches on, ends after 7 days or when switched off
  {
    const st2 = new MemoryStore(), envS = { ...ENV, SAMPLE_CHECKOUT: 'on' };
    const app2 = createApp({ env: envS, store: st2, fetch: fakeFetch, stripe: null, verifyIdToken: async t => { if (!users[t]) throw new Error('bad token'); return users[t]; } });
    const s2 = app2.listen(0); await new Promise(res => s2.once('listening', res)); const B2 = 'http://127.0.0.1:' + s2.address().port;
    assert.equal((await call('GET', '/api/health', { base: B2 })).json.sampleCheckout, true); ok('sample checkout is on without Stripe');
    let c = await call('POST', '/api/billing/checkout', { base: B2, token: 'tokA', body: { plan: 'creator', interval: 'month' } });
    assert.ok(c.json.url.startsWith(ENV.APP_URL + '#checkout/')); const sid = c.json.url.split('/').pop(); ok('upgrade opens the test checkout');
    c = await call('GET', '/api/billing/sample/' + sid, { base: B2, token: 'tokA' }); assert.equal(c.json.planName, 'Creator'); assert.equal(c.json.amount, 19); ok('test checkout shows the order');
    assert.equal((await call('GET', '/api/billing/sample/' + sid, { base: B2, token: 'tokAdm' })).status, 404); ok('a checkout belongs to one account');
    c = await call('POST', '/api/billing/sample/' + sid + '/pay', { base: B2, token: 'tokA', body: { card: '4000 0000 0000 0002', exp: '12/30', cvc: '123' } }); assert.equal(c.status, 402); assert.equal(c.json.error, 'declined'); ok('decline test card is declined');
    c = await call('POST', '/api/billing/sample/' + sid + '/pay', { base: B2, token: 'tokA', body: { card: '5555 5555 5555 4444', exp: '12/30', cvc: '123' } }); assert.equal(c.status, 400); ok('only test cards are accepted');
    c = await call('POST', '/api/billing/sample/' + sid + '/pay', { base: B2, token: 'tokA', body: { card: '4242 4242 4242 4242', exp: '01/20', cvc: '123' } }); assert.equal(c.status, 400); ok('expired dates are refused');
    c = await call('POST', '/api/billing/sample/' + sid + '/pay', { base: B2, token: 'tokA', body: { card: '4242 4242 4242 4242', exp: '12/30', cvc: '123' } }); assert.equal(c.json.plan, 'creator');
    let me2 = (await call('GET', '/api/me', { base: B2, token: 'tokA' })).json;
    assert.equal(me2.plan, 'creator'); assert.equal(me2.limits.scans, 30); assert.equal(me2.billing.sample, true); assert.equal(me2.billing.status, 'active'); ok('paying with 4242 switches Creator on');
    assert.equal((await call('POST', '/api/billing/sample/' + sid + '/pay', { base: B2, token: 'tokA', body: { card: '4242424242424242', exp: '12/30', cvc: '123' } })).status, 404); ok('a test checkout works once');
    c = await call('POST', '/api/billing/sample-cancel', { base: B2, token: 'tokA' }); assert.equal(c.json.ok, true);
    assert.equal((await call('GET', '/api/me', { base: B2, token: 'tokA' })).json.plan, 'free'); ok('cancelling the test plan returns to Free');
    const sid2 = (await call('POST', '/api/billing/checkout', { base: B2, token: 'tokA', body: { plan: 'studio', interval: 'year' } })).json.url.split('/').pop();
    await call('POST', '/api/billing/sample/' + sid2 + '/pay', { base: B2, token: 'tokA', body: { card: '4242424242424242', exp: '12/30', cvc: '1234' } });
    assert.equal((await call('GET', '/api/me', { base: B2, token: 'tokA' })).json.plan, 'studio');
    await st2.set('users/alice', { billing: { ...(await st2.get('users/alice')).billing, periodEnd: Date.now() - 1000 } }, { merge: true });
    assert.equal((await call('GET', '/api/me', { base: B2, token: 'tokA' })).json.plan, 'free'); ok('test plans end after their week');
    s2.close();
    assert.equal((await call('POST', '/api/billing/sample-cancel', { token: 'tokA' })).status, 400); ok('the Stripe server has no test checkout');
  }

  // CORS
  r = await call('OPTIONS', '/api/me', { headers: { origin: 'https://app.test', 'access-control-request-method': 'GET' } }); assert.equal(r.headers.get('access-control-allow-origin'), 'https://app.test'); ok('CORS for the app');
  r = await call('OPTIONS', '/api/me', { headers: { origin: 'https://evil.test' } }); assert.equal(r.headers.get('access-control-allow-origin'), null); ok('CORS refuses other sites');

  srv.close();
  console.log(`\n${n} checks passed`);
})().catch(e => { console.error('\nFAILED:', e); process.exit(1); });
