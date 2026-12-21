/* Shared server pieces: errors, users and plans, usage metering, YouTube with a shared scan cache,
   and Gemini. Every outside call (fetch, store, clock) is injected so the tests can run offline. */
'use strict';
const crypto = require('crypto');
const HLE = require('../shared/engine.js');
const HLPlans = require('../shared/plans.js');

class ApiError extends Error {
  constructor(status, code, message, extra = {}) { super(message); this.status = status; this.code = code; this.extra = extra; }
}
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const rand = (n = 32) => crypto.randomBytes(n).toString('base64url');
const ptDay = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
const SCAN_TTL = 6 * 36e5;
// YouTube gives each project separate daily buckets: 100 search.list calls, 100 uploads, and 10,000 units
// for everything else. SEARCH_DAILY and YT_UNITS_DAILY (functions/.env) follow any increase Google grants.
const QUOTA_DAILY = 10000, QUOTA_RESERVE = 400, SEARCH_PER_SCAN = 3;
const searchDaily = env => +(env && env.SEARCH_DAILY) || 100, unitsDaily = env => +(env && env.YT_UNITS_DAILY) || QUOTA_DAILY;
const nicheOf = q => String(q || '').toLowerCase().replace(/\s+/g, ' ').trim();

/* ---------- users ---------- */
// Loads (or creates) the profile for a signed-in identity. Plans are only ever written by the server.
async function loadUser(store, uid, ident = {}, { sampleOn = false } = {}) {
  let u = await store.get('users/' + uid);
  if (!u) {
    u = { email: ident.email || '', name: ident.name || '', role: 'user', plan: 'free', createdAt: Date.now(), lastLogin: Date.now() };
    await store.set('users/' + uid, u);
  }
  if (u.role === 'blocked') throw new ApiError(403, 'blocked', 'This account doesn\'t have access to HookLine.');
  if (u.role === 'pending') u.role = 'user'; // v1 waiting-list accounts get the Free plan in v2
  // Test plans from the sample checkout end after their week, or as soon as sample checkout is switched off.
  if (u.billing && u.billing.sample && u.billing.status === 'active' && (!sampleOn || Date.now() > (u.billing.periodEnd || 0))) {
    u.plan = 'free'; u.billing = { ...u.billing, status: 'canceled', endedAt: Date.now() };
    await store.set('users/' + uid, { plan: 'free', billing: u.billing }, { merge: true });
  }
  u.uid = uid;
  u.plan = HLPlans.PLANS[u.plan] ? u.plan : 'free';
  return u;
}
function publicUser(u, usage, now = Date.now()) {
  const limits = HLPlans.limitsFor(u), plan = HLPlans.planOf(u.plan), d = new Date(now), doc = usage || {};
  const used = Object.fromEntries(Object.keys(HLPlans.METERS).map(k => [k, ((doc[HLPlans.bucketFor(k, d, u.tz)] || {})[k]) || 0]));
  return {
    uid: u.uid, email: u.email, name: u.name, role: u.role, plan: plan.id, planName: plan.name, unlimited: u.role === 'admin',
    month: HLPlans.monthKey(d), day: HLPlans.dayKey(d, u.tz).slice(1), periods: Object.fromEntries(Object.keys(HLPlans.METERS).map(k => [k, HLPlans.periodOf(k)])),
    limits, used,
    billing: u.billing ? { status: u.billing.status, interval: u.billing.interval, periodEnd: u.billing.periodEnd, cancelAtPeriodEnd: !!u.billing.cancelAtPeriodEnd, sample: !!u.billing.sample } : null,
    features: { profiles: plan.profiles, channels: u.role === 'admin' ? 25 : plan.channels || 1, saved: plan.saved, exportCsv: plan.exportCsv, model: plan.model }
  };
}

