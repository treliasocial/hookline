/* OAuth 2.1 for the HookLine MCP connector (what Claude, ChatGPT and other AI tools use to sign in).
   Dynamic client registration (RFC 7591), PKCE S256 only, consent on the HookLine web app, opaque
   tokens stored as SHA-256 hashes. Metadata: RFC 8414 (server) and RFC 9728 (protected resource). */
'use strict';
const crypto = require('crypto');
const { ApiError, sha, rand } = require('./core');

const ACCESS_TTL = 3600e3, REFRESH_TTL = 30 * 864e5, CODE_TTL = 5 * 6e4, REQ_TTL = 10 * 6e4;
const SCOPE = 'hookline';

function metadata(env) {
  const B = env.PUBLIC_URL;
  return {
    server: {
      issuer: B, authorization_endpoint: B + '/oauth/authorize', token_endpoint: B + '/oauth/token',
      registration_endpoint: B + '/oauth/register', revocation_endpoint: B + '/oauth/revoke',
      response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      scopes_supported: [SCOPE], service_documentation: env.APP_URL + '#connections'
    },
    resource: { resource: B + '/mcp', authorization_servers: [B], scopes_supported: [SCOPE], bearer_methods_supported: ['header'], resource_name: 'HookLine', resource_documentation: env.APP_URL + '#connections' }
  };
}

const isLoopback = h => h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
function validRedirect(u) {
  try {
    const x = new URL(u);
    if (x.hash) return false;
    if (x.protocol === 'https:') return true;
    if (x.protocol === 'http:' && isLoopback(x.hostname)) return true;
    return /^[a-z][a-z0-9+.-]*:$/.test(x.protocol) && !/^(javascript|data|file|vbscript):$/.test(x.protocol); // native app schemes
  } catch (e) { return false; }
}
// Loopback redirects may use any port (RFC 8252 §7.3); everything else must match exactly.
function redirectMatches(registered, given) {
  if (registered.includes(given)) return true;
  try {
    const g = new URL(given);
    if (!isLoopback(g.hostname)) return false;
    return registered.some(r => { const x = new URL(r); return isLoopback(x.hostname) && x.protocol === g.protocol && x.pathname === g.pathname; });
  } catch (e) { return false; }
}
const challengeOf = v => crypto.createHash('sha256').update(v).digest('base64url');
const html = (title, body) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font:16px/1.5 system-ui;background:#121213;color:#edebe6;display:grid;place-items:center;min-height:100vh;margin:0"><main style="max-width:420px;padding:24px"><h1 style="font-size:22px;font-weight:500">${title}</h1><p style="color:#a3a29d">${body}</p></main>`;

async function register(deps, body) {
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
  if (!uris.length || uris.length > 10 || !uris.every(validRedirect)) return { status: 400, json: { error: 'invalid_redirect_uri', error_description: 'Send 1 to 10 https (or loopback http) redirect URIs.' } };
  const method = ['client_secret_post', 'client_secret_basic'].includes(body.token_endpoint_auth_method) ? body.token_endpoint_auth_method : 'none';
  const clientId = 'hlc_' + rand(16), secret = method === 'none' ? null : 'hls_' + rand(32);
  const name = String(body.client_name || 'AI tool').replace(/[<>]/g, '').slice(0, 80);
  await deps.store.set('oauth_clients/' + clientId, { redirectUris: uris, name, method, secretHash: secret ? sha(secret) : null, createdAt: deps.now || Date.now() });
  return { status: 201, json: { client_id: clientId, ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}), client_id_issued_at: Math.floor((deps.now || Date.now()) / 1000),
    client_name: name, redirect_uris: uris, token_endpoint_auth_method: method, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: SCOPE } };
}

