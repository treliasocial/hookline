/* YouTube channel connections, the way vidIQ does it: a HookLine account links one or more YouTube
   channels through Google sign-in (the channel is picked on Google's screen), then HookLine reads
   the channel's stats and analytics and uploads and schedules videos for it.

   - Google OAuth 2.0 web flow with PKCE, offline access (refresh tokens), every scope required.
   - Refresh tokens are stored encrypted (AES-256-GCM, key in the TOKEN_KEY secret), server-only.
   - Uploads: the server opens a YouTube resumable upload session, the browser sends the file
     straight to YouTube in 8 MB chunks, or through /api/youtube/uploads/:id/chunk if the browser
     can't reach the upload URL.
   - Plan limits: `channels` (how many can be linked) and the monthly `uploads` meter.
   Setup steps: docs/LAUNCH.md, "Let users connect their YouTube channels". */
'use strict';
const crypto = require('crypto');
const { ApiError, sha, rand, ptDay, charge, refund, addQuota, scanNiche, geminiJSON, HLE } = require('./core');
const HLPlans = require('../shared/plans.js');

const SCOPES = ['https://www.googleapis.com/auth/youtube', 'https://www.googleapis.com/auth/yt-analytics.readonly'];
const TOKEN_URL = 'https://oauth2.googleapis.com/token', REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const YT = 'https://www.googleapis.com/youtube/v3/', UP = 'https://www.googleapis.com/upload/youtube/v3/';
const YTA = 'https://youtubeanalytics.googleapis.com/v2/reports';
const STATE_TTL = 15 * 6e4, CACHE_TTL = 3 * 36e5, CHUNK = 8 * 1024 * 1024;
const MAX_THUMB = 2 * 1024 * 1024;
const PRIVACY = ['private', 'unlisted', 'public'];
const ACCESS = new Map(); // uid|channel -> { token, exp }: short-lived access tokens, per instance

/* ---------- config and crypto ---------- */
function cfg(env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.TOKEN_KEY) throw new ApiError(503, 'config', 'YouTube connections aren\'t set up on the server yet.');
  return { id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET, redirect: env.PUBLIC_URL + '/oauth/google/callback', auth: env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth' };
}
const keyOf = env => crypto.createHash('sha256').update(String(env.TOKEN_KEY)).digest();
function seal(env, text) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', keyOf(env), iv);
  const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}
function open(env, box) {
  const [v, iv, tag, ct] = String(box || '').split('.');
  if (v !== 'v1') throw new Error('bad token box');
  const d = crypto.createDecipheriv('aes-256-gcm', keyOf(env), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
}

/* ---------- plan limits ---------- */
const channelsMax = user => user.role === 'admin' ? 25 : HLPlans.planOf(user.plan).channels || 1;
const chPath = (uid, id) => `users/${uid}/youtube/${String(id).replace(/[^\w-]/g, '')}`;
const ownPath = id => `ytowners/${String(id).replace(/[^\w-]/g, '')}`;
const listCh = (store, uid) => store.list(`users/${uid}/youtube`, { limit: 50 });
const pub = c => ({ id: c.id, title: c.title, handle: c.handle || '', thumb: c.thumb || '', subs: c.subs, hiddenSubs: !!c.hiddenSubs, views: c.views, videos: c.videos, status: c.status || 'ok', connectedAt: c.connectedAt, statsAt: c.statsAt });

/* ---------- Google calls ---------- */
async function form(fetch, url, data) {
  let r, j = {};
  try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data).toString() }); }
  catch (e) { throw new ApiError(502, 'network', 'Couldn\'t reach Google. Try again in a moment.'); }
  try { j = await r.json(); } catch (e) { /* empty */ }
  return { ok: r.ok, status: r.status, j };
}
const reasonOf = j => (j && j.error && j.error.errors && j.error.errors[0] && j.error.errors[0].reason) || (j && j.error && j.error.status) || '';
function ytError(status, j, ch) {
  const reason = reasonOf(j), msg = (j && j.error && j.error.message) || 'YouTube error ' + status;
  if (reason === 'quotaExceeded' || reason === 'rateLimitExceeded') return new ApiError(503, 'quota', 'HookLine has used today\'s YouTube allowance. It resets at midnight Pacific time.');
  if (reason === 'uploadLimitExceeded') return new ApiError(429, 'uploads', 'This channel hit YouTube\'s own upload limit for now. Try again later.');
  if (reason === 'youtubeSignupRequired') return new ApiError(409, 'nochannel', 'That Google account has no YouTube channel.');
  if (status === 401 || reason === 'insufficientPermissions' || reason === 'authError') return reauthError(ch);
  return new ApiError(status >= 500 ? 502 : 400, 'youtube', msg.replace(/<[^>]+>/g, ''));
}
const reauthError = ch => new ApiError(409, 'reauth', `HookLine lost access to ${ch && ch.title ? ch.title : 'this channel'}. Reconnect it on the Channels page.`, { channel: ch && ch.id });