/* ---------- metering ---------- */
// Charges n units of a meter, or throws 402 when the plan's limit for the period would be passed.
// Daily meters (scans) live in a 'dYYYY-MM-DD' bucket in the person's time zone, monthly ones in 'YYYY-MM'.
// niche: a niche already counted today is free (another time range, region, or a refresh).
async function charge(store, user, meter, n = 1, { niche, now = Date.now() } = {}) {
  const d = new Date(now), b = HLPlans.bucketFor(meter, d, user.tz), limit = HLPlans.limitsFor(user)[meter];
  const daily = HLPlans.periodOf(meter) === 'day', cut = HLPlans.dayKey(new Date(now - 2 * 864e5), user.tz);
  const nk = niche ? sha(nicheOf(niche)).slice(0, 16) : null;
  return store.tx('usage/' + user.uid, cur => {
    const doc = { ...(cur || {}) }, m = { ...(doc[b] || {}) };
    const seen = nk ? ((doc.niches && doc.niches[b]) || []) : [];
    if (nk && seen.includes(nk)) return { data: undefined, result: { charged: 0, used: m[meter] || 0, limit } };
    const used = m[meter] || 0;
    if (limit != null && used + n > limit) {
      const plan = HLPlans.planOf(user.plan), label = HLPlans.METERS[meter].label.toLowerCase();
      throw new ApiError(402, 'limit', daily
        ? `You've used today's ${limit} ${meter === 'scans' ? 'new niche scans' : label} on the ${plan.name} plan. They reset at midnight, and niches you already scanned today stay free.`
        : `You've used all ${limit} ${label} on the ${plan.name} plan this month.`, { meter, limit, used, plan: plan.id, period: daily ? 'day' : 'month' });
    }
    for (const k of Object.keys(doc)) if (/^d\d{4}-\d{2}-\d{2}$/.test(k) && k < cut) delete doc[k];
    delete doc.recentScans;
    m[meter] = used + n; doc[b] = m;
    if (nk) doc.niches = { [b]: [...seen, nk].slice(-400) };
    return { data: doc, result: { charged: n, used: m[meter], limit } };
  });
}
async function refund(store, user, meter, n = 1, now = Date.now(), niche) {
  const b = HLPlans.bucketFor(meter, new Date(now), user.tz), nk = niche ? sha(nicheOf(niche)).slice(0, 16) : null;
  await store.tx('usage/' + user.uid, cur => {
    if (!cur || !cur[b]) return { data: undefined };
    const doc = { ...cur }, m = { ...cur[b] }; m[meter] = Math.max(0, (m[meter] || 0) - n); doc[b] = m;
    if (nk && doc.niches && doc.niches[b]) doc.niches = { [b]: doc.niches[b].filter(x => x !== nk) };
    return { data: doc };
  });
}

/* ---------- YouTube ---------- */
function ytCaller({ key, fetch, counter }) {
  return async function yt(ep, params) {
    if (!key) throw new ApiError(503, 'config', 'The YouTube key isn\'t set up on the server yet.');
    const u = new URL('https://www.googleapis.com/youtube/v3/' + ep);
    for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
    u.searchParams.set('key', key);
    let r, j = {};
    try { r = await fetch(u.toString()); } catch (e) { throw new ApiError(502, 'network', 'Couldn\'t reach YouTube. Try again in a moment.'); }
    try { j = await r.json(); } catch (e) { /* empty */ }
    if (ep === 'search') counter.search = (counter.search || 0) + 1; else counter.units += HLE.COST[ep] || 1;
    if (!r.ok) {
      const reason = (j.error && j.error.errors && j.error.errors[0] && j.error.errors[0].reason) || '';
      if (reason === 'quotaExceeded') throw new ApiError(503, 'quota', 'HookLine has used today\'s YouTube data. It resets at midnight Pacific time.');
      throw new ApiError(502, 'youtube', (j.error && j.error.message) || 'YouTube error ' + r.status);
    }
    return j;
  };
}
async function addQuota(store, units, now = Date.now(), search = 0) {
  if (!units && !search) return;
  await store.tx('system/quota-' + ptDay(now), cur => ({ data: { units: ((cur && cur.units) || 0) + (units || 0), search: ((cur && cur.search) || 0) + (search || 0), day: ptDay(now) } }));
}
async function quotaDay(store, now = Date.now()) { const d = await store.get('system/quota-' + ptDay(now)); return { units: (d && d.units) || 0, search: (d && d.search) || 0 }; }
async function quotaUsed(store, now = Date.now()) { return (await quotaDay(store, now)).units; }