async function authorize(deps, q) {
  const now = deps.now || Date.now();
  const client = q.client_id && await deps.store.get('oauth_clients/' + q.client_id);
  if (!client) return { status: 400, html: html('Unknown app', 'This AI tool isn\'t registered with HookLine. Remove the connector and add it again.') };
  if (!q.redirect_uri || !redirectMatches(client.redirectUris, q.redirect_uri)) return { status: 400, html: html('Redirect not allowed', 'This sign-in link points somewhere HookLine doesn\'t recognise, so it was stopped.') };
  const back = (err, desc) => { const u = new URL(q.redirect_uri); u.searchParams.set('error', err); if (desc) u.searchParams.set('error_description', desc); if (q.state) u.searchParams.set('state', q.state); return { status: 302, location: u.toString() }; };
  if (q.response_type !== 'code') return back('unsupported_response_type');
  if (!q.code_challenge || q.code_challenge_method !== 'S256') return back('invalid_request', 'PKCE with S256 is required.');
  const id = rand(18);
  await deps.store.set('oauth_requests/' + id, { clientId: q.client_id, clientName: client.name, redirect: q.redirect_uri, state: q.state || '', challenge: q.code_challenge, scope: SCOPE, resource: q.resource || '', exp: now + REQ_TTL });
  return { status: 302, location: deps.env.APP_URL + '#connect/' + id };
}

async function requestInfo(deps, id) {
  const r = await deps.store.get('oauth_requests/' + id);
  if (!r || r.exp < (deps.now || Date.now())) throw new ApiError(404, 'expired', 'This connection request expired. Start again from your AI tool.');
  let host = ''; try { host = new URL(r.redirect).host; } catch (e) { /* ignore */ }
  return { clientName: r.clientName, redirectHost: host, scope: r.scope };
}

async function approve(deps, user, { id, allow }) {
  const now = deps.now || Date.now();
  const r = await deps.store.get('oauth_requests/' + id);
  if (!r || r.exp < now) throw new ApiError(404, 'expired', 'This connection request expired. Start again from your AI tool.');
  await deps.store.del('oauth_requests/' + id);
  const u = new URL(r.redirect);
  if (r.state) u.searchParams.set('state', r.state);
  if (!allow) { u.searchParams.set('error', 'access_denied'); return { redirect: u.toString() }; }
  const code = 'hla_' + rand(32);
  await deps.store.set('oauth_codes/' + sha(code), { uid: user.uid, clientId: r.clientId, redirect: r.redirect, challenge: r.challenge, scope: r.scope, resource: r.resource, exp: now + CODE_TTL });
  await deps.store.set(`oauth_grants/${user.uid}__${r.clientId}`, { uid: user.uid, clientId: r.clientId, clientName: r.clientName, createdAt: now, lastUsed: now }, { merge: true });
  u.searchParams.set('code', code);
  return { redirect: u.toString() };
}

async function issue(deps, uid, clientId, scope) {
  const now = deps.now || Date.now(), at = 'hlo_' + rand(32), rt = 'hlr_' + rand(32);
  await deps.store.set('oauth_tokens/' + sha(at), { type: 'access', uid, clientId, scope, exp: now + ACCESS_TTL, createdAt: now });
  await deps.store.set('oauth_tokens/' + sha(rt), { type: 'refresh', uid, clientId, scope, exp: now + REFRESH_TTL, createdAt: now });
  return { access_token: at, token_type: 'Bearer', expires_in: ACCESS_TTL / 1000, refresh_token: rt, scope };
}
function clientAuth(body, headers) {
  let id = body.client_id, secret = body.client_secret;
  const h = headers.authorization || '';
  if (/^Basic /i.test(h)) { try { const [a, b] = Buffer.from(h.slice(6), 'base64').toString().split(':'); id = decodeURIComponent(a); secret = decodeURIComponent(b || ''); } catch (e) { /* ignore */ } }
  return { id, secret };
}
async function token(deps, body, headers = {}) {
  const now = deps.now || Date.now(), bad = (error, d, status = 400) => ({ status, json: { error, error_description: d } });
  const { id, secret } = clientAuth(body, headers);
  const client = id && await deps.store.get('oauth_clients/' + id);
  if (!client) return bad('invalid_client', 'Unknown client.', 401);
  if (client.secretHash && sha(secret || '') !== client.secretHash) return bad('invalid_client', 'Client authentication failed.', 401);
  if (body.grant_type === 'authorization_code') {
    if (!body.code) return bad('invalid_request', 'Missing code.');
    const path = 'oauth_codes/' + sha(body.code), c = await deps.store.get(path);
    if (c) await deps.store.del(path); // one use only
    if (!c || c.exp < now || c.clientId !== id) return bad('invalid_grant', 'The code is invalid or expired.');
    if (body.redirect_uri && body.redirect_uri !== c.redirect) return bad('invalid_grant', 'redirect_uri does not match.');
    if (!body.code_verifier || challengeOf(String(body.code_verifier)) !== c.challenge) return bad('invalid_grant', 'PKCE check failed.');
    return { status: 200, json: await issue(deps, c.uid, id, c.scope) };
  }
  if (body.grant_type === 'refresh_token') {
    const path = 'oauth_tokens/' + sha(body.refresh_token || ''), t = await deps.store.get(path);
    if (!t || t.type !== 'refresh' || t.exp < now || t.clientId !== id) return bad('invalid_grant', 'The refresh token is invalid or expired.');
    const grant = await deps.store.get(`oauth_grants/${t.uid}__${id}`);
    if (!grant) { await deps.store.del(path); return bad('invalid_grant', 'Access to HookLine was removed.'); }
    await deps.store.del(path); // rotate
    return { status: 200, json: await issue(deps, t.uid, id, t.scope) };
  }
  return bad('unsupported_grant_type', 'Use authorization_code or refresh_token.');
}
async function revoke(deps, body) { if (body.token) await deps.store.del('oauth_tokens/' + sha(body.token)); return { status: 200, json: {} }; }

