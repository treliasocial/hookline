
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