// Scan with the shared 6-hour cache. Returns { scan, cached }.
// The first scan of a niche each day uses one of the person's scans; other time ranges, regions and
// refreshes of that niche are free. A refresh within 15 minutes of the last fetch shows that fetch.
async function scanNiche(deps, user, { q, days = 30, region = 'US', lang = 'en', force = false, free = false, cachedOnly = false }) {
  const { store, env, fetch, now = Date.now() } = deps;
  q = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!q) throw new ApiError(400, 'input', 'Type a niche to scan.');
  days = [7, 30, 90].includes(+days) ? +days : 30;
  region = /^[A-Z]{2}$/.test(region) ? region : 'US'; lang = /^[a-z]{2}$/.test(lang) ? lang : 'en';
  const key = HLE.scanKey(q, days, region, lang), path = 'scans/' + sha(key).slice(0, 40);
  const hit = await store.get(path);
  const age = hit ? now - hit.at : Infinity;
  const useCache = hit && (force ? age < 15 * 6e4 : age < SCAN_TTL);
  // Background jobs only read scans someone already made (no new YouTube searches), up to 3 days old.
  if (cachedOnly) { if (hit && age < 3 * 864e5) return { scan: hit.scan, cached: true }; throw new ApiError(404, 'nocache', 'No recent scan of this niche.'); }
  if (!free) await charge(store, user, 'scans', 1, { niche: q, now });
  if (useCache) return { scan: hit.scan, cached: true };
  const qd = await quotaDay(store, now);
  if (qd.search + SEARCH_PER_SCAN > searchDaily(env) || qd.units > unitsDaily(env) - QUOTA_RESERVE) {
    if (hit) return { scan: hit.scan, cached: true, stale: true };
    if (!free) await refund(store, user, 'scans', 1, now, q);
    throw new ApiError(503, 'quota', 'HookLine has used today\'s YouTube data. It resets at midnight Pacific time, or open a niche someone already scanned today.');
  }
  const counter = { units: 0, search: 0 };
  try {
    const scan = await HLE.fetchScan(ytCaller({ key: env.YOUTUBE_API_KEY, fetch, counter }), q, days, region, lang);
    await store.set(path, { key, at: scan.at, scan });
    // Niche learning absorbs fresh public scans only (globalml.js). It never sees linked-channel data.
    try { await require('./globalml').absorb(deps, scan); } catch (e) { /* learning must never break a scan */ }
    return { scan, cached: false };
  } catch (e) {
    if (!free) await refund(store, user, 'scans', 1, now, q);
    if (e.code === 'empty') throw new ApiError(404, 'empty', e.message);
    throw e;
  } finally { await addQuota(store, counter.units, now, counter.search); }
}
async function lookupVideo(deps, user, input, { chargeMeter = 'analyses' } = {}) {
  const { store, env, fetch, now = Date.now() } = deps;
  const id = HLE.vidId(input);
  if (!id) throw new ApiError(400, 'input', 'That doesn\'t look like a YouTube link.');
  if (chargeMeter) await charge(store, user, chargeMeter, 1, { now });
  const counter = { units: 0 };
  try { return await HLE.fetchVideoFull(ytCaller({ key: env.YOUTUBE_API_KEY, fetch, counter }), id); }
  catch (e) { if (chargeMeter) await refund(store, user, chargeMeter, 1, now); if (e.code === 'notfound') throw new ApiError(404, 'notfound', e.message); throw e; }
  finally { await addQuota(store, counter.units, now); }
}