// Bearer token -> { uid, via } for MCP and API calls made by AI tools. null when unknown.
async function resolveToken(deps, raw) {
  const now = deps.now || Date.now();
  if (raw.startsWith('hlo_')) {
    const t = await deps.store.get('oauth_tokens/' + sha(raw));
    if (!t || t.type !== 'access' || t.exp < now) return null;
    const grant = await deps.store.get(`oauth_grants/${t.uid}__${t.clientId}`);
    if (!grant) return null;
    if (now - (grant.lastUsed || 0) > 10 * 6e4) await deps.store.set(`oauth_grants/${t.uid}__${t.clientId}`, { lastUsed: now }, { merge: true });
    return { uid: t.uid, via: 'oauth', clientId: t.clientId, clientName: grant.clientName };
  }
  if (raw.startsWith('hlp_')) {
    const id = sha(raw).slice(0, 40), t = await deps.store.get('api_tokens/' + id);
    if (!t) return null;
    if (now - (t.lastUsed || 0) > 10 * 6e4) await deps.store.set('api_tokens/' + id, { lastUsed: now }, { merge: true });
    return { uid: t.uid, via: 'token', tokenId: id, clientName: t.name };
  }
  return null;
}

/* Connections page: OAuth grants plus personal access tokens. */
async function listConnections(deps, user) {
  const grants = await deps.store.list('oauth_grants', { where: [['uid', user.uid]], limit: 50 });
  const tokens = await deps.store.list('api_tokens', { where: [['uid', user.uid]], limit: 50 });
  return {
    apps: grants.map(g => ({ id: g.clientId, name: g.clientName, createdAt: g.createdAt, lastUsed: g.lastUsed })),
    tokens: tokens.map(t => ({ id: t.id, name: t.name, prefix: t.prefix, createdAt: t.createdAt, lastUsed: t.lastUsed || null }))
  };
}
async function removeApp(deps, user, clientId) {
  await deps.store.del(`oauth_grants/${user.uid}__${clientId}`);
  const toks = await deps.store.list('oauth_tokens', { where: [['uid', user.uid], ['clientId', clientId]], limit: 500 });
  await Promise.all(toks.map(t => deps.store.del('oauth_tokens/' + t.id)));
}
async function createToken(deps, user, name) {
  const existing = await deps.store.list('api_tokens', { where: [['uid', user.uid]], limit: 50 });
  if (existing.length >= 10) throw new ApiError(400, 'limit', 'You can have up to 10 tokens. Delete one first.');
  const raw = 'hlp_' + rand(32), id = sha(raw).slice(0, 40);
  const doc = { uid: user.uid, name: String(name || 'Personal token').replace(/[<>]/g, '').slice(0, 60), prefix: raw.slice(0, 10), createdAt: deps.now || Date.now() };
  await deps.store.set('api_tokens/' + id, doc);
  return { token: raw, id, name: doc.name, prefix: doc.prefix };
}
async function deleteToken(deps, user, id) {
  const t = await deps.store.get('api_tokens/' + id);
  if (!t || t.uid !== user.uid) throw new ApiError(404, 'notfound', 'Token not found.');
  await deps.store.del('api_tokens/' + id);
}

module.exports = { metadata, register, authorize, requestInfo, approve, token, revoke, resolveToken, listConnections, removeApp, createToken, deleteToken, challengeOf, validRedirect, redirectMatches };
