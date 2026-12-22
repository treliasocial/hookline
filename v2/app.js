/* HookLine v2: research desk, content studio and planner for YouTube creators.
   app.js is built from src/*.js by build.sh. Edit the parts, not app.js. */
(() => {
'use strict';

/* ---------- basics ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const HLE = window.HLE, HLP = window.HLPlans;
const { DAYS, DAYS_LONG, hr, blk, med, tcase, clock, pct, num, fx, ago, tok, STOP, GENERIC, PATS, patterns } = HLE;
const ICONS = {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  card: '<rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>', alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  ext: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', chev: '<path d="m9 18 6-6-6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>', studio: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3"/><path d="m16 16-1.9-1.9"/>',
  cal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>', download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 8.8-8.8M15 7l3 3M18 4l2 2"/>', search: '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
  filter: '<path d="M3 6h18"/><path d="M7 12h10"/><path d="M10 18h4"/>',
  play: '<rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="m10 9.2 5 2.8-5 2.8z"/>', upload: '<path d="M12 15V3M7 8l5-5 5 5M5 21h14"/>',
  back: '<path d="m15 18-6-6 6-6"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
// v2 keeps its own storage (prefix hl2_) so the v1 app on the same site is untouched.
const LS = {
  get(k, d) { try { const v = localStorage.getItem('hl2_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('hl2_' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem('hl2_' + k); } catch {} }
};
// API keys are only held in memory (direct mode). Region and language persist.
const cfg = Object.assign({ key: '', gkey: '', akey: '', model: 'claude-sonnet-5-5', region: 'US', lang: 'en' }, LS.get('cfg', {}));
const saveCfg = () => LS.set('cfg', { region: cfg.region, lang: cfg.lang, model: cfg.model });
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'your time zone'; } })();
const YEAR = new Date().getFullYear();
const camel = s => '#' + s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const posted = iso => { const t = new Date(iso); return t.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
const fmtWhen = t => new Date(t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const fmtDay = t => new Date(t).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
const fmtTime = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
function nextSlot(d, b) {
  const now = new Date(), t = new Date(now);
  t.setHours(b * 3, 0, 0, 0); t.setDate(now.getDate() + (d - (now.getDay() + 6) % 7 + 7) % 7);
  if (t <= now) t.setDate(t.getDate() + 7);
  return t;
}
const since = h => h < 1 ? 'just now' : ago(h) + ' ago';
const toLocalInput = ms => new Date(ms - new Date(ms).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);

let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2200); }
const CLIP = new Map();
const clip = text => { const k = 'c' + CLIP.size; CLIP.set(k, text); return k; };
async function copy(text, label = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(label); }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-999px';
    document.body.append(ta); ta.select(); try { document.execCommand('copy'); toast(label); } catch { toast('Copy failed'); } ta.remove();
  }
}
const ping = () => $$('.side .tally, .top .tally').forEach(d => { d.classList.remove('ping'); void d.offsetWidth; d.classList.add('ping'); });
function openSheet(html, { wide = false } = {}) { const d = $('#sheet'); d.classList.toggle('wide', wide); $('#sheetBody').innerHTML = html; if (!d.open) d.showModal(); }
const closeSheet = () => { const d = $('#sheet'); if (d.open) d.close(); };

/* ---------- backend ----------
   server: the HookLine API (plans, usage, shared cache, connectors).
   direct: the owner and approved v1 team call YouTube and Gemini with the shared keys, no plans.
   The app picks server mode whenever window.HL_API is set and answers. */
const API = String(window.HL_API || '').replace(/\/$/, '');
const S = { mode: null, me: null, user: null, prof: null, quotaLocal: null };
const FB = { api: null };
const isAdmin = () => !!(S.prof && S.prof.role === 'admin');

async function api(path, body, method) {
  const t = FB.api ? await FB.api.token() : null;
  let r;
  try {
    r = await fetch(API + path, { cache: 'no-store', method: method || (body !== undefined ? 'POST' : 'GET'), headers: { authorization: 'Bearer ' + t, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch { throw new Error('Couldn\'t reach HookLine. Check your connection and try again.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(j.message || 'HookLine error ' + r.status); e.code = j.error; e.status = r.status; e.data = j;
    if (r.status === 402 && j.error === 'limit') showLimit(j);
    throw e;
  }
  return j;
}
async function refreshMe() {
  if (S.mode !== 'server') { renderUsage(); return; }
  try { S.me = await api('/api/me'); } catch { /* keep the last numbers */ }
  renderUsage();
}
const used = k => S.me ? (S.me.used[k] || 0) : 0;
const limit = k => S.me ? S.me.limits[k] : null;
const planInfo = () => HLP.planOf(S.mode === 'server' && S.me ? S.me.plan : 'free');
const unlimited = () => S.mode === 'direct' || !!(S.me && S.me.unlimited);

/* ---------- direct mode: YouTube with the owner's key ---------- */
const ptDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
const quotaLocal = () => { const q = LS.get('quota', { d: '', u: 0 }); return q.d === ptDay() ? q : { d: ptDay(), u: 0 }; };
function addQuota(n) { const q = quotaLocal(); q.u += n; LS.set('quota', q); renderUsage(); }
async function yt(ep, params) {
  if (!cfg.key) throw new Error('The YouTube key isn\'t set up yet. An admin can add it under Account.');
  const u = new URL('https://www.googleapis.com/youtube/v3/' + ep);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
  u.searchParams.set('key', cfg.key);
  let r, j = {};
  try { r = await fetch(u); } catch { throw new Error('Network error. Check your connection.'); }
  try { j = await r.json(); } catch {}
  addQuota(HLE.COST[ep] || 1);
  if (!r.ok) {
    const reason = j.error?.errors?.[0]?.reason || '';
    if (reason === 'quotaExceeded') throw new Error('Today\'s YouTube quota is used up. It resets at midnight Pacific time.');
    if (/keyInvalid|API key not valid/i.test(reason + (j.error?.message || ''))) throw new Error('The YouTube key was rejected. Check it under Account.');
    throw new Error(j.error?.message || 'YouTube error ' + r.status);
  }
  return j;
}

/* ---------- direct mode: Gemini (or Claude) with the owner's key ---------- */
async function geminiModels(key) {
  const c = LS.get('gmodels', null);
  if (c && c.k === key.slice(-6) && Date.now() - c.at < 7 * 864e5) return c.list;
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || 'Gemini error ' + r.status);
  const ver = n => +((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  const list = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, ''))
    .filter(n => /^gemini-[\d.]+-flash/.test(n) && !/image|tts|audio|live|embed|vision|thinking|computer|robotics/.test(n))
    .map(n => ({ n, lite: /lite/.test(n), score: ver(n) * 10 - (/preview|exp/.test(n) ? 40 : 0) }))
    .sort((a, b) => b.score - a.score);
  const out = [...list.filter(x => x.lite).slice(0, 2), ...list.filter(x => !x.lite).slice(0, 2)].map(x => x.n);
  if (!out.length) out.push('gemini-flash-lite-latest', 'gemini-flash-latest');
  LS.set('gmodels', { k: key.slice(-6), at: Date.now(), list: out });
  return out;
}
async function geminiText(prompt, schema, images = [], temp = 1.1, key = cfg.gkey) {
  let last;
  for (const m of await geminiModels(key)) {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 90000);
    let r;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, signal: ac.signal,
        body: JSON.stringify({ contents: [{ role: 'user', parts: [...images.map(i => ({ inline_data: { mime_type: i.mime, data: i.data } })), { text: prompt }] }], generationConfig: { temperature: temp, responseMimeType: 'application/json', maxOutputTokens: 8192, ...(schema ? { responseSchema: schema } : {}) } })
      });
    } catch (e) { clearTimeout(timer); last = new Error(e.name === 'AbortError' ? 'Gemini took too long' : 'Network error reaching Gemini'); continue; }
    clearTimeout(timer);
    const j = await r.json().catch(() => ({}));
    if (r.ok) { const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join(''); if (text) return text; last = new Error('Gemini returned an empty answer'); }
    else { last = new Error(j.error?.message || 'Gemini error ' + r.status); if (r.status === 400 || r.status === 401) break; }
  }
  throw last;
}
async function claudeText(prompt) {
  const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': cfg.akey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: cfg.model || 'claude-sonnet-5-5', max_tokens: 4000, messages: [{ role: 'user', content: prompt }] }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || 'Claude error ' + r.status);
  return (j.content || []).map(b => b.text || '').join('');
}
async function directJSON(prompt, schema, images = [], temp = 0.8) {
  const text = cfg.gkey ? await geminiText(prompt, schema, images, temp) : await claudeText(prompt + '\n\nReturn ONLY JSON in this shape: ' + JSON.stringify(schema));
  const v = HLE.parseLoose(text).find(x => x && typeof x === 'object' && !Array.isArray(x));
  if (!v) throw new Error('The AI returned an answer HookLine couldn\'t read');
  return v;
}
async function thumbB64(v) {
  try {
    const u = (v.thumbs || []).find(t => t.k === 'high' || t.k === 'standard')?.url || v.thumb;
    const r = await fetch(u); if (!r.ok) return null;
    const b = await r.blob();
    const data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(b); });
    return { mime: b.type || 'image/jpeg', data };
  } catch { return null; }
}

/* ---------- one interface for both modes ---------- */
const aiReady = () => S.mode === 'server' || !!(cfg.gkey || cfg.akey);
const aiName = () => S.mode === 'server' || cfg.gkey ? 'Gemini' : 'Claude';
const slimV = v => ({ id: v.id, title: v.title, views: v.views, ratio: v.ratio, ageH: v.ageH, vph: v.vph, isShort: v.isShort, ch: v.ch });
const slimCtx = c => ({ niche: c.niche, fmt: c.fmt, n: c.n, chan: c.chan, days: c.days, hour: c.hour, style: c.style, custom: c.custom, notes: c.notes, make: c.make,
  kws: (c.kws || []).slice(0, 15), pats: (c.pats || []).slice(0, 5).map(p => ({ label: p.label, top: p.top })), bo: (c.bo || []).slice(0, 5).map(slimV), trend: (c.trend || []).slice(0, 8).map(slimV), seed: c.seed || null });