/* ---------- Gemini ---------- */
let MODELS = null;
async function geminiModels(key, fetch) {
  if (MODELS && MODELS.k === sha(key) && Date.now() - MODELS.at < 864e5) return MODELS.list;
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(502, 'ai', (j.error && j.error.message) || 'Gemini error ' + r.status);
  const ver = n => +((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  const list = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, ''))
    .filter(n => /^gemini-[\d.]+-flash/.test(n) && !/image|tts|audio|live|embed|vision|thinking|computer|robotics/.test(n))
    .map(n => ({ n, lite: /lite/.test(n), score: ver(n) * 10 - (/preview|exp/.test(n) ? 40 : 0) - (/-\d{2,}/.test(n.replace(/gemini-[\d.]+/, '')) ? 1 : 0) }))
    .sort((a, b) => b.score - a.score);
  MODELS = { k: sha(key), at: Date.now(), list: { lite: list.filter(x => x.lite).slice(0, 2).map(x => x.n), flash: list.filter(x => !x.lite).slice(0, 2).map(x => x.n) } };
  if (!MODELS.list.lite.length) MODELS.list.lite = ['gemini-flash-lite-latest'];
  if (!MODELS.list.flash.length) MODELS.list.flash = ['gemini-flash-latest'];
  return MODELS.list;
}
// tier: 'lite' (fast, Free) or 'flash' (deeper, paid). Falls back to the other tier on errors.
async function gemini({ env, fetch }, { prompt, schema, images = [], temp = 0.9, tier = 'lite' }) {
  const key = env.GEMINI_API_KEY;
  if (!key) throw new ApiError(503, 'config', 'The Gemini key isn\'t set up on the server yet.');
  const m = await geminiModels(key, fetch);
  const order = tier === 'flash' ? [...m.flash, ...m.lite] : [...m.lite, ...m.flash];
  let last;
  for (const model of order) {
    let r;
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 110000);
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, signal: ac.signal,
        body: JSON.stringify({ contents: [{ role: 'user', parts: [...images.map(i => ({ inline_data: { mime_type: i.mime, data: i.data } })), { text: prompt }] }],
          generationConfig: { temperature: temp, responseMimeType: 'application/json', maxOutputTokens: 8192, ...(schema ? { responseSchema: schema } : {}) } })
      });
    } catch (e) { clearTimeout(timer); last = new ApiError(502, 'ai', e.name === 'AbortError' ? 'Gemini took too long.' : 'Couldn\'t reach Gemini.'); continue; }
    clearTimeout(timer);
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      const text = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).map(p => p.text || '').join('');
      if (text) return { text, model };
      last = new ApiError(502, 'ai', 'Gemini returned an empty answer.');
    } else {
      last = new ApiError(502, 'ai', (j.error && j.error.message) || 'Gemini error ' + r.status);
      if (r.status === 400 || r.status === 401) break;
    }
  }
  throw last;
}
async function geminiJSON(deps, opts) {
  const { text, model } = await gemini(deps, opts);
  const v = HLE.parseLoose(text).find(x => x && typeof x === 'object' && !Array.isArray(x));
  if (!v) throw new ApiError(502, 'ai', 'Gemini returned an answer HookLine couldn\'t read.');
  return { value: v, model };
}
async function thumbImage(fetch, v) {
  try {
    const u = ((v.thumbs || []).find(t => t.k === 'high' || t.k === 'standard') || {}).url || v.thumb;
    if (!/^https:\/\/i\d?\.ytimg\.com\//.test(u)) return null;
    const r = await fetch(u); if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return { mime: r.headers.get('content-type') || 'image/jpeg', data: buf.toString('base64') };
  } catch (e) { return null; }
}

module.exports = { quotaDay, searchDaily, unitsDaily, addQuota, ApiError, sha, rand, ptDay, SCAN_TTL, QUOTA_DAILY, loadUser, publicUser, charge, refund, scanNiche, lookupVideo, gemini, geminiJSON, thumbImage, quotaUsed, HLE, HLPlans };