async function accessToken(deps, uid, ch, force) {
  const k = uid + '|' + ch.id, hit = ACCESS.get(k), now = Date.now();
  if (!force && hit && hit.exp > now) return hit.token;
  if (ch.status === 'reauth') throw reauthError(ch);
  const c = cfg(deps.env);
  let refresh;
  try { refresh = open(deps.env, ch.refresh); } catch (e) { throw reauthError(ch); }
  const r = await form(deps.fetch, TOKEN_URL, { client_id: c.id, client_secret: c.secret, refresh_token: refresh, grant_type: 'refresh_token' });
  if (!r.ok) {
    if (r.j.error === 'invalid_grant' || r.j.error === 'unauthorized_client') {
      await deps.store.set(chPath(uid, ch.id), { status: 'reauth', reauthAt: now }, { merge: true });
      throw reauthError(ch);
    }
    throw new ApiError(502, 'google', 'Google didn\'t hand over access just now. Try again in a moment.');
  }
  ACCESS.set(k, { token: r.j.access_token, exp: now + Math.max(60, (r.j.expires_in || 3600) - 120) * 1000 });
  return r.j.access_token;
}
// Calls a YouTube URL as the channel. Retries once with a fresh token on 401.
async function call(deps, uid, ch, url, opts = {}, retried) {
  const token = await accessToken(deps, uid, ch, retried);
  let r;
  try { r = await deps.fetch(url, { ...opts, headers: { ...(opts.headers || {}), authorization: 'Bearer ' + token } }); }
  catch (e) { throw new ApiError(502, 'network', 'Couldn\'t reach YouTube. Try again in a moment.'); }
  if (r.status === 401 && !retried) return call(deps, uid, ch, url, opts, true);
  return r;
}
async function callJSON(deps, uid, ch, url, opts) {
  const r = await call(deps, uid, ch, url, opts);
  let j = {}; try { j = await r.json(); } catch (e) { /* empty */ }
  if (!r.ok) throw ytError(r.status, j, ch);
  return j;
}
const qs = (base, p) => base + '?' + new URLSearchParams(Object.entries(p).filter(([, v]) => v != null && v !== '')).toString();
async function getCh(store, uid, id) {
  const c = await store.get(chPath(uid, id));
  if (!c) throw new ApiError(404, 'notfound', 'That channel isn\'t connected to your HookLine account.');
  const own = await store.get(ownPath(c.id || id));
  if (own && own.uid !== uid && (c.connectedAt || 0) >= (own.at || 0) && await store.get(chPath(own.uid, c.id || id)))
    throw new ApiError(403, 'taken', 'That YouTube channel is linked to a different HookLine account.');
  return { ...c, id: c.id || id };
}
const snap = item => {
  const s = item.snippet || {}, st = item.statistics || {}, th = s.thumbnails || {};
  return { id: item.id, title: s.title || 'YouTube channel', handle: s.customUrl || '', thumb: (th.medium || th.default || {}).url || '', country: s.country || '',
    subs: st.hiddenSubscriberCount ? null : +st.subscriberCount || 0, hiddenSubs: !!st.hiddenSubscriberCount, views: +st.viewCount || 0, videos: +st.videoCount || 0,
    uploads: (item.contentDetails && item.contentDetails.relatedPlaylists && item.contentDetails.relatedPlaylists.uploads) || '' };
};

/* ---------- connect ---------- */
async function connect(deps, user, { reconnect } = {}) {
  const c = cfg(deps.env), now = deps.now || Date.now();
  const have = await listCh(deps.store, user.uid), max = channelsMax(user);
  const again = reconnect && have.some(x => x.id === reconnect);
  if (!again && have.length >= max) {
    const plan = HLPlans.planOf(user.plan);
    throw new ApiError(402, 'limit', `The ${plan.name} plan links ${max} YouTube channel${max > 1 ? 's' : ''}. Upgrade, or disconnect one first.`, { meter: 'channels', limit: max, used: have.length, plan: plan.id });
  }
  const state = rand(24), verifier = rand(48);
  await deps.store.set('yt_states/' + sha(state).slice(0, 40), { uid: user.uid, verifier, exp: now + STATE_TTL, max, reconnect: again ? reconnect : null });
  const url = qs(c.auth, {
    client_id: c.id, redirect_uri: c.redirect, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline',
    include_granted_scopes: 'true', prompt: 'consent select_account', state,
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256'
  });
  return { url };
}