async function getScan(q, days, force) {
  if (S.mode === 'server') { const r = await api('/api/scan', { q, days, region: cfg.region, lang: cfg.lang, force: !!force }); refreshMe(); return r.scan; }
  return HLE.fetchScan(yt, q, days, cfg.region, cfg.lang);
}
async function getVideo(id) {
  if (S.mode === 'server') { const r = await api('/api/video', { id }); refreshMe(); return r.video; }
  return HLE.fetchVideoFull(yt, id);
}
// channel: a linked channel id, so the server applies that channel's learning (it also matches by niche).
async function aiPacks(ctxs, past, angle, channel) {
  if (S.mode === 'server') { const r = await api('/api/ai', { kind: 'pack', ctxs: ctxs.map(slimCtx), past, angle, channel }); refreshMe(); return r.packs; }
  const prompt = HLE.packPrompt(ctxs, { past, angle });
  const text = cfg.gkey ? await geminiText(prompt, HLE.PACK_SCHEMA) : await claudeText(prompt + '\n\nJSON schema: ' + JSON.stringify(HLE.PACK_SCHEMA));
  return HLE.readPacks(text);
}
async function aiIdeas(ctxs, idea, past) {
  if (S.mode === 'server') { const r = await api('/api/ai', { kind: 'ideas', ctxs: ctxs.map(slimCtx), idea, past, channel: homeChannels().length > 1 ? curCh().id : undefined }); refreshMe(); return r; }
  return HLE.readIdeas(await directJSON(HLE.ideasPrompt(ctxs, { idea, past }), HLE.IDEAS_SCHEMA, [], idea ? 0.6 : 1.0));
}
async function aiScript(p) {
  const pack = { niche: p.niche, fmt: p.fmt, style: p.style, make: p.make, chan: p.chan, idea: p.idea, hookPlan: p.hookPlan, titles: p.titles, endScreen: p.endScreen };
  if (S.mode === 'server') { const r = await api('/api/ai', { kind: 'script', pack }); refreshMe(); return r.script; }
  return HLE.readScript(await directJSON(HLE.scriptPrompt(pack), HLE.SCRIPT_SCHEMA, [], 0.8));
}
async function aiBrief(scan) {
  if (S.mode === 'server') { const r = await api('/api/ai', { kind: 'brief', data: HLE.briefData(scan) }); refreshMe(); return r.brief; }
  return directJSON(HLE.briefPrompt(HLE.briefData(scan)), HLE.BRIEF_SCHEMA, [], 0.7);
}
async function aiBreakdown(v) {
  if (S.mode === 'server') {
    const video = { id: v.id, title: v.title, isShort: v.isShort, dur: v.dur, views: v.views, likes: v.likes, comments: v.comments, eng: v.eng, vph: v.vph, subs: v.subs, ratio: v.ratio, ageH: v.ageH, desc: (v.desc || '').slice(0, 1500), tags: (v.tags || []).slice(0, 40), thumb: v.thumb, thumbs: v.thumbs };
    const r = await api('/api/ai', { kind: 'breakdown', video }); refreshMe(); return r.breakdown;
  }
  const img = cfg.gkey ? await thumbB64(v) : null;
  return directJSON(HLE.breakdownPrompt(HLE.breakdownData(v), !!img), HLE.BREAK_SCHEMA, img ? [img] : [], 0.6);
}
async function aiNiche(v) {
  const video = { title: v.title, tags: (v.tags || []).slice(0, 20), desc: (v.desc || '').slice(0, 300) };
  if (S.mode === 'server') return (await api('/api/ai', { kind: 'niche', video })).niche;
  const r = await directJSON(HLE.nichePrompt(video), HLE.NICHE_SCHEMA, [], 0.2);
  return String(r.niche || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
}
// How many of a meter are left in its period, today for scans and this month for the rest (Infinity when unlimited or in direct mode).
const left = k => unlimited() ? Infinity : HLP.left(limit(k), used(k));

/* ---------- plan limit reached ---------- */
function showLimit(j) {
  const lib = j.meter === 'saved', m = HLP.METERS[j.meter] || { label: 'actions' }, daily = j.period === 'day' || HLP.periodOf(j.meter) === 'day';
  const next = j.plan === 'free' ? HLP.PLANS.creator : j.plan === 'creator' ? HLP.PLANS.studio : null;
  const what = j.meter === 'scans' ? 'new niche scans' : m.label.toLowerCase(), per = daily ? 'a day' : 'a month', resets = daily ? 'More tomorrow, and niches you already scanned today stay free.' : 'Your limits reset on the 1st.';
  openSheet(`<div class="sheet-hd"><h2>${lib ? 'Your library is full' : `You've used ${daily ? 'today' : 'this month'}'s ${esc(what)}`}</h2><button class="ib" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
    <p>${esc(j.message || '')}${lib || daily ? '' : ' ' + resets}</p>
    ${next ? `<p class="note">${lib ? `${esc(next.name)} keeps every pack you save, for $${next.price.month} a month.` : `${esc(next.name)} includes ${esc(next.limits[j.meter] ?? '')} ${esc(what)} ${per} for $${next.price.month} a month.`}</p>
    <div class="row"><button class="btn pri" data-act="checkout" data-plan="${next.id}" data-iv="month">Upgrade to ${esc(next.name)}</button><a class="btn" href="#plans" data-act="sheet-close">Compare plans</a></div>` : `<p class="note">You're on the largest plan. ${resets}</p>`}`);
}
const perLabel = k => HLP.periodOf(k) === 'day' ? 'today' : 'this month';

/* ---------- usage chip and sidebar meters ---------- */
function meterHTML(k, compact) {
  const lim = limit(k), u = used(k), pctv = lim ? Math.min(100, u / lim * 100) : 0;
  return `<div class="meter${lim && u >= lim * 0.9 ? ' full' : ''}"><div class="mh"><span>${compact && HLP.periodOf(k) === 'day' ? 'Scans today' : esc(HLP.METERS[k].label)}${compact ? '' : ` <small>${perLabel(k)}</small>`}</span><b>${lim == null ? esc(num(u)) + ' used' : esc(u) + ' / ' + esc(lim)}</b></div>${lim == null ? '' : `<div class="track"><i style="width:${pctv.toFixed(1)}%"></i></div>`}</div>`;
}
function renderUsage() {
  const chip = $('#usageChip'), side = $('#sideUsage');
  if (!chip) return;
  const up = $('#userPlan'); if (up) up.textContent = S.mode === 'direct' ? 'Owner, direct mode' : S.me ? (S.me.unlimited ? 'Admin' : planInfo().name + ' plan') : '';
  if (S.mode === 'direct') {
    const u = quotaLocal().u;
    chip.innerHTML = `<span class="num">${esc(num(u))}</span><span>of 10k YouTube units today</span>`;
    side.innerHTML = `<div class="plan-line"><span>Direct mode</span></div><p class="note">The owner's keys, no plan limits. Today: ${esc(num(u))} of 10,000 YouTube units.</p>`;
    return;
  }
  if (!S.me) { chip.innerHTML = ''; side.innerHTML = ''; return; }
  const p = planInfo(), lim = limit('scans'), u = used('scans');
  chip.innerHTML = S.me.unlimited ? `<span>Admin</span><span class="num">no limits</span>`
    : `<span>${esc(p.name)}</span><span class="mini"><i style="width:${lim ? Math.min(100, u / lim * 100) : 0}%"></i></span><span class="num">${esc(u)}/${esc(lim)}</span><span class="sr">scans today</span>`;
  chip.setAttribute('aria-label', `${p.name} plan: ${u} of ${lim == null ? 'unlimited' : lim} new niche scans used today`);
  side.innerHTML = S.me.unlimited ? `<div class="plan-line"><span>Admin access</span></div><p class="note" style="margin:0">No limits. Today: ${used('scans')} scans. This month: ${used('packs')} packs.</p>` : `<div class="plan-line"><span>${esc(p.name)} plan</span>${p.id !== 'studio' && !S.me.unlimited ? '<a href="#plans">Upgrade</a>' : ''}</div><div class="meters">${['scans', 'packs'].map(k => meterHTML(k, true)).join('')}</div>`;
}

/* ---------- niche ---------- */
let SCAN = null;
const AN = new WeakMap();
const analyze = scan => { if (!AN.has(scan)) AN.set(scan, HLE.analyze(scan)); return AN.get(scan); };
const NS = Object.assign({ sub: 'trend', f: 'all' }, LS.get('ns', {}));
const PF0 = { when: 'any', from: '', to: '', day: 'any', time: 'any', sort: 'rank' };
NS.pf = Object.assign({}, PF0, NS.pf || {});
const PF_WHEN = [['any', 'Any time'], ['24', 'Last 24 hours'], ['72', 'Last 3 days'], ['168', 'Last 7 days'], ['336', 'Last 14 days'], ['720', 'Last 30 days'], ['custom', 'Custom range']];
const PF_PARTS = [['p0', 'Late night, 12–6 AM', 0, 6, 'late at night (12–6 AM)'], ['p1', 'Morning, 6 AM–12 PM', 6, 12, 'in the morning (6 AM–12 PM)'],
  ['p2', 'Afternoon, 12–6 PM', 12, 18, 'in the afternoon (12–6 PM)'], ['p3', 'Evening, 6 PM–12 AM', 18, 24, 'in the evening (6 PM–12 AM)']];
const PF_SORT = [['rank', 'Ranked'], ['new', 'Newest first'], ['old', 'Oldest first']];
const pfDated = pf => pf.when !== 'any' && (pf.when !== 'custom' || !!(pf.from || pf.to));
const pfTimed = pf => pf.day !== 'any' || pf.time !== 'any';
const pfActive = pf => pfDated(pf) || pfTimed(pf);
const pfCount = pf => [pf.when !== 'any', pf.day !== 'any', pf.time !== 'any', pf.sort !== 'rank'].filter(Boolean).length;
function pfMatch(v, pf, dateOnly) {
  const t = new Date(v.pub), ms = +t;
  if (pf.when === 'custom') {
    if (pf.from && ms < +new Date(pf.from)) return false;
    if (pf.to && ms >= +new Date(pf.to) + 6e4) return false;
  } else if (pf.when !== 'any' && Date.now() - ms > +pf.when * 36e5) return false;
  if (dateOnly) return true;
  const wd = (t.getDay() + 6) % 7, h = t.getHours();
  if (pf.day === 'wk' && wd > 4) return false;
  if (pf.day === 'we' && wd < 5) return false;
  if (/^\d$/.test(pf.day) && wd !== +pf.day) return false;
  if (pf.time[0] === 'b' && Math.floor(h / 3) !== +pf.time.slice(1)) return false;
  const part = PF_PARTS.find(x => x[0] === pf.time);
  if (part && (h < part[2] || h >= part[3])) return false;
  return true;
}
let PFS = null; const PFC = new Map();
function viewScan(scan, dateOnly) {
  const pf = NS.pf;
  if (!(dateOnly ? pfDated(pf) : pfActive(pf))) return scan;
  if (PFS !== scan) { PFC.clear(); PFS = scan; }
  const k = JSON.stringify([pf.when, pf.from, pf.to, dateOnly ? '' : pf.day, dateOnly ? '' : pf.time, Math.floor(Date.now() / 6e4)]);
  if (!PFC.has(k)) PFC.set(k, { ...scan, videos: scan.videos.filter(v => pfMatch(v, pf, dateOnly)), filtered: true, dated: pfDated(pf) });
  return PFC.get(k);
}
const sortV = list => NS.pf.sort === 'rank' ? list : [...list].sort((a, b) => (NS.pf.sort === 'new' ? 1 : -1) * (new Date(b.pub) - new Date(a.pub)));
function pfDesc(pf, dateOnly) {
  const out = [];
  if (pf.when === 'custom') {
    if (pf.from && pf.to) out.push('between ' + posted(pf.from) + ' and ' + posted(pf.to));
    else if (pf.from) out.push('after ' + posted(pf.from)); else if (pf.to) out.push('before ' + posted(pf.to));
  } else if (pf.when !== 'any') out.push('in the ' + PF_WHEN.find(x => x[0] === pf.when)[1].toLowerCase());
  if (!dateOnly) {
    if (pf.day === 'wk') out.push('on weekdays'); else if (pf.day === 'we') out.push('on weekends');
    else if (pf.day !== 'any') out.push('on ' + DAYS_LONG[+pf.day] + 's');
    if (pf.time[0] === 'b') out.push('between ' + hr(+pf.time.slice(1) * 3, true) + ' and ' + hr(+pf.time.slice(1) * 3 + 3, true));
    else if (pf.time !== 'any') out.push(PF_PARTS.find(x => x[0] === pf.time)[4]);
  }
  return out.join(', ');
}
function pfHTML(scan, shown, timesTab) {
  const pf = NS.pf, opt = (v, l, cur) => `<option value="${v}"${cur === v ? ' selected' : ''}>${esc(l)}</option>`;
  const maxH = scan.days * 24;
  const whenO = PF_WHEN.filter(([v]) => v === 'any' || v === 'custom' || v === pf.when || +v < maxH).map(([v, l]) => opt(v, l, pf.when)).join('');
  const dayO = [['any', 'Any day'], ['wk', 'Weekdays'], ['we', 'Weekends'], ...DAYS_LONG.map((d, i) => [String(i), d])].map(([v, l]) => opt(v, l, pf.day)).join('');
  const timeO = opt('any', 'Any time of day', pf.time) + `<optgroup label="Part of day">${PF_PARTS.map(p => opt(p[0], p[1], pf.time)).join('')}</optgroup>`
    + `<optgroup label="3-hour block">${[...Array(8)].map((_, b) => opt('b' + b, blk(b, true), pf.time)).join('')}</optgroup>`;
  const lo = toLocalInput(scan.at - scan.days * 864e5), hi = toLocalInput(Date.now()), n = pfCount(pf);
  const lab = (on, txt, sel) => `<label class="${on ? 'on' : ''}">${txt}${sel}</label>`;
  let h = `<details class="pf"${NS.pfOpen ? ' open' : ''} id="pfBox"><summary>${ic('filter')}Filter and sort${n ? ` <span class="n">${n}</span>` : ''}</summary><div class="pfilter">
    ${lab(pf.when !== 'any', 'Posted', `<select data-pf="when">${whenO}</select>`)}
    ${lab(pf.day !== 'any', 'Day', `<select data-pf="day">${dayO}</select>`)}
    ${lab(pf.time !== 'any', 'Time', `<select data-pf="time">${timeO}</select>`)}
    ${lab(pf.sort !== 'rank', 'Sort', `<select data-pf="sort">${PF_SORT.map(([v, l]) => opt(v, l, pf.sort)).join('')}</select>`)}
    ${pf.when === 'custom' ? `<div class="pf-range"><label>From<input type="datetime-local" data-pf="from" value="${esc(pf.from)}" min="${lo}" max="${hi}"></label><label>To<input type="datetime-local" data-pf="to" value="${esc(pf.to)}" min="${lo}" max="${hi}"></label></div>` : ''}
  </div></details>`;
  if (pfActive(pf)) {
    const d = pfDesc(pf, timesTab);
    h += `<div class="pfstat"><span>Showing <b class="num">${shown}</b> of ${scan.videos.length} videos${d ? ' posted ' + esc(d) : ''}${timesTab && pfTimed(pf) ? '. The heat map always shows every day and time, so only the Posted filter applies here' : ''}. Times are in ${esc(TZ)}.</span><button class="btn sm" data-act="pf-clear">Clear filters</button></div>`;
  }
  return h;
}
const recentQ = () => LS.get('recentQ', []);
function addRecent(q) { LS.set('recentQ', [q, ...recentQ().filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 8)); renderRecent(); }
function renderRecent() { $('#recent').innerHTML = recentQ().map(q => `<button class="chip" data-act="q" data-q="${esc(q)}">${esc(q)}</button>`).join(''); }
function putCached(k, scan) {
  const idx = LS.get('scanidx', []).filter(x => x !== k); idx.unshift(k);
  while (idx.length > 6) LS.del('scan:' + idx.pop());
  LS.set('scanidx', idx);
  if (!LS.set('scan:' + k, scan)) { while (idx.length > 1) LS.del('scan:' + idx.pop()); LS.set('scanidx', idx); LS.set('scan:' + k, scan); }
}
async function runScan(q, { force = false } = {}) {
  q = (q || '').trim(); if (!q) return null;
  $('#nicheQ').value = q;
  const days = +$('#days').value || 30, k = HLE.scanKey(q, days, cfg.region, cfg.lang);
  const c = !force && LS.get('scan:' + k, null);
  if (c && Date.now() - c.at < 6 * 36e5) { SCAN = c; addRecent(q); renderNiche(); return SCAN; }
  $('#nicheOut').innerHTML = `<p class="status"><span class="spin"></span>Scanning “${esc(q)}”: reading up to 150 recent videos…</p>`;
  try { SCAN = await getScan(q, days, force); putCached(k, SCAN); addRecent(q); renderNiche(); ping(); return SCAN; }
  catch (e) { $('#nicheOut').innerHTML = e.status === 402 ? `<div class="aihint"><span>${esc(e.message)}</span><a class="btn sm pri" href="#plans">See plans</a></div>` : `<div class="err">${esc(e.message)}</div>`; throw e; }
}
function vrow(v, i) {
  return `<article class="vrow"><span class="rk">${i != null ? i + 1 : ''}</span><div class="th"><img loading="lazy" src="${esc(v.thumb)}" alt=""><span class="fm ${v.isShort ? 's' : 'l'}">${v.isShort ? 'Short' : 'Long'}</span><span class="d">${clock(v.dur)}</span></div>
  <div class="vt"><h4>${esc(v.title)}</h4><div class="by">${esc(v.ch)}${v.subs != null ? `, ${esc(num(v.subs))} subscribers` : ''}</div>
  <div class="stats"><span><b>${esc(num(v.views))}</b>views</span><span><b>${esc(num(v.vph))}</b>per hour</span>${v.ratio != null ? `<span class="x"><b>${fx(v.ratio)}</b>subs</span>` : ''}<span title="${esc(posted(v.pub))}">${since((Date.now() - new Date(v.pub)) / 36e5)}</span></div></div>
  <div class="vacts"><button class="btn sm" data-act="analyze" data-id="${esc(v.id)}">${ic('scan')}Analyze</button><button class="btn sm" data-act="seed" data-id="${esc(v.id)}">${ic('studio')}Use in Studio</button></div></article>`;
}
const HC = [[227, 231, 247], [157, 177, 244], [61, 99, 236], [26, 42, 138]];
function heatColor(t) {
  t = Math.max(0, Math.min(1, t)) * (HC.length - 1); const i = Math.min(HC.length - 2, Math.floor(t)), f = t - i;
  return `rgb(${HC[i].map((x, k) => Math.round(x + (HC[i + 1][k] - x) * f))})`;
}
function slotsHTML(best) {
  if (!best.length) return '<p class="note">Not enough videos to rank posting times.</p>';
  return '<div class="slots">' + best.map((c, i) => `<div class="slot"><span class="n">${i + 1}</span><div><b>${DAYS_LONG[c.d]}, ${blk(c.b, true)}</b><span>${c.n} video${c.n > 1 ? 's' : ''} grew ${c.avg.toFixed(1)}× the median speed. Next: ${esc(fmtWhen(nextSlot(c.d, c.b)))}</span></div></div>`).join('') + '</div>';
}
function heatHTML(H) {
  const bestSet = new Set(H.best.map(c => c.d + '-' + c.b));
  let h = '<div class="heat"><span></span>' + [...Array(8)].map((_, b) => `<span class="h">${hr(b * 3)}</span>`).join('');
  H.g.forEach((row, d) => {
    h += `<span class="dl">${DAYS[d]}</span>`;
    row.forEach((c, b) => {
      h += c.n ? `<button class="cell${bestSet.has(d + '-' + b) ? ' best' : ''}" data-act="cell" data-d="${d}" data-b="${b}" data-n="${c.n}" data-a="${c.avg.toFixed(1)}" style="background:${heatColor(c.conf / H.max)}" aria-label="${DAYS_LONG[d]} ${blk(b, true)}: ${c.n} videos, ${c.avg.toFixed(1)} times median speed"></button>` : '<span class="cell"></span>';
    });
  });
  return h + '</div>';
}
function barsHTML(arr, labels) {
  const rows = labels.map((l, i) => { const a = arr[i]; return a ? { l, avg: a.s / a.n, conf: (a.s / a.n) * a.n / (a.n + 1), n: a.n } : { l, avg: 0, conf: 0, n: 0 }; });
  const m = Math.max(0.01, ...rows.map(r => r.conf));
  return '<div class="bars">' + rows.map(r => `<div class="br"><span>${r.l}</span><i style="width:${Math.max(2, r.conf / m * 100).toFixed(0)}%;opacity:${r.n ? 1 : .25}"></i><span>${r.n ? r.avg.toFixed(1) + '×' : '–'}</span></div>`).join('') + '</div>';
}
function emptyNiche() {
  const ex = ['stickman animation', 'minecraft animation', 'satisfying asmr', 'roblox funny moments', 'ai short film'];
  return `<div class="empty"><h3>Scan a niche to see what's working</h3><p>You'll get the fastest-growing videos, the breakouts that beat their channel's size, the hours they were posted and the keywords that win.</p>
  <div class="chips">${ex.map(q => `<button class="chip" data-act="q" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div></div>`;
}
function renderNiche() {
  const o = $('#nicheOut');
  if (!SCAN) { o.innerHTML = emptyNiche(); return; }
  LS.set('ns', NS);
  const S2 = NS.sub === 'ai' ? SCAN : viewScan(SCAN, NS.sub === 'times');
  const A = analyze(S2), F = A.F[NS.f], all = A.F.all;
  const ns = A.F.short.list.length;
  const fast = F.list.reduce((m, v) => v.vph > (m?.vph || 0) ? v : m, null);
  const b0 = F.heat.best[0], age = (Date.now() - SCAN.at) / 36e5;
  let h = `<div class="scanline"><span class="what"><span class="tally"></span><b>${esc(SCAN.q)}</b></span><span class="meta">Last ${SCAN.days} days in ${esc(SCAN.region || cfg.region)}, scanned ${since(age)}</span>
    <span class="btns"><button class="btn sm" data-act="refresh">${ic('refresh')}Refresh</button><button class="btn sm" data-act="to-studio">Open in Studio</button><button class="btn sm" data-act="cal-plan-niche">${ic('cal')}Plan a calendar</button></span></div>
  ${S.mode === 'server' ? '<p class="note scan-free">Switching the time range or refreshing this niche today doesn\'t use another scan.</p>' : ''}
  <div class="kpis">
    <div class="kpi"><b>${all.list.length}</b><span>${S2 !== SCAN ? 'of ' + SCAN.videos.length + ' videos' : 'videos'}, ${ns} Shorts</span></div>
    <div class="kpi"><b>${esc(num(F.mv))}</b><span>median views${NS.f === 'all' ? '' : NS.f === 'short' ? ' for Shorts' : ' for longform'}</span></div>
    <div class="kpi"><b>${fast ? esc(num(fast.vph)) : '–'}</b><span>views/hour, top video</span></div>
    <div class="kpi"><b>${b0 ? DAYS[b0.d] + ' ' + hr(b0.b * 3, true) : '–'}</b><span>best time to post</span></div>
  </div>
  <div class="subnav"><div class="seg views" role="tablist" aria-label="View">${[['ai', 'Brief'], ['trend', 'Trending'], ['bo', 'Breakouts'], ['times', 'Times'], ['kw', 'Keywords']].map(([k, l]) => `<button role="tab" aria-selected="${NS.sub === k}" data-act="sub" data-k="${k}" class="${NS.sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="seg" role="radiogroup" aria-label="Format">${[['all', 'All'], ['short', 'Shorts'], ['long', 'Longform']].map(([k, l]) => `<button role="radio" aria-checked="${NS.f === k}" data-act="fmt" data-f="${k}">${l}</button>`).join('')}</div></div>`;
  if (NS.sub !== 'ai' && NS.sub !== 'kw') h += pfHTML(SCAN, all.list.length, NS.sub === 'times');
  const none = S2 !== SCAN && !all.list.length ? `<p class="lead">No videos in this scan were posted ${esc(pfDesc(NS.pf, NS.sub === 'times'))}. <button class="btn sm" data-act="pf-clear">Clear filters</button></p>` : '';
  const ranked = NS.pf.sort === 'rank';
  if (NS.sub === 'ai') h += '<div id="briefOut" style="margin-top:16px"></div>';
  else if (none) h += none;
  else if (NS.sub === 'trend') {
    h += `<p class="lead">${S2.dated ? 'Fastest-growing videos (views per hour) posted in your date range' : S2.filtered ? 'Fastest-growing videos that match your filters' : 'Fastest-growing videos (views per hour) from the last 7 days'}${ranked ? '' : ', ' + (NS.pf.sort === 'new' ? 'newest' : 'oldest') + ' first'}.</p><div class="vlist">${sortV(F.trend).map((v, i) => vrow(v, ranked ? i : null)).join('') || '<p class="note">No videos in this format.</p>'}</div>`;
  } else if (NS.sub === 'bo') {
    const sec = (f, label) => `<h3 class="sub" style="font-size:15px;color:var(--ink);margin-top:20px">${label}</h3><div class="vlist">${sortV(A.F[f].bo.slice(0, NS.f === 'all' ? 8 : 15)).map((v, i) => vrow(v, ranked ? i : null)).join('') || '<p class="note">None found in this scan.</p>'}</div>`;
    h += `<p class="lead">Videos that beat their channel's size. “× subs” is views divided by the channel's subscribers.</p>`;
    h += NS.f === 'all' ? sec('short', 'Breakout Shorts') + sec('long', 'Breakout longform') : sec(NS.f, NS.f === 'short' ? 'Breakout Shorts' : 'Breakout longform');
  } else if (NS.sub === 'times') {
    h += `<div class="heatwrap"><div class="panel"><div class="panel-h"><span>When the best ${NS.f === 'short' ? 'Shorts' : NS.f === 'long' ? 'longform videos' : 'videos'} were posted</span><span class="num dim">${F.heat.n} videos</span></div>
      ${heatHTML(F.heat)}<div class="legend"><span>slower</span><span class="bar"></span><span>faster than the niche median</span></div><div class="cellinfo" id="cellinfo">Tap a square for details. Dots mark the top 3. Times are in ${esc(TZ)}.</div></div>
      <div class="stack"><div class="panel"><div class="panel-h"><span>Best slots to post</span></div>${slotsHTML(F.heat.best)}</div>
      <div class="panel"><div class="panel-h"><span>By day</span></div>${barsHTML(F.heat.days, DAYS)}</div>
      <div class="panel"><div class="panel-h"><span>By time of day</span></div>${barsHTML(F.heat.blocks, [...Array(8)].map((_, b) => hr(b * 3)))}</div></div></div>`;
  } else {
    h += `<div class="two" style="margin-top:16px"><div class="panel"><div class="panel-h"><span>Hot topics in this niche</span></div><p class="note" style="margin-top:-6px">Words and tags that show up in fast-growing videos. Tap one to narrow your search.</p>
      <div class="kw">${A.kw.map((k, i) => `<button class="chip${i < 5 ? ' hot' : ''}" data-act="kw" data-k="${esc(k.t)}">${esc(k.t)}<small>${k.n}</small></button>`).join('') || '<p class="note">Not enough repeat keywords.</p>'}</div></div>
      <div class="panel"><div class="panel-h"><span>Title patterns that win${NS.f === 'all' ? '' : NS.f === 'short' ? ' in Shorts' : ' in longform'}</span></div><p class="note" style="margin-top:-6px">Share of the top quarter of videos using each pattern.</p>
      ${F.pats.map(p => `<div class="pat"><div>${esc(p.label)}<small>${p.lift >= 1.15 ? fx(p.lift) + ' more common than average' : 'Common across the niche'}</small></div><span>${Math.round(p.top * 100)}%</span></div>`).join('') || '<p class="note">No clear pattern.</p>'}</div></div>`;
  }
  o.innerHTML = h;
  if (NS.sub === 'ai') fillBrief();
}

/* AI brief */
const IDEAS = new Map();
const ideaRef = o => { const k = 'i' + IDEAS.size; IDEAS.set(k, o); return k; };
const aS = x => typeof x === 'string' ? x : '', aA = x => Array.isArray(x) ? x : [];
function lsKeep(group, k, v, max = 20) {
  const idx = LS.get('idx:' + group, []).filter(x => x !== k); idx.unshift(k);
  while (idx.length > max) LS.del(idx.pop());
  LS.set('idx:' + group, idx); LS.set(k, v);
}
const noAiHint = what => `<div class="aihint"><span>${S.mode === 'direct' ? `Add the Gemini key under Account to get ${what}.` : `AI isn't available right now.`}</span>${S.mode === 'direct' && isAdmin() ? '<a class="btn sm pri" href="#account">Open Account</a>' : ''}</div>`;
function briefHTML(b, scan) {
  return `<div class="pack">
  <section class="blk idea"><header><h3>AI brief by ${esc(aiName())}</h3><button class="btn sm" data-act="brief-retry">${ic('refresh')}Refresh</button></header><h2>${esc(aS(b.headline))}</h2><p class="log">${esc(aS(b.summary))}</p></section>
  ${aA(b.trendsNow).length ? `<section class="blk"><header><h3>Trending right now</h3></header>${aA(b.trendsNow).map(t => `<div class="theme"><b><span class="badge trend">Trend</span>${esc(aS(t.trend))}</b><small>${esc(aS(t.evidence))}</small></div>`).join('')}</section>` : ''}
  <section class="blk"><header><h3>What's driving views</h3></header>${aA(b.themes).map(t => `<div class="theme"><b>${esc(aS(t.name))}</b><p>${esc(aS(t.why))}</p>${aA(t.examples).length ? `<small>${aA(t.examples).map(x => '“' + esc(aS(x)) + '”').join(', ')}</small>` : ''}</div>`).join('')}</section>
  <div class="two"><section class="blk"><header><h3>What wins in Shorts</h3></header><p style="margin:0">${esc(aS(b.shorts))}</p></section><section class="blk"><header><h3>What wins in longform</h3></header><p style="margin:0">${esc(aS(b.longform))}</p></section></div>
  <section class="blk"><header><h3>Title formulas that win here</h3></header><div class="titles">${aA(b.titleFormulas).map(t => `<div class="trow"><span>${esc(aS(t))}</span><button class="btn sm" data-act="copy" data-c="${clip(aS(t))}">Copy</button></div>`).join('')}</div></section>
  <section class="blk"><header><h3>Openings nobody owns yet</h3></header><ul class="beats">${aA(b.gaps).map(g => `<li>${esc(aS(g))}</li>`).join('')}</ul></section>
  <section class="blk"><header><h3>Ideas to make</h3></header><div class="titles">${aA(b.ideas).map(i => `<div class="trow"><span>${esc(aS(i.title))}<small>${/evergreen/i.test(aS(i.trendTag)) ? 'Evergreen' : 'Trend'}, ${aS(i.format) === 'long' ? 'longform' : 'Short'}. ${esc(aS(i.hook))}</small></span><button class="btn sm pri" data-act="idea-studio" data-k="${ideaRef({ niche: scan.q, fmt: aS(i.format) === 'long' ? 'long' : 'short', title: aS(i.title), hook: aS(i.hook) })}">Build</button></div>`).join('')}</div></section></div>`;
}
async function fillBrief(force) {
  const o = $('#briefOut'), scan = SCAN; if (!o || !scan) return;
  if (!aiReady()) { o.innerHTML = noAiHint('an AI brief on this niche'); return; }
  const k = 'brief:' + scan.q.toLowerCase() + '|' + scan.at, c = !force && LS.get(k, null);
  if (c) { o.innerHTML = briefHTML(c, scan); return; }
  if (!force && !unlimited()) {
    o.innerHTML = `<section class="blk"><header><h3>AI brief</h3></header><p style="margin:0 0 10px">${esc(aiName())} reads this scan and tells you the biggest finding, what's trending now, the themes driving views, title formulas, gaps nobody owns and four ideas.</p><div class="row"><button class="btn pri sm" data-act="brief-retry">Write the brief</button><span class="note">Uses 1 of your ${left('insights')} AI insights left this month.</span></div></section>`;
    return;
  }
  o.innerHTML = `<section class="blk"><p class="status" style="margin:0"><span class="spin"></span>${esc(aiName())} is reading this niche…</p></section>`;
  try { const b = await aiBrief(scan); lsKeep('brief', k, b, 10); if (SCAN === scan && $('#briefOut')) $('#briefOut').innerHTML = briefHTML(b, scan); }
  catch (e) { if ($('#briefOut')) $('#briefOut').innerHTML = `<div class="err">${esc(e.message)}</div><button class="btn sm" data-act="brief-retry">Try again</button>`; }
}

/* ---------- studio ---------- */
const ST = Object.assign({ fmt: 'short', style: 'stickman', tool: 'claude', make: 'ai', niche: '', custom: '', profiles: [], prof: '', hour: 18 }, LS.get('st', {}));
if (!ST.profiles.length) ST.profiles = [{ id: 'p1', chan: ST.chan || '', days: ST.days || [], hour: ST.hour ?? 18 }];
if (!ST.profiles.some(p => p.id === ST.prof)) ST.prof = ST.profiles[0].id;
ST.seed = LS.get('seed', null); ST.packs = LS.get('packs', []); ST.view = 0; ST.savedView = false;
const prof = () => ST.profiles.find(p => p.id === ST.prof) || ST.profiles[0];
const maxProfiles = () => unlimited() ? 5 : planInfo().profiles;
function saveST(sync = true) {
  const p = prof(); p.chan = $('#stChan').value.trim(); p.hour = +$('#stHour').value;
  ST.niche = $('#stNiche').value; ST.custom = $('#stCustom').value;
  LS.set('st', { fmt: ST.fmt, style: ST.style, tool: ST.tool, make: ST.make, niche: ST.niche, custom: ST.custom, profiles: ST.profiles, prof: ST.prof });
  renderChanSum();
  if (sync && FB.api && FB.api.saveMeta && S.user) { clearTimeout(saveST.t); saveST.t = setTimeout(() => FB.api.saveMeta({ profiles: ST.profiles, prof: ST.prof }).catch(() => {}), 800); }
}
function renderChanSum() {
  const p = prof(), d = p.days.length ? [...p.days].sort().map(i => DAYS[i]).join(', ') + ' at ' + hr(p.hour, true) : 'No schedule yet';
  $('#stChanSum').textContent = (p.chan ? p.chan + '. ' : '') + d;
  $$('#stDays button').forEach(b => b.classList.toggle('on', p.days.includes(+b.dataset.d)));
  const wrap = $('#stProfWrap'), max = maxProfiles();
  wrap.hidden = max < 2;
  if (max >= 2) $('#stProfile').innerHTML = ST.profiles.map((x, i) => `<option value="${x.id}"${x.id === ST.prof ? ' selected' : ''}>${esc(x.chan || 'Profile ' + (i + 1))}</option>`).join('') + (ST.profiles.length < max ? '<option value="new">Add a channel profile</option>' : '');
}
const hashesOf = v => [...new Set(((v.title || '') + ' ' + (v.desc || '')).match(/#[\p{L}\p{N}_]+/gu) || [])];
function setSeed(v) {
  ST.seed = v ? { id: v.id, title: v.title, ch: v.ch, thumb: v.thumb, tags: (v.tags || []).slice(0, 80), hashtags: hashesOf(v).slice(0, 15), views: v.views, ratio: v.ratio, isShort: v.isShort, desc: (v.desc || '').slice(0, 1500) } : null;
  LS.set('seed', ST.seed); renderSeed();
}
function renderSeed() {
  const s = ST.seed, n = ($('#stNiche') || {}).value || '';
  if (s && n.trim() && !seedFits(s, n)) { $('#stSeed').innerHTML = `<div class="seed off"><img src="${esc(s.thumb)}" alt=""><div><span>Not used for “${esc(n.trim())}”: this video is from a different niche</span><b>${esc(s.title)}</b></div><button type="button" class="btn sm ghost" data-act="clear-seed">Remove</button></div>`; return; }
  $('#stSeed').innerHTML = s ? `<div class="seed"><img src="${esc(s.thumb)}" alt=""><div><span>Building on this video: same theme, tags and hashtags</span><b>${esc(s.title)}</b><span>${esc(s.ch)}, ${esc(num(s.views))} views</span></div><button type="button" class="ib" data-act="clear-seed" aria-label="Remove the inspiration video">${ic('x')}</button></div>`
    : '<p class="note">Tip: tap “Use in Studio” on any breakout video to build on it.</p>';
}
function deriveNiche(v) {
  const chName = (v.ch || '').toLowerCase(), tt = new Set(tok(v.title));
  const hashes = ((v.title + ' ' + (v.desc || '')).match(/#[\p{L}\p{N}_]+/gu) || []).map(h => h.slice(1).toLowerCase());
  const cands = [...(v.tags || []).map(t => t.toLowerCase().trim()), ...hashes]
    .filter(t => t && t.length <= 30 && t.split(' ').length <= 3 && !/^shorts?$|^viral$|^fyp$|^trending$/.test(t) && !(chName && (chName.includes(t) || t.includes(chName))));
  let best = null, bs = -1;
  cands.forEach((t, i) => { const w = t.split(' '); const s = w.filter(x => tt.has(x)).length * 2 + (w.length === 2 ? 1 : 0) + Math.max(0, (10 - i) / 10); if (s > bs) { bs = s; best = t; } });
  if (best) return best;
  return tok(v.title).filter(w => !STOP.has(w) && !/^\d+$/.test(w)).slice(0, 2).join(' ') || 'animation';
}
async function nicheFor(v) {
  const k = 'niche:' + v.id, c = LS.get(k, null); if (c) return c;
  let n = deriveNiche(v);
  if (aiReady()) { try { const x = await aiNiche(v); if (x) n = x; } catch {} }
  lsKeep('niche', k, n, 40); return n;
}
const subjectOf = HLE.subjectOf;
function seedTerms(seed, niche) {
  const nw = new Set(tok(niche)), t = tok(seed.title.replace(/#[\p{L}\p{N}_]+/gu, ' ')).filter(w => !STOP.has(w)), out = [];
  t.forEach((x, i) => { const y = t[i + 1]; if (y && !nw.has(x) && !nw.has(y)) out.push(x + ' ' + y); });
  t.forEach(x => { if (!nw.has(x) && x.length > 3 && !/^\d+$/.test(x)) out.push(x); });
  return out;
}
// A "Use in Studio" video only shapes packs for its own niche. Without this its tags and hashtags leaked into
// every later pack (a Murder Drones video's hashtags showing up on stickman packs).
function seedFits(seed, niche) {
  if (!seed || !niche) return false;
  const words = tok(niche).filter(w => !STOP.has(w) && !GENERIC.has(w) && w.length > 2);
  if (!words.length) return false;
  const hay = new Set(tok([seed.title, (seed.desc || '').slice(0, 400), (seed.tags || []).join(' '), (seed.hashtags || []).map(h => h.slice(1)).join(' ')].join(' ')));
  return words.some(w => hay.has(w));
}
function context(scan, fmt, niche) {
  const A = scan ? analyze(scan) : null, FA = A ? A.F[fmt] : null, p = prof();
  const seed = seedFits(ST.seed, niche) ? ST.seed : null, subject = subjectOf(niche), sw = new Set(tok(subject));
  const kws = A ? A.kw.map(k => k.t) : [];
  const nw = new Set(tok(niche)), chw = new Set(seed ? tok(seed.ch) : []);
  const cands = [...(seed ? seedTerms(seed, niche) : []), ...kws, ...(seed ? (seed.tags || []).map(g => g.toLowerCase()) : [])];
  const hot = [], squash = x => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const chans = new Set(scan ? scan.videos.map(v => squash(v.ch)) : []); if (seed) chans.add(squash(seed.ch));
  for (const c of cands) {
    const w = tok(c);
    if (!w.length || w.length > 3 || w.some(x => sw.has(x) || nw.has(x) || chw.has(x) || GENERIC.has(x)) || w.every(x => STOP.has(x)) || w.some(x => /^\d+$/.test(x))) continue;
    if (chans.has(squash(c))) continue;
    if (!hot.some(h => squash(h) === squash(c) || squash(h).includes(squash(c)) || squash(c).includes(squash(h)))) hot.push(tcase(w.join(' ')));
    if (hot.length >= 8) break;
  }
  return {
    niche, fmt, seed, subject, hot, kws, pats: FA ? FA.pats : (seed ? patterns([{ ...seed, vph: 1 }]) : []),
    bo: FA ? FA.bo.slice(0, 5) : [], mv: FA ? FA.mv : 0, slots: FA && FA.heat.best.length ? FA.heat.best : A ? A.F.all.heat.best : [], n: FA ? FA.list.length : 0, scanAt: scan ? scan.at : null,
    style: ST.style, custom: $('#stCustom').value.trim(), tool: ST.tool, make: ST.make, notes: $('#stNotes').value.trim(),
    trend: FA ? FA.trend.filter(v => v.ageH <= 24 * 28).slice(0, 8) : [], chan: (p.chan || niche).trim(), days: [...p.days], hour: p.hour
  };
}
function themeToSeed(base, c) {
  const sd = c.seed, seen = new Set(), tags = [];
  const sq = x => String(x).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), chq = sq(sd.ch || '').replace(/minecraftanimations?|animations?|official|tv|channel$/g, '');
  const theirs = t => chq.length > 2 && sq(t).includes(chq);
  const add = t => { t = String(t || '').trim(); const k = t.toLowerCase(); if (t && !theirs(t) && !seen.has(k) && [...tags, t].join(', ').length <= 500) { seen.add(k); tags.push(t); } };
  (sd.tags || []).forEach(add);
  if (tags.length < 8) (sd.hashtags || []).map(h => h.slice(1)).filter(h => !/^shorts?$/i.test(h)).forEach(add);
  if (tags.length < 15) base.tags.forEach(add);
  base.tags = tags.length ? tags : base.tags;
  const hs = (sd.hashtags || []).filter(h => h.length > 1 && !theirs(h));
  if (hs.length) { base.hashtags = hs.slice(0, 5); base.description = base.description.replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '').trimEnd() + '\n\n' + base.hashtags.join(' '); }
}
// Rewrites a pack's tags and hashtags from its own niche (the fix for packs that picked up another video's).
async function redoTags(p, quiet) {
  const scan = SCAN && SCAN.q.toLowerCase() === p.niche.toLowerCase() && Date.now() - SCAN.at < 6 * 36e5 ? SCAN : await getScan(p.niche, 30, false);
  const f = formula(context(scan, p.fmt, p.niche));
  const description = (p.description || '').replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '').trimEnd() + '\n\n' + f.hashtags.join(' ');
  const patch = { tags: f.tags, hashtags: f.hashtags, description, seedId: null };
  const live = ST.packs.find(x => x.id === p.id); if (live) { Object.assign(live, patch); LS.set('packs', ST.packs); }
  if (SAVED.some(x => x.id === p.id)) await updatePack(p.id, patch); else Object.assign(p, patch);
  if (!quiet) { renderPacks(); toast('Tags and hashtags redone for ' + p.niche); }
}
// Turns a research context and a written idea (Gemini or the template engine) into a pack.
function buildPack(c, base, { mode, at = Date.now(), slot = null, warn = '', id }) {
  if (c.seed) themeToSeed(base, c);
  const p = {
    id: id || at + '-' + c.fmt, at, niche: c.niche, fmt: c.fmt, style: c.style, tool: c.tool, make: c.make || 'ai', mode, seedId: c.seed ? c.seed.id : null, engine: mode === 'ai' ? aiName() : '',
    seed: c.seed ? { id: c.seed.id, title: c.seed.title, ch: c.seed.ch, thumb: c.seed.thumb } : null,
    idea: base.idea, titles: base.titles, description: base.description, tags: base.tags, hashtags: base.hashtags, thumbText: base.thumbText,
    trendTag: base.trendTag, trend: base.trend, onNiche: base.onNiche, nicheNote: base.nicheNote, hookPlan: base.hookPlan || [], thumbs: base.thumbs || [],
    endScreen: base.endScreen || '', shortsCuts: c.fmt === 'long' ? (base.shortsCuts || []) : [], chan: c.chan,
    times: c.slots.map(s => ({ label: `${DAYS[s.d]} ${blk(s.b, true)}`, next: fmtWhen(nextSlot(s.d, s.b)), avg: s.avg, n: s.n })),
    slot, postAt: slot ? slot.at : null, status: 'idea', n: c.n, warn, tz: TZ,
    learned: base.learned || null, forecast: base.forecast || null, nicheLearning: base.nicheLearning || null, ch: (base.learned && base.learned.channelId) || null
  };
  p.prompt = HLE.buildPrompt(p, c);
  const nk = 'names:' + c.niche.toLowerCase() + '|' + c.fmt, names = LS.get(nk, []);
  p.num = LS.get('count:' + nk, 0) + 1; LS.set('count:' + nk, p.num);
  LS.set(nk, [p.idea.name, ...names.filter(x => x !== p.idea.name)].slice(0, 20));
  return p;
}
function packCost() {
  const n = ST.fmt === 'both' ? 2 : 1;
  if (!aiReady() || !$('#stAi').checked) return 'Built from templates, no AI.';
  if (unlimited()) return '';
  const l = left('packs');
  return l < n ? 'No AI packs left this month.' : `Uses ${n} of your ${l} AI pack${l === 1 ? '' : 's'} left.`;
}
function syncCost() { $('#stCost').textContent = packCost(); }

async function generate() {
  saveST();
  const out = $('#studioOut');
  let niche = $('#stNiche').value.trim();
  if (!niche && ST.seed) { niche = deriveNiche(ST.seed); $('#stNiche').value = niche; }
  if (!niche) { toast('Add a niche first'); $('#stNiche').focus(); return; }
  const btn = $('#stGo'); btn.disabled = true; ST.savedView = false;
  ST.fromIdeas = !!(ST.angle && ST.fromIdeas);
  const angle = ST.angle || undefined, ideaTitle = ST.ideaTitle, forCh = ST.forCh || (homeChannels().length > 1 ? curCh().id : undefined); ST.angle = ST.ideaTitle = ST.forCh = null; // set by a Home or Studio idea
  $$('[data-act=regen]').forEach(b => b.disabled = true);
  try {
    out.innerHTML = `<p class="status"><span class="spin"></span>Reading the “${esc(niche)}” niche…</p>`;
    let scan = null, warn = '';
    try { scan = SCAN && SCAN.q.toLowerCase() === niche.toLowerCase() && Date.now() - SCAN.at < 6 * 36e5 ? SCAN : await runScan(niche); }
    catch (e) { warn = `Couldn't load niche data (${e.message}). This pack is built from the inspiration video only, with no post times.`; }
    const fmts = ST.fmt === 'both' ? ['short', 'long'] : [ST.fmt];
    const ctxs = fmts.map(f => context(scan, f, niche));
    let ai = null, mode = 'formula';
    if (aiReady() && $('#stAi').checked) {
      out.innerHTML = `<p class="status"><span class="spin"></span>${esc(aiName())} is writing your pack…</p>`;
      const past = ctxs.flatMap(c => LS.get('names:' + c.niche.toLowerCase() + '|' + c.fmt, [])).slice(0, 15);
      try { ai = await aiPacks(ctxs, past, angle, forCh); mode = 'ai'; }
      catch (e) { if (e.status === 402) { out.innerHTML = ''; return; } warn += (warn ? ' ' : '') + `${aiName()} couldn't write this one (${e.message}), so the template engine was used.`; }
    }
    const at = Date.now(), prevView = ST.view, prevLen = ST.packs.length;
    ST.packs = ctxs.map(c => {
      const g = (ai && (ai.find(p => p.format === c.fmt) || ai[ctxs.indexOf(c)])) || null;
      let base = g && g.titles.length && g.idea.name ? g : formula(c);
      const byAi = !!g && base === g; // decided before the idea's title is pinned, which copies the object
      if (ideaTitle) base = { ...base, titles: [ideaTitle, ...base.titles.filter(t => t !== ideaTitle)].slice(0, 5) };
      return buildPack(c, base, { mode: byAi ? mode : 'formula', at, slot: bookSlot(c), warn, id: at + '-' + c.fmt });
    });
    ST.view = Math.min(prevLen === fmts.length ? prevView : 0, fmts.length - 1); LS.set('packs', ST.packs);
    renderPacks(true);
    if (innerWidth < 1100) out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast(ST.packs.length > 1 ? 'New Shorts and longform packs' : 'New pack written');
  } catch (e) {
    out.innerHTML = `<div class="err">Something went wrong: ${esc(e.message)}</div>`;
  } finally { btn.disabled = false; btn.textContent = 'Generate pack'; syncCost(); }
}

const packText = p => packText0(p) + (p.script && !p.script.outline ? '\n\nSCRIPT\n' + scriptText(p.script) : '');
const packText0 = p => `IDEA: ${p.idea.name}${p.trendTag ? ` [${p.trendTag}]` : ''}\n${p.idea.logline}${p.trend ? `\nWHY NOW: ${p.trend}` : ''}${p.nicheNote ? `\nNICHE: ${p.nicheNote}` : ''}\n\nHOOK: ${p.idea.hook}${(p.hookPlan || []).length ? `\n\nOPENING:\n${p.hookPlan.map((b, i) => `${i + 1}. ${b}`).join('\n')}` : ''}${p.endScreen ? `\n\nEND SCREEN: ${p.endScreen}` : ''}${(p.shortsCuts || []).length ? `\n\n3 SHORTS TO CUT:\n${p.shortsCuts.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : ''}\n\nBEATS:\n${p.idea.beats.map((b, i) => `${i + 1}. ${b}`).join('\n')}\n\nTITLES:\n${p.titles.map(t => '- ' + t).join('\n')}\n\nDESCRIPTION:\n${p.description}\n\nTAGS:\n${p.tags.join(', ')}\n\nHASHTAGS: ${p.hashtags.join(' ')}\n\nTHUMBNAIL TEXT: ${p.thumbText}\n\nPOST THIS IDEA: ${p.postAt ? fmtWhen(p.postAt) + ' (' + TZ + ')' : p.slot ? p.slot.when : 'not scheduled'}\n\nBEST WINDOWS:\n${(p.times || []).map(t => `- ${t.label} (next: ${t.next})`).join('\n') || '- no data'}\n\nBUILD PROMPT:\n${p.prompt}`;
const LONG_SEC = 9 * 60;
const BENCH_ROWS = [['Retention under 30%', 'Hook, pacing or structure', 'Rework the first 60 seconds, cut slow parts, add open loops'], ['Click-through under 5% at scale', 'Packaging', 'New title and thumbnail angle'], ['Good retention and click-through, few impressions', 'Topic isn\'t current', 'Tie the next video to a trend'], ['Dies right after the subscriber burst', 'Audience mismatch', 'Get back to your one topic']];
function benchHTML(p) {
  if (p.fmt === 'short') return `<p style="margin:0 0 8px">The 10-minute retention numbers don't apply to Shorts. What decides growth here: riding a current trend, staying on your one topic and posting on schedule.</p><p class="note" style="margin:0">Check it at 2 to 6 hours, 48 hours and 7 days. If it dies right after the first burst, the topic drifted from your channel. If views are flat, the next Short needs a current trend.</p>`;
  return `<div class="bench"><div><b>${clock(LONG_SEC * 0.3)}+</b><span>minimum average view duration (30%)</span></div><div><b>${clock(LONG_SEC * 0.35)}–${clock(LONG_SEC * 0.4)}</b><span>where YouTube keeps pushing it (35–40%)</span></div><div><b>5–10%</b><span>click-through to hold around 100K impressions</span></div></div>
    <p class="note" style="margin:12px 0 6px">For a video of about 9 minutes. Click-through starts high with subscribers and drops as impressions widen; that drop is normal. Check at 2 to 6 hours, 48 hours and 7 days:</p>
    <table class="mini"><thead><tr><th>If you see</th><th>Likely cause</th><th>Fix</th></tr></thead><tbody>${BENCH_ROWS.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function checklistItems(p) {
  const tw = new Set(tok((p.titles || []).join(' ')));
  const overlap = tok(p.thumbText || '').filter(w => w.length > 3 && tw.has(w));
  return [
    ['Trend', p.trendTag !== 'EVERGREEN', p.trendTag === 'EVERGREEN' ? 'Evergreen on purpose. Most uploads should ride a trend when growth is the goal.' : 'Tied to something people in this niche care about now.'],
    ['Niche', p.onNiche !== false, p.onNiche === false ? 'Drifts from your channel topic: ' + (p.nicheNote || 'rework it or post it elsewhere.') : (p.nicheNote || 'Matches your one topic in every signal.')],
    ['Cadence', !!(p.slot && p.slot.cadence), p.slot && p.slot.cadence ? `Lands on your schedule (${p.slot.label.replace('Your schedule: ', '')})${p.fmt === 'long' ? ', with 3 Shorts cut from it' : ''}.` : 'Set your upload days under “Your channel” so every idea lands on a fixed schedule.'],
    ['Benchmarks', true, p.fmt === 'long' ? `Retention ${clock(LONG_SEC * 0.3)}+ and click-through 5–10% targets set.` : 'Shorts: trend, topic and schedule decide growth.'],
    ['Packaging', !overlap.length && (p.hookPlan || []).length > 0, overlap.length ? `Cover text repeats “${overlap.join(', ')}” from the title. The thumbnail should show, the title explain.` : 'The thumbnail shows it, the title explains it, and the hook follows the template.'],
    ['Patience', true, 'Judge it on retention and click-through, not on how one upload did.']
  ];
}
const STATUS = [['idea', 'Idea'], ['scripted', 'Scripted'], ['made', 'Made'], ['scheduled', 'Scheduled'], ['posted', 'Posted']];
// What the pack was built from: this account's channel learning and the niche learning from public videos.
function learnedNote(p) {
  const l = p.learned, nl = p.nicheLearning; if (!l && !nl) return '';
  const lim = l ? [`titles under ${l.titleMax} characters`, l.tags ? `${l.tags.min} to ${l.tags.max} tags` : ''].filter(Boolean).join(', ') : '';
  return `<p class="learnline">${l ? `Built from what HookLine learned from <b>${esc(l.channel)}</b> (${esc(lim)})` : ''}${l && nl ? ' and ' : nl ? 'Built from ' : ''}${nl ? `what works across ${esc(nl.label)} (${esc(num(nl.videos))} public videos)` : ''}.${p.forecast ? ` Forecast: about <b>${esc(fx(p.forecast.mult))}</b> your typical views${(p.forecast.why || []).length ? `, mostly from ${esc(p.forecast.why.slice(0, 2).join(' and '))}` : ''}.` : ''}</p>`;
}
function packHTML(p, saved) {
  const blk2 = (title, body, copyText, extra = '') => `<section class="blk"><header><h3>${title}</h3>${extra}${copyText != null ? `<button class="btn sm" data-act="copy" data-c="${clip(copyText)}">${ic('copy')}Copy</button>` : ''}</header>${body}</section>`;
  const tagStr = p.tags.join(', '), isSaved = saved || SAVED.some(x => x.id === p.id);
  const engine = p.mode === 'gemini' || p.mode === 'ai' || p.mode === 'claude' ? `Written by <b>${esc(p.engine || (p.mode === 'claude' ? 'Claude' : 'Gemini'))}</b>${p.source === 'connector' ? ' through an AI connection' : ''}` : 'Template engine';
  return `<div class="pack">
    ${p.warn ? `<div class="err">${esc(p.warn)}</div>` : ''}
    ${saved ? `<section class="blk"><header><h3>When to post</h3><a class="btn sm ghost" href="#saved">Back to Saved</a></header><div class="planbar">
      <label>Post at (${esc(TZ)})<input type="datetime-local" data-plan-at="${esc(p.id)}" value="${p.postAt ? toLocalInput(p.postAt) : ''}"></label></div></section>` : ''}
    <section class="blk idea"><header><h3>${p.fmt === 'short' ? 'Short' : 'Longform'}${p.num ? ' idea ' + p.num : ''} for ${esc(p.niche)}</h3><span class="engine">${engine}${p.n ? `, from ${p.n} videos` : ''}</span></header>
      ${p.mode === 'formula' ? `<p class="note" style="margin:0 0 6px">Built from templates filled with the niche's hot topics, not AI.</p>` : ''}
      ${p.trendTag ? `<div class="badges"><span class="badge ${p.trendTag === 'EVERGREEN' ? '' : 'trend'}">${p.trendTag === 'EVERGREEN' ? 'Evergreen' : 'Trend'}</span><span class="badge ${p.onNiche === false ? 'off' : 'on'}">${p.onNiche === false ? 'Off topic' : 'On topic'}</span>${p.chan ? `<span class="badge">${esc(p.chan)}</span>` : ''}</div>` : ''}
      <h2>${esc(p.idea.name)}</h2><p class="log">${esc(p.idea.logline)}</p>
      ${learnedNote(p)}
      ${p.trend ? `<p class="trendline"><b>Why now:</b> ${esc(p.trend)}</p>` : ''}
      <div class="hook"><b>Hook:</b> ${esc(p.idea.hook)}</div>
      ${(p.hookPlan || []).length ? `<h3 class="sub">${p.fmt === 'short' ? 'First 3 seconds' : 'First 60 seconds'}</h3><ol class="beats">${p.hookPlan.map(b => `<li>${esc(b)}</li>`).join('')}</ol>` : ''}
      <h3 class="sub">Beats</h3><ol class="beats">${p.idea.beats.map(b => `<li>${esc(b)}</li>`).join('')}</ol>
      ${p.endScreen ? `<p class="trendline"><b>End screen:</b> ${esc(p.endScreen)}</p>` : ''}</section>
    ${p.make === 'film' ? scriptBlock(p) : ''}
    ${blk2('Titles', `<div class="titles">${p.titles.map(t => `<div class="trow"><span>${esc(t)}<small>${[...t].length} characters</small></span><button class="btn sm" data-act="copy" data-c="${clip(t)}">Copy</button></div>`).join('')}</div>`, null)}
    ${blk2('Description', `<pre class="txt">${esc(p.description)}</pre>`, p.description)}
    ${blk2(`Tags, ${tagStr.length} of 500 characters`, `<div class="tags">${p.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>`, tagStr)}
    <div class="two">${blk2('Hashtags', `<div class="tags">${p.hashtags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div><button class="btn sm ghost redo" data-act="redo-tags" data-id="${esc(p.id)}">${ic('refresh')}Redo tags and hashtags for “${esc(p.niche)}”</button>`, p.hashtags.join(' '))}
    ${blk2('Thumbnail', `<p class="thumbtext">${esc(p.thumbText)}</p>${(p.thumbs || []).map((t, i) => `<p class="note" style="margin:4px 0 0"><b>Concept ${i + 1}:</b> ${esc(t.visual)}${t.text && t.text !== p.thumbText ? `, text “${esc(t.text)}”` : ''}</p>`).join('')}`, p.thumbText)}</div>
    ${(p.shortsCuts || []).length ? blk2('3 Shorts to cut from this video', `<ol class="beats">${p.shortsCuts.map(x => `<li>${esc(x)}</li>`).join('')}</ol><p class="note" style="margin:6px 0 0">Spread them across the week to keep your cadence.</p>`, p.shortsCuts.map((x, i) => `${i + 1}. ${x}`).join('\n')) : ''}
    ${blk2(`Post time, ${esc(TZ)}`, (p.postAt || p.slot ? `<div class="postnow"><span>Post this idea</span><b>${esc(p.postAt ? fmtWhen(p.postAt) : p.slot.when)}</b>${p.slot ? `<small>${p.slot.cadence ? `The next open slot on your upload schedule.${p.slot.hit ? ` It's also one of this niche's best windows (${p.slot.avg.toFixed(1)}× median speed).` : ''}` : `${esc(p.slot.label)} is one of this niche's best windows (${p.slot.avg.toFixed(1)}× median speed). Set your upload days under “Your channel” to post on a fixed schedule.`}</small>` : ''}</div><h3 class="sub">Best windows in this niche</h3>` : '') + ((p.times || []).length ? '<div class="slots">' + p.times.map((t, i) => `<div class="slot"><span class="n">${i + 1}</span><div><b>${esc(t.label)}</b><span>Next: ${esc(t.next)}. ${t.avg.toFixed(1)}× median speed from ${t.n} video${t.n > 1 ? 's' : ''}</span></div></div>`).join('') + '</div>' : '<p class="note">No niche data, so no post times. Scan the niche and generate again.</p>'), p.postAt ? fmtWhen(p.postAt) : p.slot ? p.slot.when : null)}
    ${blk2('Benchmarks to check after upload', benchHTML(p), null)}
    ${p.make === 'film' ? '' : blk2(`Build prompt for ${esc({ claude: 'Claude', chatgpt: 'ChatGPT', video: 'a video AI', other: 'your AI tool' }[p.tool] || 'AI')}`, `<pre class="txt prompt">${esc(p.prompt)}</pre>`, p.prompt)}
    ${p.make === 'film' ? '' : scriptBlock(p)}
    ${p.trendTag ? blk2('Growth checklist', `<ul class="checklist">${checklistItems(p).map(([k, ok, note]) => `<li class="${ok ? 'ok' : 'warn'}">${ic(ok ? 'check' : 'alert')}<b>${k}</b><span>${esc(note)}</span></li>`).join('')}</ul>`, null) : ''}
    <div class="pack-acts">${saved ? '' : `<button class="btn" data-act="regen">${ic('refresh')}New idea</button>`}<button class="btn" data-act="copy" data-c="${clip(packText(p))}">${ic('copy')}Copy whole pack</button>${saved ? `${S.mode === 'server' ? `<button class="btn pri" data-act="pack-upload" data-id="${esc(p.id)}">${ic('upload')}${p.youtube && p.youtube.videoId ? 'Upload again' : 'Upload to YouTube'}</button>` : ''}<button class="btn danger" data-act="del-saved" data-id="${esc(p.id)}">${ic('trash')}Delete</button>` : `<button class="btn pri" data-act="save-pack" data-id="${esc(p.id)}"${isSaved ? ' disabled' : ''}>${isSaved ? 'Saved' : 'Save pack'}</button>`}</div>
  </div>`;
}
function renderPacks(fresh) {
  const o = $('#studioOut');
  if (!ST.packs.length) { $('#stGo').classList.add('pri'); o.innerHTML = `<div class="out-empty"><h3>Your pack shows up here</h3><p>Pick a niche and press Generate pack, or Suggest ideas to see what's working first. HookLine reads the niche first, so the idea rides what's working this week.</p></div>`; return; }
  const p = ST.packs[Math.min(ST.view, ST.packs.length - 1)];
  $('#stGo').classList.toggle('pri', ST.savedView); // once a pack is showing, Save pack is the one main action
  o.innerHTML = (ST.fromIdeas && ST.ideas && !ST.savedView ? `<button class="btn sm ghost back-ideas" data-act="st-ideas">${ic('back')}Back to the ideas</button>` : '') + (ST.packs.length > 1 ? `<div class="seg" style="margin-bottom:12px" role="tablist">${ST.packs.map((x, i) => `<button role="tab" aria-selected="${i === ST.view}" data-act="pack-tab" data-i="${i}" class="${i === ST.view ? 'on' : ''}">${x.fmt === 'short' ? 'Shorts pack' : 'Longform pack'}</button>`).join('')}</div>` : '') + packHTML(p, ST.savedView);
  if (fresh) $$('#studioOut .blk').forEach((b, i) => { b.style.animationDelay = Math.min(i, 8) * 30 + 'ms'; b.classList.add('fresh'); });
}
function syncStudioForm() {
  $('#stHour').innerHTML = [...Array(24)].map((_, h) => `<option value="${h}">${hr(h, true)}</option>`).join('');
  const p = prof();
  $('#stNiche').value = ST.niche || '';
  syncFmt();
  syncMake(); $('#stStyle').value = ST.style; $('#stTool').value = ST.tool; $('#stCustom').value = ST.custom || '';
  $('#stChan').value = p.chan || ''; $('#stHour').value = String(p.hour ?? 18); renderChanSum();
  if (!p.chan && !p.days.length) $('#stChanBox').open = true;
  $('#stCustomWrap').hidden = ST.style !== 'custom';
  syncAiToggle(); renderSeed();
}
function syncFmt() { $$('#stFmt button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.f === ST.fmt))); syncCost(); }
function syncAiToggle() {
  $('#stAiWrap').hidden = !aiReady(); syncSuggest();
  $('#stAiLabel').textContent = `Write it with ${aiName()}`;
  syncCost();
}

/* ---------- studio: how you make videos, idea suggestions, and scripts ---------- */
// The Studio works for every kind of channel. AI channels get build prompts for their tools; channels that
// film, voice or record their own videos get a read-aloud script and a shot list instead.
const STYLE_SETS = {
  ai: [['match', 'Match the video or niche'], ['stickman', 'Stickman animation'], ['3d', '3D animation'], ['aivideo', 'AI video (Veo, Kling, Sora)'], ['voxel', 'Blocky voxel animation'], ['asmr', 'ASMR and satisfying'], ['faceless', 'Faceless narration'], ['custom', 'Custom']],
  film: [['match', 'Match what works in the niche'], ['talking', 'Talking to camera'], ['voiceover', 'My voiceover over footage'], ['tutorial', 'Tutorial or screen recording'], ['vlog', 'Vlog'], ['gaming', 'Gameplay with commentary'], ['review', 'Review or unboxing'], ['podcast', 'Podcast or interview clips'], ['cooking', 'Cooking, crafts or DIY'], ['custom', 'Custom']]
};
const canIdeas = () => S.mode === 'server' ? hasFeat('ideas') : aiReady();
const canScript = () => S.mode === 'server' ? hasFeat('script') : aiReady();

function syncMake() {
  const set = STYLE_SETS[ST.make === 'film' ? 'film' : 'ai'];
  if (!set.some(([v]) => v === ST.style)) ST.style = 'match';
  $('#stStyle').innerHTML = set.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('#stStyle').value = ST.style;
  $$('#stMake button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.m === (ST.make || 'ai'))));
  $('#stToolWrap').hidden = ST.make === 'film';
  $('#stCustomWrap').hidden = ST.style !== 'custom';
  syncSuggest();
}
function syncSuggest() {
  const w = $('#stSugWrap'); if (!w) return;
  w.hidden = !canIdeas();
  const mine = $('#stIdea').value.trim();
  $('#stSuggest').innerHTML = `${ic('studio')}${mine ? 'Check my idea' : 'Suggest ideas'}`;
  $('#stSugNote').textContent = (mine ? 'Checks it against the niche\'s breakouts and trends.' : 'From the niche\'s breakouts and trends right now.') + (unlimited() || S.mode !== 'server' ? '' : ` Uses 1 AI brief (${Math.max(0, left('insights'))} left).`);
}

/* ---------- idea suggestions ---------- */
// The post time HookLine recommends for a format: the next open slot on the creator's schedule, otherwise
// the niche's fastest window from the scan.
function recTime(c) {
  const s = bookSlot(c, true);
  if (!s) return null;
  return { when: s.when, why: s.cadence ? `your next upload slot${s.hit ? `, and one of this niche's best windows (${s.avg.toFixed(1)}× usual speed)` : ''}` : `${s.label} is when this niche's videos grow fastest (${s.avg.toFixed(1)}× usual speed${s.n ? `, ${s.n} video${s.n === 1 ? '' : 's'}` : ''})` };
}
async function suggestIdeas() {
  saveST(); syncSuggest();
  const out = $('#studioOut'), btn = $('#stSuggest');
  let niche = $('#stNiche').value.trim();
  if (!niche && ST.seed) { niche = deriveNiche(ST.seed); $('#stNiche').value = niche; }
  if (!niche) { toast('Add a niche first'); $('#stNiche').focus(); return; }
  const mine = $('#stIdea').value.trim();
  btn.disabled = true;
  try {
    out.innerHTML = `<p class="status"><span class="spin"></span>Reading the “${esc(niche)}” niche…</p>`;
    const scan = SCAN && SCAN.q.toLowerCase() === niche.toLowerCase() && Date.now() - SCAN.at < 6 * 36e5 ? SCAN : await runScan(niche);
    const ctxs = ['short', 'long'].map(f => context(scan, f, niche));
    out.innerHTML = `<p class="status"><span class="spin"></span>${mine ? 'Checking your idea against' : 'Finding ideas in'} what's breaking out…</p>`;
    const past = ctxs.flatMap(c => LS.get('names:' + c.niche.toLowerCase() + '|' + c.fmt, [])).slice(0, 15);
    const r = await aiIdeas(ctxs, mine, past);
    ST.ideas = { niche, mine, at: Date.now(), n: ctxs[0].n + ctxs[1].n, ...r }; LS.set('ideas', ST.ideas);
    renderIdeas(true);
    if (innerWidth < 1100) out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    if (e.status === 402) { out.innerHTML = ''; return; }
    out.innerHTML = `<div class="err">${esc(e.message)}</div>`;
  } finally { btn.disabled = false; syncSuggest(); refreshMe().then(renderUsage); }
}
const VERDICT = { strong: ['Strong idea', 'on'], promising: ['Promising, with changes', 'trend'], weak: ['Needs a different angle', 'off'] };
function renderIdeas(fresh) {
  const o = $('#studioOut'), I = ST.ideas; if (!I) return renderPacks();
  const scan = SCAN && SCAN.q.toLowerCase() === I.niche.toLowerCase() ? SCAN : null;
  const ctx = f => scan ? context(scan, f, I.niche) : null;
  const v = VERDICT[I.verdict];
  const head = `<section class="blk"><header><h3>${I.mine ? 'Your idea, checked' : 'Ideas for ' + esc(I.niche)}</h3><span class="note">From ${esc(num(I.n))} videos in the niche, ${esc(since((Date.now() - I.at) / 36e5))}</span></header>
    ${I.mine ? `<p class="mine">“${esc(I.mine)}”</p>${v ? `<div class="badges"><span class="badge ${v[1]}">${v[0]}</span></div>` : ''}${I.summary ? `<p style="margin:8px 0 0">${esc(I.summary)}</p>` : ''}
      ${I.evidence.length ? `<h3 class="sub">What the data says</h3><ul class="ev">${I.evidence.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${I.risks.length ? `<h3 class="sub">Watch out for</h3><ul class="ev">${I.risks.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`
      : '<p class="note" style="margin:0">Each one rides something working in the niche right now. Build a pack from the one you like.</p>'}</section>`;
  const cards = I.ideas.map((x, i) => {
    const c = ctx(x.format), t = c ? recTime(c) : null;
    return `<section class="blk st-idea"><div class="badges"><span class="badge">${x.format === 'long' ? 'Longform' : 'Short'}</span><span class="badge ${x.trendTag === 'EVERGREEN' ? '' : 'trend'}">${x.trendTag === 'EVERGREEN' ? 'Evergreen' : 'Trend'}</span>${I.mine && i === 0 ? '<span class="badge on">Your idea, sharpened</span>' : ''}</div>
      <h3 class="st-t">${esc(x.title)}</h3>
      ${x.angle ? `<p class="st-a">${esc(x.angle)}</p>` : ''}
      ${x.hook ? `<p class="st-h"><b>Opening:</b> “${esc(x.hook)}”</p>` : ''}
      ${x.why ? `<p class="note st-w"><b>Why now:</b> ${esc(x.why)}</p>` : ''}
      ${t ? `<p class="st-time">${ic('cal')}<span><b>Post it ${esc(t.when)}</b><small>${esc(t.why)}</small></span></p>` : ''}
      <div class="row"><button class="btn sm pri" data-act="st-build" data-i="${i}">Build pack</button><button class="btn sm ghost" data-act="copy" data-c="${clip(x.title)}">${ic('copy')}Copy title</button></div></section>`;
  }).join('');
  o.innerHTML = `<div class="pack">${head}${cards}<div class="pack-acts"><button class="btn" data-act="st-suggest">${ic('refresh')}${I.mine ? 'Check again' : 'More ideas'}</button>${ST.packs.length ? '<button class="btn ghost" data-act="st-packs">Back to your pack</button>' : ''}</div></div>`;
  $('#stGo').classList.remove('pri');
  if (fresh) $$('#studioOut .blk').forEach((b, i) => { b.style.animationDelay = Math.min(i, 8) * 30 + 'ms'; b.classList.add('fresh'); });
}
function buildFromIdea(i) {
  const x = ST.ideas && ST.ideas.ideas[+i]; if (!x) return;
  ST.fmt = x.format; syncFmt();
  ST.angle = `Make this exact video: "${x.title}". What happens: ${x.angle} Opening line: "${x.hook}". Keep the title close to this one.`; ST.ideaTitle = x.title; ST.fromIdeas = true;
  generate();
}

/* ---------- scripts ---------- */
function scriptBlock(p) {
  const sc = p.script, film = p.make === 'film';
  const title = film ? 'Script and shot list' : 'Narration script';
  if (!sc || sc.outline) {
    const can = canScript(), o = HLE.outlineScript(p);
    const btn = can ? `<button class="btn sm pri" data-act="st-script" data-id="${esc(p.id)}">${ic('studio')}Write the script</button>` : '';
    const cost = can && !unlimited() && S.mode === 'server' ? `<span class="note">Uses 1 AI pack (${Math.max(0, left('packs'))} left).</span>` : '';
    if (!film && !can) return '';
    return `<section class="blk"><header><h3>${title}</h3></header>
      <p style="margin:0 0 10px">${film ? 'Word-for-word lines to read, what to film for each part, on-screen text and a shot list grouped by setup.' : 'Voice-over lines timed to the beats, with what to show for each part.'}</p>
      ${can ? `<div class="row">${btn}${cost}</div>` : `<p class="note" style="margin:0 0 8px">Here's the outline to talk through. Full written scripts arrive with HookLine's next server update.</p>${scriptBody(o)}`}</section>`;
  }
  return `<section class="blk"><header><h3>${title}</h3><span class="note">${esc(sc.length)}</span></header>${scriptBody(sc)}
    <div class="row" style="margin-top:12px"><button class="btn sm" data-act="copy" data-c="${clip(scriptText(sc))}">${ic('copy')}Copy script</button><button class="btn sm" data-act="st-read" data-id="${esc(p.id)}">Read it full screen</button>${canScript() ? `<button class="btn sm ghost" data-act="st-script" data-id="${esc(p.id)}">${ic('refresh')}Rewrite</button>` : ''}</div></section>`;
}
function scriptBody(sc) {
  return `<div class="script">${sc.sections.map(x => `<div class="sc-row"><div class="sc-t"><b>${esc(x.part)}</b><span>${esc(x.time)}</span></div><div class="sc-b">
      ${x.say ? `<p class="say">${esc(x.say)}</p>` : ''}${x.show ? `<p class="show"><b>Show:</b> ${esc(x.show)}</p>` : ''}${x.text ? `<p class="show"><b>On screen:</b> “${esc(x.text)}”</p>` : ''}</div></div>`).join('')}</div>
    ${sc.cta ? `<p class="trendline" style="margin-top:12px"><b>Last line:</b> ${esc(sc.cta)}</p>` : ''}
    ${sc.shots.length ? `<h3 class="sub">Shot list</h3><ol class="beats">${sc.shots.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    ${sc.tips.length ? `<h3 class="sub">Tips for this one</h3><ul class="ev">${sc.tips.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`;
}
const scriptText = sc => sc.sections.map(x => `[${x.part}${x.time ? ' · ' + x.time : ''}]\n${x.say}${x.show ? `\n(Show: ${x.show})` : ''}${x.text ? `\n(On screen: ${x.text})` : ''}`).join('\n\n') + (sc.cta ? `\n\n${sc.cta}` : '') + (sc.shots.length ? `\n\nSHOT LIST\n${sc.shots.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : '');
const findPack = id => ST.packs.find(x => x.id === id) || SAVED.find(x => x.id === id);
async function writeScript(id, btn) {
  const p = findPack(id); if (!p) return;
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Writing the script…';
  try {
    const sc = await aiScript(p);
    p.script = sc;
    const live = ST.packs.find(x => x.id === id); if (live) { live.script = sc; LS.set('packs', ST.packs); }
    if (SAVED.some(x => x.id === id)) await updatePack(id, { script: sc });
    renderPacks(); refreshMe().then(renderUsage);
    toast('Script written');
  } catch (e) { if (e.status !== 402) toast(e.message); btn.disabled = false; btn.innerHTML = `${ic('studio')}Write the script`; }
}
function readScript(id) {
  const p = findPack(id); if (!p || !p.script) return;
  openSheet(`<div class="sheet-in"><div class="sheet-hd"><h2>${esc(p.titles?.[0] || p.idea.name)}</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
    <div class="prompter">${p.script.sections.map(x => x.say ? `<p><span>${esc(x.part)}</span>${esc(x.say)}</p>` : '').join('')}${p.script.cta ? `<p><span>Last line</span>${esc(p.script.cta)}</p>` : ''}</div></div>`, { wide: true });
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'st-suggest') suggestIdeas();
  else if (a === 'st-build') buildFromIdea(t.dataset.i);
  else if (a === 'st-packs') renderPacks();
  else if (a === 'st-ideas') renderIdeas();
  else if (a === 'st-script') writeScript(t.dataset.id, t);
  else if (a === 'st-read') readScript(t.dataset.id);
  else if (a === 'redo-tags') { const p = findPack(t.dataset.id); if (p) { t.disabled = true; redoTags(p).catch(e => { if (e.status !== 402) toast(e.message); t.disabled = false; }); } }
});
$('#stMake').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ST.make = b.dataset.m; syncMake(); saveST(); syncCost(); });
$('#stIdea').addEventListener('input', syncSuggest);
$('#stNiche').addEventListener('input', () => renderSeed());
ST.ideas = LS.get('ideas', null);

/* ---------- template engine (fallback when AI is off or fails): every Generate picks a fresh angle ---------- */
const pick = a => a[Math.floor(Math.random() * a.length)];
const wpick = (items, w) => { const tot = w.reduce((x, y) => x + y, 0); let r = Math.random() * tot; for (let i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; } return items[items.length - 1]; };
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const lc = s => s.toLowerCase();
const ARCH = {
  vs: { pats: ['vs'], names: [(S, T) => `${S} vs ${T}`, (S, T) => `${S} vs ${T}: The Rematch`],
    log: [(S, T) => `${S} goes head-to-head with ${T}. Every round raises the stakes until someone finds a way to cheat.`, (S, T) => `A straight fight between ${S} and ${T}, scored round by round, where the underdog keeps finding dirtier tricks.`],
    hooks: [(S, T) => `Open mid-fight: ${S} and ${T} lock eyes, freeze-frame with huge “${S.toUpperCase()} VS ${T.toUpperCase()}” text.`, (S, T) => `Two corners light up, ${S} on the left and ${T} on the right, and the bell rings on frame one.`],
    titles: [(S, T) => `${S} vs ${T}`, (S, T) => `${S} vs ${T}… Who Wins?`, (S, T) => `${S} vs ${T} (Rematch)`], thumbs: [(S, T) => `${S} VS ${T}`, () => 'WHO WINS?'] },
  can: { pats: ['q'], names: [(S, T) => `Can ${S} Beat ${T}?`, (S, T) => `Can ${S} Escape ${T}?`],
    log: [(S, T) => `${S} tries to beat ${T}. Each attempt fails in a bigger, funnier way until one ridiculous idea works.`, (S, T) => `${S} is trapped with ${T} and has to think their way out, one failed plan at a time.`],
    hooks: [(S, T) => `The question fills the screen: “CAN ${S.toUpperCase()} BEAT ${T.toUpperCase()}?” as ${T} towers over ${S}.`, (S, T) => `${S} looks up at ${T}, gulps, and a countdown starts.`],
    titles: [(S, T) => `Can ${S} Beat ${T}?`, (S, T) => `Can ${S} Survive ${T}?`, (S, T) => `Can ${S} Escape ${T}?`], thumbs: [() => 'CAN HE WIN?!', () => 'IMPOSSIBLE?'] },
  made: { pats: ['first'], names: [(S, T) => `I Made ${S} Fight ${T}`, (S, T) => `I Trapped ${S} Inside ${T}`],
    log: [(S, T) => `The creator drops ${S} into a world full of ${T} and keeps changing the rules mid-fight.`, (S, T) => `The creator's hand keeps “helping” ${S} against ${T}, and every helpful edit makes it worse.`],
    hooks: [(S, T) => `A hand drops ${S} straight into ${T} in the first second.`, (S, T) => `A cursor drags ${S} onto the screen and clicks “START”. ${T} appears instantly.`],
    titles: [(S, T) => `I Made ${S} Fight ${T}`, (S, T) => `I Trapped ${S} Inside ${T}`, (S, T) => `I Gave ${S} the Power of ${T}`], thumbs: [(S, T) => `${S} IN ${T}?!`, () => 'I MADE THIS?'] },
  levels: { pats: ['num'], names: [(S, T) => `${S} Survives 100 Levels of ${T}`, (S, T) => `Every Level, ${T} Gets Harder`],
    log: [(S, T) => `${S} has to clear level after level of ${T}, each harder than the last, with a counter racing up on screen.`, (S, T) => `A level-select run through ${T}: easy, hard, insane, and a secret level nobody expected.`],
    hooks: [(S, T) => `Start on level 99 with ${S} barely hanging on, then smash-cut to “LEVEL 1”.`, (S, T) => `A level counter spins from 1 to 100 while ${S} gets flung across the screen.`],
    titles: [(S, T) => `${S} Survives 100 Levels of ${T}`, (S, T) => `Every Level, ${T} Gets Harder`, (S, T) => `${S} vs Level 100 ${T}`], thumbs: [() => 'LEVEL 100?!', () => 'LEVEL 1 vs 100'] },
  cliff: { pats: ['ell', 'emoji'], names: [(S, T) => `${S} Has ONE Shot Left…`, (S, T) => `This Is ${S}'s Last Chance…`],
    log: [(S, T) => `${S} is one mistake away from losing to ${T}. Every try gets closer, and the last one ends on a cliffhanger.`, (S, T) => `Down to the last life against ${T}, ${S} has to land a move that has never worked before.`],
    hooks: [(S, T) => `First frame: ${S} at the edge with a blinking “1 LIFE LEFT” counter while ${T} closes in.`, (S, T) => `A heartbeat sound, a red vignette, and ${S}'s health bar at 1%.`],
    titles: [(S, T) => `${S} Has ONE Shot Left…`, (S, T) => `${T} Wasn't Ready for This…`, (S, T) => `This Is ${S}'s Last Chance…`], thumbs: [() => 'ONE SHOT LEFT…', () => 'LAST CHANCE…'] },
  pov: { pats: ['pov'], names: [(S, T) => `pov: you're ${lc(S)} and ${lc(T)} just showed up`, (S, T) => `pov: ${lc(T)} picked the wrong ${lc(S)}`],
    log: [(S, T) => `First-person story: the viewer is ${S}, and ${T} turns an ordinary moment into chaos.`, (S, T) => `Told from ${S}'s eyes: ${T} thinks this will be easy and finds out the hard way.`],
    hooks: [(S, T) => `The camera is the viewer's eyes; ${T} bursts into frame in the first second.`, (S, T) => `Over-the-shoulder shot of ${S} as ${T} slowly turns around.`],
    titles: [(S, T) => `pov: ${lc(S)} meets ${lc(T)}`, (S, T) => `pov: ${lc(T)} picked the wrong ${lc(S)}`], thumbs: [(S, T) => `POV: ${T}`, () => 'POV…'] },
  help: { pats: ['caps', 'ex', 'emoji'], names: [(S, T) => `Help ${S} Escape ${T}!`, (S, T) => `Only YOU Can Save ${S}`],
    log: [(S, T) => `${S} talks straight to the viewer and asks for help getting out of ${T}. The viewer's “help” changes what happens next.`, (S, T) => `An interactive Short: the viewer is told to tap, like or swipe, and ${S} reacts as if it worked.`],
    hooks: [(S, T) => `${S} looks into the camera and points: “Quick, I need your help!” as ${T} rumbles behind.`, (S, T) => `${S} knocks on the screen from the inside: “Hey! Tap here!”`],
    titles: [(S, T) => `Help ${S} Escape ${T}!`, (S, T) => `${S} NEEDS Your Help…`, (S, T) => `Only YOU Can Save ${S}`], thumbs: [() => 'HELP HIM!', () => 'TAP TO SAVE HIM'] },
  grow: { pats: ['caps', 'num'], names: [(S, T) => `Every Time ${S} Wins, ${T} Gets Bigger`, (S, T) => `${T} Keeps Getting Bigger…`],
    log: [(S, T) => `Each time ${S} wins a round, ${T} comes back bigger, until it fills the whole screen.`, (S, T) => `A size-escalation battle: ${T} grows every 5 seconds and ${S} has to keep up.`],
    hooks: [(S, T) => `A tiny ${T} pops into frame, ${S} laughs, and it doubles in size.`, (S, T) => `A size meter on screen jumps from “S” to “XXL” as ${T} grows.`],
    titles: [(S, T) => `Every Time ${S} Wins, ${T} Gets Bigger`, (S, T) => `${T} Keeps Getting Bigger…`, (S, T) => `${S} vs GIANT ${T}`], thumbs: [() => 'IT KEEPS GROWING', (S, T) => `GIANT ${T}?!`] },
  swap: { pats: ['q', 'vs'], names: [(S, T) => `What If ${S} Became ${T}?`, (S, T) => `${S} and ${T} Swapped Places`],
    log: [(S, T) => `${S} wakes up with ${T}'s powers, and everything they know stops working.`, (S, T) => `${S} and ${T} swap places for one day and each tries to ruin the other.`],
    hooks: [(S, T) => `A flash, a swap sound, and ${S} is suddenly in ${T}'s body.`, (S, T) => `“WHAT IF…” text slams in over ${S} glitching into ${T}.`],
    titles: [(S, T) => `What If ${S} Became ${T}?`, (S, T) => `${S} and ${T} Swapped Places`, (S, T) => `${S} but It's ${T}`], thumbs: [() => 'WHAT IF?!', () => 'SWAPPED!'] },
  team: { pats: ['vs'], names: [(S, T) => `${S} and ${T} Team Up`, (S, T) => `${S} + ${T} vs Everyone`],
    log: [(S, T) => `Sworn enemies ${S} and ${T} have to work together against something worse than either of them.`, (S, T) => `${S} and ${T} hate each other, but the only way out is together.`],
    hooks: [(S, T) => `${S} and ${T} mid-fight, then both freeze and slowly look up at something huge.`, (S, T) => `A handshake between ${S} and ${T}… and one of them is clearly lying.`],
    titles: [(S, T) => `${S} and ${T} Team Up`, (S, T) => `${S} + ${T} vs Everyone`, (S, T) => `${S} and ${T} Had to Work Together`], thumbs: [() => 'TEAM UP?!', () => 'ENEMIES → ALLIES'] },
  secret: { pats: ['ell'], names: [(S, T) => `${S} Found Something Inside ${T}…`, (S, T) => `The Secret Behind ${T}`],
    log: [(S, T) => `${S} discovers a hidden door inside ${T}, and what's behind it changes the whole fight.`, (S, T) => `Everyone thinks they know ${T}, until ${S} finds the hidden layer underneath.`],
    hooks: [(S, T) => `A crack of light inside ${T}; ${S} leans in, and we cut before we see it.`, (S, T) => `${S} whispers “wait… what is THAT?” while zooming toward a hidden detail.`],
    titles: [(S, T) => `${S} Found Something Inside ${T}…`, (S, T) => `The Secret Behind ${T}`, (S, T) => `Nobody Noticed This About ${T}…`], thumbs: [() => 'WHAT IS THAT?', () => 'HIDDEN…'] },
  timer: { pats: ['num', 'caps'], names: [(S, T) => `${S} Has 60 Seconds to Beat ${T}`, (S, T) => `${S} vs ${T}, but It Changes Every 10 Seconds`],
    log: [(S, T) => `A ticking clock: ${S} has exactly 60 seconds to beat ${T}, shown in real time.`, (S, T) => `Every 10 seconds the rules of the fight between ${S} and ${T} randomly change.`],
    hooks: [(S, T) => `A big timer starts at 0:60 and ${S} sprints toward ${T} on frame one.`, (S, T) => `A slot machine spins “NEW RULE!” and lands as ${S} faces ${T}.`],
    titles: [(S, T) => `${S} Has 60 Seconds to Beat ${T}`, (S, T) => `${S} vs ${T}, but It Changes Every 10 Seconds`], thumbs: [() => '60 SECONDS', () => 'NEW RULE!'] },
  origin: { pats: ['ell'], names: [(S, T) => `How ${S} Met ${T}`, (S, T) => `The Day ${T} Changed ${S} Forever`],
    log: [(S, T) => `The origin story nobody asked for but everyone needs: how the rivalry between ${S} and ${T} started.`, (S, T) => `A flashback episode: ${S} before the fame, and the moment ${T} showed up.`],
    hooks: [(S, T) => `Sepia flashback filter with “10 YEARS AGO…”, then ${T} walks in.`, (S, T) => `${S}, older and scarred, says: “Let me tell you how it started.”`],
    titles: [(S, T) => `How ${S} Met ${T}`, (S, T) => `The Day ${T} Changed ${S} Forever`, (S, T) => `${S}'s Origin Story`], thumbs: [() => 'THE ORIGIN', () => 'HOW IT STARTED'] },
  rank: { pats: ['num'], longOnly: true, names: [(S, T) => `${S} Tries Every ${T} Ever`, (S, T) => `Ranking Every ${T} Fight`],
    log: [(S, T) => `${S} works through every kind of ${T}, rating each one, until the S-tier one nearly wins.`, (S, T) => `A tier list come to life: each ${T} gets a fight with ${S} and a rank.`],
    hooks: [(S, T) => `A tier list on screen with one empty S-tier slot, and ${S} glaring at it.`, (S, T) => `A montage of 10 different ${T} in 10 seconds, then “let's rank them”.`],
    titles: [(S, T) => `${S} Tries Every ${T} Ever`, (S, T) => `Ranking Every ${T} Fight`, (S, T) => `${S} Fights Every Type of ${T}`], thumbs: [() => 'S TIER?', () => 'EVERY ONE?!'] }
};
const PAT_BOOST = {};
for (const [k, a] of Object.entries(ARCH)) for (const p of a.pats) (PAT_BOOST[p] = PAT_BOOST[p] || []).push(k);
const RIVALS = ['the Giant Boss', 'an Evil Clone', 'the Final Level', 'a Tiny Menace', 'the Animator', 'a Glitch', 'the Shadow Version'];
const ESC_S = [(S, T) => `three attempts against ${T}, each bigger and faster than the last`, (S, T) => `${T} copies every move ${S} makes, so ${S} has to improvise`, (S, T) => `the arena shrinks every few seconds while ${S} dodges ${T}`, (S, T) => `${S} tries three gadgets on ${T}; each one backfires in a funnier way`, (S, T) => `each round gets faster and the music speeds up with it`];
const TWISTS = [(S, T, T2) => `${T2} crashes in and takes out both sides`, (S, T) => `the animator's cursor reaches in and changes the rules`, (S, T) => `${S} and ${T} realise they're being controlled and turn on the controller`, (S, T) => `the roles flip and ${T} becomes the underdog`, (S, T) => `a tiny side character steals the win`, (S, T) => `the scene rewinds and ${S} uses what they learned`, (S, T) => `${T} was a disguise; something bigger was behind it all along`];
const END_S = [() => 'Payoff that cuts back to the first frame so the Short loops.', () => 'Cliffhanger: freeze right before the final hit with “PART 2?” text.', () => 'Punchline reaction shot, then a hard cut to black.', () => 'Freeze on two outcomes and ask viewers to pick the winner in the comments.'];
const END_L = [(S, T, T2) => `Wrap up and tease ${T2} as the next rival on the end screen.`, () => 'Quiet epilogue scene, then an end screen pointing to part 2.', () => 'Post-credits sting that sets up the next episode.'];
const OPEN_S = [(S, T) => `${S} takes on ${T}, and it doesn't go how you think.`, (S, T) => `${S} thought this would be easy. ${T} had other plans.`, (S, T) => `${S} vs ${T}. Only one walks away.`, (S, T, l) => l];
const CTA_S = ['Who should win? Comment below 👇', 'Would you have done it differently? 👇', 'Part 2? Let me know in the comments 👇', 'Tag someone who needs to see this 👇'];
const SUB_L = [n => `Subscribe for more ${n}.`, n => `New ${n} every week. Subscribe so you don't miss part 2.`, () => 'Which round was your favorite? Tell me in the comments.'];
const EMOJI = ['😱', '🔥', '💀', '😳', '⚡', '🤯'];
const cap = x => /^pov/.test(x) ? x : x.charAt(0).toUpperCase() + x.slice(1);
const ATAGS = {
  vs: (s, t) => [`${s} vs ${t}`, `${t} vs ${s}`, 'who wins'], can: (s, t) => [`can ${s} beat ${t}`, 'impossible challenge'],
  made: (s, t) => [`i made ${s} fight ${t}`, 'animator vs animation'], levels: s => [`${s} 100 levels`, 'level 100', 'levels challenge'],
  cliff: () => ['last chance', 'one life left', 'cliffhanger'], pov: (s, t) => [`pov ${t}`, 'pov animation'],
  help: s => ['interactive shorts', `help ${s}`, 'save him'], grow: (s, t) => [`giant ${t}`, 'gets bigger every time'],
  swap: (s, t) => [`${s} becomes ${t}`, 'what if', 'body swap'], team: (s, t) => [`${s} and ${t}`, 'team up', 'enemies to allies'],
  secret: (s, t) => [`${t} secret`, 'hidden details', 'mystery'], timer: s => ['60 second challenge', `${s} 60 seconds`, 'rules change'],
  origin: s => [`${s} origin story`, 'how it started', 'backstory'], rank: (s, t) => [`every ${t} ranked`, 'tier list']
};
function bookSlot(c, dry = false) { // dry: look at the next slot without taking it
  if (c.days.length) {
    const k = 'cadence:' + c.chan.toLowerCase(), now = Date.now(), booked = LS.get(k, []).filter(t => t > now), cands = [];
    for (let w = 0; w < 8; w++) for (const d of c.days) {
      const t = new Date(); t.setHours(c.hour, 0, 0, 0); t.setDate(t.getDate() + (d - (t.getDay() + 6) % 7 + 7) % 7 + 7 * w);
      if (t > now) cands.push(t);
    }
    cands.sort((x, y) => x - y);
    const f = cands.find(x => !booked.includes(x.getTime())); if (!f) return null;
    if (!dry) { booked.push(f.getTime()); LS.set(k, booked); }
    const fd = (f.getDay() + 6) % 7, fb = Math.floor(c.hour / 3), hit = c.slots.find(sl => sl.d === fd && sl.b === fb);
    return { at: f.getTime(), when: fmtWhen(f), label: `Your schedule: ${DAYS[fd]} ${hr(c.hour, true)}`, cadence: true, hit: !!hit, avg: hit ? hit.avg : 0, n: hit ? hit.n : 0 };
  }
  if (!c.slots.length) return null;
  const k = 'booked:' + c.niche.toLowerCase() + '|' + c.fmt, now = Date.now();
  const booked = LS.get(k, []).filter(t => t > now);
  const cands = [];
  for (let w = 0; w < 8; w++) for (const sl of c.slots) { const d = nextSlot(sl.d, sl.b); d.setDate(d.getDate() + 7 * w); cands.push({ d, sl }); }
  cands.sort((x, y) => x.d - y.d);
  const f = cands.find(x => !booked.includes(x.d.getTime()));
  if (!f) return null;
  if (!dry) { booked.push(f.d.getTime()); LS.set(k, booked); }
  return { at: f.d.getTime(), when: fmtWhen(f.d), label: `${DAYS[f.sl.d]} ${blk(f.sl.b, true)}`, avg: f.sl.avg, n: f.sl.n };
}
const histKey = c => 'gens:' + c.niche.toLowerCase() + '|' + c.fmt;
function formula(c) {
  const S = c.subject || 'Hero';
  const pool = c.hot.length ? c.hot.slice(0, 8) : RIVALS;
  const hist = LS.get(histKey(c), []);
  const boost = {}; c.pats.forEach((p, i) => (PAT_BOOST[p.k] || []).forEach(k => { boost[k] = (boost[k] || 0) + (3 - Math.min(i, 2)) * p.top; }));
  const keys = Object.keys(ARCH).filter(k => !(ARCH[k].longOnly && c.fmt === 'short'));
  let archKey, T, tries = 0;
  do {
    archKey = wpick(keys, keys.map(k => 1 + 4 * (boost[k] || 0)));
    T = wpick(pool, pool.map((_, i) => 1 / (i + 1)));
    tries++;
  } while (tries < 25 && (hist.includes(archKey + '|' + T) || (hist[0] || '').startsWith(archKey + '|')));
  const others = pool.filter(x => x !== T), T2 = others.length ? pick(others.slice(0, 4)) : pick(RIVALS.filter(x => x !== T));
  LS.set(histKey(c), [archKey + '|' + T, ...hist].slice(0, 20));
  const A = ARCH[archKey];
  const name = cap(pick(A.names)(S, T)), log = cap(pick(A.log)(S, T)), hook = cap(pick(A.hooks)(S, T));
  // titles: the chosen angle first, then pattern-matched angles, never repeated
  const titleAngles = [archKey, ...shuffle(Object.keys(boost)).sort((a, b) => boost[b] - boost[a]), ...shuffle(keys)];
  const tk = 'titles:' + histKey(c), usedT = LS.get(tk, []);
  const titles = [];
  for (const pass of [0, 1]) for (const k of [...new Set(titleAngles)]) {
    if (titles.length >= 5) break;
    for (const f of shuffle(ARCH[k].titles)) {
      const t = cap(f(S, titles.length % 3 === 2 ? T2 : T));
      if (!titles.includes(t) && [...t].length <= 80 && (pass || !usedT.includes(t))) { titles.push(t); break; }
    }
  }
  LS.set(tk, [...titles, ...usedT].slice(0, 40));
  const useEmoji = c.pats.some(p => p.k === 'emoji' && p.top >= 0.3), useHash = c.fmt === 'short' && c.pats.some(p => p.k === 'hash' && p.top >= 0.3);
  const titlesF = titles.map((t, i) => (useEmoji && i < 2 ? t + ' ' + pick(EMOJI) : t) + (useHash ? ' #shorts' : ''));
  const twist = pick(TWISTS)(S, T, T2);
  const beats = c.fmt === 'short' ? [
    `0–2s · Hook: ${hook}`,
    `2–8s · Setup: ${pick([`show who ${S} is and what's at stake in one line of on-screen text`, `a quick title card sets the rule, then ${T} appears`, `${S} is calm and confident until ${T} shows up`])}.`,
    `8–20s · Escalation: ${pick(ESC_S)(S, T)}.`,
    `20–30s · Twist: ${twist}.`,
    `30–35s · ${pick(END_S)(S, T, T2)}`
  ] : [
    `0:00–0:30 · Cold open: ${hook} Then “how did we get here?”`,
    `0:30–2:00 · Setup: ${pick([`the rules, the stakes and who ${S} is up against`, `${S}'s normal day, interrupted by ${T}`, `a training montage that clearly isn't enough`])}.`,
    `2:00–5:00 · Escalation: ${pick(ESC_S)(S, T)}, each round ending on a small win or loss.`,
    `5:00–7:00 · Midpoint twist: ${twist}.`,
    `7:00–9:00 · Climax: ${pick([`the all-out final round, the biggest visuals of the video`, `${S} uses everything learned so far in one long take`, `a comeback from 1% health`])}.`,
    `Final 20s · ${pick(END_L)(S, T, T2)}`
  ];
  const tags = [];
  const addTag = t => { t = t.toLowerCase().trim(); if (t && !tags.includes(t) && tags.join(',').length + t.length < 470) tags.push(t); };
  [c.niche, S, T, ...ATAGS[archKey](lc(S), lc(T)), T2, ...shuffle(c.kws.slice(0, 16)).slice(0, 8), ...shuffle((c.seed?.tags || []).slice(0, 12)).slice(0, 5), `${c.niche} ${c.fmt === 'short' ? 'shorts' : 'video'}`].forEach(addTag);
  const hashtags = [...new Set([camel(S), camel(T), c.fmt === 'short' ? pick(['#shorts', '#shorts', camel(ATAGS[archKey](lc(S), lc(T))[0])]) : pick([camel(c.niche), camel(ATAGS[archKey](lc(S), lc(T))[0])])])].slice(0, 3);
  addTag(`${c.niche} ${YEAR}`); addTag(`${S} ${YEAR}`);
  const description = c.fmt === 'short'
    ? `${pick(OPEN_S)(S, T, log)}\nThe ${lc(c.niche)} ${YEAR} short everyone's arguing about. ${pick(CTA_S)}\n\n${hashtags.join(' ')}`
    : `Watch next: part 2 is on the end screen.\n\n${log}\n\nIf you're into ${lc(c.niche)} in ${YEAR}, this one takes the trend and pushes it further.\n\n0:00 Cold open\n0:30 The setup\n2:00 Round 1\n3:00 Round 2\n4:00 Round 3\n5:00 The twist\n7:00 ${pick(['Final showdown', 'The comeback', 'Last round'])}\n\n${pick(SUB_L)(c.niche)}\n\n${hashtags.join(' ')}`;
  const tr = c.trend[0];
  const thumbText = pick(A.thumbs)(S, T).toUpperCase();
  const hookPlan = c.fmt === 'short'
    ? [`0–1s · Payoff first: ${hook}`, `1–2s · On-screen text that teases the twist without giving it away`, `2–3s · The struggle: ${S} is already losing to ${T}`]
    : [`0:00 · Show the payoff first: the biggest moment of the video, then freeze`, `0:10 · The struggle: ${S} keeps losing to ${T}`, `0:20 · Mirror: “If you've ever felt stuck against something bigger, this is you”`, `0:30 · Reframe: the fight was never about strength`, `0:40 · Promise: by the end, ${S} finds the one move that works`, `0:50 · Tease: one moment nobody expects, held back until the end`];
  return { idea: { name, logline: log, hook, beats: beats.map((b, i) => i < beats.length - 1 ? b.replace(/\.?$/, '. But that wasn\'t the end of it…') : b) },
    titles: titlesF.slice(0, 3), description, tags, hashtags, thumbText, angle: archKey,
    trendTag: tr ? 'TREND' : 'EVERGREEN', trend: tr ? `Rides what's hot this week: “${tr.title}” is pulling ${num(tr.vph)} views/hour.` : 'No clear trend in this scan, so this one is evergreen.',
    onNiche: true, nicheNote: `Stays on ${c.chan || c.niche}.`, hookPlan,
    thumbs: [{ visual: `${S} pointing at ${T} at the peak moment, dark plain background, red arrow to the key spot`, text: thumbText }],
    endScreen: `Part 2: ${S} vs ${T2}`,
    shortsCuts: c.fmt === 'long' ? [`The cold open moment as a standalone hook`, `The midpoint twist with ${T2 !== T ? T2 : T}`, `The final hit, cut right before the result`] : [] };
}

/* ---------- analyzer ---------- */
let AV = LS.get('anLast', null);
async function analyzeVideo(input) {
  const id = HLE.vidId(input), o = $('#anOut');
  if (!id) { o.innerHTML = '<div class="err">That doesn\'t look like a YouTube link. Paste a video or Shorts URL.</div>'; return; }
  $('#anUrl').value = 'https://youtu.be/' + id;
  o.innerHTML = '<p class="status"><span class="spin"></span>Loading the video…</p>';
  try {
    const v = await getVideo(id);
    AV = v; LS.set('anLast', v);
    LS.set('anRecent', [{ id: v.id, title: v.title }, ...LS.get('anRecent', []).filter(x => x.id !== v.id)].slice(0, 8));
    renderAnRecent(); renderAnalyzer(); ping();
  } catch (e) { o.innerHTML = e.status === 402 ? `<div class="aihint"><span>${esc(e.message)}</span><a class="btn sm pri" href="#plans">See plans</a></div>` : `<div class="err">${esc(e.message)}</div>`; }
}
function renderAnRecent() {
  $('#anRecent').innerHTML = LS.get('anRecent', []).map(x => `<button class="chip" data-act="an-recent" data-id="${esc(x.id)}">${esc(x.title.length > 34 ? x.title.slice(0, 33) + '…' : x.title)}</button>`).join('');
}
// Only a channel's owner can download its videos, through YouTube Studio (YouTube's terms don't allow apps to
// download videos), so the button shows for videos on a channel linked to this HookLine account.
const ownVideo = v => S.mode === 'server' && v && v.chId && (CH.list || []).some(c => c.id === v.chId);
function renderAnalyzer() {
  const v = AV, o = $('#anOut');
  if (v && S.mode === 'server' && !CH.list) loadChannels().then(() => { if (location.hash.startsWith('#analyzer') && CH.list && CH.list.some(c => c.id === v.chId)) renderAnalyzer(); });
  if (!v) { o.innerHTML = '<div class="empty"><h3>Read any video in seconds</h3><p>See its stats, copy its title, description and tags, save the thumbnail, and get an AI breakdown of why it worked. One tap turns it into a new idea.</p></div>'; return; }
  const hashes = [...new Set((v.desc.match(/#[\p{L}\p{N}_]+/gu) || []))];
  const pats = PATS.filter(([, re]) => re.test(v.title)).map(p => p[2]);
  const best = v.thumbs?.[0]?.url || v.thumb;
  const m = (val, lab) => `<div class="m"><b>${esc(val)}</b><span>${lab}</span></div>`;
  o.innerHTML = `<div class="an2"><div>
    <div class="player${v.isShort ? ' v' : ''}"><iframe src="https://www.youtube-nocookie.com/embed/${esc(v.id)}?playsinline=1&rel=0" title="${esc(v.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
    <h2>${esc(v.title)}</h2><p class="note">${esc(v.ch)}, ${esc(num(v.subs))} subscribers, ${esc(num(v.chVids))} videos</p>
    ${ownVideo(v) ? `<div class="test-note own-dl">${ic('play')}<p>This video is on your channel <b>${esc(v.ch)}</b>. YouTube lets owners download their own videos from YouTube Studio: open it, then choose Download in the ⋮ menu.</p><a class="btn sm pri" href="https://studio.youtube.com/video/${esc(v.id)}/edit" target="_blank" rel="noopener">${ic('ext')}Download from YouTube Studio</a></div>` : ''}
    <div class="row" style="margin:12px 0"><button class="btn pri" data-act="an-gen">${ic('studio')}Generate idea from this video</button><button class="btn" data-act="an-pack" title="Copies everything about this video as text you can paste into any AI tool">${ic('copy')}Copy pack</button><button class="btn" data-act="an-scan">Scan this niche</button><a class="btn" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">${ic('ext')}Open on YouTube</a></div>
    <div class="mgrid">${m(num(v.views), 'views')}${m(num(v.likes), 'likes')}${m(num(v.comments), 'comments')}${m(pct(v.eng), 'engagement')}${m(num(v.vph), 'views per hour')}${m(v.ratio != null ? fx(v.ratio) : '–', 'views ÷ subscribers')}${m(clock(v.dur), v.isShort ? 'Short' : 'longform')}${m(ago(v.ageH), 'old')}${m(new Date(v.pub).toLocaleDateString([], { month: 'short', day: 'numeric' }), 'posted ' + new Date(v.pub).getFullYear() + ', ' + fmtTime(v.pub))}${m(HLE.CATS[v.cat] || '–', 'category')}${m((v.def || '–') + (v.caption ? ', CC' : ''), 'quality')}${m(v.kids ? 'Yes' : 'No', 'made for kids')}</div>
    ${(v.topics || []).length ? `<p class="note">Topics: ${esc(v.topics.join(', '))}</p>` : ''}
  </div><div class="pack">
    <div id="aiBreak" class="pack"></div>
    <section class="blk"><header><h3>Title, ${[...v.title].length} characters</h3><button class="btn sm" data-act="copy" data-c="${clip(v.title)}">${ic('copy')}Copy</button></header><b style="font-weight:500">${esc(v.title)}</b>${pats.length ? `<div class="tags" style="margin-top:8px">${pats.map(p => `<span class="tag">${esc(p)}</span>`).join('')}</div>` : ''}</section>
    <section class="blk"><header><h3>Description, ${v.desc.length} characters</h3><button class="btn sm" data-act="copy" data-c="${clip(v.desc)}">${ic('copy')}Copy</button></header><pre class="txt">${esc(v.desc) || '<span class="note">No description.</span>'}</pre></section>
    <section class="blk"><header><h3>${v.tags.length} tags, ${v.tags.join(', ').length} of 500 characters</h3>${v.tags.length ? `<button class="btn sm" data-act="copy" data-c="${clip(v.tags.join(', '))}">${ic('copy')}Copy</button>` : ''}</header>${v.tags.length ? `<div class="tags">${v.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : '<p class="note" style="margin:0">This video has no public tags.</p>'}</section>
    ${hashes.length ? `<section class="blk"><header><h3>Hashtags</h3><button class="btn sm" data-act="copy" data-c="${clip(hashes.join(' '))}">${ic('copy')}Copy</button></header><div class="tags">${hashes.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div></section>` : ''}
    <section class="blk thumbbox"><header><h3>Thumbnail</h3></header><img src="${esc(best)}" alt="Thumbnail of ${esc(v.title)}"><div class="row">${(v.thumbs || []).map((t, i) => `<button class="btn sm${i === 0 ? ' pri' : ''}" data-act="thumb" data-u="${esc(t.url)}">${ic('download')}Save ${t.w}×${t.h}</button>`).join('')}</div></section>
  </div></div>`;
  fillBreakdown();
}
// Everything about the analyzed video as one plain-text block (Markdown) that any AI tool can read.
// Exact numbers rather than 6.5K, plus the AI breakdown when one has been made for this video.
function anPack(v) {
  const n = x => Number(x || 0).toLocaleString('en-US'), L = [], line = (k, val) => { if (val !== '' && val != null) L.push(`- ${k}: ${val}`); };
  const hashes = [...new Set((v.desc.match(/#[\p{L}\p{N}_]+/gu) || []))], pats = PATS.filter(([, re]) => re.test(v.title)).map(p => p[2]);
  const pub = new Date(v.pub), days = (v.ageH / 24);
  L.push(`# YouTube video: ${v.title}`, '', `Data pulled from YouTube by HookLine on ${new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}.`, '', '## Video');
  line('Link', `https://www.youtube.com/watch?v=${v.id}`); line('Format', v.isShort ? 'Short' : 'Longform'); line('Length', clock(v.dur) + ` (${Math.round(v.dur)} seconds)`);
  line('Posted', `${pub.toLocaleDateString('en-US', { dateStyle: 'medium' })}, ${fmtTime(v.pub)} (${days < 1 ? Math.round(v.ageH) + ' hours' : days.toFixed(days < 10 ? 1 : 0) + ' days'} ago)`);
  line('Category', HLE.CATS[v.cat] || ''); line('Language', v.lang || ''); line('Quality', (v.def || '').toUpperCase()); line('Captions', v.caption ? 'Yes' : 'No'); line('Made for kids', v.kids ? 'Yes' : 'No');
  if ((v.topics || []).length) line('Topics', v.topics.join(', '));
  L.push('', '## Channel'); line('Name', v.ch); if (v.chId) line('Link', `https://www.youtube.com/channel/${v.chId}`); line('Subscribers', n(v.subs)); line('Videos', n(v.chVids));
  L.push('', '## Performance'); line('Views', n(v.views)); line('Likes', n(v.likes)); line('Comments', n(v.comments)); line('Engagement (likes + comments ÷ views)', pct(v.eng));
  line('Views per hour since posting', n(Math.round(v.vph))); if (v.ratio != null) line('Views ÷ channel subscribers', fx(v.ratio));
  L.push('', `## Title (${[...v.title].length} characters)`, v.title); if (pats.length) L.push('', 'Title patterns: ' + pats.join(', '));
  L.push('', `## Description (${v.desc.length} characters)`, v.desc || '(no description)');
  L.push('', `## Tags (${v.tags.length})`, v.tags.length ? v.tags.join(', ') : '(no public tags)');
  if (hashes.length) L.push('', '## Hashtags', hashes.join(' '));
  L.push('', '## Thumbnail', (v.thumbs?.[0]?.url || v.thumb || ''));
  const b = LS.get('break:' + v.id, null);
  if (b) {
    L.push('', '## AI breakdown', aS(b.verdict)); if (b.trendTag) line('Type', /evergreen/i.test(aS(b.trendTag)) ? 'Evergreen' : 'Trend'); if (b.trendNote) L.push(aS(b.trendNote));
    const list = (h, a) => { a = aA(a); if (a.length) L.push('', `### ${h}`, ...a.map(x => '- ' + aS(x))); };
    list('Why it worked', b.whyItWorked); if (b.stallCheck) L.push('', '48-hour check: ' + aS(b.stallCheck)); list('Lessons', b.lessons);
    if (b.thumbnail) L.push('', `### Thumbnail, ${+b.thumbnail.score || 0}/10`, aS(b.thumbnail.notes));
    if (b.title) { L.push('', `### Title, ${+b.title.score || 0}/10`, aS(b.title.notes)); list('Other titles', b.title.alternatives); }
    list('SEO fixes', b.seo); const r = aA(b.remixIdeas); if (r.length) L.push('', '### Remix ideas', ...r.map(i => `- ${aS(i.title)}: ${aS(i.angle)}`));
  }
  return L.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
async function saveThumb(url) {
  const name = (AV ? AV.id : 'thumbnail') + '-thumbnail.jpg';
  try {
    const r = await fetch(url); if (!r.ok) throw new Error();
    const b = await r.blob(); const f = new File([b], name, { type: b.type || 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [f] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) { await navigator.share({ files: [f] }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Thumbnail saved');
  } catch (e) { if (e && e.name === 'AbortError') return; window.open(url, '_blank', 'noopener'); toast('Opened the image: press and hold to save'); }
}
const score10 = n => { n = Math.max(0, Math.min(10, +n || 0)); return `<span class="score">${Number.isInteger(n) ? n : n.toFixed(1)}/10</span>`; };
function breakHTML(b, v) {
  return `<section class="blk idea"><header><h3>AI breakdown by ${esc(aiName())}</h3><button class="btn sm" data-act="break-retry">${ic('refresh')}Redo</button></header>
  ${b.trendTag ? `<div class="badges"><span class="badge ${/evergreen/i.test(aS(b.trendTag)) ? '' : 'trend'}">${/evergreen/i.test(aS(b.trendTag)) ? 'Evergreen' : 'Trend'}</span></div>` : ''}
  <h2 style="font-size:24px">${esc(aS(b.verdict))}</h2>${b.trendNote ? `<p class="trendline">${esc(aS(b.trendNote))}</p>` : ''}<ul class="beats" style="margin-top:10px">${aA(b.whyItWorked).map(x => `<li>${esc(aS(x))}</li>`).join('')}</ul>
  ${b.stallCheck ? `<p class="trendline"><b>48-hour check:</b> ${esc(aS(b.stallCheck))}</p>` : ''}</section>
  ${aA(b.lessons).length ? `<section class="blk"><header><h3>Lessons for your channel</h3></header><ul class="beats">${aA(b.lessons).map(x => `<li>${esc(aS(x))}</li>`).join('')}</ul></section>` : ''}
  <section class="blk"><header><h3>Thumbnail ${score10(b.thumbnail?.score)}</h3></header><p style="margin:0">${esc(aS(b.thumbnail?.notes))}</p></section>
  <section class="blk"><header><h3>Title ${score10(b.title?.score)}</h3></header><p style="margin:0 0 8px">${esc(aS(b.title?.notes))}</p><div class="titles">${aA(b.title?.alternatives).map(t => `<div class="trow"><span>${esc(aS(t))}</span><button class="btn sm" data-act="copy" data-c="${clip(aS(t))}">Copy</button></div>`).join('')}</div></section>
  <section class="blk"><header><h3>SEO fixes</h3></header><ul class="beats">${aA(b.seo).map(x => `<li>${esc(aS(x))}</li>`).join('')}</ul></section>
  <section class="blk"><header><h3>Remix ideas</h3></header><div class="titles">${aA(b.remixIdeas).map(i => `<div class="trow"><span>${esc(aS(i.title))}<small>${esc(aS(i.angle))}</small></span><button class="btn sm pri" data-act="idea-studio" data-k="${ideaRef({ fromVideo: true, fmt: v.isShort ? 'short' : 'long', title: aS(i.title), hook: aS(i.angle) })}">Build</button></div>`).join('')}</div></section>`;
}
async function fillBreakdown(force) {
  const o = $('#aiBreak'), v = AV; if (!o || !v) return;
  if (!aiReady()) { o.innerHTML = noAiHint('an AI breakdown of why this video works'); return; }
  const k = 'break:' + v.id, c = !force && LS.get(k, null);
  if (c) { o.innerHTML = breakHTML(c, v); return; }
  if (!force && !unlimited()) {
    o.innerHTML = `<section class="blk"><header><h3>AI breakdown</h3></header><p style="margin:0 0 10px">${esc(aiName())} reads the numbers and the thumbnail, explains why it worked, scores the title and suggests remixes.</p><div class="row"><button class="btn pri sm" data-act="break-retry">Break it down</button><span class="note">Uses 1 of your ${left('insights')} AI insights left this month.</span></div></section>`;
    return;
  }
  o.innerHTML = `<section class="blk"><p class="status" style="margin:0"><span class="spin"></span>${esc(aiName())} is breaking this video down…</p></section>`;
  try { const b = await aiBreakdown(v); lsKeep('break', k, b, 25); if (AV && AV.id === v.id && $('#aiBreak')) $('#aiBreak').innerHTML = breakHTML(b, v); }
  catch (e) { if ($('#aiBreak')) $('#aiBreak').innerHTML = `<div class="err">${esc(e.message)}</div><button class="btn sm" data-act="break-retry">Try again</button>`; }
}

/* ---------- saved packs: library + planner (Firestore, cached on this device) ---------- */
let SAVED = LS.get('saved', []);
const SV = Object.assign({ f: 'all', q: '' }, LS.get('sv', {}));
const cacheSaved = () => { if (!LS.set('saved', SAVED.slice(0, 200))) LS.set('saved', SAVED.slice(0, 40)); renderSavedCount(); };
const savedCap = () => unlimited() ? null : planInfo().saved;
async function loadSaved() {
  if (!FB.api || !FB.api.packs) return;
  try {
    SAVED = await FB.api.packs();
    // One-time copy of packs saved in the v1 app on this device.
    let v1done = true; try { v1done = !!localStorage.getItem('hl_v1done'); } catch {}
    if (!v1done) {
      try { localStorage.setItem('hl_v1done', '1'); } catch {}
      let old = []; try { old = JSON.parse(localStorage.getItem('hl_saved') || '[]'); } catch {}
      const fresh = old.filter(p => p && p.id && !SAVED.some(x => x.id === p.id)).slice(0, savedCap() ?? 200);
      for (const p of fresh) { p.status = p.status || 'idea'; await FB.api.savePack(p).catch(() => {}); SAVED.push(p); }
      if (fresh.length) toast(`Copied ${fresh.length} saved pack${fresh.length > 1 ? 's' : ''} from the old app`);
      SAVED.sort((a, b) => b.at - a.at);
    }
    cacheSaved();
    if (location.hash.startsWith('#saved')) renderSaved();
    if (location.hash.startsWith('#calendar')) renderCalendar();
    if (location.hash.startsWith('#home') || !location.hash) renderHome();
  } catch (e) { console.warn('saved packs', e); }
}
async function savePack(p) {
  const cap = savedCap();
  if (cap != null && SAVED.length >= cap) { showLimit({ meter: 'saved', plan: planInfo().id, message: `The ${planInfo().name} plan keeps up to ${cap} saved packs. Delete one or upgrade for an unlimited library.` }); return false; }
  const doc = { ...p, status: p.status || (p.postAt ? 'scheduled' : 'idea') };
  if (!doc.ch) { const c = (doc.learned && doc.learned.channelId) || (curCh() || {}).id; if (c) doc.ch = c; }
  SAVED = [doc, ...SAVED.filter(x => x.id !== doc.id)]; cacheSaved();
  try { if (FB.api && FB.api.savePack) await FB.api.savePack(doc); } catch (e) { toast('Saved on this device only: ' + e.message); }
  return true;
}
async function updatePack(id, patch) {
  const p = SAVED.find(x => x.id === id); if (!p) return;
  Object.assign(p, patch); cacheSaved();
  try { if (FB.api && FB.api.updatePack) await FB.api.updatePack(id, patch); } catch (e) { toast('Couldn\'t sync: ' + e.message); }
}
async function deletePack(id) {
  SAVED = SAVED.filter(x => x.id !== id); cacheSaved();
  try { if (FB.api && FB.api.deletePack) await FB.api.deletePack(id); } catch {}
}
// Saved shows one channel at a time: the one picked in the header. SV.none shows the packs that have no channel yet.
const svCh = () => homeChannels().length > 1 ? (SV.none ? 'none' : curCh().id) : 'all';
const savedIn = k => k === 'all' ? SAVED : SAVED.filter(p => (packCh(p) || 'none') === k);
function renderSavedCount() { const c = $('#savedCount'); if (c) { const n = savedIn(svCh()).length; c.hidden = !n; c.textContent = n; } }
const statusLabel = s => (STATUS.find(x => x[0] === (s || 'idea')) || STATUS[0])[1];
const fmtBadge = p => `<span class="badge${p.fmt === 'long' ? ' long' : ' trend'}">${p.fmt === 'long' ? 'Longform' : 'Short'}</span>`;
function renderSaved() {
  if (S.mode === 'server' && !CH.list) { // which packs show depends on the linked channels, so wait for them
    $('#savedOut').innerHTML = '<p class="status"><span class="spin"></span>Loading your saved packs…</p>';
    loadChannels().then(() => { renderSavedCount(); if (location.hash.startsWith('#saved')) renderSaved(); }); return;
  }
  if (SV.none && !savedIn('none').length) SV.none = false;
  const chs = homeChannels(), k = svCh(), cur = chs.find(c => c.id === k);
  LS.set('sv', { f: SV.f });
  const tools = $('#savedTools');
  tools.innerHTML = `<button class="btn sm" data-act="export-csv">${ic('download')}Export CSV</button>`;
  const o = $('#savedOut');
  if (!SAVED.length) { o.innerHTML = `<div class="empty"><h3>Nothing saved yet</h3><p>Generate a pack in the Studio and press Save pack. It shows up here.</p><a class="btn pri" href="#studio">Open the Studio</a></div>`; return; }
  const cap = savedCap();
  $('#savedSub').textContent = cap != null ? `${cur ? `${savedIn(k).length} for ${cur.title}. ` : ''}${SAVED.length} of ${cap} saved packs used on the ${planInfo().name} plan${cur ? ', all channels together' : ''}.` : `${savedIn(k).length} saved pack${savedIn(k).length === 1 ? '' : 's'}${cur ? ` for ${cur.title}` : ''}, newest first.`;
  if (!$('#savedQ')) {
    o.innerHTML = `<div class="saved-bar"><input id="savedQ" type="search" placeholder="Search saved packs" aria-label="Search saved packs" value="${esc(SV.q || '')}">
      <div class="seg" role="radiogroup" aria-label="Format">${[['all', 'All'], ['short', 'Shorts'], ['long', 'Longform']].map(([k, l]) => `<button role="radio" aria-checked="${SV.f === k}" data-act="sv-f" data-k="${k}">${l}</button>`).join('')}</div></div><div id="savedList"></div>`;
  } else $$('[data-act=sv-f]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.k === SV.f)));
  const un = chs.length > 1 ? savedIn('none').length : 0; let nt = $('#savedNone');
  if (!nt) { nt = document.createElement('div'); nt.id = 'savedNone'; $('#savedList').before(nt); }
  nt.innerHTML = un ? `<div class="test-note leak">${ic('info')}<p>${SV.none ? 'These packs have no channel yet. Pick one for each and it moves there.' : `<b>${un} pack${un === 1 ? ' has' : 's have'} no channel yet</b>, so ${un === 1 ? "it isn't" : "they aren't"} shown under any channel.`}</p><button class="btn sm" data-act="sv-none">${SV.none ? 'Back to ' + esc(curCh().title) : 'Show ' + (un === 1 ? 'it' : 'them')}</button></div>` : '';
  renderSavedList();
}
function renderSavedList() {
  const q = (SV.q || '').toLowerCase().trim();
  const chs = homeChannels(), k = svCh(), cur = chs.find(c => c.id === k), all = savedIn(k);
  if (!all.length && cur) { $('#savedList').innerHTML = `<div class="empty"><h3>Nothing saved for ${esc(cur.title)} yet</h3><p>Packs you save while this channel is picked show up here.</p><a class="btn pri" href="#studio">Open the Studio</a></div>`; return; }
  const move = p => chs.length > 1 ? `<select class="sv-move" data-id="${esc(p.id)}" aria-label="Channel for ${esc(p.idea?.name || 'Untitled')}">${packCh(p) ? '' : '<option value="" selected>Pick a channel</option>'}${chs.map(c => `<option value="${esc(c.id)}"${packCh(p) === c.id ? ' selected' : ''}>${esc(c.title)}</option>`).join('')}</select>` : '';
  const list = all.filter(p => (SV.f === 'all' || p.fmt === SV.f) && (!q || [p.idea?.name, p.niche, ...(p.titles || [])].join(' ').toLowerCase().includes(q)));
  $('#savedList').innerHTML = list.length ? `<div class="slist">${list.map(p => `<article class="lrow">${p.seed ? `<div class="th"><img loading="lazy" src="${esc(p.seed.thumb)}" alt=""></div>` : `<div class="ph">${esc(p.thumbText || p.idea?.name || '')}</div>`}
      <div><b>${esc(p.idea?.name || 'Untitled')}</b><div class="meta">${fmtBadge(p)}<span>${esc(p.niche)}</span><span>Saved ${esc(new Date(p.at).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</span>${p.postAt && p.postAt > Date.now() ? `<span>Post ${esc(fmtWhen(p.postAt))}</span>` : ''}</div></div>
      <div class="acts">${move(p)}<button class="btn sm pri" data-act="open-saved" data-id="${esc(p.id)}">Open</button><button class="btn sm" data-act="copy" data-c="${clip(packText(p))}">${ic('copy')}Copy</button><button class="btn sm danger" data-act="del-saved" data-id="${esc(p.id)}">${ic('trash')}Delete</button></div></article>`).join('')}</div>`
    : `<p class="note">No saved packs match${q ? ` “${esc(SV.q)}”` : ''}.</p>`;
}
function exportCsv() {
  if (!unlimited() && !planInfo().exportCsv) { openSheet(`<div class="sheet-hd"><h2>CSV export is on Creator and Studio</h2><button class="ib" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div><p>Export your library and planner to a spreadsheet with titles, descriptions, tags and post times.</p><div class="row"><button class="btn pri" data-act="checkout" data-plan="creator" data-iv="month">Upgrade to Creator</button><a class="btn" href="#plans" data-act="sheet-close">Compare plans</a></div>`); return; }
  const cols = ['Idea', 'Format', 'Niche', 'Post at', 'Title 1', 'Title 2', 'Title 3', 'Description', 'Tags', 'Hashtags', 'Thumbnail text', 'Hook'];
  const q = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  const out = savedIn(svCh()), rows = out.map(p => [p.idea?.name, p.fmt, p.niche, p.postAt ? new Date(p.postAt).toISOString() : '', ...(p.titles || []).concat(['', '', '']).slice(0, 3), p.description, (p.tags || []).join(', '), (p.hashtags || []).join(' '), p.thumbText, p.idea?.hook].map(q).join(','));
  const blob = new Blob(['\ufeff' + [cols.map(q).join(','), ...rows].join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'hookline-packs.csv'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Exported ' + out.length + ' packs');
}
document.addEventListener('change', e => {
  const t = e.target;
  if (t.classList.contains('sv-move') && t.value) {
    const c = homeChannels().find(x => x.id === t.value);
    updatePack(t.dataset.id, { ch: t.value }); renderSaved(); renderSavedCount(); toast(`Moved to ${c ? c.title : 'that channel'}`);
  }
});
document.addEventListener('click', e => { if (e.target.closest('[data-act=sv-none]')) { SV.none = !SV.none; renderSavedCount(); renderSaved(); } });

/* ---------- home ---------- */
function renderHome() {
  const o = $('#homeOut'); if (!o) return;
  $('#homeDate').textContent = new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  $('#liveState').textContent = S.mode === 'direct' ? 'Owner keys' : 'Live data';
  const chs = homeChannels();
  if (chs.length && hasFeat('insights') && !HI.legacy) return renderHomeChannel(o, chs);
  const now = Date.now();
  const upcoming = SAVED.filter(p => p.postAt && p.postAt > now - 36e5).sort((a, b) => a.postAt - b.postAt);
  const next = upcoming[0];
  const p0 = prof();
  const nextUp = next ? `<div class="panel next-up"><div class="panel-h"><span>Next up</span><a href="#saved">All saved</a></div>
      <span class="when"><span class="tally"></span>${esc(fmtWhen(next.postAt))}</span>
      <h4>${esc(next.idea?.name || 'Untitled')}</h4>
      <p class="note">${next.fmt === 'long' ? 'Longform' : 'Short'} for ${esc(next.niche)}</p>
      <div class="row" style="margin-top:14px"><button class="btn sm pri" data-act="open-saved" data-id="${esc(next.id)}">Open pack</button></div>
      ${upcoming.length > 1 ? `<div class="linklist" style="margin-top:14px">${upcoming.slice(1, 4).map(p => `<button data-act="open-saved" data-id="${esc(p.id)}"><span class="t"><b>${esc(p.idea?.name || 'Untitled')}</b><span>${esc(fmtWhen(p.postAt))}</span></span>${ic('chev')}</button>`).join('')}</div>` : ''}</div>`
    : `<div class="panel next-up"><div class="panel-h"><span>Next up</span></div><h4>Nothing scheduled yet</h4><p class="note">${p0.days.length ? 'Generate a pack and save it. It takes the next open slot on your upload schedule.' : 'Set your upload days in the Studio, then generate a pack. Each one takes the next open slot.'}</p><div class="row" style="margin-top:12px"><a class="btn sm pri" href="#studio">Open the Studio</a></div></div>`;
  const usage = S.mode === 'server' && S.me ? `<div class="panel"><div class="panel-h"><span>${S.me.unlimited ? 'Usage (admin, no limits)' : esc(planInfo().name) + ' plan usage'}</span>${S.me.unlimited ? '' : '<a href="#plans">Plans</a>'}</div><div class="meters">${Object.keys(HLP.METERS).map(k => meterHTML(k)).join('')}</div></div>`
    : S.mode === 'direct' ? `<div class="panel"><div class="panel-h"><span>Direct mode</span></div><p class="note" style="margin:0">HookLine is using the owner's keys with no plan limits. Today: <span class="num">${esc(num(quotaLocal().u))}</span> of 10,000 YouTube units.</p></div>` : '';
  let last = '';
  if (SCAN) {
    const A = analyze(SCAN), b0 = A.F.all.heat.best[0], bo = A.F.all.bo[0];
    last = `<div class="panel"><div class="panel-h"><span>Last scan</span><a href="#niche">Open</a></div>
      <p style="margin:0 0 10px;display:flex;gap:10px;align-items:center"><span class="tally"></span><b style="font-weight:500">${esc(SCAN.q)}</b><span class="note">${since((now - SCAN.at) / 36e5)}</span></p>
      <div class="kpis k3"><div class="kpi"><b>${A.F.all.list.length}</b><span>videos</span></div><div class="kpi"><b>${b0 ? DAYS[b0.d] + ' ' + hr(b0.b * 3) : '–'}</b><span>best time</span></div><div class="kpi"><b>${bo && bo.ratio != null ? fx(bo.ratio) : '–'}</b><span>top breakout</span></div></div>
      ${bo ? `<p class="note" style="margin:10px 0 0">Top breakout: “${esc(bo.title)}”</p>` : ''}</div>`;
  }
  const recent = SAVED.slice(0, 4);
  const lib = recent.length ? `<div class="panel"><div class="panel-h"><span>Recently saved</span><a href="#saved">All saved</a></div><div class="linklist">${recent.map(p => `<button data-act="open-saved" data-id="${esc(p.id)}"><span class="t"><b>${esc(p.idea?.name || 'Untitled')}</b><span>${p.fmt === 'long' ? 'Longform' : 'Short'} for ${esc(p.niche)}</span></span>${ic('chev')}</button>`).join('')}</div></div>` : '';
  const linkCard = S.mode === 'server' && CH.list && !CH.list.length && CH.configured ? `<div class="panel link-card"><div><b>Link your YouTube channel</b><p class="note">See your channel's numbers here and upload and schedule videos straight from a saved pack.</p></div><button class="btn pri" data-act="ch-link">${ic('play')}Link channel</button></div>` : '';
  if (S.mode === 'server' && !CH.list) loadChannels().then(() => { if (CH.list && onHome()) renderHome(); });
  // Older server (no channel learning yet): still show the linked channel's numbers.
  if (chs.length && !CH.ov[chs[0].id]) loadOv(chs[0].id);
  const pulse = chs.length ? pulseHTML(chs[0]) : '';
  const rq = recentQ();
  o.innerHTML = `${rq.length ? `<div class="chips">${rq.slice(0, 6).map(q => `<button class="chip" data-act="q" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>` : ''}
    <div class="home-grid"><div class="stack">${linkCard}${linkCard ? nextUp.replace(/btn sm pri|btn pri/g, 'btn sm') : nextUp}${pulse}${last}</div><div class="stack">${usage}${lib}</div></div>`;
}

/* ---------- home with a linked channel: today's ideas and what HookLine learned from the channel ---------- */
// The server studies the channel's own uploads (content pillars, what drives its views, best times, rhythm)
// and writes three ideas each morning from that plus what's trending in its niche. An older server without
// the insights route falls back to the classic Home with the channel's numbers added.
const HI = { ch: LS.get('homeCh', null), data: {}, err: {}, busy: {}, ovBusy: {}, legacy: false };
const hasFeat = f => S.mode === 'server' && !!(S.me && S.me.server && (S.me.server.features || []).includes(f));
const onHome = () => (location.hash.replace('#', '') || 'home') === 'home';
const homeChannels = () => S.mode === 'server' && CH.list ? CH.list : [];
const xUsual = m => (m >= 10 ? Math.round(m) : m.toFixed(1)) + '× usual';
const slotTxt = b => `${DAYS[b.d]}, ${hr(b.b * 3, true)} to ${hr(b.b * 3 + 3, true)}`;

async function loadInsights(id, { refresh, more } = {}) {
  if (HI.busy[id]) return;
  HI.busy[id] = more ? 'more' : refresh ? 'refresh' : 'load'; if (onHome()) renderHome();
  try {
    HI.data[id] = more ? await api(`/api/youtube/channels/${encodeURIComponent(id)}/ideas`, {})
      : await api(`/api/youtube/channels/${encodeURIComponent(id)}/insights${refresh ? '?refresh=1' : ''}`);
    HI.err[id] = null; LS.set('hi:' + id, HI.data[id]);
    if (more) { refreshMe().then(renderUsage); toast('Three new ideas'); }
    if (refresh) { const p = HI.data[id].profile; toast(`Relearned from ${p.studied || p.n} videos`); }
  } catch (e) {
    if (e.status === 404 && /^Not found\.?$/.test(e.message)) HI.legacy = true;
    else if (!(more && e.status === 402)) HI.err[id] = e;
  }
  HI.busy[id] = false; if (onHome()) renderHome();
}
async function loadOv(id) {
  if (HI.ovBusy[id] || CH.ov[id]) return;
  HI.ovBusy[id] = true;
  try { CH.ov[id] = await api('/api/youtube/channels/' + encodeURIComponent(id)); }
  catch (e) { CH.ov[id] = { error: e.message, code: e.code, videos: [] }; }
  HI.ovBusy[id] = false; if (onHome()) renderHome();
}

// Last 28 days from YouTube Analytics, with the views-per-day chart from the Channels page.
function pulseHTML(ch) {
  const ov = CH.ov[ch.id];
  if (!ov) return `<div class="panel"><div class="panel-h"><span>Last 28 days</span></div><p class="status" style="margin:0"><span class="spin"></span>Reading the channel from YouTube…</p></div>`;
  if (ov.error) return ov.code === 'reauth' ? '' : `<div class="panel"><div class="panel-h"><span>Last 28 days</span></div><p class="note" style="margin:0">${esc(ov.error)}</p></div>`;
  const a = ov.analytics, net = a ? a.subsGained - a.subsLost : 0;
  const stats = a ? [[num(a.views), 'views'], [num(Math.round(a.minutes / 60)), 'watch hours'], [(net > 0 ? '+' : '') + num(net), 'subscribers'], [`${Math.floor(a.avgViewSec / 60)}:${String(a.avgViewSec % 60).padStart(2, '0')}`, 'average view']]
    : [[ch.hiddenSubs || ch.subs == null ? 'Hidden' : num(ch.subs), 'subscribers'], [num(ch.views), 'total views'], [num(ch.videos), 'videos']];
  return `<div class="panel"><div class="panel-h"><span>${a ? 'Last 28 days' : 'Channel totals'}</span><a href="#channels" data-act="hi-open-ch">Videos and uploads</a></div>
    <div class="stat-row${a ? '' : ' s3'}">${stats.map(([v, l]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>
    ${a ? viewsChart(a.days) : '<p class="note" style="margin:0">YouTube Analytics didn\'t answer for this channel, so only the public numbers show.</p>'}</div>`;
}

function todayHTML(ch, d, busy, err) {
  const head = (btn = '') => `<div class="panel-h"><span>Today for ${esc(ch.title)}</span>${btn}</div>`;
  if (err && !d) return `<div class="panel next-up today">${head()}<p class="note">${esc(err.code === 'reauth' ? err.message : 'HookLine couldn\'t study this channel: ' + err.message)}</p>
    <div class="row" style="margin-top:12px">${err.code === 'reauth' ? `<button class="btn sm pri" data-act="ch-link" data-re="${esc(ch.id)}">Reconnect ${esc(ch.title)}</button>` : '<button class="btn sm" data-act="hi-retry">Try again</button>'}</div></div>`;
  if (!d) return `<div class="panel next-up today">${head()}<p class="status" style="margin:0;color:var(--on-dark-2)"><span class="spin"></span>Studying ${esc(ch.title)}'s last 50 videos and what's trending in its niche. The first time takes about half a minute.</p></div>`;
  const y = d.daily || {}, ideas = y.ideas || [];
  const moreBtn = busy === 'more' ? '<button class="btn sm" disabled><span class="spin"></span>Writing…</button>'
    : `<button class="btn sm" data-act="hi-more" title="${unlimited() ? '' : `Uses 1 AI brief (${Math.max(0, left('insights'))} left)`}">${ic('refresh')}New ideas</button>`;
  if (y.note && !ideas.length) return `<div class="panel next-up today">${head()}<p class="note">${esc(y.note)}</p></div>`;
  if (!ideas.length) return `<div class="panel next-up today">${head(moreBtn)}<p class="note">${esc(y.error ? 'Today\'s ideas didn\'t come through: ' + y.error : 'No ideas yet today.')}</p><div class="row" style="margin-top:12px"><button class="btn sm" data-act="hi-retry">Try again</button></div></div>`;
  return `<div class="panel next-up today">${head(moreBtn)}
    ${y.focus ? `<p class="hi-focus">${esc(y.focus)}</p>` : ''}
    <ul class="hi-ideas">${ideas.map((x, i) => `<li class="hi-idea">
      <div class="hi-tag"><span class="hi-fmt">${x.format === 'long' ? 'Longform' : 'Short'}</span>${x.pillar ? `<span>${esc(x.pillar)}</span>` : ''}</div>
      <h4>${esc(x.title)}</h4>
      ${x.hook ? `<p class="hi-hook">Opening: “${esc(x.hook)}”</p>` : ''}
      <p class="hi-why">${esc(x.why)}</p>
      ${x.rides ? `<p class="hi-rides">Rides <a href="${esc(x.rides.url)}" target="_blank" rel="noopener">“${esc(x.rides.title)}”</a>: ${esc(num(x.rides.views))} views, ${esc(x.rides.ageDays < 1 ? 'today' : Math.round(x.rides.ageDays) + ' day' + (Math.round(x.rides.ageDays) === 1 ? '' : 's') + ' old')}${x.rides.timesSubs ? `, ${esc(fx(x.rides.timesSubs))} its channel's subscribers` : ''}</p>` : ''}
      ${x.forecast ? `<p class="hi-fc">Forecast: ${x.forecast >= 0.9 && x.forecast <= 1.1 ? 'about your typical views' : `about ${esc(fx(x.forecast))} your typical views`}${(x.forecastWhy || []).length ? `, from ${esc(x.forecastWhy.join(' and '))}` : ''}</p>` : ''}
      <div class="row">${x.planned ? `<a class="btn sm" href="#calendar">${ic('cal')}Planned for ${esc(fmtWhen(x.planned))}</a>` : `<button class="btn sm pri" data-act="hi-write" data-i="${i}">${ic('studio')}Write pack</button><button class="btn sm" data-act="hi-plan" data-i="${i}">${ic('cal')}Plan it</button>`}</div></li>`).join('')}</ul>
    <p class="note fine-dark">New ideas arrive every morning, built from ${esc(ch.title)}'s own results${y.trending ? ' and what\'s breaking out in “' + esc(y.niche) + '” right now' : ''}.</p></div>`;
}

function learnedHTML(ch, d, busy) {
  if (!d) return '';
  const p = d.profile, ago = since((Date.now() - p.at) / 36e5);
  if (p.empty) return `<div class="panel learned"><div class="panel-h"><span>What HookLine learned</span></div>
    <p class="note" style="margin:0">${esc(ch.title)} has no public or scheduled videos yet, so there's nothing of its own to learn from. HookLine leaves out unlisted, private and old unposted videos. ${p.niche ? `Ideas start from its niche, "${esc(p.niche)}", until it posts.` : ''}</p></div>`;
  const pills = p.pillars.length > 1 ? `<div class="lr-sec"><h5>Content pillars</h5>${p.pillars.map(x => `<div class="pill-row"><span class="pr-nm">${esc(x.name)}</span><span class="pr-bar" role="img" aria-label="${x.share}% of uploads"><i style="width:${Math.max(4, x.share)}%"></i></span><span class="pr-m${x.mult >= 1.2 ? ' up' : x.mult <= 0.8 ? ' down' : ''}">${esc(xUsual(x.mult))}</span>${x.trend === 'rising' || x.trend === 'cooling' ? `<span class="pr-tr ${x.trend === 'rising' ? 'up' : 'down'}">${x.trend === 'rising' ? 'Rising lately' : 'Cooling lately'}${x.recent ? `: newest uploads ${esc(xUsual(x.recent))}` : ''}</span>` : ''}</div>`).join('')}
    <p class="note" style="margin:6px 0 0">Bar: share of your uploads. Right: typical views against your usual for the same format.</p></div>` : '';
  const drv = `<div class="lr-sec"><h5>What gets views on this channel</h5>${p.drivers.length ? p.drivers.map(x => `<div class="lr-kv"><span>${esc(x.label)} <span class="note">(${x.on} videos)</span></span><span class="v ${x.effect > 0 ? 'up' : 'down'}">${x.effect > 0 ? '+' : '−'}${Math.abs(x.effect)}% views</span></div>`).join('')
    : `<p class="note" style="margin:0">${p.n < 8 ? `HookLine needs at least 8 public videos older than 2 days to tell what drives views. It has ${p.n} so far.` : 'No signal stands out yet: your videos do about the same with or without each one. This fills in as you post.'}</p>`}</div>`;
  const pb = hasFeat('learn2') && d.playbook;
  const res = { worked: ['Worked', 'up'], 'as usual': ['As usual', ''], underperformed: ['Below usual', 'down'] };
  const recent = pb && (pb.recent || []).length ? `<div class="lr-sec"><h5>How your latest uploads did</h5>${pb.recent.slice(0, 5).map(g => `<div class="lr-res"><div class="lr-kv"><span class="t">${esc(g.title)}</span><span class="v ${res[g.result][1]}">${res[g.result][0]}, ${esc(xUsual(g.actual))}</span></div>
      <p class="note">${[g.predicted ? `Forecast ${esc(fx(g.predicted))}, ${esc(g.vsForecast)}` : '', g.why.length ? esc(g.why.slice(0, 2).join(', ')) : '', g.stall ? esc(g.stall) : '', (g.quality || []).length ? esc(g.quality[0]) : ''].filter(Boolean).join('. ')}</p></div>`).join('')}
    ${pb.model ? `<p class="note" style="margin:8px 0 0">${esc(pb.model.summary)}</p>` : ''}</div>` : '';
  const rules = pb && pb.rules.length ? `<div class="lr-sec"><h5>What HookLine follows when it writes for you</h5><ul class="lr-rules">${pb.rules.filter(r => !/^Recent uploads/.test(r)).slice(0, 6).map(r => `<li>${esc(r)}</li>`).join('')}</ul>
    <p class="note" style="margin:6px 0 0">Packs, ideas, titles and descriptions follow these. Your channel's learning stays in your account.</p></div>` : '';
  // Shorts and longform find their audience at different times, so each gets its own windows.
  const rows = ws => ws.map(b => `<div class="lr-kv"><span>${esc(slotTxt(b))}${b.n ? ` <span class="note">(${b.n} videos)</span>` : ''}</span><span class="v${b.mult >= 1.2 ? ' up' : ''}">${esc(xUsual(b.mult))}</span></div>`).join('');
  const fmtWins = (k, label) => { const ws = (p.bestBy[k] || []).filter(b => b.mult >= 1.1), n = p.formats[k].n;
    const kind = label === 'Shorts' ? 'Shorts' : 'longform';
    const why = n < 6 ? `Only ${n} ${label === 'Shorts' ? (n === 1 ? 'Short' : 'Shorts') : 'longform video' + (n === 1 ? '' : 's')} so far, too few to tell. HookLine uses the niche's ${kind} times until it has 6.`
      : `No time stands out yet: no day and time has 2 or more of your ${label === 'Shorts' ? 'Shorts' : 'longform videos'} doing better than usual. HookLine uses the niche's ${kind} times for now.`;
    return ws.length ? `<p class="lr-sub">${label}</p>${rows(ws)}` : n ? `<p class="lr-sub">${label}</p><p class="note" style="margin:2px 0 4px">${why}</p>` : ''; };
  const winHTML = p.bestBy ? fmtWins('short', 'Shorts') + fmtWins('long', 'Longform') : rows(p.best.filter(b => b.mult >= 1.1));
  const best = winHTML ? `<div class="lr-sec"><h5>Your best posting times</h5>${winHTML}<p class="note" style="margin:6px 0 0">From your own videos, in your time zone (${esc(TZ)})${p.bestBy ? '' : ', Shorts and longform together. Press Relearn to split them'}.</p></div>` : '';
  const f = p.formats, fl = (k, l) => f[k].n ? `<div class="lr-kv"><span>${l} <span class="note">(${f[k].n} videos)</span></span><span class="v">${esc(num(f[k].medViews))} typical views${f[k].retention ? `, ${f[k].retention}% viewed` : ''}</span></div>` : '';
  const fm = f.short.n || f.long.n ? `<div class="lr-sec"><h5>Shorts and longform</h5>${fl('short', 'Shorts')}${fl('long', 'Longform')}</div>` : '';
  const c = p.cadence, rh = [c.perWeek ? `About ${c.perWeek >= 1 ? Math.round(c.perWeek) : c.perWeek} upload${c.perWeek >= 1.5 ? 's' : ''} a week` : '', c.daysSinceLast != null ? `last one ${c.daysSinceLast < 1 ? 'today' : Math.round(c.daysSinceLast) + ' day' + (Math.round(c.daysSinceLast) === 1 ? '' : 's') + ' ago'}` : '', c.nextScheduled ? `next scheduled ${fmtWhen(c.nextScheduled)}` : 'nothing scheduled on YouTube'].filter(Boolean).join(', ');
  return `<div class="panel learned"><div class="panel-h"><span>What HookLine learned</span><span class="num">From ${p.studied || p.n} videos</span></div>
    <div class="lr-sec"><p class="lr-niche">${esc(p.niche || 'Niche not clear yet')}</p>${p.focus ? `<p class="note" style="margin:4px 0 0">${esc(p.focus)}</p>` : ''}${p.niche ? `<button class="btn sm" style="margin-top:10px" data-act="q" data-q="${esc(p.niche)}">${ic('scan')}Scan this niche</button>` : ''}</div>
    ${pills}${rules}${recent}${drv}${best}${fm}
    <div class="lr-sec"><h5>Upload rhythm</h5><p style="margin:0;font-size:13px">${esc(rh.charAt(0).toUpperCase() + rh.slice(1))}.</p></div>
    <div class="lr-foot"><span class="note">${p.confidence === 'high' ? 'Plenty of videos to learn from.' : p.confidence === 'medium' ? 'Good start. It gets sharper with every upload.' : 'Early read: only a few videos so far.'} Updated ${esc(ago)}.</span>${busy === 'refresh' ? '<button class="btn sm" disabled><span class="spin"></span>Relearning…</button>' : `<button class="btn sm ghost" data-act="hi-refresh" title="Re-reads the channel's latest 50 videos and its analytics">${ic('refresh')}Relearn</button>`}</div></div>`;
}

function breakoutsHTML(ch, d) {
  const b = d ? d.profile.breakouts : [];
  if (!b.length) return '';
  return `<div class="panel"><div class="panel-h"><span>Breakouts</span><span class="num">Beat your usual views</span></div>
    <div class="linklist">${b.map(v => `<button data-act="vid-edit" data-ch="${esc(ch.id)}" data-id="${esc(v.id)}"><img class="bo-th" src="${esc(v.thumb)}" alt="" referrerpolicy="no-referrer"><span class="t"><b>${esc(v.title)}</b><span>${esc(xUsual(v.mult))}, ${esc(num(v.views))} views, ${v.isShort ? 'Short' : 'longform'}</span></span>${ic('edit')}</button>`).join('')}</div></div>`;
}

// Which channel a saved pack belongs to: the one it was planned for, uploaded to, or written from.
// Packs saved before HookLine recorded a channel belong to the first linked channel if it was the only one linked
// back then; otherwise nobody knows, so they're "none" until the person picks a channel for them.
function packCh(p) {
  const chs = homeChannels(), known = id => id && chs.some(c => c.id === id);
  const rec = [p.ch, p.youtube && p.youtube.channelId, p.learned && p.learned.channelId].filter(Boolean);
  if (rec.length) return rec.find(known) || null;
  if (chs.length === 1) return chs[0].id;
  const by = [...chs].sort((a, b) => (a.connectedAt || 0) - (b.connectedAt || 0));
  return by.length > 1 && by[1].connectedAt && p.at < by[1].connectedAt ? by[0].id : null;
}
// The channel picked on Home, shared with Saved.
const learnedNiche = id => id ? ((HI.data[id] || LS.get('hi:' + id, null) || {}).profile || {}).niche || '' : '';
// The one channel picker, in the header. Every page works on the picked channel.
function pickCh(id) {
  const was = (curCh() || {}).id; HI.ch = id; LS.set('homeCh', id); SV.none = false;
  // A Studio niche that came from the last channel follows the switch; one the person typed stays.
  if (was !== id && learnedNiche(id) && (!ST.niche || ST.niche === learnedNiche(was))) { ST.niche = learnedNiche(id); syncStudioForm(); }
  renderChPick(); renderSavedCount();
  const v = (location.hash.replace('#', '') || 'home').split(/[/?]/)[0];
  if (v === 'home') renderHome(); else if (v === 'saved') renderSaved(); else if (v === 'calendar') renderCalendar();
  else if (v === 'channels' && CH.open && CH.open !== id) { CH.open = id; renderChannels(); }
}
function renderChPick() {
  const w = $('#chWrap'), chs = homeChannels(), c = curCh(); if (!w) return;
  w.hidden = chs.length < 2; if (w.hidden) return;
  $('#chBtn').setAttribute('aria-label', `Channel: ${c.title}. Switch channel`);
  $('#chBtn').innerHTML = `${avatar(c, 32)}<b>${esc(c.title)}</b><span class="cv">${ic('chev')}</span>`;
}
function toggleChMenu(open) {
  const m = $('#chMenu'), b = $('#chBtn'); if (!m) return;
  const show = open == null ? m.hidden : open, cur = curCh();
  if (show) m.innerHTML = `<div class="um-sec first"><span class="lbl">Channel</span>${homeChannels().map(c => `<button type="button" role="menuitemradio" class="acc" aria-checked="${c.id === cur.id}" data-pick="${esc(c.id)}">${avatar(c, 36)}<span class="t"><b>${esc(c.title)}</b><span>${esc(subsTxt(c))}</span></span>${c.id === cur.id ? ic('check') : ''}</button>`).join('')}</div>
    <div class="um-sec"><a role="menuitem" class="acc" href="#channels" data-chall>${ic('user')}<span class="t"><b>Manage channels</b></span></a></div>`;
  m.hidden = !show; b.setAttribute('aria-expanded', String(show));
  if (show) setTimeout(() => (m.querySelector('[aria-checked=true]') || m.querySelector('button'))?.focus(), 0);
}
document.addEventListener('click', e => {
  if (e.target.closest('#chBtn')) { toggleChMenu(); return; }
  const p = e.target.closest('[data-pick]');
  if (p) { pickCh(p.dataset.pick); toggleChMenu(false); $('#chBtn').focus(); return; }
  if (e.target.closest('[data-chall]')) CH.open = null;
  if (!e.target.closest('#chMenu') || e.target.closest('[data-chall]')) toggleChMenu(false);
});
document.addEventListener('keydown', e => {
  const m = $('#chMenu'); if (!m || m.hidden) return;
  if (e.key === 'Escape') { toggleChMenu(false); $('#chBtn').focus(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const l = [...m.querySelectorAll('.acc')], i = l.indexOf(document.activeElement); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); e.preventDefault(); }
});
const curCh = () => { const chs = homeChannels(); return chs.find(c => c.id === HI.ch) || chs[0] || null; };
function comingHTML(ch, chs) {
  // Only this channel's packs. Packs not tied to a channel show only when one channel is linked.
  const now = Date.now(), mine = p => { const c = packCh(p); return c ? c === ch.id : chs.length === 1; };
  const up = SAVED.filter(p => p.postAt && p.postAt > now - 36e5 && mine(p)).sort((a, b) => a.postAt - b.postAt).slice(0, 4);
  return `<div class="panel"><div class="panel-h"><span>Coming up</span><a href="#calendar">Calendar</a></div>
    ${up.length ? `<div class="linklist">${up.map(p => `<button data-act="open-saved" data-id="${esc(p.id)}"><span class="t"><b>${esc(p.titles?.[0] || p.idea?.name || 'Untitled')}</b><span>${esc(fmtWhen(p.postAt))}, ${p.fmt === 'long' ? 'longform' : 'Short'}</span></span>${ic('chev')}</button>`).join('')}</div>`
      : `<p class="note" style="margin:0">Nothing planned for ${esc(ch.title)} yet. Press Plan it on one of today's ideas and it lands on your calendar.</p>`}</div>`;
}

function renderHomeChannel(o, chs) {
  const ch = chs.find(c => c.id === HI.ch) || chs[0]; HI.ch = ch.id;
  if (!HI.data[ch.id]) { const c = LS.get('hi:' + ch.id, null); if (c && c.profile) HI.data[ch.id] = c; }
  const d = HI.data[ch.id], busy = HI.busy[ch.id], err = HI.err[ch.id];
  const today = (S.me && S.me.day ? S.me.day : HLP.dayKey(new Date(), TZ)).replace(/^d/, '');
  // A profile cached from before the server learned only from posted and scheduled videos is fetched again.
  const need = hasFeat('learn4') ? 4 : hasFeat('learn3') ? 3 : 0, stale = d && (d.profile?.v || 0) < need;
  if (!busy && !err && (!d || stale || d.daily?.day !== today || Date.now() - (d.profile?.at || 0) > 20 * 36e5) && !HI.fetched?.[ch.id]) { (HI.fetched = HI.fetched || {})[ch.id] = 1; loadInsights(ch.id); }
  if (!CH.ov[ch.id]) loadOv(ch.id);
  const strip = `<div class="hc-strip">${avatar(ch, 40)}<div class="t"><b>${esc(ch.title)}</b><span>${esc(subsTxt(ch))}${d ? `, learned from ${d.profile.studied || d.profile.n} videos` : ''}</span></div></div>`;
  const usage = S.me ? `<div class="panel"><div class="panel-h"><span>${S.me.unlimited ? 'Usage (admin, no limits)' : esc(planInfo().name) + ' plan usage'}</span>${S.me.unlimited ? '' : '<a href="#plans">Plans</a>'}</div><div class="meters">${Object.keys(HLP.METERS).map(k => meterHTML(k)).join('')}</div></div>` : '';
  o.innerHTML = `${strip}<div class="home-grid"><div class="stack">${todayHTML(ch, d, busy, err)}${pulseHTML(ch)}${breakoutsHTML(ch, d)}</div>
    <div class="stack">${learnedHTML(ch, d, busy)}${comingHTML(ch, chs)}${usage}</div></div>`;
}

/* ---------- acting on an idea ---------- */
const ideaAngle = x => `Make this exact video idea: "${x.title}". Opening line: "${x.hook}". Keep the title close to this one.${x.rides ? ` It rides what's working in "${x.rides.title}" (${x.rides.views} views, ${x.rides.ageDays} days old): take its format or hook, never its characters or title.` : ''}`;
function writeIdea(i) {
  const d = HI.data[HI.ch], x = d && d.daily.ideas[+i]; if (!x) return;
  ST.niche = d.profile.niche || ST.niche; ST.fmt = x.format; ST.angle = ideaAngle(x); ST.ideaTitle = x.title; ST.forCh = HI.ch;
  go('studio'); syncStudioForm(); generate();
}
async function planIdea(i, btn) {
  const d = HI.data[HI.ch], x = d && d.daily.ideas[+i]; if (!x) return;
  const niche = d.profile.niche || ST.niche; if (!niche) { toast('HookLine hasn\'t worked out this channel\'s niche yet'); return; }
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Planning…';
  try {
    const scan = SCAN && SCAN.q.toLowerCase() === niche.toLowerCase() && Date.now() - SCAN.at < 6 * 36e5 ? SCAN : await getScan(niche, 30, false);
    const p = prof(), A = analyze(scan);
    const own = (d.profile.bestBy ? d.profile.bestBy[x.format] || [] : []).filter(b => b.mult >= 1.1), best = own.length ? own : (A.F[x.format] || A.F.all).heat.best;
    const sl = planSlots({ days: p.days, hour: p.hour ?? 18, span: 21, best, fmt: x.format })[0];
    if (!sl) { toast('Every slot in the next 3 weeks is taken. Open the calendar to make room.'); return; }
    const c = { ...context(scan, x.format, niche), days: p.days, hour: p.hour ?? 18, chan: p.chan || d.profile.channel.title };
    let base = null, mode = 'formula';
    if (aiReady() && (unlimited() || left('packs') > 0)) {
      try { const r = await aiPacks([c], [], ideaAngle(x), HI.ch); base = r.find(y => y.format === x.format) || r[0]; if (base && base.titles.length && base.idea.name) mode = 'ai'; else base = null; }
      catch (e) { if (e.status !== 402) toast(`${aiName()} couldn't write it, so the template engine was used`); }
    }
    if (!base) base = formula(c);
    base = { ...base, titles: [x.title, ...base.titles.filter(t => t !== x.title)].slice(0, 5) };
    const pack = buildPack(c, base, { mode, at: Date.now(), slot: { at: sl.at, when: fmtWhen(sl.at), label: 'Content calendar', cadence: true }, id: Date.now() + '-idea-' + x.format });
    pack.ch = HI.ch; // this channel's plan: shows under its Coming up, never another channel's
    if (!(await savePack(pack))) return;
    const k = c.days.length ? 'cadence:' + c.chan.toLowerCase() : 'booked:' + niche.toLowerCase() + '|' + x.format;
    LS.set(k, [...LS.get(k, []), sl.at]);
    x.planned = sl.at; LS.set('hi:' + HI.ch, d); refreshMe().then(renderUsage);
    toast('Planned for ' + fmtWhen(sl.at));
  } catch (e) { if (e.status !== 402) toast(e.message); }
  finally { if (onHome()) renderHome(); }
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'hi-more') loadInsights(HI.ch, { more: true });
  else if (a === 'hi-refresh') loadInsights(HI.ch, { refresh: true });
  else if (a === 'hi-retry') { HI.err[HI.ch] = null; loadInsights(HI.ch); }
  else if (a === 'hi-write') writeIdea(t.dataset.i);
  else if (a === 'hi-plan') planIdea(t.dataset.i, t);
  else if (a === 'hi-open-ch') { CH.open = HI.ch; }
});

/* ---------- plans and billing ---------- */
let BILL_IV = LS.get('billiv', 'month');
const priceHTML = (p, iv) => p.price.month === 0 ? `<div class="price"><b>$0</b><span>forever</span></div>`
  : iv === 'year' ? `<div class="price"><b>$${p.price.year}</b><span>a year, about $${(p.price.year / 12).toFixed(2)} a month</span></div>` : `<div class="price"><b>$${p.price.month}</b><span>a month</span></div>`;
function plansHTML(where) {
  const cur = where === 'app' && S.mode === 'server' && S.me ? S.me.plan : null;
  return HLP.ORDER.map(id => {
    const p = HLP.PLANS[id], isCur = cur === id;
    let cta;
    if (where === 'welcome') cta = `<button class="btn${p.recommended ? ' pri' : ''} wide" data-auth="signup" data-intent="${id}">${id === 'free' ? 'Start free' : 'Start with ' + p.name}</button>`;
    else if (S.mode !== 'server') cta = `<button class="btn wide" disabled>Available when billing is live</button>`;
    else if (S.me && S.me.unlimited) cta = `<button class="btn wide" disabled>Included with your admin access</button>`;
    else if (isCur) cta = id === 'free' ? `<button class="btn wide" disabled>Your plan</button>` : testPlan() ? `<button class="btn wide" data-act="sample-cancel">Cancel test plan</button>` : `<button class="btn wide" data-act="portal">Manage billing</button>`;
    else if (id === 'free') cta = testPlan() ? `<button class="btn wide" data-act="sample-cancel">Switch to Free</button>` : `<button class="btn wide" data-act="portal">Switch to Free</button>`;
    else cta = `<button class="btn${p.recommended || cur === 'creator' ? ' pri' : ''} wide" data-act="checkout" data-plan="${id}" data-iv="${BILL_IV}">${cur && cur !== 'free' ? 'Switch to ' : 'Upgrade to '}${p.name}</button>`;
    return `<article class="plan${isCur ? ' cur' : p.recommended && !cur ? ' rec' : ''}"><h3>${p.name}${isCur ? '<span class="tag cur">Your plan</span>' : p.recommended ? '<span class="tag">Recommended</span>' : ''}</h3>
      <p class="note" style="margin:-6px 0 0">${esc(p.tagline)}</p>${priceHTML(p, BILL_IV)}
      <ul>${p.features.map(f => `<li>${ic('check')}<span>${esc(f)}</span></li>`).join('')}</ul>${cta}</article>`;
  }).join('');
}
const sampleMode = () => S.mode === 'server' && S.me && S.me.server && S.me.server.sampleCheckout;
const testPlan = () => S.me && S.me.billing && S.me.billing.sample && S.me.billing.status === 'active';
function renderPlans() {
  $$('[data-bill-toggle] button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.iv === BILL_IV)));
  const w = $('#wPlans'); if (w) w.innerHTML = plansHTML('welcome');
  const a = $('#appPlans'); if (a) a.innerHTML = plansHTML('app');
  const n = $('#plansNote');
  if (n) n.textContent = S.mode !== 'server' ? 'Plans and billing switch on when the HookLine server is live. Right now HookLine runs in direct mode with the owner\'s keys.'
    : S.me && S.me.unlimited ? 'You have admin access, so every limit is off.' : `You're on ${planInfo().name}${testPlan() ? ' (test plan)' : ''}. New niche scans reset every night; everything else resets on the 1st.`;
  const t = $('#plansTest');
  if (t) t.innerHTML = sampleMode() && !(S.me && S.me.unlimited) ? `<div class="test-note">${ic('info')}<p><b>Test payments are on.</b> Upgrading opens a test checkout. Pay with the card <span class="num">4242 4242 4242 4242</span>, any future date and any 3 digits. Nothing is charged, and a test plan lasts 7 days.</p></div>` : '';
}
async function checkout(plan, iv) {
  if (S.mode !== 'server') { toast('Billing isn\'t live yet'); return; }
  toast(sampleMode() ? 'Opening test checkout…' : 'Opening secure checkout…');
  try { const r = await api('/api/billing/checkout', { plan, interval: iv }); location.href = r.url; }
  catch (e) { toast(e.message); }
}
async function portal() {
  if (S.mode !== 'server') { toast('Billing isn\'t live yet'); return; }
  toast('Opening billing…');
  try { const r = await api('/api/billing/portal', {}); location.href = r.url; } catch (e) { toast(e.message); }
}

/* ---------- AI connections ---------- */
const TOOL_HELP = [['scan_niche', 'Scan a niche: trending, breakouts, post times, keywords, title patterns'], ['get_breakouts', 'Videos beating their channel\'s size'], ['get_best_post_times', 'The heat map\'s best windows, in your time zone'],
  ['analyze_video', 'Stats, tags, description and thumbnails for any link'], ['breakdown_video', 'AI breakdown of why a video worked'], ['niche_brief', 'AI brief of a niche'], ['generate_content_pack', 'Write a pack and save it to your planner'],
  ['list_saved_packs', 'Your saved packs with status and post time'], ['get_saved_pack', 'Everything in one pack'], ['update_pack', 'Change status or post time'], ['list_channels', 'Your linked YouTube channels'], ['get_channel_stats', 'A channel\'s last 28 days and recent uploads'],
  ['get_channel_insights', 'What HookLine learned about your channel, and today\'s 3 ideas'], ['check_channel_setup', 'Your channel setup score, gaps and the fixes HookLine wrote'],
  ['suggest_video_metadata', 'AI titles, description and tags for one of your videos'], ['update_video_details', 'Edit a video\'s title, description, tags, category, playlists, visibility or post time'],
  ['upload_video', 'Upload a finished video with its title, description, tags and post time'], ['finish_video_upload', 'Finish an upload and move its pack to scheduled or posted'], ['set_video_thumbnail', 'Set a video\'s custom thumbnail'], ['get_usage', 'Your plan and what\'s left']];
let NEWTOK = null;
async function renderConnections() {
  const o = $('#connOut');
  if (S.mode !== 'server') {
    o.innerHTML = `<div class="panel" style="max-width:720px"><h3 style="font-size:17px;margin-bottom:8px">AI connections switch on with the HookLine server</h3><p class="note">Claude, ChatGPT and other AI tools connect through HookLine's server, which signs them in to your account and keeps them inside your plan. ${isAdmin() ? 'Deploy it with the steps in docs/LAUNCH.md, then paste its address into v2/config.js.' : 'It isn\'t deployed yet.'}</p></div>`;
    return;
  }
  o.innerHTML = '<p class="status"><span class="spin"></span>Loading your connections…</p>';
  let c;
  try { c = await api('/api/connections'); } catch (e) { o.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
  const url = c.mcpUrl;
  // The live server's own tool list, so this page always matches what AI tools see. Our wording where we have it.
  const help = new Map(TOOL_HELP), tools = Array.isArray(c.tools) && c.tools.length ? c.tools.map(t => [t.name, help.get(t.name) || t.title || '']) : TOOL_HELP;
  o.innerHTML = `<div class="conn-grid"><div class="stack">
    <div class="panel"><div class="panel-h"><span>Connector address</span></div>
      <div class="urlbox"><code>${esc(url)}</code><button class="btn sm" data-act="copy" data-c="${clip(url)}">${ic('copy')}Copy</button></div>
      <p class="note" style="margin:10px 0 0">Paste this into your AI tool. It opens HookLine so you can sign in and press Allow. Everything it does uses your ${esc(planInfo().name)} plan.</p>
      <div class="howto">
        <details open><summary>Claude</summary><ol><li>Add a custom connector and paste the address above.</li><li>Claude opens HookLine: sign in if asked, then press Allow.</li><li>Ask: “Use HookLine to scan stickman animation and write me a Short.”</li></ol></details>
        <details><summary>ChatGPT</summary><ol><li>Create a custom connector with the address above and choose OAuth sign-in.</li><li>Sign in to HookLine when ChatGPT opens it, then press Allow.</li></ol></details>
        <details><summary>Claude Code</summary><pre class="code">claude mcp add --transport http hookline ${esc(url)}</pre><ol><li>Then run <code>/mcp</code> in Claude Code and pick hookline to sign in.</li></ol></details>
        <details><summary>Other tools and scripts</summary><ol><li>Create a personal token on the right.</li><li>Send it as a header: <code>Authorization: Bearer hlp_…</code></li></ol><pre class="code">{
  "mcpServers": {
    "hookline": {
      "url": "${esc(url)}",
      "headers": { "Authorization": "Bearer YOUR_TOKEN" }
    }
  }
}</pre></details>
      </div></div>
    <div class="panel"><div class="panel-h"><span>What AI tools can do</span><span class="num dim">${tools.length} tools</span></div><div class="tool-list">${tools.map(([n, d]) => `<div><code>${n}</code><span>${esc(d)}</span></div>`).join('')}</div></div>
  </div><div class="stack">
    <div class="panel"><div class="panel-h"><span>Connected apps</span></div>${c.apps.length ? c.apps.map(a => `<div class="item"><div><b>${esc(a.name)}</b><span>Connected ${esc(new Date(a.createdAt).toLocaleDateString())}${a.lastUsed ? ', last used ' + esc(since((Date.now() - a.lastUsed) / 36e5)) : ''}</span></div><button class="btn sm danger" data-act="rm-app" data-id="${esc(a.id)}">Remove</button></div>`).join('') : '<p class="note" style="margin:0">No apps yet. Add the connector address to your AI tool to see it here.</p>'}</div>
    <div class="panel"><div class="panel-h"><span>Personal tokens</span></div><p class="note" style="margin-top:-6px">For tools that take a header instead of a sign-in. A token works like your password: keep it private.</p>
      ${NEWTOK ? `<div class="newtok"><b>Copy your new token now. It won't be shown again.</b><div class="urlbox"><code>${esc(NEWTOK.token)}</code><button class="btn sm" data-act="copy" data-c="${clip(NEWTOK.token)}">${ic('copy')}Copy</button></div></div>` : ''}
      <form class="keyrow" id="tokForm" autocomplete="off"><input id="tokName" maxlength="60" placeholder="Name, for example Claude Code" aria-label="Token name"><button class="btn" type="submit">${ic('key')}Create</button></form>
      <div style="margin-top:8px">${c.tokens.map(t => `<div class="item"><div><b>${esc(t.name)}</b><span><span class="num">${esc(t.prefix)}…</span>, created ${esc(new Date(t.createdAt).toLocaleDateString())}${t.lastUsed ? ', last used ' + esc(since((Date.now() - t.lastUsed) / 36e5)) : ''}</span></div><button class="btn sm danger" data-act="rm-token" data-id="${esc(t.id)}">Delete</button></div>`).join('')}</div></div>
  </div></div>`;
  NEWTOK = null;
}

/* ---------- OAuth consent (an AI tool asked to connect) ---------- */
async function renderConsent(id) {
  const o = $('#consentOut');
  if (S.mode !== 'server') { o.innerHTML = '<div class="panel"><h2>Connections aren\'t live yet</h2><p class="note">The HookLine server isn\'t deployed, so AI tools can\'t connect.</p></div>'; return; }
  o.innerHTML = '<p class="status"><span class="spin"></span>Checking the request…</p>';
  try {
    const r = await api('/api/oauth/request/' + encodeURIComponent(id));
    o.innerHTML = `<div class="panel"><div class="from"><span class="tally"></span><span>Signed in as ${esc(S.user.email)}</span></div>
      <h2>Allow ${esc(r.clientName)} to use HookLine?</h2>
      <p>${esc(r.clientName)} will be able to:</p>
      <ul><li>Scan niches and read trending videos, breakouts and post times</li><li>Analyze YouTube videos and write AI briefs and breakdowns</li><li>Write content packs and save them to your library</li><li>Change the status and post time of your saved packs</li><li>See your plan and what's left this month</li></ul>
      <p class="note">It can't see your password or payment details. Everything it does counts toward your ${esc(planInfo().name)} plan. You'll go back to <b>${esc(r.redirectHost)}</b>. Remove it anytime under AI connections.</p>
      <div class="row"><button class="btn" data-act="consent" data-id="${esc(id)}" data-allow="0">Don't allow</button><button class="btn pri" data-act="consent" data-id="${esc(id)}" data-allow="1">Allow</button></div></div>`;
  } catch (e) { o.innerHTML = `<div class="panel"><h2>This request can't be used</h2><p class="note">${esc(e.message)}</p><a class="btn" href="#home">Go to HookLine</a></div>`; }
}
async function consent(id, allow, btn) {
  btn.disabled = true;
  try { const r = await api('/api/oauth/approve', { id, allow }); $('#consentOut').innerHTML = `<div class="panel"><h2>${allow ? 'Connected' : 'Not connected'}</h2><p class="note">Taking you back…</p></div>`; location.href = r.redirect; }
  catch (e) { btn.disabled = false; toast(e.message); }
}

/* ---------- account ---------- */
async function renderAccount() {
  const o = $('#acctOut'), u = S.user, me = S.me;
  if (!u) return;
  const p = planInfo(), b = me && me.billing;
  const opt = (v, l, cur) => `<option value="${v}"${cur === v ? ' selected' : ''}>${esc(l)}</option>`;
  const regions = ['US', 'GB', 'CA', 'AU', 'IN', 'PH', 'DE', 'FR', 'BR', 'MX', 'ES', 'JP'], langs = [['en', 'English'], ['es', 'Spanish'], ['pt', 'Portuguese'], ['fr', 'French'], ['de', 'German'], ['hi', 'Hindi'], ['ja', 'Japanese']];
  o.innerHTML = `<div class="acct">
    <nav class="panel phone-only linklist" aria-label="More"><a href="#connections"><span class="t"><b>AI connections</b><span>Use HookLine from Claude, ChatGPT and other tools</span></span>${ic('chev')}</a><a href="#plans"><span class="t"><b>Plans</b><span>${S.mode === 'server' ? 'You\'re on ' + esc(p.name) : 'Compare plans'}</span></span>${ic('chev')}</a></nav>
    <div class="panel"><h3>Profile</h3><dl class="kv"><dt>Email</dt><dd>${esc(u.email)}</dd><dt>Plan</dt><dd>${S.mode === 'direct' ? 'Direct mode (owner keys)' : me && me.unlimited ? 'Admin, no limits' : esc(p.name)}</dd><dt>Time zone</dt><dd>${esc(TZ)}</dd></dl>
      <div class="row" style="margin-top:14px"><button class="btn" data-act="signout">Sign out</button><a class="btn ghost" href="privacy.html" target="_blank">Privacy</a><a class="btn ghost" href="terms.html" target="_blank">Terms</a></div></div>
    <div class="panel" id="billing"><h3>Plan and billing</h3>${S.mode === 'server' && me ? `<div class="meters" style="margin-bottom:16px">${Object.keys(HLP.METERS).map(k => meterHTML(k)).join('')}</div>
      ${b && b.sample && b.status === 'active' ? `<p class="note">Test plan from the test checkout. It ends on ${esc(new Date(b.periodEnd).toLocaleDateString())}, and nothing was charged.</p>` : b ? `<p class="note">${b.status === 'active' || b.status === 'trialing' ? `${b.cancelAtPeriodEnd ? 'Ends' : 'Renews'} on ${esc(new Date(b.periodEnd).toLocaleDateString())}, billed ${b.interval === 'year' ? 'yearly' : 'monthly'}.` : b.status === 'past_due' ? 'Your last payment didn\'t go through. Update your card to keep your plan.' : 'No active subscription.'}</p>` : ''}
      <div class="row">${me.unlimited ? '<span class="note">Admin access: no limits.</span>' : `<a class="btn${p.id === 'free' ? ' pri' : ''}" href="#plans">${p.id === 'free' ? 'Upgrade' : 'Change plan'}</a>${testPlan() ? '<button class="btn" data-act="sample-cancel">Cancel test plan</button>' : b && b.status && !b.sample ? '<button class="btn" data-act="portal">Manage billing</button>' : ''}`}</div>`
      : `<p class="note" style="margin:0">Billing switches on when the HookLine server is live. Until then there are no limits and nothing to pay.</p>`}</div>
    <div class="panel"><h3>Research settings</h3><div class="grid2"><label>Region<select id="setRegion">${regions.map(r => opt(r, r, cfg.region)).join('')}</select></label><label>Language<select id="setLang">${langs.map(([v, l]) => opt(v, l, cfg.lang)).join('')}</select></label></div>
      <p class="note" style="margin:10px 0 0">Scans search YouTube in this region and language. Times show in ${esc(TZ)}.</p></div>
    <div class="panel"><h3>Channel profiles</h3>${ST.profiles.map((x, i) => `<div class="item"><div><b>${esc(x.chan || 'Profile ' + (i + 1))}</b><span>${x.days.length ? esc([...x.days].sort().map(d => DAYS[d]).join(', ') + ' at ' + hr(x.hour, true)) : 'No schedule'}</span></div>${ST.profiles.length > 1 ? `<button class="btn sm danger" data-act="rm-profile" data-id="${esc(x.id)}">Delete</button>` : ''}</div>`).join('')}
      <p class="note" style="margin:10px 0 0">${maxProfiles() > 1 ? `Your plan keeps up to ${maxProfiles()} profiles. Add and switch them under “Your channel” in the Studio.` : 'Creator and Studio keep several channel profiles, each with its own topic and upload schedule.'}</p></div>
    ${isAdmin() ? `<div class="panel" id="adminBox"><h3>Admin</h3><p class="note" id="srvStatus">${S.mode === 'server' ? `Server ${esc(me?.server?.version || '')} is live. Payments ${me?.server?.payments ? 'on' : 'off'}.${me?.quotaToday ? ` YouTube today: <span class="num">${esc(num(me.quotaToday.used))}</span> of ${esc(num(me.quotaToday.limit))} units.` : ''}` : 'Direct mode: the server isn\'t connected, so the app uses the shared keys below.'}</p>
      ${S.mode === 'direct' ? `<div class="form" style="margin-top:10px"><label>YouTube Data API key<input id="fbYt" type="password" autocomplete="off" spellcheck="false" value="${esc(cfg.key)}" placeholder="AIza…"></label><label>Gemini API key<input id="fbGem" type="password" autocomplete="off" spellcheck="false" value="${esc(cfg.gkey)}" placeholder="AQ.… or AIza…"></label><div class="row"><button class="btn sm" data-act="keys-show">Show</button><button class="btn sm pri" data-act="keys-save">Save keys</button><span class="note" id="keysOut"></span></div></div>` : ''}
      <h3 style="margin-top:20px">People</h3><p class="note">Change access or give someone a plan without billing.</p><div id="teamList"><p class="note">Loading…</p></div></div>` : ''}
    <div class="panel"><h3>This device</h3><div class="row"><button class="btn sm" data-act="clear-cache">Clear cached scans</button></div><p class="note" style="margin:10px 0 0">On iPhone, tap Share, then Add to Home Screen so HookLine opens like an app.</p></div>
  </div>`;
  if (isAdmin()) loadTeam();
  if (location.hash.startsWith('#billing')) setTimeout(() => $('#billing')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
}
async function loadTeam() {
  const o = $('#teamList'); if (!o) return;
  try {
    const order = { pending: 0, admin: 1, member: 2, user: 3, blocked: 4 };
    const us = (await FB.api.users()).sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9));
    const roles = { user: 'User', member: 'Team (v1)', admin: 'Admin', pending: 'Pending', blocked: 'Blocked' };
    o.innerHTML = us.map(x => `<div class="member"><div><b>${esc(x.email || x.uid)}</b><span>${esc(roles[x.role] || x.role)}${x.uid === S.user.uid ? ', you' : ''}${x.billing?.sample && x.billing?.status === 'active' ? ', test plan' : x.billing?.status === 'active' ? ', paying' : ''}</span></div>${x.uid === S.user.uid ? '<span></span><span></span>' : `<select data-uid="${esc(x.uid)}" data-field="role" aria-label="Access for ${esc(x.email)}">${Object.keys(roles).map(r => `<option value="${r}"${x.role === r ? ' selected' : ''}>${roles[r]}</option>`).join('')}</select>
      <select data-uid="${esc(x.uid)}" data-field="plan" aria-label="Plan for ${esc(x.email)}">${HLP.ORDER.map(id => `<option value="${id}"${(x.plan || 'free') === id ? ' selected' : ''}>${HLP.PLANS[id].name}</option>`).join('')}</select>`}</div>`).join('') || '<p class="note">No accounts yet.</p>';
  } catch (e) { o.innerHTML = `<p class="note">${esc(e.message)}</p>`; }
}

/* ---------- channels: link YouTube channels, see their numbers, upload and schedule ---------- */
// Works like vidIQ's "Link your channel": Google sign-in, pick the channel, allow every box, come back.
const CH = { list: null, max: 1, configured: true, open: null, ov: {}, err: '', busy: false };
const UPL = { active: 0 };
const YT_TERMS = 'https://www.youtube.com/t/terms', G_PRIVACY = 'https://policies.google.com/privacy', G_PERMS = 'https://myaccount.google.com/permissions';
const CATS = [['1', 'Film & Animation'], ['20', 'Gaming'], ['24', 'Entertainment'], ['23', 'Comedy'], ['27', 'Education'], ['22', 'People & Blogs'], ['26', 'Howto & Style'], ['28', 'Science & Technology'], ['10', 'Music'], ['17', 'Sports']];
const YT_ERR = {
  denied: 'You didn\'t allow access on Google\'s screen, so nothing was linked.',
  scopes: 'Google only passed on some of the permissions. Link again and tick every box on Google\'s screen.',
  nochannel: 'That Google account has no YouTube channel. Link again and pick the account or channel you post from.',
  limit: 'Your plan\'s channel limit is full. Upgrade, or unlink a channel first.',
  expired: 'That sign-in took too long. Link the channel again.',
  state: 'That sign-in link wasn\'t valid. Link the channel again.',
  google: 'Google didn\'t finish the sign-in. Try linking again.',
  taken: 'That YouTube channel is already linked to a different HookLine account. Sign in to HookLine with that account, or unlink it there first. If Google showed someone else\'s account, pick your own on Google\'s screen.'
};
const chById = id => (CH.list || []).find(c => c.id === id);
const mb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(0.1, n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + ' MB';
const avatar = (c, size = 44) => c.thumb ? `<img class="ch-av" src="${esc(c.thumb)}" alt="" width="${size}" height="${size}" referrerpolicy="no-referrer">` : `<span class="ch-av ph" style="width:${size}px;height:${size}px">${esc((c.title || '?').slice(0, 1))}</span>`;
const subsTxt = c => c.hiddenSubs || c.subs == null ? 'Subscribers hidden' : num(c.subs) + ' subscribers';
const consentNote = () => `<p class="note fine">Linking a channel means you agree to the <a href="${YT_TERMS}" target="_blank" rel="noopener">YouTube Terms of Service</a>. <a href="${G_PRIVACY}" target="_blank" rel="noopener">Google's Privacy Policy</a> and <a href="privacy.html" target="_blank">HookLine's privacy policy</a> explain how your data is used. You can unlink a channel here at any time, or remove HookLine in your <a href="${G_PERMS}" target="_blank" rel="noopener">Google account permissions</a>.</p>`;

async function loadChannels(force) {
  if (S.mode !== 'server') return;
  if (CH.list && !force) return;
  try {
    const r = await api('/api/youtube/channels'); CH.list = r.channels; renderChPick(); renderSavedCount(); CH.max = r.max; CH.configured = r.configured; CH.err = '';
    (r.removed || []).forEach(c => toast(`${c.title} was removed from this account: it's linked to a different HookLine account.`));
  }
  catch (e) { CH.err = e.message; CH.list = CH.list || []; }
}

// Reads ?yt=connected|reconnected|error&ch=&reason= that Google's round trip leaves on #channels.
function channelReturn(raw) {
  const m = /[?](.*)$/.exec(raw || ''); if (!m) return;
  const p = new URLSearchParams(m[1]); if (!p.get('yt')) return;
  history.replaceState(null, '', location.pathname + location.search + '#channels');
  if (p.get('yt') === 'error') { CH.err = YT_ERR[p.get('reason')] || YT_ERR.google; CH.open = null; }
  else {
    const id = p.get('ch'); CH.err = ''; CH.open = id; CH.list = null; delete CH.ov[id]; toast(p.get('yt') === 'reconnected' ? 'Channel reconnected' : 'Channel linked');
    // Start learning the channel right away, and make it the one Home shows.
    if (id) { HI.ch = id; LS.set('homeCh', id); renderChPick(); delete HI.data[id]; LS.del('hi:' + id); if (HI.fetched) delete HI.fetched[id]; if (hasFeat('insights')) loadInsights(id, { refresh: true }); }
  }
}

async function renderChannels() {
  const o = $('#chOut'); if (!o) return;
  if (S.mode !== 'server') {
    o.innerHTML = `<div class="empty"><h3>Linking channels needs the HookLine server</h3><p>Once the server is live, every HookLine account can link its own YouTube channels here, see their numbers, and upload and schedule videos from a saved pack.</p></div>`;
    return;
  }
  if (!CH.list) { o.innerHTML = '<p class="status"><span class="spin"></span>Loading your channels…</p>'; await loadChannels(); }
  if (CH.open && chById(CH.open)) return renderChannel(CH.open);
  CH.open = null;
  const L = CH.list, full = L.length >= CH.max;
  const err = CH.err ? `<div class="err" role="alert">${esc(CH.err)}</div>` : '';
  if (!CH.configured) { o.innerHTML = `${err}<div class="empty"><h3>Channel linking is almost ready</h3><p>The server is live, but its Google sign-in for YouTube isn't set up yet. Once it is, the Link a channel button appears here.</p></div>`; return; }
  if (!L.length) {
    o.innerHTML = `${err}<div class="link-hero panel">
      <div class="lh-txt"><h3>Link your YouTube channel</h3>
      <p>HookLine reads your channel's numbers and uploads and schedules your videos, straight from a saved pack.</p>
      <ol class="lh-steps"><li>Sign in with the Google account your channel lives on.</li><li>Pick the channel on Google's list.</li><li>Tick every box and press Allow.</li></ol>
      <button class="btn pri lg" data-act="ch-link">${ic('play')}Link a YouTube channel</button>
      ${consentNote()}</div></div>`;
    return;
  }
  o.innerHTML = `${err}<div class="panel ch-list">${L.map(c => `<div class="ch-row">
      ${avatar(c)}<div class="ch-t"><b>${esc(c.title)}</b><span>${esc(c.handle ? c.handle + ', ' : '')}${esc(subsTxt(c))}, ${esc(num(c.videos || 0))} videos</span>
      ${c.status === 'reauth' ? '<span class="badge off">HookLine lost access. Reconnect it</span>' : ''}</div>
      <div class="ch-acts">${c.status === 'reauth' ? `<button class="btn sm pri" data-act="ch-link" data-re="${esc(c.id)}">Reconnect</button>` : `<button class="btn sm" data-act="ch-open" data-id="${esc(c.id)}">Open</button>`}
      <button class="btn sm ghost danger" data-act="ch-unlink" data-id="${esc(c.id)}">Unlink</button></div></div>`).join('')}</div>
    <div class="ch-more"><button class="btn" data-act="ch-link"${full ? ' disabled' : ''}>${ic('plus')}Link another channel</button>
      <span class="note">${L.length} of ${CH.max} linked on your plan${full && planInfo().id !== 'studio' && !unlimited() ? '. <a href="#plans">Upgrade for more</a>' : ''}</span></div>
    ${consentNote()}`;
}

function viewsChart(days) {
  if (!days || !days.length) return '<p class="note">No views in the last 28 days yet.</p>';
  const W = 560, H = 140, gap = 3, bw = (W - gap * (days.length - 1)) / days.length, m = Math.max(1, ...days.map(d => d.views));
  const best = days.reduce((a, d, i) => d.views > days[a].views ? i : a, 0);
  const dl = s => new Date(s + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `<svg class="vchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Views per day, highest ${esc(num(days[best].views))} on ${esc(dl(days[best].d))}">
    ${days.map((d, i) => { const h = Math.max(2, d.views / m * H); return `<rect x="${(i * (bw + gap)).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="3" class="${i === best ? 'pk' : ''}"><title>${esc(dl(d.d))}: ${esc(num(d.views))} views</title></rect>`; }).join('')}
</svg><div class="vchart-x"><span>${esc(dl(days[0].d))}</span><span>${esc(dl(days.at(-1).d))}</span></div>
    <p class="note" style="margin:6px 0 0">Best day: <b class="num">${esc(num(days[best].views))}</b> views on ${esc(dl(days[best].d))}</p>`;
}
const vState = v => {
  if (v.publishAt && Date.parse(v.publishAt) > Date.now()) return `<span class="badge trend">Scheduled</span><span>${esc(fmtWhen(Date.parse(v.publishAt)))}</span>`;
  if (v.upload !== 'processed' && v.upload !== 'uploaded') return `<span class="badge off">${esc(v.upload)}</span>`;
  return `<span class="badge${v.privacy === 'public' ? ' on' : ''}">${{ public: 'Public', private: 'Private', unlisted: 'Unlisted' }[v.privacy] || esc(v.privacy)}</span>`;
};

// Uploads filter: which kinds show in "Recent and scheduled uploads". Unlisted is off by default; the choice is
// remembered on this browser.
const VKINDS = [['public', 'Public'], ['scheduled', 'Scheduled'], ['private', 'Private'], ['unlisted', 'Unlisted']];
const vKind = v => v.publishAt && Date.parse(v.publishAt) > Date.now() ? 'scheduled' : v.privacy === 'public' || v.privacy === 'unlisted' ? v.privacy : 'private';
const vFilter = () => ({ public: true, scheduled: true, private: true, unlisted: false, ...LS.get('vidFilter', {}) });
function vidsHTML(id) {
  const ov = CH.ov[id]; if (!ov) return '';
  const now = Date.now(), f = vFilter();
  const all = [...ov.videos].sort((x, y) => { const sx = x.publishAt && Date.parse(x.publishAt) > now, sy = y.publishAt && Date.parse(y.publishAt) > now; return sx !== sy ? (sx ? -1 : 1) : sx ? Date.parse(x.publishAt) - Date.parse(y.publishAt) : 0; });
  if (!all.length) return `<p class="note">No uploads yet. Press Upload video to send your first one.</p>`;
  const count = k => all.filter(v => vKind(v) === k).length, vids = all.filter(v => f[vKind(v)]);
  const chips = VKINDS.filter(([k]) => count(k)).map(([k, l]) => `<button class="chip" data-act="vf" data-k="${k}" aria-pressed="${f[k] ? 'true' : 'false'}">${l}<small>${count(k)}</small></button>`).join('');
  return `<div class="vfilter" role="group" aria-label="Show uploads">${chips}</div>
    ${vids.length ? `<div class="ch-vids">${vids.map(v => `<div class="lrow">
        <div class="th"><img loading="lazy" src="${esc(v.thumb)}" alt=""><span class="d">${clock(v.dur)}</span></div>
        <div><b>${esc(v.title)}</b><div class="meta">${vState(v)}<span>${v.isShort ? 'Short' : 'Long'}</span>${v.privacy === 'public' ? `<span class="num">${esc(num(v.views))} views</span><span>${esc(posted(v.publishedAt))}</span>` : ''}</div></div>
        <div class="acts"><button class="btn sm" data-act="vid-edit" data-ch="${esc(id)}" data-id="${esc(v.id)}" aria-label="Edit ${esc(v.title)}">${ic('edit')}Edit</button>${v.privacy === 'public' ? `<button class="btn sm ghost" data-act="analyze" data-id="${esc(v.id)}">Analyze</button>` : ''}</div></div>`).join('')}</div>`
      : `<p class="note" style="margin:10px 0 0">Nothing to show with these filters. Turn one on above.</p>`}`;
}

async function renderChannel(id, fresh) {
  const o = $('#chOut'), c = chById(id); if (!c) { CH.open = null; return renderChannels(); }
  const head = `<div class="ch-head"><button class="btn sm ghost" data-act="ch-back">${ic('back')}All channels</button></div>
    <div class="ch-top">${avatar(c, 56)}<div class="ch-t"><h3>${esc(c.title)}</h3><span>${esc(c.handle ? c.handle + ', ' : '')}${esc(subsTxt(c))}</span></div>
    <div class="ch-acts"><a class="btn sm" href="https://www.youtube.com/channel/${esc(c.id)}" target="_blank" rel="noopener">${ic('ext')}YouTube</a><button class="btn sm" data-act="ch-refresh" data-id="${esc(c.id)}">${ic('refresh')}Refresh</button><button class="btn sm" data-act="ch-cal">${ic('cal')}Calendar</button><button class="btn sm pri" data-act="ch-upload" data-id="${esc(c.id)}">${ic('upload')}Upload video</button></div></div>`;
  let ov = CH.ov[id];
  if (!ov || fresh) {
    o.innerHTML = head + '<p class="status"><span class="spin"></span>Reading the channel from YouTube…</p>';
    try { ov = CH.ov[id] = await api('/api/youtube/channels/' + encodeURIComponent(id) + (fresh ? '?fresh=1' : '')); }
    catch (e) {
      if (e.code === 'reauth') { c.status = 'reauth'; o.innerHTML = head + `<div class="err" role="alert">${esc(e.message)}</div><button class="btn pri" data-act="ch-link" data-re="${esc(id)}">Reconnect ${esc(c.title)}</button>`; return; }
      o.innerHTML = head + `<div class="err" role="alert">${esc(e.message)}</div>`; return;
    }
    Object.assign(c, ov.channel);
  }
  const a = ov.analytics, now = Date.now();
  const net = a ? a.subsGained - a.subsLost : 0;
  const kpis = a ? `<div class="kpis">
      <div class="kpi"><b>${esc(num(a.views))}</b><span>views, last 28 days</span></div>
      <div class="kpi"><b>${esc(num(Math.round(a.minutes / 60)))}</b><span>watch hours, 28 days</span></div>
      <div class="kpi"><b>${net > 0 ? '+' : ''}${esc(num(net))}</b><span>subscribers, 28 days</span></div>
      <div class="kpi"><b>${Math.floor(a.avgViewSec / 60)}:${String(a.avgViewSec % 60).padStart(2, '0')}</b><span>average view</span></div></div>`
    : `<p class="note">YouTube Analytics didn't answer for this channel, so only the public numbers show.</p>`;
  if (hasFeat('audit')) loadLastAudit(id);
  o.innerHTML = head + kpis + (hasFeat('audit') ? `<div id="chAudit" class="ch-audit">${auditHTML(id)}</div>` : '') + `<div class="ch-grid">
    <div class="panel"><div class="panel-h"><span>Views per day</span><span class="num">last 28 days</span></div>${a ? viewsChart(a.days) : '<p class="note">No analytics yet.</p>'}</div>
    <div class="panel"><div class="panel-h"><span>Recent and scheduled uploads</span><span class="num">${ov.cached ? 'updated ' + since((now - ov.at) / 36e5) : 'just updated'}</span></div>
      <div id="chVids">${vidsHTML(id)}</div></div></div>`;
}

/* ---------- linking ---------- */
async function linkChannel(btn, reconnect) {
  if (btn) btn.disabled = true;
  try { const r = await api('/api/youtube/connect', reconnect ? { reconnect } : {}); location.assign(r.url); }
  catch (e) { if (btn) btn.disabled = false; if (e.status !== 402) { CH.err = e.message; renderChannels(); } }
}
async function unlinkChannel(id) {
  const c = chById(id); if (!c) return;
  if (!confirm(`Unlink ${c.title}? HookLine loses access to it right away and deletes what it stored about it. Videos on YouTube stay as they are.`)) return;
  try { await api('/api/youtube/channels/' + encodeURIComponent(id), undefined, 'DELETE'); CH.list = CH.list.filter(x => x.id !== id); renderChPick(); renderSavedCount(); delete CH.ov[id]; CH.open = null; toast('Unlinked'); renderChannels(); }
  catch (e) { toast(e.message); }
}

/* ---------- upload and schedule ---------- */
const nextHour = () => { const d = new Date(Date.now() + 2 * 36e5); d.setMinutes(0, 0, 0); return +d; };
function uploadSheet({ channelId, pack } = {}) {
  const L = (CH.list || []).filter(c => c.status !== 'reauth');
  if (!L.length) { go('channels'); toast('Link a YouTube channel first'); return; }
  const own = pack && packCh(pack), ch = L.find(c => c.id === (channelId || own || (curCh() || {}).id)) || L[0];
  const at = pack && pack.postAt && pack.postAt > Date.now() + 15 * 6e4 ? pack.postAt : nextHour();
  const tagsOut = pack ? (pack.hashtags || []).filter(h => !String(pack.description || '').toLowerCase().includes(String(h).toLowerCase())) : [];
  const desc = pack ? [pack.description, tagsOut.join(' ')].filter(Boolean).join('\n\n') : '';
  openSheet(`<form class="sheet-in form" id="upForm" data-pack="${esc(pack ? pack.id : '')}">
    <div class="sheet-hd"><h2>Upload to YouTube</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
    ${L.length > 1 ? `<label>Channel<select id="upCh">${L.map(c => `<option value="${esc(c.id)}"${c.id === ch.id ? ' selected' : ''}>${esc(c.title)}</option>`).join('')}</select></label>` : `<input type="hidden" id="upCh" value="${esc(ch.id)}"><p class="up-ch">${avatar(ch, 32)}<span>${esc(ch.title)}</span></p>`}
    <div class="ed-cols has-media" id="upCols"><div class="ed-media">
    <label>Video file<input type="file" id="upFile" accept="video/*" required></label>
    <div class="ed-player empty" id="upPrev"><p>Your video plays here once you pick the file.</p></div><div class="ed-meta" id="upMeta"></div></div>
    <div class="ed-main">
    <label><span class="lbl-row">Title<span class="cnt" id="upTitleN"></span></span><input id="upTitle" maxlength="100" required value="${esc(pack ? (pack.titles || [])[0] || pack.idea?.name || '' : '')}"></label>
    <label>Description<textarea id="upDesc" rows="8">${esc(desc)}</textarea></label>
    <label>Tags, separated by commas<input id="upTags" value="${esc(pack ? (pack.tags || []).join(', ') : '')}"></label>
    </div><div class="ed-side">
    <div class="grid2"><label>When<select id="upWhen"><option value="schedule">Schedule</option><option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public now</option></select></label>
      <label id="upAtWrap">Post time (${esc(TZ)})<input type="datetime-local" id="upAt" value="${toLocalInput(at)}"></label></div>
    <div class="grid2"><label>Category<select id="upCat">${CATS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></label>
      <label>Thumbnail (JPG or PNG, optional)<input type="file" id="upThumb" accept="image/jpeg,image/png"></label></div>
    <fieldset class="aud"><legend class="lbl">Is it made for kids?</legend>
      <label class="check"><input type="radio" name="upKids" value="0" checked>No, it's not made for kids</label>
      <label class="check"><input type="radio" name="upKids" value="1">Yes, it's made for kids</label></fieldset>
    <label class="check"><input type="checkbox" id="upSynth">It has realistic altered or AI-made content that viewers could mistake for real</label>
    </div></div>
    <div class="sheet-foot"><div id="upProg" hidden><div class="meter"><div class="mh"><span id="upStep">Uploading</span><b id="upPct">0%</b></div><div class="track"><i id="upBar" style="width:0"></i></div></div></div>
    <div id="upErr"></div>
    <div class="row"><button class="btn pri lg" id="upGo">${ic('upload')}Upload</button><span class="note">${unlimited() ? '' : esc(Math.max(0, left('uploads'))) + ' uploads left this month'}</span></div></div>
  </form>`, { wide: true });
  const syncWhen = () => { $('#upAtWrap').hidden = $('#upWhen').value !== 'schedule'; $('#upGo').lastChild.textContent = $('#upWhen').value === 'schedule' ? 'Upload and schedule' : 'Upload'; };
  const syncN = () => { $('#upTitleN').textContent = $('#upTitle').value.length + '/100'; };
  $('#upWhen').addEventListener('change', syncWhen); $('#upTitle').addEventListener('input', syncN); syncWhen(); syncN();
  $('#upFile').addEventListener('change', previewUpload);
}
// Plays the picked file right in the sheet (nothing is uploaded until Upload is pressed).
let upURL = null;
function previewUpload() {
  const f = $('#upFile').files[0], box = $('#upPrev'), meta = $('#upMeta'); if (!box) return;
  meta.innerHTML = f ? `<b>${esc(f.name)}</b><span class="note">${esc(mb(f.size))}</span>` : '';
  if (upURL) { URL.revokeObjectURL(upURL); upURL = null; }
  if (!f) { box.className = 'ed-player empty'; box.innerHTML = '<p>Your video plays here once you pick the file.</p>'; return; }
  upURL = URL.createObjectURL(f);
  box.className = 'ed-player'; box.innerHTML = `<video src="${upURL}" controls playsinline preload="metadata"></video>`;
  const vid = box.querySelector('video');
  vid.addEventListener('loadedmetadata', () => { const tall = vid.videoHeight > vid.videoWidth, sec = Math.round(vid.duration || 0);
    meta.innerHTML = `<b>${esc(f.name)}</b><span class="note">${tall ? 'Vertical' : 'Horizontal'}, ${vid.videoWidth}×${vid.videoHeight}, ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}, ${esc(mb(f.size))}</span>`; box.classList.toggle('short', tall); $('#upCols').classList.toggle('is-short', tall); });
  vid.addEventListener('error', () => { box.className = 'ed-player empty'; box.innerHTML = `<p>This browser can't preview ${esc(f.name)}, but it can still be uploaded.</p>`; });
}

function xhrPut(url, body, headers, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    if (onProgress) x.upload.onprogress = e => onProgress(e.loaded);
    x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch {} resolve({ status: x.status, json: j, range: /^range:/im.test(x.getAllResponseHeaders()) ? x.getResponseHeader('range') : null }); };
    x.onerror = () => { const e = new Error('network'); e.network = true; reject(e); };
    x.send(body);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Sends the file in chunks: straight to YouTube when the browser can, through HookLine when it can't.
async function sendFile(file, up, onProgress) {
  const total = file.size, endOf = r => r ? +String(r).split('-').pop() + 1 : 0;
  let off = 0, relay = false, tries = 0;
  const direct = (blob, range, prog) => xhrPut(up.uploadUrl, blob, { 'Content-Range': range }, prog).then(r => {
    if (r.status === 200 || r.status === 201) return { done: true, videoId: r.json && r.json.id };
    if (r.status === 308) return { done: false, range: r.range, known: r.range != null };
    const e = new Error((r.json && r.json.error && r.json.error.message) || 'YouTube stopped the upload (' + r.status + ').'); e.status = r.status; throw e;
  });
  const viaHL = async (blob, range, prog) => {
    const t = await FB.api.token();
    const r = await xhrPut(API + '/api/youtube/uploads/' + up.uploadId + '/chunk', blob || new Blob([]), { authorization: 'Bearer ' + t, 'Content-Type': 'application/octet-stream', 'Content-Range': range }, prog);
    if (r.status >= 400) { const e = new Error((r.json && r.json.message) || 'Upload failed (' + r.status + ').'); e.status = r.status; throw e; }
    return { ...r.json, known: true };
  };
  while (true) {
    const end = Math.min(off + up.chunk, total) - 1, range = `bytes ${off}-${end}/${total}`;
    let r;
    try { r = await (relay ? viaHL : direct)(file.slice(off, end + 1), range, n => onProgress(off + n)); tries = 0; }
    catch (e) {
      if (e.network && !relay && off === 0) { relay = true; continue; }
      if (e.status && e.status < 500 && e.status !== 408 && e.status !== 429) throw e;
      if (++tries > 5) throw new Error('The connection kept dropping. Check your signal and try again.');
      await sleep(1500 * tries);
      try { const s = await viaHL(null, `bytes */${total}`); relay = true; if (s.done) return s.videoId; off = endOf(s.range); } catch { /* try the chunk again */ }
      continue;
    }
    if (r.done) return r.videoId;
    if (!r.known) { // the browser can't read YouTube's Range header: ask through HookLine where it got to
      const s = await viaHL(null, `bytes */${total}`); relay = true;
      if (s.done) return s.videoId; off = endOf(s.range); continue;
    }
    off = endOf(r.range);
  }
}
async function apiRaw(path, blob, type) {
  const t = await FB.api.token();
  const r = await fetch(API + path, { method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': type }, body: blob });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.message || 'HookLine error ' + r.status); e.code = j.error; throw e; }
  return j;
}
async function runUpload(form) {
  const file = $('#upFile').files[0], thumb = $('#upThumb').files[0], err = $('#upErr');
  err.innerHTML = '';
  const fail = m => { err.innerHTML = `<div class="err" role="alert">${esc(m)}</div>`; };
  if (!file) return fail('Pick the video file to upload.');
  if (thumb && thumb.size > 2 * 1024 * 1024) return fail('The thumbnail must be under 2 MB.');
  const when = $('#upWhen').value, chId = $('#upCh').value, packId = form.dataset.pack;
  const body = { title: $('#upTitle').value, description: $('#upDesc').value, tags: $('#upTags').value.split(',').map(s => s.trim()).filter(Boolean),
    categoryId: $('#upCat').value, madeForKids: form.querySelector('[name=upKids]:checked').value === '1', synthetic: $('#upSynth').checked,
    size: file.size, mime: file.type || 'video/mp4', packId };
  if (when === 'schedule') { const t = +new Date($('#upAt').value); if (!t) return fail('Pick a post time.'); body.publishAt = new Date(t).toISOString(); } else body.privacy = when;
  const go = $('#upGo'); go.disabled = true; $$('#upForm input, #upForm select, #upForm textarea').forEach(x => x.disabled = true);
  $('#upProg').hidden = false; UPL.active++;
  const bar = $('#upBar'), pct = $('#upPct'), step = $('#upStep');
  const show = n => { const p = Math.min(100, n / file.size * 100); bar.style.width = p.toFixed(1) + '%'; pct.textContent = Math.floor(p) + '%'; step.textContent = `Uploading ${mb(n)} of ${mb(file.size)}`; };
  try {
    step.textContent = 'Opening the upload on YouTube';
    const up = await api('/api/youtube/channels/' + encodeURIComponent(chId) + '/uploads', body);
    const videoId = await sendFile(file, up, show);
    step.textContent = 'Checking it on YouTube'; pct.textContent = '100%';
    const done = await api('/api/youtube/uploads/' + up.uploadId + '/done', { videoId });
    let thumbNote = '';
    if (thumb) { step.textContent = 'Setting the thumbnail'; try { await apiRaw(`/api/youtube/channels/${encodeURIComponent(chId)}/videos/${videoId}/thumbnail`, thumb, thumb.type); } catch (e) { thumbNote = e.message; } }
    if (packId) await updatePack(packId, { status: done.publishAt ? 'scheduled' : 'posted', postAt: done.publishAt ? Date.parse(done.publishAt) : Date.now(), youtube: { videoId, channelId: chId, publishAt: done.publishAt || null } });
    delete CH.ov[chId]; refreshMe();
    const c = chById(chId);
    $('#sheetBody').innerHTML = `<div class="sheet-in"><div class="sheet-hd"><h2>${done.publishAt ? 'Scheduled' : 'Uploaded'}</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
      <p>${done.publishAt ? `“${esc(body.title)}” goes live on ${esc(c ? c.title : 'your channel')} ${esc(fmtWhen(Date.parse(done.publishAt)))}.` : `“${esc(body.title)}” is on ${esc(c ? c.title : 'your channel')} as ${esc(done.privacy)}.`} YouTube may take a few minutes to finish processing it.</p>
      ${thumbNote ? `<div class="err">${esc(thumbNote)}</div>` : ''}
      <div class="row"><a class="btn pri" href="${esc(done.studioUrl)}" target="_blank" rel="noopener">${ic('ext')}Open in YouTube Studio</a><button class="btn" data-act="sheet-close">Done</button></div></div>`;
    toast(done.publishAt ? 'Scheduled on YouTube' : 'Uploaded to YouTube');
    if (location.hash.startsWith('#channels')) renderChannels();
    if (packId && location.hash.startsWith('#studio')) renderPacks();
  } catch (e) {
    fail(e.message); go.disabled = false; $$('#upForm input, #upForm select, #upForm textarea').forEach(x => x.disabled = false); $('#upProg').hidden = true;
  } finally { UPL.active--; }
}
window.addEventListener('beforeunload', e => { if (UPL.active) { e.preventDefault(); e.returnValue = ''; } });

const ALL_CATS = [['1', 'Film & Animation'], ['2', 'Autos & Vehicles'], ['10', 'Music'], ['15', 'Pets & Animals'], ['17', 'Sports'], ['19', 'Travel & Events'], ['20', 'Gaming'], ['22', 'People & Blogs'], ['23', 'Comedy'], ['24', 'Entertainment'], ['25', 'News & Politics'], ['26', 'Howto & Style'], ['27', 'Education'], ['28', 'Science & Technology'], ['29', 'Nonprofits & Activism']];
const ED = { ch: '', vid: '', d: null, ai: null };
const bytes = s => new TextEncoder().encode(s).length;
// Edit a video already on YouTube: title, description, tags, category, playlists, visibility or post time,
// thumbnail, with Gemini suggestions built from what's breaking out in its niche right now.
async function editSheet(chId, vid) {
  ED.ch = chId; ED.vid = vid; ED.d = null; ED.ai = null;
  openSheet(`<div class="sheet-in"><div class="sheet-hd"><h2>Edit video</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div><p class="status"><span class="spin"></span>Loading the video from YouTube…</p></div>`, { wide: true });
  try { ED.d = await api(`/api/youtube/channels/${encodeURIComponent(chId)}/videos/${encodeURIComponent(vid)}`); }
  catch (e) {
    // An older server without the details route: still allow the title and post time.
    const ov = CH.ov[chId] && CH.ov[chId].videos.find(x => x.id === vid);
    if (e.status === 404 && /^Not found\.?$/.test(e.message) && ov) { ED.d = { video: { ...ov, description: '' }, playlists: [], legacy: true }; if (ED.ch === chId && ED.vid === vid) editForm(); return; }
    $('#sheetBody').innerHTML = `<div class="sheet-in"><div class="sheet-hd"><h2>Edit video</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div><div class="err">${esc(e.message)}</div></div>`; return; }
  if (ED.ch !== chId || ED.vid !== vid) return;
  editForm();
}
function editForm() {
  const v = ED.d.video, pls = ED.d.playlists, now = Date.now(), sched = v.publishAt && Date.parse(v.publishAt) > now, live = v.privacy === 'public';
  const when = sched ? 'schedule' : v.privacy;
  $('#sheetBody').innerHTML = `<form class="sheet-in form ed" id="vidForm">
    <div class="sheet-hd"><h2>Edit video</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
    <div class="ed-cols has-media${v.isShort ? ' is-short' : ''}"><div class="ed-media">${edPlayer(v)}
      <div class="ed-meta"><b>${esc(v.title)}</b><span class="note">${live ? esc(num(v.views)) + ' views, posted ' + esc(posted(v.publishedAt)) : sched ? 'Scheduled for ' + esc(fmtWhen(Date.parse(v.publishAt))) : v.privacy === 'unlisted' ? 'Unlisted' : 'Private'}</span></div></div>
    <div class="ed-main">
    <label><span class="lbl-row">Title<span class="cnt" id="edTitleN"></span></span><input id="edTitle" maxlength="100" value="${esc(v.title)}"></label>
    ${ED.d.legacy ? '' : `<label><span class="lbl-row">Description<span class="cnt" id="edDescN"></span></span><textarea id="edDesc" rows="9">${esc(v.description)}</textarea></label>
    <label><span class="lbl-row">Tags, separated by commas<span class="cnt" id="edTagsN"></span></span><input id="edTags" value="${esc((v.tags || []).join(', '))}"></label>`}
    </div><div class="ed-side">
    ${ED.d.legacy ? '<div class="test-note">' + ic('info') + '<p>The HookLine server needs its latest update before you can edit the description, tags, category and playlists or get AI suggestions here. You can still change the title and post time.</p></div>' : `<div class="ai-box" id="edAi">${aiBoxHTML()}</div>`}
    <div class="grid2"${ED.d.legacy ? ' data-legacy' : ''}><label${ED.d.legacy ? ' hidden' : ''}>Category<select id="edCat">${ALL_CATS.map(([id, l]) => `<option value="${id}"${id === String(v.categoryId) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label>Visibility<select id="edWhen">${live ? '' : `<option value="schedule"${when === 'schedule' ? ' selected' : ''}>Schedule</option>`}<option value="private"${when === 'private' ? ' selected' : ''}>Private</option><option value="unlisted"${when === 'unlisted' ? ' selected' : ''}>Unlisted</option><option value="public"${when === 'public' ? ' selected' : ''}>Public${live ? '' : ' now'}</option></select></label></div>
    <label id="edAtWrap">Post time (${esc(TZ)})<input type="datetime-local" id="edAt" value="${toLocalInput(sched ? Date.parse(v.publishAt) : nextHour())}"></label>
    ${ED.d.legacy ? '' : pls.length ? `<fieldset class="pl-pick"><legend class="lbl">Playlists</legend>${pls.map(l => `<label class="check"><input type="checkbox" name="edPl" value="${esc(l.id)}"${l.has ? ' checked' : ''}>${esc(l.title)} <span class="note">${esc(num(l.count))} videos</span></label>`).join('')}</fieldset>` : '<p class="note">This channel has no playlists yet. Make one in YouTube Studio and it shows here.</p>'}
    ${ED.d.legacy ? '' : '<label>New thumbnail (JPG or PNG under 2 MB, optional)<input type="file" id="edThumb" accept="image/jpeg,image/png"></label>'}
    </div></div>
    <div class="sheet-foot"><div id="vdErr"></div>
    <div class="row"><button class="btn pri" id="vdGo">Save to YouTube</button><a class="btn ghost" href="https://studio.youtube.com/video/${esc(ED.vid)}/edit" target="_blank" rel="noopener">${ic('ext')}YouTube Studio</a></div></div></form>`;
  const sync = () => {
    $('#edAtWrap').hidden = $('#edWhen').value !== 'schedule';
    $('#edTitleN').textContent = $('#edTitle').value.length + '/100';
    if (ED.d.legacy) return;
    const b = bytes($('#edDesc').value); $('#edDescN').textContent = num(b) + '/5,000'; $('#edDescN').classList.toggle('over', b > 5000);
    const tl = $('#edTags').value.split(',').map(x => x.trim()).filter(Boolean).join(',').length; $('#edTagsN').textContent = tl + '/500'; $('#edTagsN').classList.toggle('over', tl > 500);
  };
  hookPlayer();
  ['edWhen', 'edTitle', 'edDesc', 'edTags'].forEach(id => { const el = $('#' + id); if (el) el.addEventListener('input', sync); }); $('#edWhen').addEventListener('change', sync); sync();
}
// The video itself, playable in the sheet. Public videos use YouTube's privacy-enhanced player; private,
// unlisted and scheduled ones use the regular player so the owner's YouTube sign-in can play them.
function edPlayer(v) {
  const host = v.privacy === 'public' && !(v.publishAt && Date.parse(v.publishAt) > Date.now()) ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com';
  const src = `${host}/embed/${encodeURIComponent(v.id)}?rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
  return `<div class="ed-player${v.isShort ? ' short' : ''}" id="edPlayer"><iframe id="edYt" src="${esc(src)}" title="${esc('Play ' + v.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
}
// If YouTube says the video can't play in a page (private, not embeddable), show its thumbnail and a link instead.
function hookPlayer() {
  const attach = () => { const el = $('#edYt'); if (!el || !window.YT || !YT.Player) return; try { new YT.Player('edYt', { events: { onError: () => playerFallback() } }); } catch (e) { /* the plain player still works */ } };
  if (window.YT && YT.Player) return attach();
  const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { if (prev) prev(); attach(); };
  if (!document.querySelector('script[data-yt-api]')) { const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; sc.async = true; sc.dataset.ytApi = '1'; document.head.appendChild(sc); }
}
function playerFallback() {
  const box = $('#edPlayer'); if (!box || !ED.d) return; const v = ED.d.video;
  box.classList.add('off');
  box.innerHTML = `<img src="${esc(v.thumb)}" alt="" referrerpolicy="no-referrer"><div class="ed-off"><p>YouTube won't play ${v.privacy === 'public' ? 'this video' : 'a ' + esc(v.privacy) + ' video'} inside other pages.</p><a class="btn sm" href="https://studio.youtube.com/video/${esc(v.id)}/edit" target="_blank" rel="noopener">${ic('ext')}Watch in YouTube Studio</a></div>`;
}
function aiBoxHTML() {
  const a = ED.ai;
  if (!a) return `<div class="ai-head"><div><b>Better title, description and tags</b><p class="note">${esc(aiReady() ? aiName() : 'Gemini')} reads what's trending and breaking out in this video's niche, then suggests packaging. ${unlimited() ? '' : `Uses 1 AI brief (${esc(Math.max(0, left('insights')))} left).`}</p></div><button type="button" class="btn sm pri" data-act="ed-ai">${ic('studio')}Suggest</button></div>`;
  if (a.loading) return '<p class="status"><span class="spin"></span>Reading the niche and writing suggestions…</p>';
  if (a.err) return `<div class="err">${esc(a.err)}</div><button type="button" class="btn sm" data-act="ed-ai">Try again</button>`;
  const cat = ALL_CATS.find(([id]) => id === a.categoryId);
  return `<div class="ai-head"><div><b>Suggestions</b><p class="note">From what's breaking out in “${esc(a.niche)}” right now. Tap one to use it, then save.</p></div><button type="button" class="btn sm ghost" data-act="ed-ai">Again</button></div>
    <div class="sg-titles">${a.titles.map((t, i) => `<button type="button" class="sg-t" data-act="ed-use" data-k="title" data-i="${i}"><b>${esc(t.title)}</b><span>${esc(t.why)}</span></button>`).join('')}</div>
    <div class="sg-row"><span>Description written for this niche</span><button type="button" class="btn sm" data-act="ed-use" data-k="description">Use it</button></div>
    <div class="sg-row"><span>${a.tags.length} tags from the niche's keywords</span><button type="button" class="btn sm" data-act="ed-use" data-k="tags">Use them</button></div>
    ${cat && a.categoryId !== String(ED.d.video.categoryId) ? `<div class="sg-row"><span>Category: ${esc(cat[1])}${a.categoryWhy ? '. ' + esc(a.categoryWhy) : ''}</span><button type="button" class="btn sm" data-act="ed-use" data-k="category">Use it</button></div>` : ''}
    ${a.notes.length ? `<ul class="sg-notes">${a.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}`;
}
async function suggestVideo() {
  ED.ai = { loading: true }; $('#edAi').innerHTML = aiBoxHTML();
  try { ED.ai = await api(`/api/youtube/channels/${encodeURIComponent(ED.ch)}/videos/${encodeURIComponent(ED.vid)}/optimize`, {}); refreshMe().then(renderUsage); }
  catch (e) { ED.ai = e.status === 402 ? null : { err: e.message }; }
  const box = $('#edAi'); if (box) box.innerHTML = aiBoxHTML();
}
function useSuggestion(k, i) {
  const a = ED.ai; if (!a) return;
  const fire = id => $('#' + id).dispatchEvent(new Event('input'));
  if (k === 'title') { $('#edTitle').value = a.titles[+i].title; fire('edTitle'); }
  else if (k === 'description') { $('#edDesc').value = a.description; fire('edDesc'); }
  else if (k === 'tags') { $('#edTags').value = a.tags.join(', '); fire('edTags'); }
  else if (k === 'category') $('#edCat').value = a.categoryId;
  toast('Added. Press Save to YouTube when you\'re happy');
}
async function saveVideo(form) {
  const w = $('#edWhen').value, err = $('#vdErr');
  const legacy = ED.d.legacy, b = legacy ? { title: $('#edTitle').value } : { title: $('#edTitle').value, description: $('#edDesc').value, tags: $('#edTags').value.split(',').map(x => x.trim()).filter(Boolean), categoryId: $('#edCat').value };
  if (!legacy && $$('[name=edPl]').length) b.playlists = $$('[name=edPl]:checked').map(x => x.value);
  if (w === 'schedule') { const t = +new Date($('#edAt').value); if (!t) return; b.publishAt = new Date(t).toISOString(); } else { b.publishAt = null; b.privacy = w; }
  if (!legacy && bytes(b.description) > 5000) { err.innerHTML = '<div class="err">The description is over YouTube\'s 5,000 limit.</div>'; return; }
  const thumb = $('#edThumb') && $('#edThumb').files[0];
  if (thumb && thumb.size > 2 * 1024 * 1024) { err.innerHTML = '<div class="err">The thumbnail must be under 2 MB.</div>'; return; }
  const go = $('#vdGo'); go.disabled = true; go.textContent = 'Saving…'; err.innerHTML = '';
  try {
    await api(`/api/youtube/channels/${encodeURIComponent(ED.ch)}/videos/${encodeURIComponent(ED.vid)}`, b);
    let note = '';
    if (thumb) { try { await apiRaw(`/api/youtube/channels/${encodeURIComponent(ED.ch)}/videos/${ED.vid}/thumbnail`, thumb, thumb.type); } catch (e) { note = e.message; } }
    delete CH.ov[ED.ch];
    if (note) { err.innerHTML = `<div class="err">Saved, but the thumbnail didn't go through: ${esc(note)}</div>`; go.disabled = false; go.textContent = 'Save to YouTube'; }
    else { closeSheet(); toast('Saved on YouTube'); }
    if (location.hash.startsWith('#channels') && CH.open === ED.ch) renderChannel(ED.ch, true);
    if (location.hash.startsWith('#calendar')) { CAL.loaded = false; renderCalendar(); }
  } catch (e) { err.innerHTML = `<div class="err" role="alert">${esc(e.message)}</div>`; go.disabled = false; go.textContent = 'Save to YouTube'; }
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act, d = t.dataset;
  if (a === 'ch-link') linkChannel(t, d.re);
  else if (a === 'ch-open') { CH.open = d.id; pickCh(d.id); renderChannels(); window.scrollTo(0, 0); }
  else if (a === 'ch-back') { CH.open = null; renderChannels(); }
  else if (a === 'ch-refresh') renderChannel(d.id, true);
  else if (a === 'ch-unlink') unlinkChannel(d.id);
  else if (a === 'ch-upload') uploadSheet({ channelId: d.id });
  else if (a === 'vid-edit') editSheet(d.ch, d.id);
  else if (a === 'vf') { const f = vFilter(); f[d.k] = !f[d.k]; LS.set('vidFilter', f); if ($('#chVids') && CH.open) { $('#chVids').innerHTML = vidsHTML(CH.open); const b = $(`#chVids [data-act=vf][data-k="${d.k}"]`); if (b) b.focus(); } }
  else if (a === 'ed-ai') suggestVideo();
  else if (a === 'ed-use') useSuggestion(d.k, d.i);
  else if (a === 'ch-cal') go('calendar');
  else if (a === 'pack-upload') { const p = (ST.packs || []).find(x => x.id === d.id) || SAVED.find(x => x.id === d.id); loadChannels().then(() => uploadSheet({ pack: p })); }
});
document.addEventListener('submit', e => {
  if (e.target.id === 'upForm') { e.preventDefault(); runUpload(e.target); }
  else if (e.target.id === 'vidForm') { e.preventDefault(); saveVideo(e.target); }
});

/* ---------- channel setup check: find gaps in settings and playlists, fix them with one press ---------- */
const AU = { data: {}, busy: {}, err: {}, applying: {} };
const SEV = { high: 'Fix first', medium: 'Worth fixing', low: 'Small win' }, SEV_W = { high: 12, medium: 6, low: 2 };
const AREAS = [['settings', 'Channel settings'], ['playlists', 'Playlists'], ['videos', 'Videos']];
const COUNTRIES = [['US', 'United States'], ['GB', 'United Kingdom'], ['CA', 'Canada'], ['AU', 'Australia'], ['IN', 'India'], ['PH', 'Philippines'], ['NG', 'Nigeria'], ['ZA', 'South Africa'], ['IE', 'Ireland'], ['NZ', 'New Zealand'], ['DE', 'Germany'], ['FR', 'France'], ['ES', 'Spain'], ['IT', 'Italy'], ['NL', 'Netherlands'], ['MX', 'Mexico'], ['BR', 'Brazil'], ['AR', 'Argentina'], ['CO', 'Colombia'], ['JP', 'Japan'], ['KR', 'South Korea'], ['ID', 'Indonesia'], ['MY', 'Malaysia'], ['SG', 'Singapore'], ['AE', 'United Arab Emirates'], ['SA', 'Saudi Arabia'], ['TR', 'Turkey'], ['PL', 'Poland'], ['SE', 'Sweden'], ['PK', 'Pakistan']];
const LANG_NAMES = { en: 'English', es: 'Spanish', pt: 'Portuguese', fr: 'French', de: 'German', it: 'Italian', ja: 'Japanese', ko: 'Korean', hi: 'Hindi', id: 'Indonesian', ar: 'Arabic', ru: 'Russian', tr: 'Turkish', vi: 'Vietnamese', th: 'Thai', pl: 'Polish', nl: 'Dutch', tl: 'Filipino', 'zh-Hans': 'Chinese (Simplified)', 'zh-Hant': 'Chinese (Traditional)' };
const studioURL = id => `https://studio.youtube.com/channel/${encodeURIComponent(id)}/editing/profile`;

async function runAudit(id, fresh) {
  AU.busy[id] = true; AU.err[id] = null; paintAudit(id);
  try {
    const d = AU.data[id] = await api(`/api/youtube/channels/${encodeURIComponent(id)}/audit${fresh ? '?fresh=1' : ''}`); refreshMe().then(renderUsage);
    if (fresh || Date.now() - d.at < 6e4) { const open = d.findings.length - (d.pending || []).length; toast(`Check finished: ${open > 0 ? open + ' thing' + (open === 1 ? '' : 's') + ' to look at' : 'nothing left to fix'}`); }
  }
  catch (e) { if (e.status !== 402) AU.err[id] = e; }
  AU.busy[id] = false; paintAudit(id);
}
const SCANNING = '<p class="status au-scan"><span class="spin"></span>Reading your channel settings, every playlist and your latest 50 videos from YouTube…</p>';
// Opening a channel shows its last check for free (if there is one); Check again runs a new one.
async function loadLastAudit(id) {
  if (!hasFeat('audit3') || AU.data[id] || AU.busy[id] || AU.tried?.[id]) return;
  (AU.tried = AU.tried || {})[id] = 1;
  try { const d = await api(`/api/youtube/channels/${encodeURIComponent(id)}/audit?cached=1`); if (!d.none && !AU.data[id]) { AU.data[id] = d; paintAudit(id); } } catch (e) { /* show the intro */ }
}
function paintAudit(id) { const box = $('#chAudit'); if (box && CH.open === id) box.innerHTML = auditHTML(id); }

function auditHTML(id) {
  const d = AU.data[id], busy = AU.busy[id], err = AU.err[id];
  const cost = unlimited() ? '' : ` Uses 1 AI brief (${Math.max(0, left('insights'))} left).`;
  if (!d) return `<div class="panel au-intro"><div><b>Channel setup check</b><p class="note">HookLine checks your channel description, keywords, trailer, playlists and uploads for gaps, writes the fixes, and makes each change on YouTube when you press Apply.${cost}</p>
      ${err ? `<div class="err">${esc(err.message)}</div>` : ''}</div>
      ${busy ? '<button class="btn" disabled><span class="spin"></span>Checking…</button>' : `<button class="btn pri" data-act="au-run" data-id="${esc(id)}" data-fresh="1">${ic('studio')}Check my channel</button>`}</div>${busy ? SCANNING : ''}`;
  const open = d.fixes.filter(f => !f.done && f.kind !== 'studio'), ready = open.filter(f => f.input !== 'country');
  const fixHTML = f => fixCard(id, f);
  const used = new Set();
  const fixesOf = f => {
    if (['description', 'keywords', 'country', 'language', 'trailer'].includes(f.fix)) return d.fixes.filter(x => x.id === f.fix);
    if (f.fix === 'playlists') { if (used.has('pl')) return []; used.add('pl'); return d.fixes.filter(x => x.kind === 'plnew' || x.kind === 'pladd'); }
    if (f.fix === 'pldesc') return d.fixes.filter(x => x.kind === 'pldesc');
    if (f.fix === 'plpublic') return d.fixes.filter(x => x.kind === 'plpublic');
    if (f.fix === 'vcat') return d.fixes.filter(x => x.kind === 'vcat');
    if (f.fix === 'vtags') return d.fixes.filter(x => x.id === 'vtags_ai');
    if (f.fix === 'vdesc') return d.fixes.filter(x => x.id === 'vdesc_ai');
    return [];
  };
  const rows = d.findings.map(f => ({ f, fixes: fixesOf(f) }));
  const fixed = rows.filter(r => r.fixes.length && r.fixes.every(x => x.done));
  const liveScore = Math.min(100, d.score + fixed.reduce((s, r) => s + SEV_W[r.f.sev], 0));
  const passedHTML = area => { const ps = (d.passed || []).filter(p => p.area === area); return ps.length ? `<div class="au-pass"><span class="au-pass-h">Looks good</span><ul>${ps.map(p => `<li>${ic('check')}<span><b>${esc(p.title)}</b> ${esc(p.id === 'language' ? LANG_NAMES[p.detail] || p.detail : p.id === 'country' ? ((COUNTRIES.find(c => c[0] === p.detail) || [])[1] || p.detail) : p.detail)}</span></li>`).join('')}</ul></div>` : ''; };
  const groups = AREAS.map(([area, label]) => {
    const rs = rows.filter(r => r.f.area === area); if (!rs.length && !(d.passed || []).some(p => p.area === area)) return '';
    return `<div class="au-group"><h4>${label}</h4>${rs.map(({ f, fixes }) => {
      const extra = f.fix === 'studio' ? `<a class="btn sm" href="${studioURL(id)}" target="_blank" rel="noopener">${ic('ext')}Open YouTube Studio</a>` : '';
      const aiBtn = (f.fix === 'vtags' || f.fix === 'vdesc') && !fixes.length ? aiFixCard(id, d, f.fix) : '';
      const vids = (f.fix === 'vdesc' || f.fix === 'videos') && f.id === 'vdesc' && !fixes.length && d.videos.thinDesc.length ? `<p class="note au-or">Or open one and fix it with AI suggestions:</p><div class="linklist au-vids">${d.videos.thinDesc.map(v => `<button data-act="vid-edit" data-ch="${esc(id)}" data-id="${esc(v.id)}"><img class="bo-th" src="${esc(v.thumb)}" alt="" referrerpolicy="no-referrer"><span class="t"><b>${esc(v.title)}</b><span>Edit this video</span></span>${ic('edit')}</button>`).join('')}</div>` : '';
      const allDone = fixes.length && fixes.every(x => x.done), right = fixes.map(fixHTML).join('') + aiBtn + vids;
      return `<div class="au-f${allDone ? ' done' : ''}${right ? '' : ' solo'}"><div class="au-l"><div class="au-fh"><span class="au-sev ${allDone ? 'fixed' : f.sev}">${allDone ? 'Applied' : SEV[f.sev]}</span><b>${esc(f.title)}</b></div><p class="note">${esc(f.detail)}</p>${extra}</div>${right ? `<div class="au-r">${right}</div>` : ''}</div>`;
    }).join('')}${passedHTML(area)}</div>`;
  }).join('');
  const score = liveScore >= 85 ? 'good' : liveScore >= 60 ? 'ok' : 'low', left2 = d.findings.length - fixed.length;
  return `<div class="panel au">
    <div class="au-top"><div class="au-score ${score}" role="img" aria-label="Setup score ${liveScore} out of 100"><b>${liveScore}</b><span>of 100</span></div>
      <div class="au-sum"><b>Channel setup</b><p>${esc(d.summary)}</p><span class="note">${d.scanned ? `Read ${d.scanned.videos} videos and ${d.scanned.playlists} playlist${d.scanned.playlists === 1 ? '' : 's'}. ` : ''}${(d.passed || []).length ? `${(d.passed || []).length} checks passed, ` : ''}${left2 ? `${left2} thing${left2 === 1 ? '' : 's'} to look at` : 'all done'}${fixed.length ? `, ${fixed.length} applied` : ''}. Checked ${esc(since((Date.now() - d.at) / 36e5))}.</span></div>
      <div class="au-acts">${ready.length > 1 ? `<button class="btn pri" data-act="au-all" data-id="${esc(id)}"${AU.applying[id] ? ' disabled' : ''}>${AU.applying[id] === 'all' ? '<span class="spin"></span>Applying…' : `Apply all ${ready.length} fixes`}</button>` : ''}
        ${busy ? '<button class="btn" disabled><span class="spin"></span>Checking…</button>' : `<button class="btn ghost" data-act="au-run" data-id="${esc(id)}" data-fresh="1" title="${esc(cost.trim())}">${ic('refresh')}Check again</button>`}</div></div>
    ${busy ? SCANNING : ''}${err ? `<div class="err">${esc(err.message)}</div>` : ''}
    ${d.findings.length ? '' : '<p class="note" style="margin:14px 0 0">Nothing to fix. Here\'s everything HookLine checked.</p>'}${groups}</div>`;
}

function fixCard(id, f) {
  const k = `${esc(id)}" data-fix="${esc(f.id)}`, units = f.units ? `<span class="note">${f.kind === 'plnew' || f.kind === 'pladd' ? `${f.videos.length} video${f.videos.length === 1 ? '' : 's'}` : ''}</span>` : '';
  const busy = AU.applying[id] === f.id;
  const btn = (label) => f.done ? `<span class="au-done">${ic('check')}Applied on YouTube</span>` : `<button class="btn sm pri" data-act="au-apply" data-id="${k}"${AU.applying[id] ? ' disabled' : ''}>${busy ? '<span class="spin"></span>Applying…' : label}</button>`;
  let body = '';
  if (f.done) { const wait = ((AU.data[id] || {}).pending || []).includes(f.id); return `<div class="au-fix done"><div class="au-fx-h"><b>${esc(f.label)}</b></div><span class="au-done">${ic('check')}Applied on YouTube</span>${wait ? '<span class="note">YouTube can take a few minutes to show this change. Check again later to confirm it.</span>' : ''}</div>`; }
  if (f.field === 'description' || f.field === 'keywords') body = `<label class="au-lbl">${f.field === 'description' ? '<span class="sr">New description</span>' : '<span class="note">Phrases go in quotes</span>'}<textarea data-au="${esc(f.id)}" rows="${f.field === 'description' ? 6 : 2}"${f.done ? ' disabled' : ''}>${esc(f.value)}</textarea></label>`;
  else if (f.field === 'defaultLanguage') body = `<label class="au-lbl"><span class="sr">Language</span><select data-au="${esc(f.id)}"${f.done ? ' disabled' : ''}>${(f.options || []).map(l => `<option value="${esc(l)}"${l === f.value ? ' selected' : ''}>${esc(LANG_NAMES[l] || l)}</option>`).join('')}</select></label>`;
  else if (f.field === 'country') body = `<label class="au-lbl"><span class="sr">Country</span><select data-au="${esc(f.id)}"${f.done ? ' disabled' : ''}><option value="">Choose your country</option>${COUNTRIES.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('')}</select></label>`;
  else if (f.field === 'unsubscribedTrailer' && f.video) body = `<div class="au-vid"><img src="${esc(f.video.thumb)}" alt="" referrerpolicy="no-referrer"><div><b>${esc(f.video.title)}</b>${f.why ? `<span class="note">${esc(f.why)}</span>` : ''}</div></div>`;
  else if (f.kind === 'plnew') body = `<div class="grid2 au-pl"><label class="au-lbl">Playlist title<input data-au="${esc(f.id)}" data-k="title" value="${esc(f.title)}" maxlength="150"${f.done ? ' disabled' : ''}></label><label class="au-lbl">Description<input data-au="${esc(f.id)}" data-k="description" value="${esc(f.description)}" maxlength="1000"${f.done ? ' disabled' : ''}></label></div>${f.videos.length ? `<ul class="au-list">${f.videos.map(v => `<li>${esc(v.title)}</li>`).join('')}</ul>` : ''}`;
  else if (f.kind === 'pladd') body = `<ul class="au-list">${f.videos.map(v => `<li>${esc(v.title)}</li>`).join('')}</ul>`;
  else if (f.kind === 'pldesc') body = `<label class="au-lbl"><span class="sr">Description for ${esc(f.title)}</span><textarea data-au="${esc(f.id)}" rows="2"${f.done ? ' disabled' : ''}>${esc(f.value)}</textarea></label>`;
  else if (f.kind === 'vcat') body = `<label class="au-lbl">Category for all of them<select data-au="${esc(f.id)}">${(f.options || []).map(([cid, n]) => `<option value="${esc(cid)}"${cid === f.value ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <div class="au-pick">${f.videos.map(v => `<label class="check"><input type="checkbox" data-auv="${esc(f.id)}" value="${esc(v.id)}" checked><span>${esc(v.title)}${v.from ? ` <span class="note">now in ${esc(v.from)}</span>` : ''}</span></label>`).join('')}</div>`;
  else if (f.kind === 'vtags') body = `${f.niche ? `<p class="note" style="margin:0">From what people search for in “${esc(f.niche)}” right now. Edit any of them, untick a video to skip it.</p>` : ''}<div class="au-items">${f.items.map(x => `<div class="au-item"><label class="check"><input type="checkbox" data-auv="${esc(f.id)}" value="${esc(x.id)}" checked><b>${esc(x.title)}</b></label>
      <input data-aui="${esc(f.id)}" data-v="${esc(x.id)}" value="${esc(x.tags.join(', '))}" aria-label="Tags for ${esc(x.title)}">${x.before && x.before.length ? `<span class="note">Now: ${esc(x.before.join(', '))}</span>` : '<span class="note">Now: no tags</span>'}</div>`).join('')}</div>`;
  else if (f.kind === 'vdesc') body = `<p class="note" style="margin:0">Written for each video from the niche's search terms. Edit any of them, untick a video to skip it.</p><div class="au-items">${f.items.map(x => `<div class="au-item"><label class="check"><input type="checkbox" data-auv="${esc(f.id)}" value="${esc(x.id)}" checked><b>${esc(x.title)}</b></label>
      <textarea data-aui="${esc(f.id)}" data-v="${esc(x.id)}" rows="4" aria-label="Description for ${esc(x.title)}">${esc(x.value)}</textarea></div>`).join('')}</div>`;
  const label = { plnew: 'Create playlist', pladd: 'Add videos', plpublic: 'Make public', vcat: 'Move the ticked videos', vtags: 'Save tags to YouTube', vdesc: 'Save descriptions to YouTube' }[f.kind] || 'Apply';
  return `<div class="au-fix"><div class="au-fx-h"><b>${esc(f.label)}</b>${units}</div>${body}<div class="row">${btn(label)}</div></div>`;
}

function fixEdits(f) {
  const els = $$(`[data-au="${f.id}"]`), e = {};
  for (const el of els) { if (el.dataset.k) e[el.dataset.k] = el.value; else e.value = el.value; }
  const boxes = $$(`[data-auv="${f.id}"]`);
  if (boxes.length) e.videos = boxes.filter(b => b.checked).map(b => b.value);
  const per = $$(`[data-aui="${f.id}"]`);
  if (per.length) { e.items = {}; per.forEach(el => { e.items[el.dataset.v] = el.value; }); }
  return e;
}
// "Fix with AI" for the flagged videos: tags or descriptions written from the niche's live search data.
function aiFixCard(id, d, kind) {
  if (!hasFeat('audit2')) return '';
  if (!d.aiReady || !d.aiReady[kind]) return `<div class="au-fix"><p class="note" style="margin:0">Press Check again to use Fix with AI on these videos.</p></div>`;
  const busy = AU.applying[id] === 'ai-' + kind, cost = unlimited() ? '' : ` Uses 1 AI brief (${Math.max(0, left('insights'))} left).`;
  return `<div class="au-fix"><div class="au-fx-h"><b>${kind === 'vtags' ? 'Fix with AI: tags' : 'Fix with AI: descriptions'}</b></div>
    <p class="note" style="margin:0">${kind === 'vtags' ? 'HookLine reads what people search for in your niche right now and picks the right tags for each video.' : 'HookLine writes a description for each video with the words people search for in your niche, keeping anything already there.'} You see every change before it goes to YouTube.${cost}</p>
    <div class="row"><button class="btn sm pri" data-act="au-ai" data-id="${esc(id)}" data-kind="${kind}"${AU.applying[id] ? ' disabled' : ''}>${busy ? '<span class="spin"></span>Writing…' : `${ic('studio')}Fix with AI`}</button></div></div>`;
}
async function runAiFix(id, kind) {
  AU.applying[id] = 'ai-' + kind; paintAudit(id);
  try { AU.data[id] = await api(`/api/youtube/channels/${encodeURIComponent(id)}/audit/ai`, { kind }); refreshMe().then(renderUsage); }
  catch (e) { if (e.status !== 402) toast(e.message); }
  AU.applying[id] = null; paintAudit(id);
}
async function applyFix(id, fixId, quiet) {
  const d = AU.data[id], f = d && d.fixes.find(x => x.id === fixId); if (!f || f.done) return true;
  const edits = fixEdits(f);
  if (f.field === 'country' && !edits.value) { if (!quiet) toast('Choose your country first'); return false; }
  if (edits.videos && !edits.videos.length) { if (!quiet) toast('Tick at least one video'); return false; }
  if (!quiet) { AU.applying[id] = fixId; paintAudit(id); }
  try {
    const r = await api(`/api/youtube/channels/${encodeURIComponent(id)}/audit/apply`, { fix: fixId, ...edits });
    // Keep anything typed into fixes that haven't been applied yet.
    const typed = {}; d.fixes.filter(x => !x.done && x.id !== fixId).forEach(x => { typed[x.id] = fixEdits(x); });
    AU.data[id] = r.audit;
    AU.data[id].fixes.forEach(x => { const t = typed[x.id]; if (t) { if (t.value != null) x.value = t.value; if (t.title != null) x.title = t.title; if (t.description != null) x.description = t.description; } });
    delete CH.ov[id];
    if (!quiet) toast(f.kind === 'plnew' ? 'Playlist created on YouTube' : ['vcat', 'vtags', 'vdesc'].includes(f.kind) ? `${(edits.videos || []).length} video${(edits.videos || []).length === 1 ? '' : 's'} updated on YouTube` : 'Changed on YouTube');
    return true;
  } catch (e) { toast(e.message); return false; }
  finally { if (!quiet) { AU.applying[id] = null; paintAudit(id); } }
}
async function applyAll(id) {
  const d = AU.data[id]; if (!d) return;
  AU.applying[id] = 'all'; paintAudit(id);
  let n = 0;
  for (const f of d.fixes.filter(x => !x.done && x.kind !== 'studio' && x.input !== 'country')) { if (await applyFix(id, f.id, true)) n++; else break; }
  AU.applying[id] = null; paintAudit(id);
  toast(`${n} fix${n === 1 ? '' : 'es'} applied on YouTube`);
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'au-run') runAudit(t.dataset.id, !!t.dataset.fresh);
  else if (a === 'au-apply') applyFix(t.dataset.id, t.dataset.fix);
  else if (a === 'au-all') applyAll(t.dataset.id);
  else if (a === 'au-ai') runAiFix(t.dataset.id, t.dataset.kind);
});

/* ---------- test checkout (before Stripe): try a paid plan with Stripe's public test cards ---------- */
// Only these numbers are ever sent to the server; anything else is refused here so no real card leaves the page.
const TEST_CARDS = { '4242424242424242': 'Goes through', '4000000000000002': 'Declined', '4000000000009995': 'Insufficient funds' };
const CO = { id: '', order: null, done: null };
const cardFmt = v => v.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');
const money = n => '$' + Number(n).toFixed(2);

async function renderCheckout(id) {
  const o = $('#coOut'); if (!o) return;
  if (S.mode !== 'server') { o.innerHTML = '<div class="empty"><h3>Checkout needs the HookLine server</h3></div>'; return; }
  if (CO.id !== id) { CO.id = id; CO.order = null; CO.done = null; }
  if (CO.done) return checkoutDone();
  if (!CO.order) {
    o.innerHTML = '<p class="status"><span class="spin"></span>Opening checkout…</p>';
    try { CO.order = await api('/api/billing/sample/' + encodeURIComponent(id)); }
    catch (e) { o.innerHTML = `<div class="err" role="alert">${esc(e.message)}</div><a class="btn" href="#plans">Back to plans</a>`; return; }
  }
  const x = CO.order, per = x.interval === 'year' ? 'year' : 'month';
  o.innerHTML = `<div class="test-note">${ic('info')}<p><b>Test checkout.</b> No real payment is taken and no card details are stored. The plan you pick runs for ${x.days} days so you can try it.</p></div>
  <div class="co-grid">
    <section class="panel co-order" aria-labelledby="coOrderH">
      <h3 id="coOrderH">${esc(x.planName)} plan</h3>
      <div class="price"><b>${money(x.amount)}</b><span>a ${per}</span></div>
      <ul class="co-feat">${x.features.map(f => `<li>${ic('check')}<span>${esc(f)}</span></li>`).join('')}</ul>
      <dl class="co-sum"><dt>Due today</dt><dd class="num">${money(x.amount)}</dd><dt>Charged</dt><dd>Nothing, it's a test</dd></dl>
    </section>
    <form class="panel co-pay form" id="coForm" autocomplete="off" novalidate>
      <h3>Payment</h3>
      <label>Email<input value="${esc(x.email)}" readonly></label>
      <label>Card number<input id="coCard" inputmode="numeric" autocomplete="off" placeholder="4242 4242 4242 4242" maxlength="19" required></label>
      <div class="grid2"><label>Expiry<input id="coExp" inputmode="numeric" autocomplete="off" placeholder="MM/YY" maxlength="5" required></label>
        <label>Security code<input id="coCvc" inputmode="numeric" autocomplete="off" placeholder="123" maxlength="4" required></label></div>
      <label>Name on card<input id="coName" autocomplete="off" placeholder="Your name"></label>
      <div id="coErr"></div>
      <button class="btn pri lg wide" id="coGo">Pay ${money(x.amount)}</button>
      <div class="co-cards"><p class="note">Test cards:</p>
        <button type="button" class="btn sm" data-act="co-fill" data-c="4242424242424242"><span class="num">4242 4242 4242 4242</span> goes through</button>
        <button type="button" class="btn sm ghost" data-act="co-fill" data-c="4000000000000002"><span class="num">4000 0000 0000 0002</span> is declined</button></div>
    </form>
  </div>`;
  $('#coCard').addEventListener('input', e => { e.target.value = cardFmt(e.target.value); });
  $('#coExp').addEventListener('input', e => { const d = e.target.value.replace(/\D/g, '').slice(0, 4); e.target.value = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d; });
  $('#coCvc').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
}
function fillTestCard(c) {
  const d = new Date(); $('#coCard').value = cardFmt(c); $('#coExp').value = String(d.getMonth() + 1).padStart(2, '0') + '/' + String((d.getFullYear() + 3) % 100).padStart(2, '0'); $('#coCvc').value = '123';
  if (!$('#coName').value) $('#coName').value = S.user && S.user.displayName || '';
}
async function payCheckout() {
  const err = $('#coErr'), card = $('#coCard').value.replace(/\D/g, ''), fail = m => { err.innerHTML = `<div class="err" role="alert">${esc(m)}</div>`; };
  err.innerHTML = '';
  if (!TEST_CARDS[card]) return fail('This is a test checkout, so it only takes test cards. Use 4242 4242 4242 4242.');
  if (!/^\d{2}\/\d{2}$/.test($('#coExp').value)) return fail('Enter the expiry as MM/YY.');
  if (!/^\d{3,4}$/.test($('#coCvc').value)) return fail('Enter the 3 or 4 digit security code.');
  const go = $('#coGo'); go.disabled = true; go.innerHTML = '<span class="spin"></span>Processing…';
  try {
    CO.done = await api('/api/billing/sample/' + encodeURIComponent(CO.id) + '/pay', { card, exp: $('#coExp').value, cvc: $('#coCvc').value, name: $('#coName').value });
    await refreshMe(); renderUsage(); checkoutDone();
  } catch (e) { fail(e.message); go.disabled = false; go.textContent = 'Pay ' + money(CO.order.amount); }
}
function checkoutDone() {
  const x = CO.done, p = HLP.PLANS[x.plan];
  $('#coOut').innerHTML = `<div class="panel co-done">
    <span class="co-ok" aria-hidden="true">${ic('check')}</span>
    <h3>${esc(x.planName)} is on</h3>
    <p>Test payment accepted. Your test plan runs until ${esc(new Date(x.periodEnd).toLocaleDateString([], { month: 'long', day: 'numeric' }))}.</p>
    <dl class="kv co-lim">${Object.keys(HLP.METERS).map(k => `<dt>${esc(HLP.METERS[k].label)}</dt><dd class="num">${esc(p.limits[k])} ${HLP.periodOf(k) === 'day' ? 'a day' : 'a month'}</dd>`).join('')}<dt>YouTube channels</dt><dd class="num">${p.channels}</dd></dl>
    <div class="row"><a class="btn pri" href="#home">Go to Home</a><a class="btn" href="#plans">See plans</a></div></div>`;
}
async function cancelTestPlan() {
  if (!confirm('End the test plan now and go back to Free?')) return;
  try { await api('/api/billing/sample-cancel', {}); await refreshMe(); renderUsage(); renderPlans(); if (location.hash.startsWith('#account') || location.hash.startsWith('#billing')) renderAccount(); toast('Back on Free'); }
  catch (e) { toast(e.message); }
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  if (t.dataset.act === 'co-fill') fillTestCard(t.dataset.c);
  else if (t.dataset.act === 'sample-cancel') cancelTestPlan();
});
document.addEventListener('submit', e => { if (e.target.id === 'coForm') { e.preventDefault(); payCheckout(); } });

/* ---------- content calendar: planned packs, scheduled and published YouTube videos, and the AI planner ---------- */
const CAL = { m: (() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d; })(), loading: false, ITEMS: [] };
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const dayKeyL = d => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
const KIND = { plan: 'Planned', sched: 'Scheduled on YouTube', live: 'Published' };

async function loadCalendarData() {
  if (S.mode === 'server') {
    await loadChannels();
    const todo = (CH.list || []).filter(c => c.status !== 'reauth' && !CH.ov[c.id]);
    await Promise.all(todo.map(c => api('/api/youtube/channels/' + encodeURIComponent(c.id)).then(ov => { CH.ov[c.id] = ov; }).catch(() => {})));
  }
}
// One channel at a time, the one picked in the header.
const calCh = () => homeChannels().length > 1 ? curCh().id : 'all';
const calIn = (items, k) => k === 'all' ? items : items.filter(it => (it.ch || 'none') === k);
function calItems() {
  const now = Date.now(), out = [], byVid = new Map();
  for (const [chId, ov] of Object.entries(CH.ov)) {
    const c = chById(chId);
    for (const v of ov.videos || []) {
      const sched = v.publishAt && Date.parse(v.publishAt) > now;
      const t = sched ? Date.parse(v.publishAt) : v.privacy === 'public' && v.publishedAt ? Date.parse(v.publishedAt) : null;
      if (!t) continue;
      const it = { t, kind: sched ? 'sched' : 'live', title: v.title, fmt: v.isShort ? 'short' : 'long', ch: chId, chTitle: c ? c.title : '', vid: v.id };
      byVid.set(v.id, it); out.push(it);
    }
  }
  for (const p of SAVED) {
    if (!p.postAt) continue;
    const yt = p.youtube && p.youtube.videoId;
    if (yt && byVid.has(yt)) { byVid.get(yt).pack = p.id; continue; }
    out.push({ t: p.postAt, kind: yt ? 'sched' : 'plan', title: (p.titles && p.titles[0]) || (p.idea && p.idea.name) || 'Untitled pack', fmt: p.fmt, pack: p.id, ch: packCh(p), chTitle: (chById(packCh(p)) || {}).title || '' });
  }
  return out.sort((a, b) => a.t - b.t);
}
const calChip = (it, i, long) => `<button class="cal-e is-${it.kind}" data-act="cal-open" data-i="${i}" aria-label="${esc(KIND[it.kind])}: ${esc(it.title)}, ${esc(fmtWhen(it.t))}">
  <span class="tm">${esc(long ? fmtTime(it.t) : hr(new Date(it.t).getHours()))}</span><span class="tt">${esc(it.title)}</span>${long ? `<span class="kd">${esc(KIND[it.kind])}${it.fmt ? ', ' + (it.fmt === 'short' ? 'Short' : 'longform') : ''}${it.chTitle ? ', ' + esc(it.chTitle) : ''}</span>` : ''}</button>`;

async function renderCalendar() {
  const o = $('#calOut'); if (!o) return;
  if (!CAL.loaded && !CAL.loading) {
    CAL.loading = true; o.innerHTML = '<p class="status"><span class="spin"></span>Loading your plan and channels…</p>';
    await loadCalendarData(); CAL.loading = false; CAL.loaded = true;
  }
  const every = calItems(), chs = homeChannels();
  const un = chs.length > 1 ? calIn(every, 'none').length : 0;
  const chk = calCh(), items = CAL.ITEMS = calIn(every, chk), m = CAL.m, today = new Date();
  const first = new Date(m), start = new Date(first); start.setDate(1 - (first.getDay() + 6) % 7);
  const last = new Date(m.getFullYear(), m.getMonth() + 1, 0), end = new Date(last); end.setDate(last.getDate() + (7 - (last.getDay() + 6) % 7 - 1));
  const byDay = new Map(); items.forEach((it, i) => { const k = dayKeyL(new Date(it.t)); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(i); });
  const cells = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const ids = byDay.get(dayKeyL(d)) || [], out = d.getMonth() !== m.getMonth();
    cells.push(`<div class="cal-d${out ? ' out' : ''}${sameDay(d, today) ? ' today' : ''}"><span class="dn">${d.getDate()}</span>${ids.slice(0, 3).map(i => calChip(items[i], i)).join('')}${ids.length > 3 ? `<button class="cal-more" data-act="cal-day" data-d="${+d}">${ids.length - 3} more</button>` : ''}</div>`);
  }
  const inMonth = items.map((it, i) => [it, i]).filter(([it]) => { const d = new Date(it.t); return d.getMonth() === m.getMonth() && d.getFullYear() === m.getFullYear(); });
  const agendaDays = []; let lastK = '';
  for (const [it, i] of inMonth) { const k = dayKeyL(new Date(it.t)); if (k !== lastK) { agendaDays.push({ d: it.t, list: [] }); lastK = k; } agendaDays.at(-1).list.push(calChip(it, i, true)); }
  const counts = { plan: 0, sched: 0, live: 0 }; inMonth.forEach(([it]) => counts[it.kind]++);
  const nolinked = S.mode === 'server' && CH.list && !CH.list.length;
  const bad = leakedPacks();
  o.innerHTML = (bad.length ? `<div class="test-note leak">${ic('info')}<p><b>${bad.length} planned pack${bad.length === 1 ? '' : 's'} picked up tags and hashtags from “${esc(ST.seed.title)}”</b>, a video from a different niche. HookLine can redo them from each pack's own niche.</p><button class="btn sm pri" data-act="leak-fix"${CAL.fixing ? ' disabled' : ''}>${CAL.fixing ? '<span class="spin"></span>Fixing…' : 'Fix them'}</button></div>` : '') + `<div class="cal-bar">
      <div class="cal-nav"><button class="ib" data-act="cal-prev" aria-label="Previous month">${ic('back')}</button><h3>${esc(m.toLocaleDateString([], { month: 'long', year: 'numeric' }))}</h3><button class="ib" data-act="cal-next" aria-label="Next month">${ic('chev')}</button>
        <button class="btn sm ghost" data-act="cal-today">Today</button></div>
      <div class="row"><button class="btn pri" data-act="cal-plan">${ic('studio')}Plan with AI</button></div></div>
    <div class="cal-key"><span class="ck is-plan">Planned <b class="num">${counts.plan}</b></span><span class="ck is-sched">Scheduled on YouTube <b class="num">${counts.sched}</b></span><span class="ck is-live">Published <b class="num">${counts.live}</b></span>
      ${un ? `<a class="note" href="#saved" data-act="cal-none">${un} planned pack${un === 1 ? ' has' : 's have'} no channel yet</a>` : ''}${nolinked ? '<a class="note" href="#channels">Link a YouTube channel to see its uploads here</a>' : ''}</div>
    <div class="panel cal-panel"><div class="cal-grid" role="grid" aria-label="${esc(m.toLocaleDateString([], { month: 'long', year: 'numeric' }))}">
      ${DAYS.map(d => `<div class="cal-h" role="columnheader">${d}</div>`).join('')}${cells.join('')}</div>
      <div class="agenda">${agendaDays.length ? agendaDays.map(g => `<div class="ag-day"><h4>${esc(fmtDay(g.d))}</h4>${g.list.join('')}</div>`).join('') : '<p class="note">Nothing planned this month yet. Press Plan with AI to fill your upload days.</p>'}</div></div>`;
}
// Packs built while an unrelated "Use in Studio" video was set carry that video's tags and hashtags.
function leakedPacks() {
  const sd = ST.seed; if (!sd) return [];
  const hs = new Set((sd.hashtags || []).map(h => h.toLowerCase())), tg = new Set((sd.tags || []).map(t => t.toLowerCase()));
  const k = calCh();
  return SAVED.filter(p => (k === 'all' || (packCh(p) || 'none') === k) && p.niche && !seedFits(sd, p.niche) && (p.seedId === sd.id || (p.hashtags || []).some(h => hs.has(String(h).toLowerCase())) || (p.tags || []).filter(t => tg.has(String(t).toLowerCase())).length >= 3));
}
async function fixLeaked() {
  const list = leakedPacks(); if (!list.length) return;
  CAL.fixing = true; renderCalendar(); let n = 0;
  for (const p of list) { try { await redoTags(p, true); n++; } catch (e) { if (e.status === 402) break; toast(e.message); break; } }
  CAL.fixing = false; renderCalendar(); toast(`Fixed tags and hashtags on ${n} pack${n === 1 ? '' : 's'}`);
}
function openCalItem(i) {
  const it = CAL.ITEMS[i]; if (!it) return;
  if (it.vid && CH.ov[it.ch]) return editSheet(it.ch, it.vid);
  const p = SAVED.find(x => x.id === it.pack); if (p) openPack(p);
}
function dayList(ms) {
  const d = new Date(+ms), list = CAL.ITEMS.map((it, i) => [it, i]).filter(([it]) => sameDay(new Date(it.t), d));
  openSheet(`<div class="sheet-in"><div class="sheet-hd"><h2>${esc(fmtDay(d))}</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
    <div class="agenda on">${list.map(([it, i]) => calChip(it, i, true)).join('')}</div></div>`);
}

/* ---------- AI planner: fill the next weeks of upload slots with packs ---------- */
const PLAN_MAX = 14;
function planSlots({ days, hour, span, best, fmt }) {
  const now = Date.now(), out = [], cur = curCh(), hour1 = t => Math.round(t / 36e5);
  // A slot is taken by this channel's packs (or ones with no channel) and its videos already scheduled on YouTube.
  const taken = new Set(SAVED.filter(p => p.postAt && (!cur || !packCh(p) || packCh(p) === cur.id)).map(p => hour1(p.postAt)));
  if (cur) ((CH.ov[cur.id] || {}).videos || []).forEach(v => { if (v.publishAt) taken.add(hour1(Date.parse(v.publishAt))); });
  for (let i = 0; i < span && out.length < PLAN_MAX; i++) {
    const d = new Date(); d.setDate(d.getDate() + i); d.setMinutes(0, 0, 0);
    const wd = (d.getDay() + 6) % 7;
    if (days.length) { if (!days.includes(wd)) continue; d.setHours(hour); }
    else { const s = (best || []).find(x => x.d === wd); if (!s) continue; d.setHours(s.b * 3 + 1); }
    if (+d < now + 30 * 6e4 || taken.has(Math.round(+d / 36e5))) continue;
    out.push({ at: +d, fmt: fmt === 'both' ? (out.length % 2 ? 'long' : 'short') : fmt });
  }
  return out;
}
function planSheet() {
  const p = prof(), cur = curCh(), prf = cur && ((HI.data[cur.id] || LS.get('hi:' + cur.id, null) || {}).profile), niche = (homeChannels().length > 1 ? (prf && prf.niche) || '' : ST.niche || p.chan) || (SCAN && SCAN.q) || '';
  const dayBtns = DAYS.map((d, i) => `<button type="button" class="day${p.days.includes(i) ? ' on' : ''}" data-act="pl-day" data-d="${i}" aria-pressed="${p.days.includes(i)}">${d}</button>`).join('');
  openSheet(`<form class="sheet-in form" id="planForm">
    <div class="sheet-hd"><h2>Plan with AI</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
    <p class="note" style="margin-top:-6px">HookLine scans the niche, then writes one pack for each upload slot and puts it on ${cur ? `<b>${esc(cur.title)}</b>'s` : 'your'} calendar.</p>
    <label>Niche<input id="plNiche" value="${esc(niche)}" placeholder="e.g. stickman animation" required></label>
    <div class="grid2"><label>How far ahead<select id="plSpan"><option value="7">Next 7 days</option><option value="14" selected>Next 2 weeks</option><option value="30">Next 30 days</option></select></label>
      <label>Format<select id="plFmt"><option value="short"${ST.fmt === 'short' ? ' selected' : ''}>Shorts</option><option value="long"${ST.fmt === 'long' ? ' selected' : ''}>Longform</option><option value="both"${ST.fmt === 'both' ? ' selected' : ''}>Mix of both</option></select></label></div>
    <div><span class="lbl">Upload days</span><div class="days" id="plDays">${dayBtns}</div></div>
    <label id="plHourWrap">Post time<select id="plHour">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === (p.hour ?? 18) ? ' selected' : ''}>${hr(h, true)}</option>`).join('')}</select></label>
    <div class="pl-prev" id="plPrev"></div>
    ${aiReady() ? `<label class="check"><input type="checkbox" id="plAi" checked>Write with ${esc(aiName())}</label>` : ''}
    <div id="plErr"></div>
    <div class="row"><button class="btn pri lg" id="plGo">Write the plan</button><span class="note" id="plCost"></span></div></form>`);
  ['plSpan', 'plFmt', 'plHour', 'plAi'].forEach(id => { const el = $('#' + id); if (el) el.addEventListener('change', planPreview); });
  planPreview();
}
const planDays = () => $$('#plDays .day.on').map(b => +b.dataset.d);
function planPreview() {
  const days = planDays(), span = +$('#plSpan').value, fmt = $('#plFmt').value;
  $('#plHourWrap').hidden = !days.length;
  const prev = $('#plPrev');
  if (!days.length) { prev.innerHTML = '<p class="note">No upload days picked, so HookLine uses the niche\'s best posting times from the scan.</p>'; $('#plCost').textContent = ''; return; }
  const slots = planSlots({ days, hour: +$('#plHour').value, span, fmt });
  prev.innerHTML = slots.length ? `<p class="lbl">${slots.length} slot${slots.length > 1 ? 's' : ''}</p><ul class="pl-list">${slots.map(s => `<li><span>${esc(fmtWhen(s.at))}</span><span class="note">${s.fmt === 'short' ? 'Short' : 'Longform'}</span></li>`).join('')}</ul>`
    : '<p class="note">Those days are already planned. Pick more days or look further ahead.</p>';
  const ai = $('#plAi') && $('#plAi').checked, l = left('packs');
  $('#plCost').textContent = !ai ? 'Built from templates, no AI packs used.' : unlimited() ? '' : l >= slots.length ? `Uses ${slots.length} of your ${l} AI packs left this month.` : `You have ${l} AI pack${l === 1 ? '' : 's'} left, so the rest are built from templates.`;
}
async function writePlan() {
  const niche = $('#plNiche').value.trim(), err = $('#plErr');
  if (!niche) { err.innerHTML = '<div class="err">Add a niche first.</div>'; return; }
  const days = planDays(), hour = +$('#plHour').value, span = +$('#plSpan').value, fmt = $('#plFmt').value, useAi = !!($('#plAi') && $('#plAi').checked);
  const cur = curCh(), p = prof(); p.days = days; p.hour = hour; if (!p.chan) p.chan = niche; ST.niche = niche; saveST(true);
  const box = $('#sheetBody');
  box.innerHTML = `<div class="sheet-in"><div class="sheet-hd"><h2>Writing your plan</h2></div><p class="status" id="plStep"><span class="spin"></span>Reading the “${esc(niche)}” niche…</p><ul class="pl-done" id="plDone"></ul></div>`;
  let scan = null;
  try { scan = SCAN && SCAN.q.toLowerCase() === niche.toLowerCase() && Date.now() - SCAN.at < 6 * 36e5 ? SCAN : await getScan(niche, 30, false); SCAN = scan; putCached(HLE.scanKey(niche, 30, cfg.region, cfg.lang), scan); }
  catch (e) { if (e.status === 402) { closeSheet(); return; } box.innerHTML = `<div class="sheet-in"><div class="err">${esc(e.message)}</div><button class="btn" data-act="sheet-close">Close</button></div>`; return; }
  const A = analyze(scan), best = (A.F[fmt === 'both' ? 'all' : fmt] || A.F.all).heat.best;
  const slots = planSlots({ days, hour, span, best, fmt });
  if (!slots.length) { box.innerHTML = `<div class="sheet-in"><p>Every slot in that window is already planned.</p><button class="btn" data-act="sheet-close">Close</button></div>`; return; }
  let ai = useAi && aiReady(), written = 0;
  const past = LS.get('names:' + niche.toLowerCase() + '|short', []).concat(LS.get('names:' + niche.toLowerCase() + '|long', [])).slice(0, 15);
  for (const [i, sl] of slots.entries()) {
    const st = $('#plStep'); if (st) st.innerHTML = `<span class="spin"></span>Writing ${i + 1} of ${slots.length}: ${esc(fmtWhen(sl.at))}`;
    const c = { ...context(scan, sl.fmt, niche), days, hour, chan: p.chan };
    let base = null, mode = 'formula', warn = '';
    if (ai && (unlimited() || left('packs') > 0)) {
      try { const r = await aiPacks([c], past, HLE.ANGLES[(i * 5 + Math.floor(Math.random() * HLE.ANGLES.length)) % HLE.ANGLES.length], cur ? cur.id : undefined); base = r.find(x => x.format === sl.fmt) || r[0]; if (base && base.titles.length && base.idea.name) mode = 'ai'; else base = null; }
      catch (e) { if (e.status === 402) ai = false; else warn = `${aiName()} couldn't write this one (${e.message}), so the template engine was used.`; }
    }
    if (!base) base = formula(c);
    const pack = buildPack(c, base, { mode, at: Date.now(), slot: { at: sl.at, when: fmtWhen(sl.at), label: 'Content calendar', cadence: true }, warn, id: Date.now() + '-' + i + '-' + sl.fmt });
    if (cur) pack.ch = cur.id;
    if (!(await savePack(pack))) break;
    written++; past.unshift(pack.idea.name);
    const k = c.days.length ? 'cadence:' + c.chan.toLowerCase() : 'booked:' + niche.toLowerCase() + '|' + sl.fmt;
    LS.set(k, [...LS.get(k, []), sl.at]);
    const done = $('#plDone'); if (done) done.insertAdjacentHTML('beforeend', `<li>${ic('check')}<span><b>${esc(fmtWhen(sl.at))}</b> ${esc(pack.titles[0] || pack.idea.name)}</span></li>`);
  }
  refreshMe().then(renderUsage);
  const stepEl = $('#plStep');
  if (stepEl) { stepEl.outerHTML = `<p>${written} pack${written === 1 ? '' : 's'} added to your calendar.</p>`; const si = box.querySelector('.sheet-in'); if (si) si.insertAdjacentHTML('beforeend', '<div class="row"><button class="btn pri" data-act="sheet-close">See the calendar</button></div>'); }
  toast(`${written} pack${written === 1 ? '' : 's'} planned`);
  if (location.hash.startsWith('#calendar')) renderCalendar();
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'cal-prev' || a === 'cal-next') { CAL.m.setMonth(CAL.m.getMonth() + (a === 'cal-next' ? 1 : -1)); renderCalendar(); }
  else if (a === 'cal-today') { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); CAL.m = d; renderCalendar(); }
  else if (a === 'cal-open') { closeSheet(); openCalItem(+t.dataset.i); }
  else if (a === 'cal-none') SV.none = true;
  else if (a === 'leak-fix') fixLeaked();
  else if (a === 'cal-day') dayList(t.dataset.d);
  else if (a === 'cal-plan') planSheet();
  else if (a === 'cal-plan-niche') { if (SCAN) ST.niche = SCAN.q; planSheet(); }
  else if (a === 'pl-day') { t.classList.toggle('on'); t.setAttribute('aria-pressed', String(t.classList.contains('on'))); planPreview(); }
});
document.addEventListener('submit', e => { if (e.target.id === 'planForm') { e.preventDefault(); writePlan(); } });

/* ---------- sign in ---------- */
const authMsg = e => {
  const c = (e && e.code) || '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return 'Wrong email or password.';
  if (/email-already-in-use/.test(c)) return 'That email already has an account. Sign in instead.';
  if (/weak-password/.test(c)) return 'Use at least 6 characters.';
  if (/too-many-requests/.test(c)) return 'Too many tries. Wait a minute and try again.';
  if (/popup-closed|cancelled-popup/.test(c)) return '';
  if (/popup-blocked|operation-not-supported|web-storage/.test(c)) return 'Google sign-in is blocked in this browser. Use email and password, or open HookLine in Safari or Chrome.';
  if (/unauthorized-domain/.test(c)) return 'This site isn\'t on Firebase\'s authorized domains yet.';
  return (e && e.message) || 'Something went wrong.';
};
function authSheet(state, msg = '') {
  const d = $('#authSheet'), b = $('#authBody');
  const close = `<button class="ib" type="button" data-g="close" aria-label="Close">${ic('x')}</button>`;
  const why = location.hash.startsWith('#connect/') ? '<p class="note">Sign in to connect your AI tool to HookLine.</p>' : '';
  if (state === 'login' || state === 'signup') b.innerHTML = `<div class="sheet-hd"><h2 id="authTitle">${state === 'login' ? 'Sign in' : 'Create your account'}</h2>${close}</div>${why}
    ${state === 'signup' ? '<p class="note">Free plan: 5 niche scans and 10 AI packs a month. No card needed.</p>' : ''}
    ${state === 'login' ? knownAccountsHTML() : ''}
    <button class="btn wide" type="button" data-g="google">Continue with Google</button><div class="or">or with email</div>
    <form id="authForm" class="form" data-mode="${state}">
      <label>Email<input id="authEmail" type="email" autocomplete="email" autocapitalize="off" required></label>
      <label>Password<input id="authPass" type="password" autocomplete="${state === 'login' ? 'current-password' : 'new-password'}" minlength="6" required></label>
      <p class="note" id="authErr" role="alert" style="margin:0;color:#ff8d90">${esc(msg)}</p>
      <button class="btn pri lg" id="authGo">${state === 'login' ? 'Sign in' : 'Create account'}</button>
    </form>
    <div class="row" style="justify-content:space-between">${state === 'login' ? '<button class="btn sm ghost" type="button" data-g="signup">Create an account</button><button class="btn sm ghost" type="button" data-g="reset">Forgot password?</button>' : '<button class="btn sm ghost" type="button" data-g="login">I already have an account</button>'}</div>`;
  else if (state === 'verify') b.innerHTML = `<div class="sheet-hd"><h2 id="authTitle">Check your email</h2></div><p>We sent a link to <b>${esc(S.user?.email)}</b>. Open it, then come back and press Continue.</p>
    <button class="btn pri lg" data-g="recheck">Continue</button><div class="row"><button class="btn sm ghost" data-g="resend">Send the email again</button><button class="btn sm ghost" data-g="signout">Sign out</button></div>`;
  else if (state === 'soon') b.innerHTML = `<div class="sheet-hd"><h2 id="authTitle">You're on the list</h2></div><p>You're signed in as <b>${esc(S.user?.email)}</b>. HookLine is opening to everyone soon, and your Free plan will be ready the moment it does.</p><button class="btn" data-g="recheck">Check again</button><button class="btn sm ghost" data-g="signout">Sign out</button>`;
  else if (state === 'blocked') b.innerHTML = `<div class="sheet-hd"><h2 id="authTitle">No access</h2></div><p>This account doesn't have access to HookLine.</p><button class="btn sm" data-g="signout">Sign out</button>`;
  else if (state === 'loading') b.innerHTML = `<p class="status" style="margin:0"><span class="spin"></span>${esc(msg || 'Signing you in…')}</p>`;
  else b.innerHTML = `<div class="sheet-hd"><h2 id="authTitle">Can't sign in right now</h2>${close}</div><p class="note">${esc(msg)}</p><button class="btn" data-g="retry">Try again</button>`;
  if (!d.open) d.showModal();
  const hint = state === 'login' && FB.api && FB.api.hint ? FB.api.hint() : '';
  if (hint && $('#authEmail')) $('#authEmail').value = hint;
  setTimeout(() => (hint ? $('#authPass') : $('#authEmail'))?.focus(), 60);
}
// Other accounts used on this browser: still signed in ones open with one press, signed-out ones fill in the email.
function knownAccountsHTML() {
  const list = FB.api && FB.api.accounts ? FB.api.accounts().filter(a => a.slot !== FB.api.slot) : [];
  if (!list.length) return '';
  return `<div class="acc-list"><span class="lbl">Accounts on this browser</span>${list.map(a => `<button type="button" class="acc" data-g="acc" data-uid="${esc(a.uid)}">${accAvatar(a)}<span class="t"><b>${esc(a.name || a.email.split('@')[0])}</b><span>${esc(a.email)}</span></span><span class="st">${a.out ? 'Signed out' : 'Continue'}</span></button>`).join('')}</div>`;
}
const accAvatar = a => `<span class="av sm">${esc((a.name || a.email || '?')[0].toUpperCase())}</span>`;
function switchAccount(id) {
  const a = FB.api.switchTo && FB.api.switchTo(id); if (!a) return;
  wipeAccountData();
  try { if (!a.out) localStorage.setItem('hl_uid', a.uid); else sessionStorage.setItem('hl_open_auth', 'login'); } catch {}
  location.hash = ''; location.reload();
}
function addAccount() {
  FB.api.addAccount(); wipeAccountData();
  try { sessionStorage.setItem('hl_open_auth', 'login'); } catch {}
  location.hash = ''; location.reload();
}
async function signOutHere() { try { sessionStorage.setItem('hl_open_auth', 'login'); } catch {} location.hash = ''; await FB.api.signOut(); }

/* ---------- account menu (avatar, top right) ---------- */
function renderUserMenu() {
  const m = $('#userMenu'); if (!m || !S.user) return;
  const me = S.user, others = (FB.api.accounts ? FB.api.accounts() : []).filter(a => a.uid !== me.uid);
  const plan = S.mode === 'server' && S.me ? (S.me.unlimited ? 'Admin, no limits' : planInfo().name + ' plan') : '';
  m.innerHTML = `<div class="um-me">${accAvatar({ name: me.displayName, email: me.email })}<span class="t"><b>${esc(me.displayName || (me.email || '').split('@')[0])}</b><span>${esc(me.email || '')}</span>${plan ? `<span class="pl">${esc(plan)}</span>` : ''}</span></div>
    ${others.length ? `<div class="um-sec"><span class="lbl">Switch account</span>${others.map(a => `<button type="button" role="menuitem" class="acc" data-act="um-switch" data-uid="${esc(a.uid)}">${accAvatar(a)}<span class="t"><b>${esc(a.name || a.email.split('@')[0])}</b><span>${esc(a.email)}</span></span><span class="st">${a.out ? 'Signed out' : ''}</span></button>`).join('')}</div>` : ''}
    <div class="um-sec">
      <button type="button" role="menuitem" class="um-i" data-act="um-add">${ic('plus')}Add another account</button>
      <a role="menuitem" class="um-i" href="#account" data-act="um-close">${ic('user')}Account settings</a>
      <a role="menuitem" class="um-i" href="#plans" data-act="um-close">${ic('card')}Plans and billing</a>
    </div>
    <div class="um-sec">
      <button type="button" role="menuitem" class="um-i" data-act="um-signout">${ic('logout')}${others.length ? 'Sign out of this account' : 'Sign out'}</button>
      ${others.length ? `<button type="button" role="menuitem" class="um-i ind" data-act="um-signout-all">Sign out of all accounts</button>` : ''}
    </div>`;
}
function toggleUserMenu(open) {
  const m = $('#userMenu'), b = $('#userBtn'); if (!m) return;
  const show = open == null ? m.hidden : open;
  if (show) renderUserMenu();
  m.hidden = !show; b.setAttribute('aria-expanded', String(show));
  if (show) setTimeout(() => m.querySelector('[role=menuitem]')?.focus(), 0);
}
document.addEventListener('click', e => {
  if (e.target.closest('#userBtn')) { toggleUserMenu(); return; }
  const t = e.target.closest('[data-act^="um-"]');
  if (!t) { if (!e.target.closest('#userMenu')) toggleUserMenu(false); return; }
  const a = t.dataset.act;
  if (a === 'um-switch') switchAccount(t.dataset.uid);
  else if (a === 'um-add') addAccount();
  else if (a === 'um-signout') signOutHere();
  else if (a === 'um-signout-all') { if (confirm('Sign out of every HookLine account on this browser?')) { wipeAccountData(); FB.api.signOutAll().then(() => { location.hash = ''; location.reload(); }); } }
  toggleUserMenu(false);
});
document.addEventListener('keydown', e => {
  const m = $('#userMenu'); if (!m || m.hidden) return;
  if (e.key === 'Escape') { toggleUserMenu(false); $('#userBtn').focus(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const items = [...m.querySelectorAll('[role=menuitem]')], i = items.indexOf(document.activeElement); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); e.preventDefault(); }
});
const closeAuth = () => { const d = $('#authSheet'); if (d.open) d.close(); };

/* ---------- welcome ---------- */
function renderWelcome() {
  const pattern = [.1, .25, .15, .55, .8, .45, .3, .1, .2, .35, .2, .5, .7, .9, .4, .15, .1, .15, .3, .45, .6, .5, .25, .1, .15, .3, .25, .6, .85, .7, .35, .2, .2, .4, .3, .65, 1, .8, .5, .25, .3, .45, .4, .7, .95, .85, .6, .3, .25, .35, .3, .5, .75, .6, .4, .2];
  let h = '<span></span>' + [...Array(8)].map((_, b) => `<span>${hr(b * 3)}</span>`).join('');
  DAYS.forEach((d, i) => { h += `<span>${d}</span>` + [...Array(8)].map((_, b) => `<i style="background:${heatColor(pattern[i * 8 + b])}"></i>`).join(''); });
  $('#wHeat').innerHTML = h;
  renderPlans();
  const tc = $('#wTc'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tick = () => { const n = new Date(); tc.textContent = [n.getHours(), n.getMinutes(), n.getSeconds()].map(x => String(x).padStart(2, '0')).join(':') + ':' + String(Math.floor(n.getMilliseconds() / 40)).padStart(2, '0'); };
  tick(); clearInterval(renderWelcome.t); if (!still) renderWelcome.t = setInterval(tick, 1000);
}
function showWelcome() { $('#boot').hidden = true; $('#app').hidden = true; $('#welcome').hidden = false; renderWelcome(); }
function showApp() { $('#boot').hidden = true; $('#welcome').hidden = true; $('#app').hidden = false; clearInterval(renderWelcome.t); }

/* ---------- session ---------- */
// Everything HookLine keeps in this browser (channels, ideas, saved packs, studio state) belongs to one
// account. When a different account signs in, or anyone signs out, it is all wiped and the page reloads,
// so nothing from one person's session can show up in another's.
function wipeAccountData() {
  let had = false;
  try {
    const keys = Object.keys(localStorage).filter(k => k.startsWith('hl2_'));
    had = keys.length > 0; keys.forEach(k => localStorage.removeItem(k));
    localStorage.removeItem('hl_uid');
    localStorage.setItem('hl_v1done', '1'); // the old app's packs on this device are never copied into another account
  } catch {}
  return had;
}
async function onAuth(u) {
  let last = null; try { last = localStorage.getItem('hl_uid'); } catch {}
  if (u ? last !== u.uid : !!last) {
    const loaded = !!(last || S.user), had = wipeAccountData();
    try { if (u) localStorage.setItem('hl_uid', u.uid); } catch {}
    if (loaded || had) { location.reload(); return; }
  }
  if (S.user && u && S.user.uid !== u.uid) { location.reload(); return; }
  S.user = u; S.prof = null; S.me = null; S.mode = null;
  if (u && FB.api.remember) FB.api.remember(u);
  if (!u) {
    cfg.key = cfg.gkey = cfg.akey = ''; closeSheet(); showWelcome();
    let again = ''; try { again = sessionStorage.getItem('hl_open_auth') || ''; sessionStorage.removeItem('hl_open_auth'); } catch {}
    if (location.hash.startsWith('#connect/') || again) authSheet(again === 'signup' ? 'signup' : 'login'); else closeAuth();
    return;
  }
  const pw = (u.providerData || []).some(p => p.providerId === 'password');
  if (pw && !u.emailVerified) { showWelcome(); authSheet('verify'); return; }
  authSheet('loading');
  try {
    S.prof = await FB.api.profile(u);
    if (S.prof.role === 'blocked') { authSheet('blocked'); return; }
    if (API) {
      try { S.me = await api('/api/me'); S.mode = 'server'; }
      catch (e) { if (e.status === 403) { authSheet(e.code === 'verify' ? 'verify' : 'blocked'); return; } console.warn('server unavailable, trying direct mode', e.message); }
    }
    if (!S.mode) {
      if (S.prof.role !== 'admin' && S.prof.role !== 'member') { showWelcome(); authSheet('soon'); return; }
      const k = await FB.api.keys(); cfg.key = k.youtubeKey || ''; cfg.gkey = k.geminiKey || ''; cfg.akey = k.anthropicKey || '';
      S.mode = 'direct';
    }
    closeAuth(); showApp();
    $('#avatar').textContent = (u.displayName || u.email || '?')[0].toUpperCase();
    $('#userName').textContent = u.displayName || (u.email || '').split('@')[0];
    try { const m = await FB.api.meta(); if (m.profiles && m.profiles.length) { ST.profiles = m.profiles; ST.prof = m.prof || m.profiles[0].id; saveST(false); syncStudioForm(); } } catch {}
    renderUsage(); syncAiToggle(); renderPlans(); route();
    loadSaved(); loadChannels(); // the header's channel picker needs the channels on every page
    const intent = LS.get('intent', null); LS.del('intent');
    if (intent && intent !== 'free' && S.mode === 'server' && S.me && S.me.plan === 'free' && !S.me.unlimited) checkout(intent, BILL_IV);
    if (S.mode === 'direct' && isAdmin() && (!cfg.key || !cfg.gkey)) toast('Add the shared YouTube and Gemini keys under Account');
  } catch (e) { authSheet('error', e.message || String(e)); }
}
function startFB() {
  const t = setTimeout(() => { if (!FB.api) { showWelcome(); authSheet('error', 'The sign-in service didn\'t load. Check your connection.'); } }, 15000);
  const begin = () => {
    clearTimeout(t); FB.api = window.HL_FB;
    if (!FB.api || FB.api.error || !FB.api.enabled) { showWelcome(); authSheet('error', (FB.api && FB.api.error) || 'Sign-in isn\'t set up.'); return; }
    FB.api.onUser(onAuth);
  };
  if (window.HL_FB) begin(); else window.addEventListener('hl-fb', begin, { once: true });
}

/* ---------- routing ---------- */
const VIEWS = { home: 'Home', channels: 'Channels', calendar: 'Calendar', checkout: 'Checkout', niche: 'Niche', studio: 'Studio', analyzer: 'Analyzer', saved: 'Saved', plans: 'Plans', connections: 'AI connections', connect: 'Connect an AI tool', account: 'Account' };
function route() {
  if ($('#app').hidden) return;
  const raw = location.hash.slice(1);
  let v = raw.split(/[/?]/)[0];
  if (v === 'billing') v = 'account';
  if (!VIEWS[v]) v = 'home';
  document.body.classList.remove('nav-open');
  $$('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  $$('.nav a').forEach(a => { const on = a.dataset.v === v; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.title = VIEWS[v] + ' · HookLine';
  if (v === 'home') renderHome();
  else if (v === 'channels') { channelReturn(raw); renderChannels(); }
  else if (v === 'calendar') renderCalendar();
  else if (v === 'checkout') renderCheckout(raw.split('/')[1] || '');
  else if (v === 'niche') renderNiche();
  else if (v === 'studio') { if (!$('#studioOut').innerHTML) renderPacks(); syncCost(); }
  else if (v === 'analyzer') renderAnalyzer();
  else if (v === 'saved') renderSaved();
  else if (v === 'plans') { renderPlans(); refreshMe().then(renderPlans); }
  else if (v === 'connections') renderConnections();
  else if (v === 'connect') renderConsent(raw.split('/')[1] || '');
  else if (v === 'account') renderAccount();
  if (/[?]upgraded=1/.test(raw)) { toast('Thanks! Your plan updates in a few seconds'); setTimeout(() => refreshMe().then(() => { renderAccount(); renderUsage(); }), 2500); history.replaceState(null, '', '#billing'); }
}
const go = v => { if (location.hash !== '#' + v) location.hash = v; else route(); window.scrollTo(0, 0); };
const findVid = id => (SCAN && SCAN.videos.find(v => v.id === id)) || (AV && AV.id === id ? AV : null);
function openPack(p) {
  // The Studio form follows the opened pack, so New idea or Regenerate stay in the pack's own niche.
  if (p.niche) { $('#stNiche').value = p.niche; ST.fmt = p.fmt === 'long' ? 'long' : 'short'; ST.make = p.make === 'film' ? 'film' : 'ai'; if (p.style) ST.style = p.style; syncMake(); syncFmt(); saveST(false); renderSeed(); }
  ST.packs = [p]; ST.view = 0; ST.savedView = true; go('studio'); renderPacks(); if (innerWidth < 1100) setTimeout(() => $('#studioOut').scrollIntoView({ block: 'start' }), 30); }

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const g = e.target.closest('[data-auth]');
  if (g) { e.preventDefault(); if (g.dataset.intent) LS.set('intent', g.dataset.intent); authSheet(g.dataset.auth); return; }
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act, d = t.dataset;
  if (a === 'copy') copy(CLIP.get(d.c) || '');
  else if (a === 'sheet-close') closeSheet();
  else if (a === 'nav-open') document.body.classList.add('nav-open');
  else if (a === 'nav-close') document.body.classList.remove('nav-open');
  else if (a === 'q') { go('niche'); runScan(d.q).catch(() => {}); }
  else if (a === 'refresh') runScan(SCAN.q, { force: true }).catch(() => {});
  else if (a === 'sub') { NS.sub = d.k; renderNiche(); }
  else if (a === 'fmt') { NS.f = d.f; renderNiche(); }
  else if (a === 'kw') { $('#nicheQ').value = (SCAN.q + ' ' + d.k).trim(); $('#nicheQ').focus(); window.scrollTo(0, 0); toast('Press Scan to search this'); }
  else if (a === 'cell') { $$('.cell.sel').forEach(c => c.classList.remove('sel')); t.classList.add('sel'); $('#cellinfo').innerHTML = `${DAYS_LONG[d.d]}, ${blk(+d.b, true)}: ${d.n} video${d.n > 1 ? 's' : ''} posted, growing ${d.a}× the niche's median speed. <button class="btn sm" style="margin-left:6px" data-act="cell-show" data-d="${esc(d.d)}" data-b="${esc(d.b)}">Show ${+d.n > 1 ? 'these ' + esc(d.n) + ' videos' : 'this video'}</button>`; }
  else if (a === 'cell-show') { NS.pf.day = String(d.d); NS.pf.time = 'b' + d.b; NS.sub = 'trend'; NS.pfOpen = true; renderNiche(); }
  else if (a === 'pf-clear') { NS.pf = { ...PF0, sort: NS.pf.sort }; renderNiche(); }
  else if (a === 'analyze') { go('analyzer'); analyzeVideo(d.id); }
  else if (a === 'an-recent') analyzeVideo(d.id);
  else if (a === 'seed') {
    const v = findVid(d.id); if (!v || $('#stGo').disabled) return;
    t.disabled = true;
    let full = v; if (S.mode !== 'server' || left('analyses') > 0) { try { full = await getVideo(d.id); } catch {} }
    t.disabled = false;
    setSeed(full); if (SCAN) $('#stNiche').value = SCAN.q;
    ST.fmt = full.isShort ? 'short' : 'long'; ST.style = 'match'; $('#stStyle').value = 'match'; $('#stCustomWrap').hidden = true; syncFmt(); saveST();
    go('studio'); generate();
  }
  else if (a === 'clear-seed') setSeed(null);
  else if (a === 'to-studio') { $('#stNiche').value = SCAN.q; setSeed(null); saveST(); go('studio'); }
  else if (a === 'brief-retry') fillBrief(true);
  else if (a === 'break-retry') fillBreakdown(true);
  else if (a === 'idea-studio') {
    const i = IDEAS.get(d.k); if (!i || $('#stGo').disabled) return;
    if (i.fromVideo && AV) { t.disabled = true; setSeed(AV); $('#stNiche').value = await nicheFor(AV); ST.style = 'match'; $('#stStyle').value = 'match'; t.disabled = false; }
    else { $('#stNiche').value = i.niche; setSeed(null); }
    $('#stNotes').value = `Build this idea: "${i.title}". ${i.hook}`;
    ST.fmt = i.fmt; syncFmt(); saveST(); go('studio'); generate();
  }
  else if (a === 'an-gen') { if ($('#stGo').disabled) return; t.disabled = true; const nn = await nicheFor(AV); t.disabled = false; setSeed(AV); $('#stNiche').value = nn; ST.fmt = AV.isShort ? 'short' : 'long'; ST.style = 'match'; $('#stStyle').value = 'match'; $('#stCustomWrap').hidden = true; syncFmt(); saveST(); go('studio'); generate(); }
  else if (a === 'an-pack') { if (AV) copy(anPack(AV), 'Pack copied. Paste it into any AI tool'); }
  else if (a === 'an-scan') { const nn = await nicheFor(AV); go('niche'); runScan(nn).catch(() => {}); }
  else if (a === 'thumb') saveThumb(d.u);
  else if (a === 'pack-tab') { ST.view = +d.i; renderPacks(); }
  else if (a === 'save-pack') {
    const p = ST.packs.find(x => x.id === d.id); if (!p) return;
    if (await savePack(p)) { t.textContent = 'Saved'; t.disabled = true; toast(p.postAt ? 'Saved. Post it ' + fmtWhen(p.postAt) : 'Saved'); }
  }
  else if (a === 'del-saved') {
    const p = SAVED.find(x => x.id === d.id); if (!p) return;
    if (!confirm(`Delete “${p.idea?.name || 'this pack'}”? This can't be undone.`)) return;
    await deletePack(d.id); toast('Deleted');
    if (location.hash.startsWith('#studio')) { ST.packs = []; ST.savedView = false; go('saved'); } else renderSaved();
  }
  else if (a === 'open-saved') { const p = SAVED.find(x => x.id === d.id); if (p) openPack(p); }
  else if (a === 'mark') { await updatePack(d.id, { status: d.s }); toast('Marked as ' + statusLabel(d.s).toLowerCase()); renderHome(); }
  else if (a === 'sv-f') { SV.f = d.k; renderSaved(); }
  else if (a === 'export-csv') exportCsv();
  else if (a === 'regen') { if (!t.disabled) generate(); }
  else if (a === 'checkout') { closeSheet(); checkout(d.plan, d.iv || BILL_IV); }
  else if (a === 'portal') portal();
  else if (a === 'rm-app') { if (!confirm('Remove this app? It loses access to HookLine right away.')) return; try { await api('/api/connections/apps/' + encodeURIComponent(d.id), undefined, 'DELETE'); toast('Removed'); renderConnections(); } catch (x) { toast(x.message); } }
  else if (a === 'rm-token') { if (!confirm('Delete this token? Anything using it stops working.')) return; try { await api('/api/connections/tokens/' + encodeURIComponent(d.id), undefined, 'DELETE'); toast('Deleted'); renderConnections(); } catch (x) { toast(x.message); } }
  else if (a === 'consent') consent(d.id, d.allow === '1', t);
  else if (a === 'signout') signOutHere();
  else if (a === 'rm-profile') { if (ST.profiles.length < 2) return; ST.profiles = ST.profiles.filter(x => x.id !== d.id); if (ST.prof === d.id) ST.prof = ST.profiles[0].id; saveST(); syncStudioForm(); renderAccount(); }
  else if (a === 'keys-show') { const show = $('#fbYt').type === 'password'; ['#fbYt', '#fbGem'].forEach(x => $(x).type = show ? 'text' : 'password'); t.textContent = show ? 'Hide' : 'Show'; }
  else if (a === 'keys-save') {
    const o = $('#keysOut'); o.textContent = 'Saving…';
    try { const k = { youtubeKey: $('#fbYt').value.trim(), geminiKey: $('#fbGem').value.trim() }; await FB.api.saveKeys(k); cfg.key = k.youtubeKey; cfg.gkey = k.geminiKey; LS.del('gmodels'); syncAiToggle(); o.textContent = 'Saved for the team'; }
    catch (x) { o.textContent = x.message; }
  }
  else if (a === 'clear-cache') { LS.get('scanidx', []).forEach(k => LS.del('scan:' + k)); LS.set('scanidx', []); toast('Cached scans cleared'); }
});
$('#authSheet').addEventListener('submit', async e => {
  const f = e.target.closest('#authForm'); if (!f) return; e.preventDefault();
  const btn = $('#authGo'), err = $('#authErr'), em = $('#authEmail').value.trim(), pw = $('#authPass').value;
  btn.disabled = true; err.textContent = '';
  try { if (f.dataset.mode === 'signup') { await FB.api.signUp(em, pw); toast('Account created. Check your email for the link.'); } else await FB.api.signIn(em, pw); }
  catch (x) { err.textContent = authMsg(x); btn.disabled = false; }
});
$('#authSheet').addEventListener('click', async e => {
  const b = e.target.closest('[data-g]'); if (!b) return; const g = b.dataset.g;
  if (g === 'login' || g === 'signup') authSheet(g);
  else if (g === 'close') closeAuth();
  else if (g === 'google') { try { await FB.api.google(); } catch (x) { const m = authMsg(x); if (m) { const er = $('#authErr'); if (er) er.textContent = m; else toast(m); } } }
  else if (g === 'reset') { const em = ($('#authEmail')?.value || '').trim(); if (!em) { $('#authErr').textContent = 'Type your email above first.'; return; } try { await FB.api.reset(em); $('#authErr').style.color = 'var(--pos)'; $('#authErr').textContent = 'Reset link sent. Check your email.'; } catch (x) { $('#authErr').textContent = authMsg(x); } }
  else if (g === 'signout') { closeAuth(); signOutHere(); }
  else if (g === 'acc') switchAccount(b.dataset.uid);
  else if (g === 'resend') { try { await FB.api.resendVerify(); toast('Email sent'); } catch (x) { toast(authMsg(x)); } }
  else if (g === 'recheck') { authSheet('loading', 'Checking…'); try { onAuth(await FB.api.reload()); } catch (x) { authSheet('error', x.message); } }
  else if (g === 'retry') location.reload();
});
document.addEventListener('click', e => { const b = e.target.closest('[data-bill-toggle] button'); if (!b) return; BILL_IV = b.dataset.iv; LS.set('billiv', BILL_IV); renderPlans(); });
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.closest('[data-pf]') && SCAN) {
    const k = t.dataset.pf; NS.pf[k] = t.value; NS.pfOpen = true;
    if (k === 'when' && t.value === 'custom' && !NS.pf.from && !NS.pf.to) { NS.pf.from = toLocalInput(Math.max(SCAN.at - SCAN.days * 864e5, Date.now() - 7 * 864e5)); NS.pf.to = toLocalInput(Date.now()); }
    if (k === 'when' && t.value !== 'custom') { NS.pf.from = ''; NS.pf.to = ''; }
    renderNiche();
  } else if (t.dataset.planStatus) { await updatePack(t.dataset.planStatus, { status: t.value }); ST.packs[0] && (ST.packs[0].status = t.value); toast('Moved to ' + statusLabel(t.value).toLowerCase()); }
  else if (t.dataset.planAt) { const ms = t.value ? +new Date(t.value) : null; await updatePack(t.dataset.planAt, { postAt: ms }); renderPacks(); toast(ms ? 'Post time set' : 'Post time cleared'); }
  else if (t.id === 'setRegion' || t.id === 'setLang') { cfg.region = $('#setRegion').value; cfg.lang = $('#setLang').value; saveCfg(); toast('Saved. New scans use this setting'); }
  else if (t.id === 'stProfile') {
    if (t.value === 'new') { const id = 'p' + Date.now().toString(36); ST.profiles.push({ id, chan: '', days: [], hour: 18 }); ST.prof = id; }
    else ST.prof = t.value;
    saveST(); syncStudioForm(); $('#stChanBox').open = true; $('#stChan').focus();
  } else if (t.dataset.uid) {
    try { await FB.api.setUser(t.dataset.uid, { [t.dataset.field]: t.value }); toast(t.dataset.field === 'plan' ? 'Plan updated' : 'Access updated'); loadTeam(); } catch (x) { toast(x.message); }
  }
});
document.addEventListener('toggle', e => { if (e.target.id === 'pfBox') NS.pfOpen = e.target.open; }, true);
$('#stFmt').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ST.fmt = b.dataset.f; syncFmt(); saveST(); });
$('#stStyle').addEventListener('change', e => { ST.style = e.target.value; $('#stCustomWrap').hidden = ST.style !== 'custom'; saveST(); });
$('#stTool').addEventListener('change', e => { ST.tool = e.target.value; saveST(); });
$('#stDays').addEventListener('click', e => { const b = e.target.closest('button[data-d]'); if (!b) return; const p = prof(), d = +b.dataset.d; p.days = p.days.includes(d) ? p.days.filter(x => x !== d) : [...p.days, d]; saveST(); });
$('#stHour').addEventListener('change', () => saveST());
$('#stChan').addEventListener('change', () => { saveST(); renderChanSum(); });
$('#stAi').addEventListener('change', syncCost);
$('#nicheForm').addEventListener('submit', e => { e.preventDefault(); runScan($('#nicheQ').value).catch(() => {}); });
$('#days').addEventListener('change', () => { if (SCAN) runScan(SCAN.q).catch(() => {}); });
$('#studioForm').addEventListener('submit', e => { e.preventDefault(); generate(); });
$('#anForm').addEventListener('submit', e => { e.preventDefault(); analyzeVideo($('#anUrl').value); });
$('#cmdForm').addEventListener('submit', e => {
  e.preventDefault(); const q = $('#cmdQ').value.trim(); if (!q) return;
  if (HLE.vidId(q) && /youtu|^[\w-]{11}$/.test(q)) { go('analyzer'); analyzeVideo(q); } else { go('niche'); runScan(q).catch(() => {}); }
  $('#cmdQ').value = '';
});
$('#anPaste').addEventListener('click', async () => {
  try { const t = await navigator.clipboard.readText(); $('#anUrl').value = t; if (HLE.vidId(t)) analyzeVideo(t); }
  catch { $('#anUrl').focus(); toast('Press and hold the box, then tap Paste'); }
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'tokForm') return; e.preventDefault();
  try { NEWTOK = await api('/api/connections/tokens', { name: $('#tokName').value.trim() || 'Personal token' }); renderConnections(); } catch (x) { toast(x.message); }
});
$('#sheet').addEventListener('click', e => { if (e.target === $('#sheet')) closeSheet(); });
document.addEventListener('input', e => { if (e.target.id === 'savedQ') { SV.q = e.target.value; renderSavedList(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.body.classList.remove('nav-open'); });
$('#authSheet').addEventListener('click', e => { if (e.target === $('#authSheet') && !$('#authSheet [data-g=recheck]') && !$('#authSheet .spin')) closeAuth(); });
window.addEventListener('hashchange', () => { route(); if (!$('#welcome').hidden && location.hash.startsWith('#connect/')) authSheet('login'); });

/* ---------- init ---------- */
renderRecent(); renderAnRecent(); syncStudioForm(); renderSavedCount();
const lastKey = LS.get('scanidx', [])[0];
if (lastKey) { SCAN = LS.get('scan:' + lastKey, null); if (SCAN) { $('#nicheQ').value = SCAN.q; $('#days').value = String(SCAN.days); } }
startFB();
})();