// Google sends the browser here. Always answers with a redirect back to the app's Channels page.
async function callback(deps, q) {
  const { store, env, fetch } = deps, now = deps.now || Date.now();
  const back = p => ({ status: 302, location: env.APP_URL + '#channels?' + new URLSearchParams(p).toString() });
  if (!q.state) return back({ yt: 'error', reason: 'state' });
  const key = 'yt_states/' + sha(q.state).slice(0, 40), st = await store.get(key);
  if (st) await store.del(key);
  if (!st || st.exp < now) return back({ yt: 'error', reason: 'expired' });
  if (q.error) return back({ yt: 'error', reason: q.error === 'access_denied' ? 'denied' : 'google' });
  const c = cfg(env);
  const t = await form(fetch, TOKEN_URL, { code: q.code, client_id: c.id, client_secret: c.secret, redirect_uri: c.redirect, grant_type: 'authorization_code', code_verifier: st.verifier });
  if (!t.ok || !t.j.access_token) return back({ yt: 'error', reason: 'google' });
  const tok = t.j, revoke = () => form(fetch, REVOKE_URL, { token: tok.refresh_token || tok.access_token }).catch(() => {});
  const granted = String(tok.scope || '').split(/\s+/);
  if (!SCOPES.every(s => granted.includes(s))) { await revoke(); return back({ yt: 'error', reason: 'scopes' }); }
  if (!tok.refresh_token) { await revoke(); return back({ yt: 'error', reason: 'google' }); }
  let r, j = {};
  try { r = await fetch(qs(YT + 'channels', { part: 'snippet,statistics,contentDetails', mine: 'true' }), { headers: { authorization: 'Bearer ' + tok.access_token } }); j = await r.json(); }
  catch (e) { await revoke(); return back({ yt: 'error', reason: 'google' }); }
  const item = r.ok && j.items && j.items[0];
  if (!item) { await revoke(); return back({ yt: 'error', reason: reasonOf(j) === 'youtubeSignupRequired' || r.ok ? 'nochannel' : 'google' }); }
  const ch = snap(item), path = chPath(st.uid, ch.id), old = await store.get(path);
  // One YouTube channel belongs to one HookLine account. If it's already linked to someone else, stop here.
  // The new token is dropped but not revoked: revoking would also cut the owner's link (same Google grant).
  const own = await store.get(ownPath(ch.id));
  if (own && own.uid !== st.uid && await store.get(chPath(own.uid, ch.id))) return back({ yt: 'error', reason: 'taken' });
  if (!old) {
    const have = await listCh(store, st.uid);
    if (have.length >= st.max) { await revoke(); return back({ yt: 'error', reason: 'limit' }); }
  }
  await store.set(path, { ...ch, refresh: seal(env, tok.refresh_token), scopes: granted.filter(s => SCOPES.includes(s)), status: 'ok', connectedAt: old ? old.connectedAt : now, updatedAt: now, statsAt: now });
  ACCESS.set(st.uid + '|' + ch.id, { token: tok.access_token, exp: Date.now() + Math.max(60, (tok.expires_in || 3600) - 120) * 1000 });
  await store.set(ownPath(ch.id), { uid: st.uid, at: now });
  await store.del(`ytcache/${st.uid}_${ch.id}`);
  return back({ yt: old ? 'reconnected' : 'connected', ch: ch.id });
}

// YouTube's developer policies: stored API data is refreshed or dropped within 30 days.
const STALE = 25 * 864e5;
async function list(deps, user) {
  const have = await listCh(deps.store, user.uid), now = deps.now || Date.now();
  // Links made before the one-account rule: the account that linked the channel first keeps it, and a later
  // duplicate is removed from this account (its token is dropped, not revoked, so the owner's link keeps working).
  const removed = [];
  for (const c of [...have]) {
    const own = await deps.store.get(ownPath(c.id)), mine = { uid: user.uid, at: c.connectedAt || now };
    if (!own || own.uid === user.uid) { if (!own) await deps.store.set(ownPath(c.id), mine); continue; }
    const other = await deps.store.get(chPath(own.uid, c.id));
    if (!other || (c.connectedAt || now) < (own.at || now)) { await deps.store.set(ownPath(c.id), mine); continue; }
    await dropLink(deps, user.uid, c.id); removed.push({ id: c.id, title: c.title }); have.splice(have.indexOf(c), 1);
  }
  for (const c of have) {
    if (c.status === 'reauth' || now - (c.statsAt || 0) < STALE) continue;
    let fresh = null;
    try { const j = await callJSON(deps, user.uid, c, qs(YT + 'channels', { part: 'snippet,statistics,contentDetails', mine: 'true' })); const it = (j.items || []).find(x => x.id === c.id); if (it) fresh = { ...snap(it), statsAt: now }; } catch (e) { /* drop below */ }
    Object.assign(c, fresh || { subs: null, views: null, videos: null, thumb: '', statsAt: now });
    await deps.store.set(chPath(user.uid, c.id), fresh || { subs: null, views: null, videos: null, thumb: '', statsAt: now }, { merge: true });
  }
  return { channels: have.sort((a, b) => (a.connectedAt || 0) - (b.connectedAt || 0)).map(pub), removed, max: channelsMax(user), configured: !!(deps.env.GOOGLE_CLIENT_ID && deps.env.GOOGLE_CLIENT_SECRET && deps.env.TOKEN_KEY) };
}

async function dropLink(deps, uid, id) {
  ACCESS.delete(uid + '|' + id);
  for (const k of [chPath(uid, id), `ytcache/${uid}_${id}`, `chprofiles/${uid}_${id}`, `chdaily/${uid}_${id}`, `chaudits/${uid}_${id}`, `chvids/${uid}_${id}`]) await deps.store.del(k);
}
async function disconnect(deps, user, id) {
  const c = await deps.store.get(chPath(user.uid, id));
  if (!c) throw new ApiError(404, 'notfound', 'That channel isn\'t connected to your HookLine account.');
  const own = await deps.store.get(ownPath(id)), owner = !own || own.uid === user.uid;
  // Only the owning account revokes Google's grant; a duplicate link just goes away.
  if (owner) { try { await form(deps.fetch, REVOKE_URL, { token: open(deps.env, c.refresh) }); } catch (e) { /* already gone */ } }
  await dropLink(deps, user.uid, id);
  if (own && own.uid === user.uid) await deps.store.del(ownPath(id));
  return { ok: true };
}

/* ---------- channel overview: stats, last 28 days, recent and scheduled uploads ---------- */
const isoDur = s => { const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(s || '') || []; return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0); };
const vidOut = v => {
  const s = v.snippet || {}, st = v.status || {}, x = v.statistics || {}, th = s.thumbnails || {}, dur = isoDur((v.contentDetails || {}).duration);
  return { id: v.id, title: s.title || '', thumb: (th.medium || th.high || th.default || {}).url || '', publishedAt: s.publishedAt || null,
    publishAt: st.publishAt || null, privacy: st.privacyStatus || 'public', upload: st.uploadStatus || 'processed', dur, isShort: dur > 0 && dur <= 180,
    views: +x.viewCount || 0, likes: +x.likeCount || 0, comments: +x.commentCount || 0, tags: s.tags || [], categoryId: s.categoryId || '' };
};
const day = (t, back) => new Date(t - back * 864e5).toISOString().slice(0, 10);

async function overview(deps, user, id, { fresh } = {}) {
  const { store } = deps, now = deps.now || Date.now();
  const ch = await getCh(store, user.uid, id), ckey = `ytcache/${user.uid}_${ch.id}`;
  const hit = await store.get(ckey);
  if (hit && !fresh && now - hit.at < CACHE_TTL && ch.status !== 'reauth') return { ...hit.data, cached: true };
  const cj = await callJSON(deps, user.uid, ch, qs(YT + 'channels', { part: 'snippet,statistics,contentDetails', mine: 'true' }));
  // Only ever this channel: never fall back to another channel the sign-in can see.
  const item = (cj.items || []).find(x => x.id === ch.id);
  if (!item) throw new ApiError(409, 'reauth', `YouTube didn't return ${ch.title || 'this channel'} for its sign-in. Reconnect it so HookLine reads the right channel.`);
  const cur = snap(item);
  await store.set(chPath(user.uid, ch.id), { ...cur, id: ch.id, statsAt: now }, { merge: true });
  let videos = [];
  if (cur.uploads) {
    const pl = await callJSON(deps, user.uid, ch, qs(YT + 'playlistItems', { part: 'contentDetails', playlistId: cur.uploads, maxResults: 20 }));
    const ids = (pl.items || []).map(x => x.contentDetails && x.contentDetails.videoId).filter(Boolean);
    if (ids.length) {
      const vj = await callJSON(deps, user.uid, ch, qs(YT + 'videos', { part: 'snippet,statistics,status,contentDetails', id: ids.join(','), maxResults: 50 }));
      const byId = new Map((vj.items || []).map(v => [v.id, vidOut(v)]));
      videos = ids.map(i => byId.get(i)).filter(Boolean);
    }
  }
  let analytics = null;
  try {
    const aj = await callJSON(deps, user.uid, ch, qs(YTA, { ids: 'channel==MINE', startDate: day(now, 28), endDate: day(now, 1), metrics: 'views,estimatedMinutesWatched,subscribersGained,subscribersLost,averageViewDuration', dimensions: 'day', sort: 'day' }));
    const rows = aj.rows || [];
    const sum = i => rows.reduce((a, r) => a + (+r[i] || 0), 0);
    const views = sum(1);
    analytics = { from: day(now, 28), to: day(now, 1), views, minutes: sum(2), subsGained: sum(3), subsLost: sum(4),
      avgViewSec: views ? Math.round(rows.reduce((a, r) => a + (+r[5] || 0) * (+r[1] || 0), 0) / views) : 0,
      days: rows.map(r => ({ d: r[0], views: +r[1] || 0 })) };
  } catch (e) { if (e.code === 'reauth') throw e; analytics = null; }
  const data = { channel: pub({ ...ch, ...cur, id: ch.id, statsAt: now }), analytics, videos, at: now };
  await store.set(ckey, { at: now, data });
  return { ...data, cached: false };
}

/* ---------- uploads ---------- */
const clean = (s, n) => String(s || '').replace(/[<>]/g, '').trim().slice(0, n);
function meta(b, now) {
  const title = clean(b.title, 100);
  if (!title) throw new ApiError(400, 'input', 'Give the video a title.');
  let description = String(b.description || '').replace(/[<>]/g, '');
  while (Buffer.byteLength(description, 'utf8') > 5000) description = description.slice(0, -20);
  const tags = []; let total = 0;
  for (const t of Array.isArray(b.tags) ? b.tags : String(b.tags || '').split(',')) {
    const x = clean(t, 100).replace(/^#/, ''); if (!x) continue;
    const cost = x.length + (/\s/.test(x) ? 2 : 0) + (tags.length ? 1 : 0);
    if (total + cost > 500) break; tags.push(x); total += cost;
  }
  const categoryId = /^\d{1,3}$/.test(String(b.categoryId || '')) ? String(b.categoryId) : '1';
  let privacy = PRIVACY.includes(b.privacy) ? b.privacy : 'private', publishAt = null;
  if (b.publishAt) {
    const t = Date.parse(b.publishAt);
    if (isNaN(t)) throw new ApiError(400, 'input', 'That post time isn\'t a valid date.');
    if (t < now + 10 * 6e4) throw new ApiError(400, 'input', 'Pick a post time at least 10 minutes from now.');
    if (t > now + 365 * 864e5) throw new ApiError(400, 'input', 'Pick a post time within the next year.');
    publishAt = new Date(t).toISOString(); privacy = 'private'; // YouTube publishes scheduled videos from private
  }
  return { snippet: { title, description, tags, categoryId }, status: { privacyStatus: privacy, ...(publishAt ? { publishAt } : {}), selfDeclaredMadeForKids: !!b.madeForKids, containsSyntheticMedia: !!b.synthetic, embeddable: true } };
}

async function startUpload(deps, user, id, b, origin) {
  const { store, env } = deps, now = deps.now || Date.now();
  const ch = await getCh(store, user.uid, id);
  const size = Math.floor(+b.size || 0), mime = String(b.mime || 'video/mp4');
  if (!size || size > 256 * 1024 ** 3) throw new ApiError(400, 'input', 'Pick a video file (up to 256 GB).');
  if (!/^video\/[\w.+-]+$/.test(mime)) throw new ApiError(400, 'input', 'That file isn\'t a video.');
  const body = meta(b, now);
  // Default Google projects get 100 uploads a day across every user; HOOKLINE_UPLOADS_DAILY tracks the real number.
  const dayKey = 'system/uploads-' + ptDay(now), daily = +env.UPLOADS_DAILY || 100;
  const today = await store.get(dayKey);
  if (today && today.n >= daily) throw new ApiError(503, 'quota', 'HookLine has used today\'s YouTube uploads. It resets at midnight Pacific time.');
  await charge(store, user, 'uploads', 1, { now });
  try {
    const r = await call(deps, user.uid, ch, qs(UP + 'videos', { uploadType: 'resumable', part: 'snippet,status' }), {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-length': String(size), 'x-upload-content-type': mime, ...(origin ? { origin } : {}) }
    });
    if (!r.ok) { let j = {}; try { j = await r.json(); } catch (e) { /* empty */ } throw ytError(r.status, j, ch); }
    const session = r.headers.get('location');
    if (!session) throw new ApiError(502, 'youtube', 'YouTube didn\'t open an upload. Try again.');
    const uploadId = rand(12);
    await store.set(`users/${user.uid}/uploads/${uploadId}`, { channelId: ch.id, session, size, mime, title: body.snippet.title, privacy: body.status.privacyStatus, publishAt: body.status.publishAt || null, packId: clean(b.packId, 80) || null, status: 'uploading', createdAt: now });
    await store.tx(dayKey, cur => ({ data: { n: ((cur && cur.n) || 0) + 1, day: ptDay(now) }, result: null }));
    return { uploadId, uploadUrl: session, chunk: CHUNK, privacy: body.status.privacyStatus, publishAt: body.status.publishAt || null };
  } catch (e) { await refund(store, user, 'uploads', 1, now); throw e; }
}
async function getUpload(store, uid, uploadId) {
  const u = await store.get(`users/${uid}/uploads/${String(uploadId).replace(/[^\w-]/g, '')}`);
  if (!u) throw new ApiError(404, 'notfound', 'That upload isn\'t open any more. Start it again.');
  return u;
}
// Relays one chunk to YouTube for browsers that can't send it straight there.
async function relayChunk(deps, user, uploadId, buf, range) {
  const u = await getUpload(deps.store, user.uid, uploadId);
  if (u.status !== 'uploading' || !u.session) throw new ApiError(409, 'done', 'That upload already finished.');
  if (!/^bytes (\d+-\d+|\*)\/\d+$/.test(range || '')) throw new ApiError(400, 'input', 'Missing Content-Range.');
  let r;
  try { r = await deps.fetch(u.session, { method: 'PUT', headers: { 'content-range': range }, body: buf && buf.length ? buf : undefined }); }
  catch (e) { throw new ApiError(502, 'network', 'Couldn\'t reach YouTube. HookLine will retry.'); }
  if (r.status === 308) return { done: false, range: r.headers.get('range') || null };
  let j = {}; try { j = await r.json(); } catch (e) { /* empty */ }
  if (r.ok && j.id) return { done: true, videoId: j.id };
  throw ytError(r.status, j, { id: u.channelId });
}
async function finishUpload(deps, user, uploadId, { videoId }) {
  const { store } = deps, now = deps.now || Date.now();
  const path = `users/${user.uid}/uploads/${String(uploadId).replace(/[^\w-]/g, '')}`, u = await getUpload(store, user.uid, uploadId);
  const ch = await getCh(store, user.uid, u.channelId);
  if (!/^[\w-]{11}$/.test(String(videoId || ''))) throw new ApiError(400, 'input', 'Missing the video id from YouTube.');
  const vj = await callJSON(deps, user.uid, ch, qs(YT + 'videos', { part: 'snippet,status', id: videoId }));
  const v = (vj.items || [])[0];
  if (!v || (v.snippet && v.snippet.channelId && v.snippet.channelId !== ch.id)) throw new ApiError(404, 'notfound', 'YouTube doesn\'t show that video on this channel.');
  await store.set(path, { status: 'done', videoId, doneAt: now, session: null }, { merge: true });
  await store.del(`ytcache/${user.uid}_${ch.id}`);
  // A new upload: relearn on next use so it gets its forecast and joins the channel's results.
  const pk = `chprofiles/${user.uid}_${String(ch.id).replace(/[^\w-]/g, '')}`; if (await store.get(pk)) await store.set(pk, { dirty: true }, { merge: true });
  return { videoId, channelId: ch.id, url: 'https://youtu.be/' + videoId, studioUrl: `https://studio.youtube.com/video/${videoId}/edit`, privacy: (v.status || {}).privacyStatus || u.privacy, publishAt: (v.status || {}).publishAt || u.publishAt };
}

async function setThumbnail(deps, user, id, videoId, buf, type) {
  const ch = await getCh(deps.store, user.uid, id);
  if (!/^[\w-]{11}$/.test(String(videoId || ''))) throw new ApiError(400, 'input', 'Bad video id.');
  if (!buf || !buf.length) throw new ApiError(400, 'input', 'Pick a thumbnail image.');
  if (buf.length > MAX_THUMB) throw new ApiError(400, 'input', 'Thumbnails must be under 2 MB.');
  if (!/^image\/(jpeg|png)$/.test(type || '')) throw new ApiError(400, 'input', 'Thumbnails must be JPG or PNG.');
  const r = await call(deps, user.uid, ch, qs(UP + 'thumbnails/set', { videoId }), { method: 'POST', headers: { 'content-type': type }, body: buf });
  await addQuota(deps.store, 50, deps.now);
  let j = {}; try { j = await r.json(); } catch (e) { /* empty */ }
  if (!r.ok) {
    if (r.status === 403) throw new ApiError(403, 'thumbnail', 'YouTube didn\'t take the thumbnail. Custom thumbnails need a verified channel (youtube.com/verify).');
    throw ytError(r.status, j, ch);
  }
  await deps.store.del(`ytcache/${user.uid}_${ch.id}`);
  return { ok: true };
}
// For AI tools (MCP), which can't post an image through the app: opens a YouTube resumable thumbnail
// session and hands back its link, so the tool sends the image straight to YouTube.
async function startThumbnail(deps, user, id, videoId, b) {
  const ch = await getCh(deps.store, user.uid, id);
  if (!/^[\w-]{11}$/.test(String(videoId || ''))) throw new ApiError(400, 'input', 'Bad video id.');
  const size = Math.floor(+b.size || 0), mime = String(b.mime || 'image/jpeg');
  if (!size) throw new ApiError(400, 'input', 'Give the thumbnail\'s size in bytes.');
  if (size > MAX_THUMB) throw new ApiError(400, 'input', 'Thumbnails must be under 2 MB.');
  if (!/^image\/(jpeg|png)$/.test(mime)) throw new ApiError(400, 'input', 'Thumbnails must be JPG or PNG.');
  const r = await call(deps, user.uid, ch, qs(UP + 'thumbnails/set', { videoId, uploadType: 'resumable' }), { method: 'POST', headers: { 'x-upload-content-length': String(size), 'x-upload-content-type': mime } });
  if (!r.ok) {
    let j = {}; try { j = await r.json(); } catch (e) { /* empty */ }
    if (r.status === 403) throw new ApiError(403, 'thumbnail', 'YouTube didn\'t take the thumbnail. Custom thumbnails need a verified channel (youtube.com/verify).');
    throw ytError(r.status, j, ch);
  }
  const session = r.headers.get('location');
  if (!session) throw new ApiError(502, 'youtube', 'YouTube didn\'t open the thumbnail upload. Try again.');
  await addQuota(deps.store, 50, deps.now);
  await deps.store.del(`ytcache/${user.uid}_${ch.id}`);
  return { uploadUrl: session, videoId, maxBytes: MAX_THUMB };
}

// Full details of one video for the edit sheet: metadata, which of the channel's playlists hold it.
const PL_MAX = 25;
async function playlistsOf(deps, uid, ch, videoId) {
  const pj = await callJSON(deps, uid, ch, qs(YT + 'playlists', { part: 'snippet,contentDetails', mine: 'true', maxResults: 50 }));
  const lists = (pj.items || []).slice(0, PL_MAX).map(p => ({ id: p.id, title: (p.snippet || {}).title || 'Playlist', count: ((p.contentDetails || {}).itemCount) || 0, itemId: null }));
  if (videoId) await Promise.all(lists.map(async l => {
    const j = await callJSON(deps, uid, ch, qs(YT + 'playlistItems', { part: 'id', playlistId: l.id, videoId, maxResults: 1 }));
    l.itemId = (j.items && j.items[0] && j.items[0].id) || null;
  }));
  return lists;
}
async function videoDetail(deps, user, id, videoId) {
  const ch = await getCh(deps.store, user.uid, id);
  if (!/^[\w-]{11}$/.test(String(videoId || ''))) throw new ApiError(400, 'input', 'Bad video id.');
  const vj = await callJSON(deps, user.uid, ch, qs(YT + 'videos', { part: 'snippet,status,statistics,contentDetails', id: videoId }));
  const v = (vj.items || [])[0];
  if (!v) throw new ApiError(404, 'notfound', 'YouTube doesn\'t show that video on this channel.');
  const lists = await playlistsOf(deps, user.uid, ch, videoId);
  return { video: { ...vidOut(v), description: (v.snippet || {}).description || '', madeForKids: !!(v.status || {}).selfDeclaredMadeForKids }, playlists: lists.map(l => ({ id: l.id, title: l.title, count: l.count, has: !!l.itemId })) };
}

// Edit title, description, tags, category, the post time or visibility, and playlists of a video on the channel.
async function updateVideo(deps, user, id, videoId, b) {
  const ch = await getCh(deps.store, user.uid, id), now = deps.now || Date.now();
  const vj = await callJSON(deps, user.uid, ch, qs(YT + 'videos', { part: 'snippet,status', id: videoId }));
  const v = (vj.items || [])[0];
  if (!v) throw new ApiError(404, 'notfound', 'YouTube doesn\'t show that video on this channel.');
  const s = v.snippet || {}, st = v.status || {};
  const next = meta({ title: b.title != null ? b.title : s.title, description: b.description != null ? b.description : s.description, tags: b.tags != null ? b.tags : s.tags,
    categoryId: b.categoryId || s.categoryId,
    privacy: b.privacy || st.privacyStatus, publishAt: b.publishAt === null ? null : b.publishAt || (st.publishAt && Date.parse(st.publishAt) > now + 10 * 6e4 ? st.publishAt : null),
    madeForKids: st.selfDeclaredMadeForKids, synthetic: st.containsSyntheticMedia }, now);
  if (st.privacyStatus === 'public' && !b.privacy && !b.publishAt) { next.status.privacyStatus = 'public'; delete next.status.publishAt; }
  const out = await callJSON(deps, user.uid, ch, qs(YT + 'videos', { part: 'snippet,status' }), {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: videoId, snippet: { ...next.snippet, defaultLanguage: s.defaultLanguage, defaultAudioLanguage: s.defaultAudioLanguage }, status: next.status })
  });
  let units = 51;
  if (Array.isArray(b.playlists)) {
    const want = new Set(b.playlists.map(String)), lists = await playlistsOf(deps, user.uid, ch, videoId);
    units += 1 + lists.length;
    for (const l of lists) {
      if (want.has(l.id) && !l.itemId) {
        await callJSON(deps, user.uid, ch, qs(YT + 'playlistItems', { part: 'snippet' }), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ snippet: { playlistId: l.id, resourceId: { kind: 'youtube#video', videoId } } }) });
        units += 50;
      } else if (!want.has(l.id) && l.itemId) {
        const r = await call(deps, user.uid, ch, qs(YT + 'playlistItems', { id: l.itemId }), { method: 'DELETE' });
        if (!r.ok && r.status !== 404) { let j = {}; try { j = await r.json(); } catch (e) { /* empty */ } throw ytError(r.status, j, ch); }
        units += 50;
      }
    }
  }
  await addQuota(deps.store, units, deps.now);
  await deps.store.del(`ytcache/${user.uid}_${ch.id}`);
  return { video: vidOut(out) };
}

// AI suggestions for a video: reads what's trending and breaking out in its niche right now, then asks
// Gemini for better titles, a description, tags, hashtags and a category. Uses one AI brief; the niche
// scan counts like any other (free if that niche was already scanned today).
const OPT_SCHEMA = { type: 'OBJECT', required: ['niche', 'titles', 'description', 'tags', 'hashtags', 'categoryId', 'notes'], properties: {
  niche: { type: 'STRING' },
  titles: { type: 'ARRAY', items: { type: 'OBJECT', required: ['title', 'why'], properties: { title: { type: 'STRING' }, why: { type: 'STRING' } } } },
  description: { type: 'STRING' }, tags: { type: 'ARRAY', items: { type: 'STRING' } }, hashtags: { type: 'ARRAY', items: { type: 'STRING' } },
  categoryId: { type: 'STRING' }, categoryWhy: { type: 'STRING' }, notes: { type: 'ARRAY', items: { type: 'STRING' } } } };
const CATEGORY_IDS = { 1: 'Film & Animation', 2: 'Autos & Vehicles', 10: 'Music', 15: 'Pets & Animals', 17: 'Sports', 19: 'Travel & Events', 20: 'Gaming', 22: 'People & Blogs', 23: 'Comedy', 24: 'Entertainment', 25: 'News & Politics', 26: 'Howto & Style', 27: 'Education', 28: 'Science & Technology', 29: 'Nonprofits & Activism' };
async function optimize(deps, user, id, videoId, { niche } = {}) {
  const ch = await getCh(deps.store, user.uid, id);
  const { video } = await videoDetail(deps, user, id, videoId);
  let q = String(niche || '').replace(/[<>]/g, '').trim().slice(0, 60);
  if (!q) {
    const r = await geminiJSON(deps, { prompt: HLE.nichePrompt({ title: video.title, tags: video.tags, desc: video.description }), schema: HLE.NICHE_SCHEMA, temp: 0.2, tier: 'lite' });
    q = String(r.value.niche || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || video.title.slice(0, 40);
  }
  const { scan } = await scanNiche(deps, user, { q, days: 30 });
  const L = await require('./ai').learning(deps, user, { channel: ch.id, niche: q });
  await charge(deps.store, user, 'insights', 1, { now: deps.now });
  try {
    const fmt = video.isShort ? 'short' : 'long', research = HLE.research(HLE.scanContext(scan, fmt, { niche: q, chan: ch.title }));
    const tMax = L.pb ? L.pb.titleMax : 70, tg = L.pb && L.pb.tags ? L.pb.tags : { min: 12, max: 20 };
    const Y = new Date(deps.now || Date.now()).getFullYear();
    const prompt = `You are a YouTube packaging strategist. Improve the title, description, tags and category of one EXISTING video on the channel "${ch.title}" so more of the right viewers click it, using the live research from its niche ("${q}") below. Keep it truthful to what the video actually is: never promise anything the current title and description don't support. Original wording only; never copy another video's title.

Current video (${video.isShort ? 'Short' : 'longform'}, ${video.privacy}):
${JSON.stringify({ title: video.title, description: video.description.slice(0, 3000), tags: video.tags, categoryId: video.categoryId, views: video.views })}

Niche research (live YouTube data: breakouts, fast-rising videos, frequent keywords, title patterns):
${JSON.stringify(research)}
${HLE.learnedBlock(L.pb)}${L.extra}
Return:
- niche: the niche in 2-4 words.
- titles: exactly ${L.usable ? 5 : 3} options${L.usable ? ' (HookLine scores them against this channel\'s results and keeps the best 3)' : ''}, each under ${tMax} characters, each using a pattern that is working in the research (curiosity or a concrete stake, a number or timeframe where it fits, one word in CAPS at most). "why" names the research signal it follows, in one short sentence.
- description: ${video.isShort ? 'one or two short lines with the main keyword, then the hashtags' : 'a CTA line first, then 3-4 short paragraphs with natural keyword phrases (include ' + Y + ' once), keep any chapters/timestamps from the current description exactly as they are, then the hashtags'}. Under 4,500 characters.
- tags: ${tg.min}-${tg.max} lowercase tags from the research keywords that truly fit this video, under 450 characters total.
- hashtags: exactly 3, each starting with #.
- categoryId: the best YouTube category id as a string, one of ${JSON.stringify(CATEGORY_IDS)}. categoryWhy: one short sentence.
- notes: 2-4 short, specific tips about this video's packaging (thumbnail text, first line, pinned comment), based on the research.

${HLE.VOICE}`;
    const r = await geminiJSON(deps, { prompt, schema: OPT_SCHEMA, temp: 0.8, tier: user.role === 'admin' ? 'flash' : require('../shared/plans.js').planOf(user.plan).model });
    const v = r.value;
    const out = {
      niche: q, model: r.model,
      titles: (v.titles || []).slice(0, 3).map(t => ({ title: clean(t.title, 100), why: clean(t.why, 200) })).filter(t => t.title),
      description: String(v.description || '').replace(/[<>]/g, '').slice(0, 4900),
      tags: meta({ title: 'x', tags: v.tags || [] }, Date.now()).snippet.tags,
      hashtags: (v.hashtags || []).map(h => '#' + String(h).replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '')).filter(h => h.length > 1).slice(0, 3),
      categoryId: CATEGORY_IDS[v.categoryId] ? String(v.categoryId) : video.categoryId, categoryWhy: clean(v.categoryWhy, 200),
      notes: (v.notes || []).slice(0, 4).map(n => clean(n, 240)).filter(Boolean),
      research: { breakouts: research.breakouts ? research.breakouts.slice(0, 3) : undefined }
    };
    if (!out.titles.length) throw new ApiError(502, 'ai', 'Gemini returned an answer HookLine couldn\'t read.');
    const pm = await require('./voice').polish(deps, [...out.titles.map((t, i) => ({ id: 't' + i, text: t.title, kind: 'title' })), { id: 'd', text: out.description }], { titleMax: tMax, channel: ch.title });
    out.titles.forEach((t, i) => { t.title = pm.get('t' + i) || t.title; }); if (pm.has('d')) out.description = pm.get('d');
    const rank = require('./ai').rank;
    out.titles = out.titles.map((t, i) => { const k = rank(L, { title: t.title, tags: out.tags, isShort: video.isShort, dur: video.dur }); return { ...t, i, s: k.score, forecast: k.forecast ? k.forecast.mult : undefined }; })
      .sort((a, b) => b.s - a.s || a.i - b.i).slice(0, 3).map(({ i, s, ...t }) => t);
    if (L.pb && L.pb.tags) out.tags = out.tags.slice(0, L.pb.tags.max);
    out.learned = L.pb ? { channel: L.pb.channel, rules: L.pb.rules.slice(0, 4) } : null;
    return out;
  } catch (e) { await refund(deps.store, user, 'insights', 1, deps.now); throw e; }
}

module.exports = { _x: { callJSON, call, getCh, qs, vidOut, snap, chPath, YT, YTA, day }, SCOPES, CATEGORY_IDS, connect, callback, list, disconnect, overview, startUpload, getUpload, relayChunk, finishUpload, setThumbnail, startThumbnail, updateVideo, videoDetail, optimize, channelsMax, seal, open, _access: ACCESS };
