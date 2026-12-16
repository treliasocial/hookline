/* HookLine — YouTube niche research + content studio. Runs fully in the browser.
   The YouTube API key is never stored in this file: it lives in this device's localStorage. */
(() => {
'use strict';

/* ---------- basics ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ICONS = {'refresh-cw': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /> <path d="M21 3v5h-5" /> <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /> <path d="M8 16H3v5" />','check': '<path d="M20 6 9 17l-5-5" />','circle-alert': '<circle cx="12" cy="12" r="10" /> <line x1="12" x2="12" y1="8" y2="12" /> <line x1="12" x2="12.01" y1="16" y2="16" />','copy': '<rect width="14" height="14" x="8" y="8" rx="2" ry="2" /> <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />','external-link': '<path d="M15 3h6v6" /> <path d="M10 14 21 3" /> <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />','x': '<path d="M18 6 6 18" /> <path d="m6 6 12 12" />','play': '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />','trending-up': '<path d="M16 7h6v6" /> <path d="m22 7-8.5 8.5-5-5L2 17" />','clock': '<circle cx="12" cy="12" r="10" /> <path d="M12 6v6l4 2" />'};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const LS = {
  get(k, d) { try { const v = localStorage.getItem('hl_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('hl_' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem('hl_' + k); } catch {} }
};
const cfg = Object.assign({ key: '', akey: '', gkey: '', model: 'claude-sonnet-5-5', region: 'US', lang: 'en' }, LS.get('cfg', {}));
const aiProvider = () => cfg.gkey ? 'gemini' : cfg.akey ? 'claude' : null;
const AI_NAME = { gemini: 'Gemini', claude: 'Claude' };
const FB_ON = !!(window.HL_FIREBASE && window.HL_FIREBASE.config && window.HL_FIREBASE.config.apiKey);
const saveCfg = () => LS.set('cfg', FB_ON ? { ...cfg, key: '', gkey: '', akey: '' } : cfg);
if (FB_ON) { cfg.key = cfg.gkey = cfg.akey = ''; saveCfg(); }

const nf = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const num = n => (n == null || isNaN(n)) ? '–' : nf.format(n);
const pct = n => (n * 100).toFixed(n < 0.1 ? 1 : 0) + '%';
const fx = r => r >= 100 ? Math.round(r) + '×' : r >= 10 ? r.toFixed(0) + '×' : r.toFixed(1) + '×';
const ago = h => h < 1 ? 'just now' : h < 24 ? Math.round(h) + 'h' : h < 336 ? Math.round(h / 24) + 'd' : h < 1460 ? Math.round(h / 168) + 'w' : h < 17520 ? Math.round(h / 730) + 'mo' : Math.round(h / 8760) + 'y';
const clock = s => { s = Math.round(s); const h = s / 3600 | 0, m = (s % 3600) / 60 | 0, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hr = (h, long) => { const a = h % 24; return (a % 12 || 12) + (long ? (a < 12 ? ' AM' : ' PM') : (a < 12 ? 'a' : 'p')); };
const blk = (b, long) => hr(b * 3, long) + '–' + hr(b * 3 + 3, long);
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'your time zone'; } })();
const med = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const tcase = s => s.split(' ').map(w => w ? w[0].toUpperCase() + w.slice(1) : w).join(' ');
const camel = s => '#' + s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const iso = t => new Date(t).toISOString();

let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 1900); }
const CLIP = new Map();
const clip = text => { const k = 'c' + CLIP.size; CLIP.set(k, text); return k; };
async function copy(text, label = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(label); }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-999px';
    document.body.append(ta); ta.select(); try { document.execCommand('copy'); toast(label); } catch { toast('Copy failed'); } ta.remove();
  }
}

/* ---------- quota ---------- */
const ptDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
const quota = () => { const q = LS.get('quota', { d: '', u: 0 }); return q.d === ptDay() ? q : { d: ptDay(), u: 0 }; };
function addQuota(n) { const q = quota(); q.u += n; LS.set('quota', q); renderQuota(); }
function renderQuota() {
  const u = quota().u, el = $('#quota');
  el.innerHTML = '<i></i>' + esc(num(u)) + ' / 10k';
  el.className = 'quota' + (u > 9000 ? ' bad' : u > 7000 ? ' warn' : '');
}

/* ---------- YouTube API ---------- */
const COST = { search: 100, videos: 1, channels: 1 };
async function yt(ep, params, key = cfg.key) {
  if (!key) { openSettings(); throw new Error('Add your YouTube API key in Settings first.'); }
  const u = new URL('https://www.googleapis.com/youtube/v3/' + ep);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
  u.searchParams.set('key', key);
  let r, j = {};
  try { r = await fetch(u); } catch { throw new Error('Network error. Check your connection.'); }
  try { j = await r.json(); } catch {}
  addQuota(COST[ep] || 1);
  if (!r.ok) {
    const reason = j.error?.errors?.[0]?.reason || '';
    if (reason === 'quotaExceeded') throw new Error('Daily YouTube quota is used up. It resets at midnight Pacific time.');
    if (/keyInvalid|API key not valid/i.test(reason + (j.error?.message || ''))) throw new Error('That YouTube API key was rejected. Check it in Settings.');
    if (r.status === 403 && /referer|referrer/i.test(j.error?.message || '')) throw new Error('Your API key blocks this website. Add this site to the key\'s website restrictions in Google Cloud.');
    throw new Error(j.error?.message || ('YouTube error ' + r.status));
  }
  return j;
}
const isoDur = s => { const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(s || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };

async function details(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const j = await yt('videos', { part: 'snippet,statistics,contentDetails,player', id: ids.slice(i, i + 50).join(','), maxHeight: 400 });
    out.push(...(j.items || []));
  }
  return out;
}
async function channelsInfo(ids) {
  const map = {};
  for (let i = 0; i < ids.length; i += 50) {
    const j = await yt('channels', { part: 'snippet,statistics', id: ids.slice(i, i + 50).join(',') });
    for (const c of j.items || []) map[c.id] = {
      subs: c.statistics?.hiddenSubscriberCount ? null : +c.statistics?.subscriberCount || 0,
      vids: +c.statistics?.videoCount || 0, title: c.snippet?.title || ''
    };
  }
  return map;
}
function norm(v, ch, full) {
  const s = v.snippet || {}, st = v.statistics || {}, d = isoDur(v.contentDetails?.duration);
  const w = +v.player?.embedWidth || 0, h = +v.player?.embedHeight || 0;
  const isShort = d > 0 && d <= 180 && (w > 0 ? h > w : d <= 60);
  const ageH = Math.max(3, (Date.now() - new Date(s.publishedAt)) / 36e5);
  const views = +st.viewCount || 0, likes = +st.likeCount || 0, comments = +st.commentCount || 0;
  const t = s.thumbnails || {};
  const subs = ch ? ch.subs : null;
  return {
    id: v.id, title: s.title || '', desc: full ? (s.description || '') : (s.description || '').slice(0, 400),
    tags: (s.tags || []).slice(0, full ? 500 : 25), ch: s.channelTitle || '', chId: s.channelId || '', pub: s.publishedAt,
    cat: s.categoryId, lang: s.defaultAudioLanguage || s.defaultLanguage || '',
    thumb: (t.medium || t.high || t.default || {}).url || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
    dur: d, isShort, views, likes, comments, ageH, vph: views / ageH, subs,
    ratio: subs ? views / Math.max(subs, 100) : null, eng: views ? (likes + comments) / views : 0,
    live: s.liveBroadcastContent || 'none'
  };
}

/* ---------- niche scan ---------- */
const scanKey = (q, days) => q.toLowerCase().replace(/\s+/g, ' ').trim() + '|' + days + '|' + cfg.region + '|' + cfg.lang;
function putCached(k, scan) {
  const idx = LS.get('scanidx', []).filter(x => x !== k); idx.unshift(k);
  while (idx.length > 6) LS.del('scan:' + idx.pop());
  LS.set('scanidx', idx);
  if (!LS.set('scan:' + k, scan)) { while (idx.length > 1) LS.del('scan:' + idx.pop()); LS.set('scanidx', idx); LS.set('scan:' + k, scan); }
}
async function fetchScan(q, days) {
  const now = Date.now();
  const base = { part: 'id', type: 'video', q, maxResults: 50, regionCode: cfg.region, relevanceLanguage: cfg.lang };
  const res = await Promise.all([
    yt('search', { ...base, order: 'viewCount', publishedAfter: iso(now - days * 864e5) }),
    yt('search', { ...base, order: 'viewCount', publishedAfter: iso(now - days * 864e5), videoDuration: 'short' }),
    yt('search', { ...base, order: 'relevance', publishedAfter: iso(now - 7 * 864e5) })
  ]);
  const ids = [...new Set(res.flatMap(r => (r.items || []).map(i => i.id?.videoId)).filter(Boolean))];
  if (!ids.length) throw new Error('No videos found for “' + q + '” in that window. Try a broader niche or a longer window.');
  const raw = (await details(ids)).filter(v => (v.snippet?.liveBroadcastContent || 'none') === 'none');
  const chs = await channelsInfo([...new Set(raw.map(v => v.snippet.channelId))]);
  return { q, days, region: cfg.region, at: Date.now(), videos: raw.map(v => norm(v, chs[v.snippet.channelId])) };
}

/* ---------- analysis ---------- */
const STOP = new Set(('the a an and or of to in on for with is are was be this that it its you your me my we our at by from as how what why when who vs but not no so if all just get got can will do did does has have had he she they them his her their im dont ' +
  'new video videos shorts short official full part ep episode 2023 2024 2025 2026 amp de la el y que en es un una los las more most best top one out up into about after before day days time like subscribe channel watch viral trending ' +
  'fyp foryou foryoupage shortsfeed ytshorts youtubeshorts shortvideo reels shortsvideo trend tiktok using use used make made making gets free still even ever never always really much very first last every two three way thing things here there now then than been being would could should only').split(' '));
const GENERIC = new Set(('animation animations animated animator video videos shorts short asmr gameplay gaming game games tutorial tutorials compilation edit edits story stories challenge content cartoon cartoons funny memes meme vlog vlogs ideas tips ' +
  'kids kid children child toddler toddlers baby babies family friendly comedy fun satisfying cute epic hd 4k 3d 2d movie film music song songs learning educational nursery rhymes rhyme storytime moments clip clips scene scenes').split(' '));
const tok = s => s.toLowerCase().replace(/'s\b/g, '').replace(/[#@]/g, ' ').replace(/[^\p{L}\p{N}' ]+/gu, ' ').split(/\s+/).filter(w => w.length > 1);

const PATS = [
  ['vs', /\bvs\.?\b|\bversus\b/i, '“X vs Y” matchup'],
  ['q', /\?/, 'Question'],
  ['first', /^(i|we)\b|\b(i|we) (made|built|tried|survived|became|spent|tested|turned|put|gave)\b/i, 'First person (I / We)'],
  ['num', /\b\d+\b/, 'Number in title'],
  ['ell', /\.\.\.|…/, 'Cliffhanger “…”'],
  ['caps', /\b[A-Z]{3,}\b/, 'ALL-CAPS power word'],
  ['pov', /\bpov\b/i, 'POV framing'],
  ['emoji', /\p{Extended_Pictographic}/u, 'Emoji'],
  ['ex', /!/, 'Exclamation'],
  ['hash', /#\w/, 'Hashtag in title'],
  ['paren', /[([]/, 'Brackets / parentheses']
];
function patterns(list) {
  if (!list.length) return [];
  const top = [...list].sort((a, b) => b.vph - a.vph).slice(0, Math.max(5, Math.ceil(list.length / 4)));
  const share = (arr, re) => arr.filter(v => re.test(v.title)).length / arr.length;
  return PATS.map(([k, re, label]) => { const t = share(top, re), a = share(list, re); return { k, label, top: t, lift: t / Math.max(a, 0.02) }; })
    .filter(p => p.top >= 0.15).sort((a, b) => b.top * Math.min(b.lift, 2) - a.top * Math.min(a.lift, 2));
}
function keywords(list, q) {
  const qw = new Set(tok(q)), score = new Map(), cnt = new Map();
  for (const v of list) {
    const w = Math.log10(10 + v.vph), seen = new Map();
    const t = tok(v.title);
    t.forEach((x, i) => {
      if (!STOP.has(x) && !qw.has(x) && x.length > 2 && !/^\d+$/.test(x)) seen.set(x, 1);
      const y = t[i + 1];
      if (y && !STOP.has(x) && !STOP.has(y) && !(qw.has(x) && qw.has(y)) && !/^\d+$/.test(x) && !/^\d+$/.test(y)) seen.set(x + ' ' + y, 1.2);
    });
    for (const tg of v.tags.slice(0, 15)) {
      const s = tg.toLowerCase().trim();
      if (s && s.length < 32 && s.split(' ').length <= 3 && !STOP.has(s) && !qw.has(s) && s !== q.toLowerCase() && !seen.has(s)) seen.set(s, 0.5);
    }
    for (const [k, m] of seen) { score.set(k, (score.get(k) || 0) + w * m); cnt.set(k, (cnt.get(k) || 0) + 1); }
  }
  const sq = x => x.replace(/[^\p{L}\p{N}]/gu, ''), qs = sq(q.toLowerCase());
  const sorted = [...score].filter(([k]) => cnt.get(k) >= 2 && sq(k) !== qs).sort((a, b) => b[1] - a[1]);
  const out = [];
  for (const [t, s] of sorted) {
    if (out.some(r => (' ' + r.t + ' ').includes(' ' + t + ' '))) continue;
    const sub = out.findIndex(r => (' ' + t + ' ').includes(' ' + r.t + ' '));
    if (sub >= 0) { if (s >= out[sub].s * 0.6) out[sub] = { t, s, n: cnt.get(t) }; continue; }
    out.push({ t, s, n: cnt.get(t) });
    if (out.length >= 24) break;
  }
  return out;
}
function heat(list) {
  const base = med(list.map(v => v.vph)) || 1;
  const g = [...Array(7)].map(() => [...Array(8)].map(() => ({ n: 0, s: 0 })));
  for (const v of list) { const d = new Date(v.pub); const c = g[(d.getDay() + 6) % 7][Math.floor(d.getHours() / 3)]; c.n++; c.s += Math.min(v.vph / base, 8); }
  const cells = [];
  g.forEach((row, d) => row.forEach((c, b) => { if (c.n) { c.avg = c.s / c.n; c.conf = c.avg * c.n / (c.n + 1); cells.push({ d, b, ...c }); } }));
  const max = Math.max(0.01, ...cells.map(c => c.conf));
  let pool = cells.filter(c => c.n >= 2); if (pool.length < 3) pool = cells;
  const best = [...pool].sort((a, b) => b.conf - a.conf).slice(0, 3);
  const agg = key => { const r = []; for (const c of cells) { const i = key(c); r[i] = r[i] || { n: 0, s: 0 }; r[i].n += c.n; r[i].s += c.s; } return r; };
  return { g, max, best, n: list.length, days: agg(c => c.d), blocks: agg(c => c.b) };
}
const AN = new WeakMap();
function analyze(scan) {
  if (AN.has(scan)) return AN.get(scan);
  const V = scan.videos, F = {};
  for (const f of ['all', 'short', 'long']) {
    const list = f === 'all' ? V : V.filter(v => f === 'short' ? v.isShort : !v.isShort);
    const mv = med(list.map(v => v.views)) || 1, mvph = med(list.map(v => v.vph)) || 1;
    const recent = scan.filtered ? list : list.filter(v => v.ageH <= 168);
    const trend = [...(recent.length >= 6 ? recent : list)].sort((a, b) => b.vph - a.vph).slice(0, scan.filtered ? 50 : 20);
    const scored = list.map(v => ({ v, out: v.views / mv, score: Math.log10(v.views + 10) * Math.sqrt(Math.min(v.ratio ?? v.views / mv, 200)) * Math.pow(v.vph / mvph, 0.35) }));
    let bo = scored.filter(x => x.v.views >= mv * 0.8 && ((x.v.ratio != null && x.v.ratio >= 1.5) || x.out >= 3));
    if (bo.length < 4) bo = scored;
    bo = bo.sort((a, b) => b.score - a.score).slice(0, 15).map(x => x.v);
    F[f] = { list, mv, mvph, trend, bo, heat: heat(list), pats: patterns(list) };
  }
  const a = { F, kw: keywords(V, scan.q) };
  AN.set(scan, a);
  return a;
}

/* ---------- niche view ---------- */
let SCAN = null;
const NS = Object.assign({ sub: 'trend', f: 'all' }, LS.get('ns', {}));

/* ---------- post date & time filter (Niche results) ---------- */
const PF0 = { when: 'any', from: '', to: '', day: 'any', time: 'any', sort: 'rank' };
NS.pf = Object.assign({}, PF0, NS.pf || {});
const DAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PF_WHEN = [['any', 'Any time'], ['24', 'Last 24 hours'], ['72', 'Last 3 days'], ['168', 'Last 7 days'], ['336', 'Last 14 days'], ['720', 'Last 30 days'], ['custom', 'Custom range…']];
const PF_PARTS = [['p0', 'Late night 12a–6a', 0, 6, 'late at night (12–6 AM)'], ['p1', 'Morning 6a–12p', 6, 12, 'in the morning (6 AM–12 PM)'],
  ['p2', 'Afternoon 12p–6p', 12, 18, 'in the afternoon (12–6 PM)'], ['p3', 'Evening 6p–12a', 18, 24, 'in the evening (6 PM–12 AM)']];
const PF_SORT = [['rank', 'Ranked'], ['new', 'Newest first'], ['old', 'Oldest first']];
const pfDated = pf => pf.when !== 'any' && (pf.when !== 'custom' || !!(pf.from || pf.to));
const pfTimed = pf => pf.day !== 'any' || pf.time !== 'any';
const pfActive = pf => pfDated(pf) || pfTimed(pf);
const toLocalInput = ms => new Date(ms - new Date(ms).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
const posted = iso => { const t = new Date(iso); return t.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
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
let PFS = null;
const PFC = new Map();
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
    else if (pf.from) out.push('after ' + posted(pf.from));
    else if (pf.to) out.push('before ' + posted(pf.to));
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
  const sortO = PF_SORT.map(([v, l]) => opt(v, l, pf.sort)).join('');
  const lo = toLocalInput(scan.at - scan.days * 864e5), hi = toLocalInput(Date.now());
  const lab = (on, txt, sel) => `<label class="${on ? 'on' : ''}">${txt}${sel}</label>`;
  let h = `<div class="pfilter">
    ${lab(pf.when !== 'any', 'Posted', `<select data-pf="when" aria-label="Posted">${whenO}</select>`)}
    ${lab(pf.day !== 'any', 'Day', `<select data-pf="day" aria-label="Day posted">${dayO}</select>`)}
    ${lab(pf.time !== 'any', 'Time', `<select data-pf="time" aria-label="Time posted">${timeO}</select>`)}
    ${lab(pf.sort !== 'rank', 'Sort', `<select data-pf="sort" aria-label="Sort videos">${sortO}</select>`)}
    ${pf.when === 'custom' ? `<div class="pf-range"><label>From<input type="datetime-local" data-pf="from" value="${esc(pf.from)}" min="${lo}" max="${hi}"></label><label>To<input type="datetime-local" data-pf="to" value="${esc(pf.to)}" min="${lo}" max="${hi}"></label></div>` : ''}
  </div>`;
  if (pfActive(pf)) {
    const d = pfDesc(pf, timesTab);
    h += `<div class="pfstat"><span>Showing <b>${shown}</b> of ${scan.videos.length} videos${d ? ' posted ' + esc(d) : ''}${timesTab && pfTimed(pf) ? '. The heat map always shows every day and time, so only the Posted filter applies here' : ''}. Times are in ${esc(TZ)}.</span><button class="btn sm" data-act="pf-clear">Clear filters</button></div>`;
  }
  return h;
}
const recentQ = () => LS.get('recentQ', []);
function addRecent(q) { LS.set('recentQ', [q, ...recentQ().filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 8)); renderRecent(); }
function renderRecent() {
  const r = recentQ();
  $('#recent').innerHTML = r.map(q => `<button class="chip" data-act="q" data-q="${esc(q)}">${esc(q)}</button>`).join('');
}
async function runScan(q, { force = false } = {}) {
  q = (q || '').trim(); if (!q) return null;
  $('#nicheQ').value = q;
  const days = +$('#days').value || 30, k = scanKey(q, days);
  const c = !force && LS.get('scan:' + k, null);
  if (c && Date.now() - c.at < 6 * 36e5) { SCAN = c; addRecent(q); renderNiche(); return SCAN; }
  $('#nicheOut').innerHTML = `<p class="status"><span class="spin"></span> Scanning “${esc(q)}”: pulling up to 150 recent videos (about 300 quota units)…</p>`;
  try { SCAN = await fetchScan(q, days); putCached(k, SCAN); addRecent(q); renderNiche(); return SCAN; }
  catch (e) { $('#nicheOut').innerHTML = `<div class="err">${esc(e.message)}</div>`; throw e; }
}
function card(v, i) {
  return `<article class="vc"><div class="th"><img loading="lazy" src="${esc(v.thumb)}" alt=""><span class="fm ${v.isShort ? 's' : 'l'}">${v.isShort ? 'Short' : 'Long'}</span>${i != null ? `<span class="rank">#${i + 1}</span>` : ''}<span class="d">${clock(v.dur)}</span></div>
  <div><h4>${esc(v.title)}</h4><div class="by">${esc(v.ch)}${v.subs != null ? ' · ' + esc(num(v.subs)) + ' subs' : ''}</div>
  <div class="by when">Posted ${esc(posted(v.pub))} · ${ago((Date.now() - new Date(v.pub)) / 36e5)} ago</div>
  <div class="stats"><span><b>${esc(num(v.views))}</b> views</span><span><b>${esc(num(v.vph))}</b>/hr</span>${v.ratio != null ? `<span class="x"><b class="x">${fx(v.ratio)}</b> subs</span>` : ''}</div>
  <div class="acts"><button class="btn sm" data-act="analyze" data-id="${esc(v.id)}">Analyze</button><button class="btn sm" data-act="seed" data-id="${esc(v.id)}">Use in Studio</button></div></div></article>`;
}
const HC = [[35, 35, 37], [74, 45, 38], [160, 70, 44], [255, 106, 61]];
function heatColor(t) {
  t = Math.max(0, Math.min(1, t)) * (HC.length - 1); const i = Math.min(HC.length - 2, Math.floor(t)), f = t - i;
  const c = HC[i].map((x, k) => Math.round(x + (HC[i + 1][k] - x) * f)); return `rgb(${c})`;
}
function nextSlot(d, b) {
  const now = new Date(), t = new Date(now);
  t.setHours(b * 3, 0, 0, 0); t.setDate(now.getDate() + (d - (now.getDay() + 6) % 7 + 7) % 7);
  if (t <= now) t.setDate(t.getDate() + 7);
  return t;
}
const fmtWhen = t => t.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
function slotsHTML(best) {
  if (!best.length) return '<p class="note">Not enough videos to rank posting times.</p>';
  return '<div class="slots">' + best.map((c, i) => `<div class="slot"><span class="n">${i + 1}</span><div><b>${DAYS[c.d]} ${blk(c.b, true)}</b><span>${c.n} video${c.n > 1 ? 's' : ''} · ${c.avg.toFixed(1)}× median speed · next: ${esc(fmtWhen(nextSlot(c.d, c.b)))}</span></div></div>`).join('') + '</div>';
}
function heatHTML(H) {
  const bestSet = new Set(H.best.map(c => c.d + '-' + c.b));
  let h = '<div class="heat"><span></span>' + [...Array(8)].map((_, b) => `<span class="h">${hr(b * 3)}</span>`).join('');
  H.g.forEach((row, d) => {
    h += `<span class="dlab">${DAYS[d]}</span>`;
    row.forEach((c, b) => {
      h += c.n ? `<button class="cell${bestSet.has(d + '-' + b) ? ' best' : ''}" data-act="cell" data-d="${d}" data-b="${b}" data-n="${c.n}" data-a="${c.avg.toFixed(1)}" style="background:${heatColor(c.conf / H.max)}" aria-label="${DAYS[d]} ${blk(b, true)}: ${c.n} videos"></button>`
        : '<span class="cell"></span>';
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
  const grid = [...Array(28)].map((_, i) => { const x = (i % 7) * 34 + 30, y = Math.floor(i / 7) * 26 + 22, t = [0.1, .3, .15, .8, .5, .2, .95, .4, .25, .6, .1, .7, .35, .2, .5, .9, .3, .15, .6, .25, .45, .2, .65, .1, .4, .85, .3, .55][i];
    return `<rect x="${x}" y="${y}" width="28" height="20" rx="4" fill="${heatColor(t)}"/>`; }).join('');
  return `<div class="empty"><svg viewBox="0 0 300 150" aria-hidden="true">${grid}<path d="M268 8v70a14 14 0 0 1-28 0v-8" fill="none" stroke="#ededed" stroke-width="5" stroke-linecap="round"/><circle cx="268" cy="8" r="5" fill="#ff6a3d"/></svg>
  <h2>Find what's working in any niche</h2><p>Scan a niche to see trending videos, breakout Shorts and longform, and the best times to post.</p>
  ${cfg.key ? '' : '<p><button class="btn pri" data-act="settings">Add your YouTube API key</button></p>'}
  <div class="chips" style="justify-content:center">${ex.map(q => `<button class="chip" data-act="q" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div></div>`;
}
function renderNiche() {
  const o = $('#nicheOut');
  if (!SCAN) { o.innerHTML = emptyNiche(); return; }
  LS.set('ns', NS);
  const S = NS.sub === 'ai' ? SCAN : viewScan(SCAN, NS.sub === 'times');
  const A = analyze(S), F = A.F[NS.f], all = A.F.all;
  const ns = A.F.short.list.length, nl = A.F.long.list.length;
  const top20 = [...all.list].sort((a, b) => b.vph - a.vph).slice(0, 20);
  const shortShare = top20.length ? top20.filter(v => v.isShort).length / top20.length : 0;
  const fast = F.list.reduce((m, v) => v.vph > (m?.vph || 0) ? v : m, null);
  const b0 = F.heat.best[0];
  let h = `<div class="status"><span><i class="tally"></i>“${esc(SCAN.q)}” · last ${SCAN.days} days · ${esc(SCAN.region)} · scanned ${ago((Date.now() - SCAN.at) / 36e5)}${Date.now() - SCAN.at < 36e5 ? '' : ' ago'}</span>
    <span class="btns"><button class="btn sm" data-act="refresh">Refresh</button><button class="btn sm pri" data-act="to-studio">Open in Studio</button></span></div>
  <div class="kpis">
    <div class="kpi"><b>${all.list.length} videos</b><span>${S !== SCAN ? 'of ' + SCAN.videos.length + ' · ' : ''}${ns} Shorts · ${nl} long</span></div>
    <div class="kpi"><b>${esc(num(F.mv))}</b><span>median views${NS.f === 'all' ? '' : NS.f === 'short' ? ' (Shorts)' : ' (long)'}</span></div>
    <div class="kpi"><b>${fast ? esc(num(fast.vph)) + '/hr' : '–'}</b><span>fastest video</span></div>
    <div class="kpi"><b>${b0 ? DAYS[b0.d] + ' ' + hr(b0.b * 3) : '–'}</b><span>best time to post · ${Math.round(shortShare * 100)}% of the top 20 are Shorts</span></div>
  </div>
  <div class="row"><div class="seg">${[['ai', 'Brief'], ['trend', 'Trending'], ['bo', 'Breakouts'], ['times', 'Times'], ['kw', 'Keywords']].map(([k, l]) => `<button data-act="sub" data-k="${k}" class="${NS.sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="seg">${[['all', 'All'], ['short', 'Shorts'], ['long', 'Longform']].map(([k, l]) => `<button data-act="fmt" data-f="${k}" class="${NS.f === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
  if (NS.sub !== 'ai') h += pfHTML(SCAN, all.list.length, NS.sub === 'times');
  const none = S !== SCAN && !all.list.length ? `<p class="note">No videos in this scan were posted ${esc(pfDesc(NS.pf, NS.sub === 'times'))}. <button class="btn sm" data-act="pf-clear">Clear filters</button></p>` : '';
  const ranked = NS.pf.sort === 'rank';
  if (NS.sub === 'ai') {
    if (pfActive(NS.pf)) h += '<p class="note">The brief reads the whole scan. Your post date and time filters apply to Trending, Breakouts, Times and Keywords.</p>';
    h += '<div id="briefOut"></div>';
  } else if (none) {
    h += none;
  } else if (NS.sub === 'trend') {
    h += `<p class="note">${S.dated ? 'Fastest-growing videos (views per hour) posted in your date range' : S.filtered ? 'Fastest-growing videos (views per hour) that match your filters' : 'Fastest-growing videos (views per hour) from the last 7 days'}${ranked ? '' : ', ' + (NS.pf.sort === 'new' ? 'newest' : 'oldest') + ' first'}.</p><div class="list">${sortV(F.trend).map((v, i) => card(v, ranked ? i : null)).join('') || '<p class="note">No videos in this format.</p>'}</div>`;
  } else if (NS.sub === 'bo') {
    const sec = (f, label) => `<h3 style="margin-top:14px">${label}</h3><div class="list">${sortV(A.F[f].bo.slice(0, NS.f === 'all' ? 8 : 15)).map((v, i) => card(v, ranked ? i : null)).join('') || '<p class="note">None found in this scan.</p>'}</div>`;
    h += `<p class="note">Videos that beat their channel's size: “× subs” = views ÷ channel subscribers. Ranked by views, that multiple and speed.</p>`;
    h += NS.f === 'all' ? sec('short', 'Breakout Shorts') + sec('long', 'Breakout longform') : sec(NS.f, NS.f === 'short' ? 'Breakout Shorts' : 'Breakout longform');
  } else if (NS.sub === 'times') {
    h += `<div class="panel"><h3>When the best ${NS.f === 'short' ? 'Shorts' : NS.f === 'long' ? 'longform videos' : 'videos'} were posted</h3>
      <p class="note" style="margin-top:0">Brighter means videos posted then grew faster than the niche median. Dots mark the top 3. Times are in your time zone (${esc(TZ)}); ${F.heat.n} videos.</p>
      ${heatHTML(F.heat)}<div class="legend"><span>slower</span><span class="bar"></span><span>faster</span></div><div class="cellinfo" id="cellinfo">Tap a square for details.</div>
      <h3 style="margin-top:12px">Best slots to post</h3>${slotsHTML(F.heat.best)}</div>
      <div class="two"><div class="panel"><h3>By day</h3>${barsHTML(F.heat.days, DAYS)}</div><div class="panel"><h3>By time of day</h3>${barsHTML(F.heat.blocks, [...Array(8)].map((_, b) => hr(b * 3)))}</div></div>`;
  } else {
    h += `<div class="two"><div class="panel"><h3>Hot topics in this niche</h3><p class="note" style="margin-top:0">Words and tags that show up in fast-growing videos. Tap one to narrow your search.</p>
      <div class="kw">${A.kw.map((k, i) => `<button class="chip${i < 5 ? ' hot' : ''}" data-act="kw" data-k="${esc(k.t)}">${esc(k.t)} <small>${k.n}</small></button>`).join('') || '<p class="note">Not enough repeat keywords.</p>'}</div></div>
      <div class="panel"><h3>Title patterns that win${NS.f === 'all' ? '' : NS.f === 'short' ? ' (Shorts)' : ' (longform)'}</h3><p class="note" style="margin-top:0">Share of the top quarter of videos using each pattern.</p>
      ${F.pats.map(p => `<div class="pat"><div>${esc(p.label)}<small>${p.lift >= 1.15 ? fx(p.lift) + ' more common than average' : 'common across the niche'}</small></div><span>${Math.round(p.top * 100)}%</span></div>`).join('') || '<p class="note">No clear pattern.</p>'}</div></div>`;
  }
  o.innerHTML = h;
  if (NS.sub === 'ai') fillBrief();
}

/* ---------- studio ---------- */
const ST = Object.assign({ fmt: 'short', style: 'stickman', tool: 'claude', niche: '', custom: '', chan: '', days: [], hour: 18 }, LS.get('st', {}));
const YEAR = new Date().getFullYear();
ST.seed = LS.get('seed', null); ST.packs = LS.get('packs', []); ST.view = 0;
function saveST() { ST.chan = $('#stChan').value.trim(); ST.hour = +$('#stHour').value; LS.set('st', { fmt: ST.fmt, style: ST.style, tool: ST.tool, niche: $('#stNiche').value, custom: $('#stCustom').value, chan: ST.chan, days: ST.days, hour: ST.hour }); renderChanSum(); }
function renderChanSum() {
  const d = ST.days.length ? [...ST.days].sort().map(i => DAYS[i]).join(', ') + ' · ' + hr(ST.hour, true) : 'no schedule yet';
  $('#stChanSum').textContent = (ST.chan ? ST.chan + ' · ' : '') + d;
  $$('#stDays button').forEach(b => b.classList.toggle('on', ST.days.includes(+b.dataset.d)));
}
const hashesOf = v => [...new Set(((v.title || '') + ' ' + (v.desc || '')).match(/#[\p{L}\p{N}_]+/gu) || [])];
function setSeed(v) {
  ST.seed = v ? { id: v.id, title: v.title, ch: v.ch, thumb: v.thumb, tags: (v.tags || []).slice(0, 80), hashtags: hashesOf(v).slice(0, 15), views: v.views, ratio: v.ratio, isShort: v.isShort, desc: (v.desc || '').slice(0, 1500) } : null;
  LS.set('seed', ST.seed); renderSeed();
}
function renderSeed() {
  const s = ST.seed;
  $('#stSeed').innerHTML = s ? `<div class="seed"><img src="${esc(s.thumb)}" alt=""><div><span>Building on this video · same theme, tags &amp; hashtags</span><b>${esc(s.title)}</b><span>${esc(s.ch)} · ${esc(num(s.views))} views</span></div><button type="button" class="icon" data-act="clear-seed" aria-label="Remove inspiration video"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`
    : '<p class="note" style="margin:0">Tip: tap “Use in Studio” on any breakout video to base the idea on it.</p>';
}
function deriveNiche(v) {
  const chName = (v.ch || '').toLowerCase(), tt = new Set(tok(v.title));
  const hashes = ((v.title + ' ' + (v.desc || '')).match(/#[\p{L}\p{N}_]+/gu) || []).map(h => h.slice(1).toLowerCase());
  const cands = [...(v.tags || []).map(t => t.toLowerCase().trim()), ...hashes]
    .filter(t => t && t.length <= 30 && t.split(' ').length <= 3 && !/^shorts?$|^viral$|^fyp$|^trending$/.test(t) && !(chName && (chName.includes(t) || t.includes(chName))));
  let best = null, bs = -1;
  cands.forEach((t, i) => { const w = t.split(' '); const s = w.filter(x => tt.has(x)).length * 2 + (w.length === 2 ? 1 : 0) + Math.max(0, (10 - i) / 10); if (s > bs) { bs = s; best = t; } });
  if (best) return best;
  const words = tok(v.title).filter(w => !STOP.has(w) && !/^\d+$/.test(w));
  return words.slice(0, 2).join(' ') || 'animation';
}
const subjectOf = n => { const w = tok(n).filter(x => !STOP.has(x) && x !== 'vs'); const k = w.filter(x => !GENERIC.has(x)); return tcase((k.length ? k : w.slice(0, 1)).join(' ') || 'Hero'); };
function seedTerms(seed, niche) {
  const nw = new Set(tok(niche)), t = tok(seed.title.replace(/#[\p{L}\p{N}_]+/gu, ' ')).filter(w => !STOP.has(w));
  const out = [];
  t.forEach((x, i) => { const y = t[i + 1]; if (y && !nw.has(x) && !nw.has(y)) out.push(x + ' ' + y); });
  t.forEach(x => { if (!nw.has(x) && x.length > 3 && !/^\d+$/.test(x)) out.push(x); });
  return out;
}
function context(scan, fmt, niche) {
  const A = scan ? analyze(scan) : null, FA = A ? A.F[fmt] : null;
  const seed = ST.seed, subject = subjectOf(niche);
  const sw = new Set(tok(subject));
  const kws = A ? A.kw.map(k => k.t) : [];
  const nw = new Set(tok(niche)), chw = new Set(seed ? tok(seed.ch) : []);
  const seedTags = seed ? (seed.tags || []).map(g => g.toLowerCase()) : [];
  const cands = [...(seed ? seedTerms(seed, niche) : []), ...kws, ...seedTags];
  const hot = [], squash = x => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const chans = new Set(scan ? scan.videos.map(v => squash(v.ch)) : []); if (seed) chans.add(squash(seed.ch));
  for (const c of cands) {
    const w = tok(c);
    if (!w.length || w.length > 3 || w.some(x => sw.has(x) || nw.has(x) || chw.has(x) || GENERIC.has(x)) || w.every(x => STOP.has(x)) || w.some(x => /^\d+$/.test(x))) continue;
    if (chans.has(squash(c))) continue;
    if (!hot.some(h => squash(h) === squash(c) || squash(h).includes(squash(c)) || squash(c).includes(squash(h)))) hot.push(tcase(w.join(' ')));
    if (hot.length >= 8) break;
  }
  const slots = FA && FA.heat.best.length ? FA.heat.best : A ? A.F.all.heat.best : [];
  return {
    niche, fmt, seed, subject, hot, kws, pats: FA ? FA.pats : (seed ? patterns([{ ...seed, vph: 1 }]) : []),
    bo: FA ? FA.bo.slice(0, 5) : [], mv: FA ? FA.mv : 0, slots, n: FA ? FA.list.length : 0, scanAt: scan ? scan.at : null,
    style: ST.style, custom: $('#stCustom').value.trim(), tool: ST.tool, notes: $('#stNotes').value.trim(),
    trend: FA ? FA.trend.filter(v => v.ageH <= 24 * 28).slice(0, 8) : [], chan: (ST.chan || niche).trim(), days: [...ST.days], hour: ST.hour
  };
}

/* ---------- idea engine: every Generate picks a fresh angle ---------- */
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
function bookSlot(c) {
  if (c.days.length) {
    const k = 'cadence:' + c.chan.toLowerCase(), now = Date.now(), booked = LS.get(k, []).filter(t => t > now), cands = [];
    for (let w = 0; w < 8; w++) for (const d of c.days) {
      const t = new Date(); t.setHours(c.hour, 0, 0, 0); t.setDate(t.getDate() + (d - (t.getDay() + 6) % 7 + 7) % 7 + 7 * w);
      if (t > now) cands.push(t);
    }
    cands.sort((x, y) => x - y);
    const f = cands.find(x => !booked.includes(x.getTime())); if (!f) return null;
    booked.push(f.getTime()); LS.set(k, booked);
    const fd = (f.getDay() + 6) % 7, fb = Math.floor(c.hour / 3), hit = c.slots.find(sl => sl.d === fd && sl.b === fb);
    return { when: fmtWhen(f), label: `Your schedule · ${DAYS[fd]} ${hr(c.hour, true)}`, cadence: true, hit: !!hit, avg: hit ? hit.avg : 0, n: hit ? hit.n : 0 };
  }
  if (!c.slots.length) return null;
  const k = 'booked:' + c.niche.toLowerCase() + '|' + c.fmt, now = Date.now();
  const booked = LS.get(k, []).filter(t => t > now);
  const cands = [];
  for (let w = 0; w < 8; w++) for (const sl of c.slots) { const d = nextSlot(sl.d, sl.b); d.setDate(d.getDate() + 7 * w); cands.push({ d, sl }); }
  cands.sort((x, y) => x.d - y.d);
  const f = cands.find(x => !booked.includes(x.d.getTime()));
  if (!f) return null;
  booked.push(f.d.getTime()); LS.set(k, booked);
  return { when: fmtWhen(f.d), label: `${DAYS[f.sl.d]} ${blk(f.sl.b, true)}`, avg: f.sl.avg, n: f.sl.n };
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

const STYLE = {
  match: 'Match the source video exactly: same visual style, same kind of characters, same world and tone.',
  stickman: '2D stick-figure animation in the classic flash stick-fight tradition: bold, color-coded stick figures, snappy anticipation and overshoot, impact and smear frames, camera shake, punchy on-screen text.',
  '3d': 'Stylized 3D animation: appealing chunky characters, soft cinematic lighting, expressive squash and stretch, dynamic camera moves.',
  aivideo: 'Cinematic AI-generated video: consistent characters across every shot, dramatic lighting, natural camera motion.',
  voxel: 'Blocky voxel-world animation with original block characters and textures (no Minecraft assets), chunky physics and satisfying block breaks.',
  asmr: 'Satisfying ASMR visuals: macro close-ups, slow deliberate motion, crisp layered foley, no talking, one clear reveal moment.',
  faceless: 'Faceless narrated video: confident voiceover, motion graphics, kinetic text and B-roll, a cut every 2–4 seconds.'
};
const FMT_SPEC = { short: 'YouTube Short, vertical 9:16 (1080×1920), 30–45 seconds, loops cleanly back to the first frame', long: 'long-form YouTube video, 16:9 (1920×1080), 8–10 minutes' };
function buildPrompt(p, c) {
  const style = c.style === 'custom' ? (c.custom || 'Custom style') : c.style === 'match' && !c.seed ? 'Match the look of the top videos in this niche.' : STYLE[c.style];
  const research = [];
  if (c.bo.length) research.push('Breakout videos right now:\n' + c.bo.slice(0, 3).map(v => `- “${v.title}” (${num(v.views)} views${v.ratio != null ? ', ' + fx(v.ratio) + ' the channel\'s subscribers' : ''}, ${ago(v.ageH)} old)`).join('\n'));
  if (c.pats.length) research.push('Title patterns used by the top videos: ' + c.pats.slice(0, 4).map(x => `${x.label} (${Math.round(x.top * 100)}%)`).join(', ') + '.');
  if (c.kws.length) research.push('Hot topics: ' + c.kws.slice(0, 10).join(', ') + '.');
  if (c.seed) research.unshift(`Based on this video (stay on its theme): “${c.seed.title}” by ${c.seed.ch}, ${num(c.seed.views)} views. Keep its topic, characters and format, but make a fresh new episode, not a copy.`);
  const head = `Make a ${FMT_SPEC[c.fmt]} in the “${c.niche}” niche.\n\nSTYLE: ${style}\n\nCONCEPT: ${p.idea.name}\n${p.idea.logline}\n\nHOOK: ${p.idea.hook}\n\nBEATS:\n${p.idea.beats.map((b, i) => `${i + 1}. ${b}`).join('\n')}${(p.hookPlan || []).length ? `\n\nOPENING (${c.fmt === 'short' ? 'first 3 seconds' : 'first 60 seconds'}):\n${p.hookPlan.map((b, i) => `${i + 1}. ${b}`).join('\n')}` : ''}\n\nPACING: short lines, fast cuts, and end every beat on an open loop into the next.${p.endScreen ? `\nEND SCREEN: point to “${p.endScreen}”. No long outro.` : ''}${(p.shortsCuts || []).length ? `\n\nALSO DELIVER 3 SHORTS (9:16) cut from it:\n${p.shortsCuts.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : ''}\n\nTITLE: ${p.titles[0] || ''}\nTHUMBNAIL: text “${p.thumbText}”${(p.thumbs || [])[0] ? ` · ${p.thumbs[0].visual}` : ''}. The thumbnail shows the moment; the title explains it.${c.notes ? `\n\nCREATOR NOTES: ${c.notes}` : ''}${research.length ? `\n\nWHAT'S WORKING IN THIS NICHE (live YouTube data, ${new Date(c.scanAt || Date.now()).toLocaleDateString()}):\n${research.join('\n')}` : ''}`;
  if (c.tool === 'video') {
    const look = `${style} ${c.fmt === 'short' ? 'Vertical 9:16.' : 'Widescreen 16:9.'}`;
    const shots = p.idea.beats.map((b, i) => `SHOT ${i + 1} — ${look} ${p.idea.name}. ${b.replace(/^[^·]*·\s*/, '')} Keep ${c.subject}'s look identical to the other shots. Natural sound effects, no text artifacts.`.slice(0, 900));
    return `${head}\n\nSHOT PROMPTS (paste one per clip, each under 900 characters):\n\n${shots.join('\n\n')}`;
  }
  const build = c.tool === 'other'
    ? `DELIVERABLES:\n1. A shot list with timings that follows the beats.\n2. The finished ${c.fmt === 'short' ? 'vertical' : 'widescreen'} video with music and sound effects.\n3. A cover frame with the thumbnail text.`
    : `WHAT TO BUILD:\n1. If you can make the hook stronger, improve it first, then lock a shot list with timings.\n2. Build the full animation at the format above, 30 fps${c.style === 'stickman' && c.tool === 'claude' ? ' (use your stickman animation skill if you have one)' : ''}.\n3. Add sound: a music bed plus a sound effect on every hit, whoosh and reveal.\n4. Export the final MP4 and a ${c.fmt === 'short' ? '9:16 cover' : '16:9 thumbnail'} with the text “${p.thumbText}”.\nUse only original characters, music and assets you're allowed to use.`;
  return head + '\n\n' + build;
}

async function aiPacks(ctxs, prov) {
  const research = ctxs.map(c => ({
    format: c.fmt, niche: c.niche, videosAnalyzed: c.n,
    breakouts: c.bo.map(v => ({ title: v.title, views: v.views, timesChannelSubs: v.ratio ? +v.ratio.toFixed(1) : null, ageDays: +(v.ageH / 24).toFixed(1) })),
    winningTitlePatterns: c.pats.slice(0, 5).map(p => `${p.label}: ${Math.round(p.top * 100)}% of top videos`),
    hotKeywords: c.kws.slice(0, 15),
    trendingNow: c.trend.map(v => ({ title: v.title, viewsPerHour: Math.round(v.vph), ageDays: +(v.ageH / 24).toFixed(1), format: v.isShort ? 'short' : 'long' })),
    sourceVideo: c.seed ? { title: c.seed.title, channel: c.seed.ch, views: c.seed.views, format: c.seed.isShort ? 'Short' : 'longform', description: (c.seed.desc || '').slice(0, 700), tags: c.seed.tags.slice(0, 30), hashtags: (c.seed.hashtags || []).slice(0, 10) } : null
  }));
  const c0 = ctxs[0];
  const past = ctxs.flatMap(c => LS.get('names:' + c.niche.toLowerCase() + '|' + c.fmt, [])).slice(0, 15);
  const angle = pick(Object.values(ARCH)).names[0]('[hero]', '[rival]');
  const style = c0.style === 'custom' ? (c0.custom || 'custom') : c0.style === 'match' && !c0.seed ? 'Match the look of the top videos in this niche.' : STYLE[c0.style];
  const hasSeed = !!c0.seed;
  const prompt = `You are a YouTube strategist for an animation creator. Using the live research below, write one ORIGINAL video idea per format that rides what is working in the niche without copying any video. Use original characters only: no copyrighted characters or brands as the main characters.
${hasSeed ? `
MOST IMPORTANT: the creator picked a source video (sourceVideo in the research). The new idea MUST stay on the same theme as that video: same topic, same kind of characters, same tone and format. Use the creator's OWN original characters: never the source channel's named characters, channel name or branding. Make it feel like the next episode or a fresh twist on it, not a copy and not a different subject. Its title, description, tags and hashtags must fit that same theme.
` : ''}
Visual style: ${style}${hasSeed && c0.style !== 'match' ? ' (apply this style to the source video\'s theme; the theme comes first)' : ''}
Creator notes: ${c0.notes || 'none'}
Fresh angle to consider this time (use it or beat it): "${angle}"
${past.length ? `Do NOT repeat or lightly reword these earlier ideas: ${JSON.stringify(past)}
` : ''}
Research (live YouTube data):
${JSON.stringify(research)}

The creator's channel topic (one channel, one topic): "${c0.chan}". Upload schedule: ${c0.days.length ? c0.days.map(d => DAYS[d]).join(', ') + ' at ' + hr(c0.hour, true) : 'not set yet'}.

Follow this growth method exactly. It decides whether views stall after 48 hours:
1. TREND INSIDE THE NICHE: tie the idea to something people in this niche care about RIGHT NOW. Use trendingNow (fastest-growing videos from the last few weeks) and breakouts as evidence. Set trendTag to "TREND" and in "trend" say which current thing it rides, quoting a title or number from the data. Use "EVERGREEN" only if nothing current fits, and say why.
2. ONE CHANNEL, ONE TOPIC: the idea must sit inside "${c0.chan}" in every signal: what's on screen, what's said, the title, the thumbnail text and the description. Set onNiche (true/false) and nicheNote (one line). Never drift to another topic to chase a trend.
3. PACKAGING: exactly 3 titles, each under 70 characters: the pain point or curiosity, a concrete number or timeframe, and a promise; one word in CAPS; the promise can go in parentheses. 1-2 thumbnail concepts: a proof visual of the key moment, the channel's own character pointing at it, 2-3 big words, one bold icon such as a red arrow, a hand-drawn arrow to the exact spot, plain dark background. The thumbnail SHOWS and the title EXPLAINS: thumbText (2-3 words) must not repeat words from the titles.
4. HOOK: hookPlan is the opening, step by step. Longform (first 60 seconds): show the payoff first, the relatable struggle, a mirror for the viewer, a reframe ("it was never about A, it's B"), the promise of what they'll see by the end, and a tease of one moment held back. Shorts (first 3 seconds): payoff-first visual in the first second, on-screen text that teases, the struggle.
5. STRUCTURE: beats with timings (seconds for Shorts, minutes for longform), one idea per chapter, fast pace, short lines. Every beat except the last ends with an open loop into the next ("but that wasn't the worst part…").
6. END: endScreen names one related follow-up video to send viewers to. No long outro.
7. DESCRIPTION: Longform: one CTA line first (watch the follow-up / subscribe), then 4-5 short paragraphs restating the hook and promise with natural keyword phrases that include ${YEAR}, then chapters every 60-90 seconds with plain labels, then the hashtags. Shorts: 2-3 short lines with one natural ${YEAR} keyword phrase, then the hashtags.
8. TAGS: 15-25 lowercase tags, year-stamped keyword variants such as "${c0.niche} ${YEAR}", under 480 characters total. Never other creators' names unless genuinely relevant.${hasSeed ? ' Start from the source video\'s tags.' : ''}
9. HASHTAGS: exactly 3.${hasSeed ? ' Use the source video\'s hashtags.' : ''}
10. CONSISTENCY: for longform, shortsCuts lists 3 Shorts to cut from it (the moment and why it works alone). For Shorts, shortsCuts is an empty list.

Return ONLY JSON matching the schema, one pack per format in the research.`;
  const text = prov === 'gemini' ? await geminiText(prompt, cfg.gkey, PACK_SCHEMA) : await claudeText(prompt + '\n\nJSON schema: ' + JSON.stringify(PACK_SCHEMA));
  const vals = parseLoose(text);
  const packs = vals.flatMap(v => Array.isArray(v) ? v : v && Array.isArray(v.packs) ? v.packs : v && (v.idea || v.titles) ? [v] : []).filter(p => p && typeof p === 'object');
  if (!packs.length) throw new Error(AI_NAME[prov] + ' returned an answer HookLine couldn\'t read');
  const s = x => typeof x === 'string' ? x : '', a = x => Array.isArray(x) ? x.filter(y => typeof y === 'string') : [];
  return packs.map(p => ({
    format: s(p.format), idea: { name: s(p.idea?.name), logline: s(p.idea?.logline), hook: s(p.idea?.hook), beats: a(p.idea?.beats) },
    titles: a(p.titles).slice(0, 3), description: s(p.description), tags: a(p.tags).slice(0, 30), hashtags: a(p.hashtags).slice(0, 3), thumbText: s(p.thumbText),
    trendTag: /evergreen/i.test(s(p.trendTag)) ? 'EVERGREEN' : 'TREND', trend: s(p.trend), onNiche: p.onNiche !== false, nicheNote: s(p.nicheNote),
    hookPlan: a(p.hookPlan).slice(0, 8), thumbs: (Array.isArray(p.thumbnails) ? p.thumbnails : []).filter(t => t && typeof t === 'object').slice(0, 2).map(t => ({ visual: s(t.visual), text: s(t.text) })),
    endScreen: s(p.endScreen), shortsCuts: a(p.shortsCuts).slice(0, 3)
  }));
}

/* Reads JSON even when a model wraps it in fences or sends more than one object. */
function parseLoose(text) {
  const t = String(text || '').replace(/```(?:json)?/gi, '').trim();
  try { return [JSON.parse(t)]; } catch {}
  const vals = []; let depth = 0, start = -1, inStr = false, bs = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (inStr) { if (bs) bs = false; else if (ch === '\\') bs = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '{' || ch === '[') { if (depth === 0) start = i; depth++; }
    else if ((ch === '}' || ch === ']') && depth > 0) { depth--; if (depth === 0 && start >= 0) { try { vals.push(JSON.parse(t.slice(start, i + 1))); } catch {} start = -1; } }
  }
  return vals;
}
const STR = { type: 'STRING' }, STRS = { type: 'ARRAY', items: STR };
const PACK_SCHEMA = { type: 'OBJECT', required: ['packs'], properties: { packs: { type: 'ARRAY', items: { type: 'OBJECT',
  required: ['format', 'trendTag', 'trend', 'onNiche', 'nicheNote', 'idea', 'hookPlan', 'titles', 'thumbnails', 'thumbText', 'description', 'tags', 'hashtags', 'endScreen', 'shortsCuts'],
  properties: { format: STR, trendTag: STR, trend: STR, onNiche: { type: 'BOOLEAN' }, nicheNote: STR,
    idea: { type: 'OBJECT', required: ['name', 'logline', 'hook', 'beats'], properties: { name: STR, logline: STR, hook: STR, beats: STRS } },
    hookPlan: STRS, titles: STRS, thumbnails: { type: 'ARRAY', items: { type: 'OBJECT', required: ['visual', 'text'], properties: { visual: STR, text: STR } } },
    thumbText: STR, description: STR, tags: STRS, hashtags: STRS, endScreen: STR, shortsCuts: STRS } } } } };
async function claudeText(prompt) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': cfg.akey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: cfg.model || 'claude-sonnet-5-5', max_tokens: 4000, temperature: 1, messages: [{ role: 'user', content: prompt }] })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || 'Claude error ' + r.status);
  return (j.content || []).map(b => b.text || '').join('');
}
/* Gemini: free tier via a Google AI Studio key. Picks the best stable Flash model the key can use. */
async function geminiModels(key) {
  const cached = LS.get('gmodels', null);
  if (cached && cached.k === key.slice(-6) && Date.now() - cached.at < 7 * 864e5) return cached.list;
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || 'Gemini error ' + r.status);
  const ver = n => +((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  const list = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, ''))
    .filter(n => /^gemini-[\d.]+-flash/.test(n) && !/image|tts|audio|live|embed|vision|thinking|computer|robotics/.test(n))
    .map(n => ({ n, lite: /lite/.test(n), score: ver(n) * 10 - (/preview|exp/.test(n) ? 40 : 0) - (/-\d{2,}/.test(n.replace(/gemini-[\d.]+/, '')) ? 1 : 0) }))
    .sort((a, b) => b.score - a.score);
  // Flash-Lite first: answers in seconds. Full Flash models think for a minute or more, so they're the backup.
  const out = [...list.filter(x => x.lite).slice(0, 2), ...list.filter(x => !x.lite).slice(0, 2)].map(x => x.n);
  if (!out.length) out.push('gemini-flash-lite-latest', 'gemini-flash-latest');
  LS.set('gmodels', { k: key.slice(-6), at: Date.now(), list: out });
  return out;
}
async function geminiText(prompt, key = cfg.gkey, schema, images = [], temp = 1.1) {
  const all = await geminiModels(key), used = LS.get('gmodelUsed', '');
  const models = all.includes(used) ? [used, ...all.filter(m => m !== used)] : all;
  let last;
  for (const m of models) {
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
    if (r.ok) {
      const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
      if (text) { LS.set('gmodelUsed', m); return text; }
      last = new Error('Gemini returned an empty answer');
    } else {
      last = new Error(j.error?.message || 'Gemini error ' + r.status);
      if (r.status === 400 || r.status === 401 || (r.status === 403 && /key/i.test(j.error?.message || ''))) break;
    }
  }
  throw last;
}

/* Keep a pack on the source video's theme: reuse its tags and hashtags exactly. */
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
  if (hs.length) {
    base.hashtags = hs.slice(0, 5);
    base.description = base.description.replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '').trimEnd() + '\n\n' + base.hashtags.join(' ');
  }
}

async function generate() {
  saveST();
  const out = $('#studioOut');
  let niche = $('#stNiche').value.trim();
  if (!niche && ST.seed) { niche = deriveNiche(ST.seed); $('#stNiche').value = niche; }
  if (!niche) { toast('Add a niche first'); $('#stNiche').focus(); return; }
  const btn = $('#stGo'); btn.disabled = true;
  $$('[data-act=regen]').forEach(b => b.disabled = true);
  try {
  out.innerHTML = `<p class="status"><span class="spin"></span> Reading the “${esc(niche)}” niche…</p>`;
  let scan = null, warn = '';
  try {
    if (SCAN && SCAN.q.toLowerCase() === niche.toLowerCase() && Date.now() - SCAN.at < 6 * 36e5) scan = SCAN;
    else scan = await runScan(niche);
  } catch (e) { warn = 'Couldn\'t load niche data (' + e.message + '). The pack below is built from the inspiration video only, with no post times.'; }
  const fmts = ST.fmt === 'both' ? ['short', 'long'] : [ST.fmt];
  const ctxs = fmts.map(f => context(scan, f, niche));
  let ai = null, mode = 'formula';
  const prov = aiProvider();
  if (prov && $('#stClaude').checked) {
    out.innerHTML = `<p class="status"><span class="spin"></span> ${AI_NAME[prov]} is writing your pack…</p>`;
    try { ai = await aiPacks(ctxs, prov); mode = prov; } catch (e) { warn += (warn ? ' ' : '') + AI_NAME[prov] + ' couldn\'t write this one (' + e.message + '), so the formula engine was used.'; }
  }
  const at = Date.now();
  const prevView = ST.view, prevLen = ST.packs.length;
  ST.packs = ctxs.map(c => {
    const g = (ai && (ai.find(p => p.format === c.fmt) || ai[ctxs.indexOf(c)])) || null;
    const base = g && g.titles.length && g.idea.name ? g : formula(c);
    if (c.seed) themeToSeed(base, c);
    const p = {
      id: at + '-' + c.fmt, at, niche, fmt: c.fmt, style: c.style, tool: c.tool, mode: base === g ? mode : 'formula',
      seed: c.seed ? { id: c.seed.id, title: c.seed.title, ch: c.seed.ch, thumb: c.seed.thumb } : null,
      idea: base.idea, titles: base.titles, description: base.description, tags: base.tags, hashtags: base.hashtags, thumbText: base.thumbText,
      trendTag: base.trendTag, trend: base.trend, onNiche: base.onNiche, nicheNote: base.nicheNote, hookPlan: base.hookPlan || [], thumbs: base.thumbs || [],
      endScreen: base.endScreen || '', shortsCuts: c.fmt === 'long' ? (base.shortsCuts || []) : [], chan: c.chan,
      times: c.slots.map(s => ({ label: `${DAYS[s.d]} ${blk(s.b, true)}`, next: fmtWhen(nextSlot(s.d, s.b)), avg: s.avg, n: s.n })),
      slot: bookSlot(c),
      n: c.n, warn
    };
    p.prompt = buildPrompt(p, c);
    const nk = 'names:' + niche.toLowerCase() + '|' + c.fmt, names = LS.get(nk, []);
    p.num = LS.get('count:' + nk, 0) + 1; LS.set('count:' + nk, p.num);
    LS.set(nk, [p.idea.name, ...names.filter(x => x !== p.idea.name)].slice(0, 20));
    return p;
  });
  const keepView = prevLen === fmts.length ? prevView : 0;
  ST.view = Math.min(keepView, fmts.length - 1); LS.set('packs', ST.packs);
  renderPacks(false, true);
  out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  toast(ST.packs.length > 1 ? 'New Shorts + longform ideas' : 'New idea generated');
  } catch (e) {
    out.innerHTML = `<div class="err">Something went wrong: ${esc(e.message)}</div>`;
  } finally {
    btn.disabled = false; btn.textContent = 'Generate new idea';
  }
}
const packText = p => `IDEA: ${p.idea.name}${p.trendTag ? ` [${p.trendTag}]` : ''}\n${p.idea.logline}${p.trend ? `\nWHY NOW: ${p.trend}` : ''}${p.nicheNote ? `\nNICHE: ${p.nicheNote}` : ''}\n\nHOOK: ${p.idea.hook}${(p.hookPlan || []).length ? `\n\nOPENING:\n${p.hookPlan.map((b, i) => `${i + 1}. ${b}`).join('\n')}` : ''}${p.endScreen ? `\n\nEND SCREEN: ${p.endScreen}` : ''}${(p.shortsCuts || []).length ? `\n\n3 SHORTS TO CUT:\n${p.shortsCuts.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : ''}\n\nBEATS:\n${p.idea.beats.map((b, i) => `${i + 1}. ${b}`).join('\n')}\n\nTITLES:\n${p.titles.map(t => '- ' + t).join('\n')}\n\nDESCRIPTION:\n${p.description}\n\nTAGS:\n${p.tags.join(', ')}\n\nHASHTAGS: ${p.hashtags.join(' ')}\n\nTHUMBNAIL TEXT: ${p.thumbText}\n\nPOST THIS IDEA: ${p.slot ? p.slot.when + ' (' + TZ + ')' : 'no data'}\n\nBEST WINDOWS (${TZ}):\n${p.times.map(t => `- ${t.label} (next: ${t.next})`).join('\n') || '- no data'}\n\nBUILD PROMPT:\n${p.prompt}`;
/* Rule 4 benchmarks, scaled to a ~9 minute longform video */
const LONG_SEC = 9 * 60;
const BENCH_ROWS = [
  ['AVD under 30%', 'Hook, pacing or structure', 'Rework the first 60 seconds, cut slow parts, add open loops'],
  ['CTR under 5% at scale', 'Packaging', 'New title and thumbnail angle'],
  ['Good AVD and CTR, few impressions', 'Topic isn\'t current', 'Tie the next video to a trend'],
  ['Dies right after the subscriber burst', 'Audience mismatch', 'Get back to your one topic']
];
function benchHTML(p) {
  if (p.fmt === 'short') return `<p style="margin:0 0 8px">The 10-minute retention numbers don't apply to Shorts. What decides growth here: riding a current trend, staying on your one topic, and posting on schedule.</p>
    <p class="note" style="margin:0">Check it at 2–6 hours, 48 hours and 7 days. If it dies right after the first burst, the topic drifted from your channel. If views are flat, the next Short needs a current trend.</p>`;
  return `<div class="bench"><div><b>${clock(LONG_SEC * 0.3)}+</b><span>minimum average view duration (30%)</span></div><div><b>${clock(LONG_SEC * 0.35)}–${clock(LONG_SEC * 0.4)}</b><span>AVD where YouTube keeps pushing it (35–40%)</span></div><div><b>5–10%</b><span>CTR to hold around 100K impressions</span></div></div>
    <p class="note" style="margin:10px 0 6px">For a ~9 minute video. CTR starts high from subscribers and drops as impressions widen; that drop is normal. Check at 2–6 hours, 48 hours and 7 days:</p>
    <table class="mini"><thead><tr><th>If you see</th><th>Likely cause</th><th>Fix</th></tr></thead><tbody>${BENCH_ROWS.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function checklistItems(p) {
  const tw = new Set(tok((p.titles || []).join(' ')));
  const overlap = tok(p.thumbText || '').filter(w => w.length > 3 && tw.has(w));
  return [
    ['Trend', p.trendTag !== 'EVERGREEN', p.trendTag === 'EVERGREEN' ? 'Evergreen on purpose. Most uploads should ride a trend when growth is the goal.' : 'Tied to something people in this niche care about now.'],
    ['Niche', p.onNiche !== false, p.onNiche === false ? 'Drifts from your channel topic: ' + (p.nicheNote || 'rework it or post it elsewhere.') : (p.nicheNote || 'Matches your one topic in every signal.')],
    ['Cadence', !!(p.slot && p.slot.cadence), p.slot && p.slot.cadence ? `Lands on your schedule (${p.slot.label.replace('Your schedule · ', '')})${p.fmt === 'long' ? ', with 3 Shorts cut from it' : ''}.` : 'Set your upload days under “Your channel” so every idea lands on a fixed schedule.'],
    ['Benchmarks', true, p.fmt === 'long' ? `AVD ${clock(LONG_SEC * 0.3)}+ and CTR 5–10% targets set.` : 'Shorts: trend, topic and schedule decide growth.'],
    ['Packaging', !overlap.length && (p.hookPlan || []).length > 0, overlap.length ? `Cover text repeats “${overlap.join(', ')}” from the title. The thumbnail should show, the title explain.` : 'The thumbnail shows it, the title explains it, and the hook follows the template.'],
    ['Patience', true, 'Judge it on AVD and CTR data, not on how one upload did.']
  ];
}
function packHTML(p, saved) {
  const blk2 = (title, body, copyText, extra = '') => `<section class="blk"><header><h3>${title}</h3>${extra}${copyText != null ? `<button class="btn sm" data-act="copy" data-c="${clip(copyText)}">Copy</button>` : ''}</header>${body}</section>`;
  const tagStr = p.tags.join(', ');
  return `<div class="pack">
    ${p.warn ? `<div class="err">${esc(p.warn)}</div>` : ''}
    <section class="blk idea"><header><h3>${p.fmt === 'short' ? 'Short' : 'Longform'} idea${p.num ? ' #' + p.num : ''} · ${esc(p.niche)}</h3><span class="engine">${AI_NAME[p.mode] ? 'Written by <b>' + AI_NAME[p.mode] + '</b>' : 'Formula engine'}${p.n ? ` · ${p.n} videos` : ''}</span></header>
      ${AI_NAME[p.mode] ? '' : '<p class="note" style="margin:0 0 6px">Formula engine (no AI): templates filled with the niche\'s hot topics. For real AI ideas, add a free Gemini key in ⚙️ Settings.</p>'}
      ${p.trendTag ? `<div class="badges"><span class="badge ${p.trendTag === 'EVERGREEN' ? 'ever' : 'trend'}">${p.trendTag === 'EVERGREEN' ? 'Evergreen' : 'Trend'}</span><span class="badge ${p.onNiche === false ? 'off' : 'on'}">${p.onNiche === false ? 'Off topic' : 'On topic'}</span>${p.chan ? `<span class="badge plain">${esc(p.chan)}</span>` : ''}</div>` : ''}
      <h2>${esc(p.idea.name)}</h2><p class="log">${esc(p.idea.logline)}</p>
      ${p.trend ? `<p class="trendline"><b>Why now:</b> ${esc(p.trend)}</p>` : ''}
      <div class="hook"><b>Hook:</b> ${esc(p.idea.hook)}</div>
      ${(p.hookPlan || []).length ? `<h3 class="sub">${p.fmt === 'short' ? 'First 3 seconds' : 'First 60 seconds'}</h3><ol class="beats">${p.hookPlan.map(b => `<li>${esc(b)}</li>`).join('')}</ol>` : ''}
      <h3 class="sub">Beats</h3><ol class="beats">${p.idea.beats.map(b => `<li>${esc(b)}</li>`).join('')}</ol>
      ${p.endScreen ? `<p class="trendline"><b>End screen:</b> ${esc(p.endScreen)}</p>` : ''}
      ${saved ? '' : `<div class="row" style="margin-bottom:0"><button class="btn" data-act="regen">${ic('refresh-cw')}Another idea</button></div>`}</section>
    ${blk2('Titles', `<div class="titles">${p.titles.map(t => `<div class="trow"><span>${esc(t)}<small>${[...t].length} characters</small></span><button class="btn sm" data-act="copy" data-c="${clip(t)}">Copy</button></div>`).join('')}</div>`, null)}
    ${blk2('Description', `<pre class="txt">${esc(p.description)}</pre>`, p.description)}
    ${blk2(`Tags · ${tagStr.length}/500 characters`, `<div class="tags">${p.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>`, tagStr)}
    <div class="two">${blk2('Hashtags', `<div class="tags">${p.hashtags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>`, p.hashtags.join(' '))}
    ${blk2('Thumbnail', `<h2 style="margin:0 0 6px">${esc(p.thumbText)}</h2>${(p.thumbs || []).map((t, i) => `<p class="note" style="margin:4px 0 0"><b>Concept ${i + 1}:</b> ${esc(t.visual)}${t.text && t.text !== p.thumbText ? ` · text “${esc(t.text)}”` : ''}</p>`).join('')}`, p.thumbText)}</div>
    ${(p.shortsCuts || []).length ? blk2('3 Shorts to cut from this video', `<ol class="beats">${p.shortsCuts.map(x => `<li>${esc(x)}</li>`).join('')}</ol><p class="note" style="margin:6px 0 0">Schedule them across the week to keep your cadence.</p>`, p.shortsCuts.map((x, i) => `${i + 1}. ${x}`).join('\n')) : ''}
    ${blk2(`Post time · ${esc(TZ)}`, (p.slot ? `<div class="postnow"><span>Post this idea</span><b>${esc(p.slot.when)}</b><small>${p.slot.cadence ? `Next open slot on your upload schedule.${p.slot.hit ? ` It's also one of this niche's best windows (${p.slot.avg.toFixed(1)}× median speed).` : ' Compare it with the niche\'s best windows below.'}` : `${esc(p.slot.label)} is one of this niche's best windows (${p.slot.avg.toFixed(1)}× median speed). Set your upload days under “Your channel” to post on a fixed schedule.`} Each new idea gets the next open slot so they don't clash.</small></div><h3 style="margin:12px 0 0;font-size:13px;color:var(--mut)">Best windows in this niche</h3>` : '') + (p.times.length ? '<div class="slots">' + p.times.map((t, i) => `<div class="slot"><span class="n">${i + 1}</span><div><b>${esc(t.label)}</b><span>next: ${esc(t.next)} · ${t.avg.toFixed(1)}× median speed from ${t.n} video${t.n > 1 ? 's' : ''}</span></div></div>`).join('') + '</div>' : '<p class="note">No niche data, so no post times. Scan the niche and generate again.</p>'), p.slot ? p.slot.when : null)}
    ${blk2('Benchmarks · check after upload', benchHTML(p), null)}
    ${blk2(`Build prompt for ${esc({ claude: 'Claude', chatgpt: 'ChatGPT', video: 'video AI', other: 'your AI tool' }[p.tool] || 'AI')}`, `<pre class="txt prompt">${esc(p.prompt)}</pre>`, p.prompt)}
    ${p.trendTag ? blk2('Growth checklist', `<ul class="checklist">${checklistItems(p).map(([k, ok, note]) => `<li class="${ok ? 'ok' : 'warn'}">${ic(ok ? 'check' : 'circle-alert')}<b>${k}</b><span>${esc(note)}</span></li>`).join('')}</ul>`, null) : ''}
    <div class="row">${saved ? '' : `<button class="btn" data-act="regen">${ic('refresh-cw')}New idea</button>`}<button class="btn" data-act="copy" data-c="${clip(packText(p))}">Copy whole pack</button>${saved ? `<button class="btn" data-act="del-saved" data-id="${esc(p.id)}">Delete</button>` : `<button class="btn pri" data-act="save-pack" data-id="${esc(p.id)}">Save pack</button>`}</div>
  </div>`;
}
function renderPacks(saved, fresh) {
  const o = $('#studioOut');
  if (!ST.packs.length) { o.innerHTML = ''; return; }
  const p = ST.packs[Math.min(ST.view, ST.packs.length - 1)];
  setTimeout(() => { if (fresh) $$('#studioOut .blk').forEach((b, i) => { b.style.animationDelay = i * 60 + 'ms'; b.classList.add('fresh'); }); });
  o.innerHTML = (ST.packs.length > 1 ? `<div class="seg" style="margin-bottom:10px">${ST.packs.map((x, i) => `<button data-act="pack-tab" data-i="${i}" data-f="${x.fmt}" class="${i === ST.view ? 'on' : ''}">${x.fmt === 'short' ? 'Shorts pack' : 'Longform pack'}</button>`).join('')}</div>` : '') + packHTML(p, saved);
}
function syncStudioForm() {
  $('#stNiche').value = ST.niche || '';
  $$('#stFmt button').forEach(b => b.classList.toggle('on', b.dataset.f === ST.fmt));
  $('#stStyle').value = ST.style; $('#stTool').value = ST.tool; $('#stCustom').value = ST.custom || '';
  $('#stChan').value = ST.chan || ''; $('#stHour').value = String(ST.hour ?? 18); renderChanSum();
  if (!ST.chan && !ST.days.length) $('#stChanBox').open = true;
  $('#stCustomWrap').hidden = ST.style !== 'custom';
  syncAiToggle();
  if (ST.packs.length) $('#stGo').textContent = 'Generate new idea';
  renderSeed();
}

/* ---------- saved ---------- */
function renderSaved() {
  const s = LS.get('saved', []);
  $('#savedOut').innerHTML = s.length ? '<div class="list">' + s.map(p => `<article class="vc">${p.seed ? `<div class="th"><img loading="lazy" src="${esc(p.seed.thumb)}" alt=""></div>` : `<div class="th" style="display:grid;place-items:center;font:500 13px var(--sans);color:var(--mut);padding:6px;text-align:center">${esc(p.thumbText)}</div>`}
    <div><h4>${esc(p.idea.name)}</h4><div class="by">${p.fmt === 'short' ? 'Short' : 'Longform'} · ${esc(p.niche)} · ${new Date(p.at).toLocaleDateString()}</div>
    <div class="acts" style="margin-top:8px"><button class="btn sm" data-act="open-saved" data-id="${esc(p.id)}">Open</button><button class="btn sm" data-act="copy" data-c="${clip(packText(p))}">Copy</button><button class="btn sm" data-act="del-saved" data-id="${esc(p.id)}">Delete</button></div></div></article>`).join('') + '</div>'
    : '<div class="empty"><h2>No saved packs yet</h2><p>Generate a pack in the Studio and tap “Save pack”.</p></div>';
}

/* ---------- analyzer ---------- */
let AV = LS.get('anLast', null);
const CATS = { 1: 'Film & Animation', 2: 'Autos & Vehicles', 10: 'Music', 15: 'Pets & Animals', 17: 'Sports', 19: 'Travel & Events', 20: 'Gaming', 22: 'People & Blogs', 23: 'Comedy', 24: 'Entertainment', 25: 'News & Politics', 26: 'Howto & Style', 27: 'Education', 28: 'Science & Tech', 29: 'Nonprofits' };
function vidId(s) {
  s = (s || '').trim(); if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(/^https?:/i.test(s) ? s : 'https://' + s);
    if (/youtu\.be$/i.test(u.hostname)) return u.pathname.slice(1, 12) || null;
    const v = u.searchParams.get('v'); if (v) return v.slice(0, 11);
    const m = u.pathname.match(/\/(shorts|embed|live|v)\/([\w-]{11})/); if (m) return m[2];
  } catch {}
  return null;
}
async function fetchVideoFull(id) {
  const j = await yt('videos', { part: 'snippet,statistics,contentDetails,player,status,topicDetails', id, maxHeight: 400 });
  const raw = (j.items || [])[0]; if (!raw) throw new Error('Video not found. It may be private or deleted.');
  const ch = (await channelsInfo([raw.snippet.channelId]))[raw.snippet.channelId];
  return { raw, ch, v: norm(raw, ch, true) };
}
async function analyzeVideo(input) {
  const id = vidId(input), o = $('#anOut');
  if (!id) { o.innerHTML = '<div class="err">That doesn\'t look like a YouTube link.</div>'; return; }
  $('#anUrl').value = 'https://youtu.be/' + id;
  o.innerHTML = '<p class="status"><span class="spin"></span> Loading video…</p>';
  try {
    const { raw, ch, v } = await fetchVideoFull(id);
    const th = raw.snippet.thumbnails || {};
    v.thumbs = ['maxres', 'standard', 'high', 'medium'].filter(k => th[k]).map(k => ({ k, url: th[k].url, w: th[k].width, h: th[k].height }));
    v.caption = raw.contentDetails?.caption === 'true'; v.def = (raw.contentDetails?.definition || '').toUpperCase();
    v.kids = !!raw.status?.madeForKids; v.chVids = ch?.vids || 0;
    v.topics = (raw.topicDetails?.topicCategories || []).map(u => decodeURIComponent(u.split('/').pop()).replace(/_/g, ' '));
    AV = v; LS.set('anLast', v);
    LS.set('anRecent', [{ id: v.id, title: v.title }, ...LS.get('anRecent', []).filter(x => x.id !== v.id)].slice(0, 8));
    renderAnRecent(); renderAnalyzer();
  } catch (e) { o.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
function renderAnRecent() {
  $('#anRecent').innerHTML = LS.get('anRecent', []).map(x => `<button class="chip" data-act="an-recent" data-id="${esc(x.id)}">${esc(x.title.length > 34 ? x.title.slice(0, 33) + '…' : x.title)}</button>`).join('');
}
function renderAnalyzer() {
  const v = AV, o = $('#anOut');
  if (!v) { o.innerHTML = ''; return; }
  const hashes = [...new Set((v.desc.match(/#[\p{L}\p{N}_]+/gu) || []))];
  const pats = PATS.filter(([, re]) => re.test(v.title)).map(p => p[2]);
  const best = v.thumbs?.[0]?.url || v.thumb;
  const m = (val, lab) => `<div class="m"><b>${esc(val)}</b><span>${lab}</span></div>`;
  o.innerHTML = `<div class="an2"><div>
    <div class="player${v.isShort ? ' v' : ''}"><iframe src="https://www.youtube-nocookie.com/embed/${esc(v.id)}?playsinline=1&rel=0" title="${esc(v.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
    <h2>${esc(v.title)}</h2><p class="note" style="margin:0 0 10px">${esc(v.ch)} · ${esc(num(v.subs))} subscribers · ${esc(num(v.chVids))} videos</p>
    <div class="row"><button class="btn pri" data-act="an-gen">Generate idea from this video</button><button class="btn" data-act="an-scan">Scan this niche</button><a class="btn" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">Open on YouTube</a></div>
    <div class="mgrid">${m(num(v.views), 'views')}${m(num(v.likes), 'likes')}${m(num(v.comments), 'comments')}${m(pct(v.eng), 'engagement')}${m(num(v.vph) + '/hr', 'views per hour')}${m(v.ratio != null ? fx(v.ratio) : '–', 'views ÷ subs')}${m(clock(v.dur), v.isShort ? 'Short' : 'long-form')}${m(ago(v.ageH), 'old')}${m(new Date(v.pub).toLocaleDateString([], { month: 'short', day: 'numeric' }), 'posted ' + new Date(v.pub).getFullYear() + ', ' + new Date(v.pub).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}${m(CATS[v.cat] || '–', 'category')}${m((v.def || '–') + (v.caption ? ' · CC' : ''), 'quality')}${m(v.kids ? 'Yes' : 'No', 'made for kids')}</div>
    ${v.topics.length ? `<p class="note">Topics: ${esc(v.topics.join(', '))}</p>` : ''}
  </div><div class="pack">
    <div id="aiBreak" class="pack"></div>
    <section class="blk"><header><h3>Title · ${[...v.title].length} characters</h3><button class="btn sm" data-act="copy" data-c="${clip(v.title)}">Copy</button></header><b>${esc(v.title)}</b>${pats.length ? `<div class="tags" style="margin-top:8px">${pats.map(p => `<span class="tag">${esc(p)}</span>`).join('')}</div>` : ''}</section>
    <section class="blk"><header><h3>Description · ${v.desc.length} characters</h3><button class="btn sm" data-act="copy" data-c="${clip(v.desc)}">Copy</button></header><pre class="txt">${esc(v.desc) || '<span class="note">No description.</span>'}</pre></section>
    <section class="blk"><header><h3>Tags · ${v.tags.length} · ${v.tags.join(', ').length}/500</h3>${v.tags.length ? `<button class="btn sm" data-act="copy" data-c="${clip(v.tags.join(', '))}">Copy</button>` : ''}</header>${v.tags.length ? `<div class="tags">${v.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : '<p class="note" style="margin:0">This video has no public tags.</p>'}</section>
    ${hashes.length ? `<section class="blk"><header><h3>Hashtags</h3><button class="btn sm" data-act="copy" data-c="${clip(hashes.join(' '))}">Copy</button></header><div class="tags">${hashes.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div></section>` : ''}
    <section class="blk thumbbox"><header><h3>Thumbnail</h3></header><img src="${esc(best)}" alt="Video thumbnail"><div class="acts">${(v.thumbs || []).map(t => `<button class="btn sm${t.k === 'maxres' || t === v.thumbs[0] ? ' pri' : ''}" data-act="thumb" data-u="${esc(t.url)}">Save ${t.w}×${t.h}</button>`).join('')}</div></section>
  </div></div>`;
  fillBreakdown();
}
async function saveThumb(url) {
  const name = (AV ? AV.id : 'thumbnail') + '-thumbnail.jpg';
  try {
    const r = await fetch(url); if (!r.ok) throw new Error();
    const b = await r.blob(); const f = new File([b], name, { type: b.type || 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [f] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) { await navigator.share({ files: [f] }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Thumbnail saved');
  } catch (e) { if (e && e.name === 'AbortError') return; window.open(url, '_blank', 'noopener'); toast('Opened image: press and hold to save'); }
}

/* ---------- AI everywhere (Gemini first) ---------- */
async function aiJSON(prompt, schema, images = [], temp = 0.8) {
  const prov = aiProvider(); if (!prov) throw new Error('Add your free Gemini key in ⚙️ Settings to use AI.');
  const text = prov === 'gemini' ? await geminiText(prompt, cfg.gkey, schema, images, temp)
    : await claudeText(prompt + '\n\nReturn ONLY JSON in this shape: ' + JSON.stringify(schema));
  const v = parseLoose(text).find(x => x && typeof x === 'object' && !Array.isArray(x));
  if (!v) throw new Error(AI_NAME[prov] + ' returned an answer HookLine couldn\'t read');
  return v;
}
function lsKeep(group, k, v, max = 20) {
  const idx = LS.get('idx:' + group, []).filter(x => x !== k); idx.unshift(k);
  while (idx.length > max) LS.del(idx.pop());
  LS.set('idx:' + group, idx); LS.set(k, v);
}
const IDEAS = new Map();
const ideaRef = o => { const k = 'i' + IDEAS.size; IDEAS.set(k, o); return k; };
const aS = x => typeof x === 'string' ? x : '', aA = x => Array.isArray(x) ? x : [];
const noAiHint = what => `<div class="aihint"><span>Add your free Gemini key to get ${what}.</span><button class="btn sm pri" data-act="settings">Add Gemini key</button></div>`;

/* Niche briefing */
const BRIEF_SCHEMA = { type: 'OBJECT', required: ['headline', 'summary', 'themes', 'shorts', 'longform', 'titleFormulas', 'gaps', 'ideas'], properties: {
  headline: STR, summary: STR, trendsNow: { type: 'ARRAY', items: { type: 'OBJECT', required: ['trend', 'evidence'], properties: { trend: STR, evidence: STR } } }, themes: { type: 'ARRAY', items: { type: 'OBJECT', required: ['name', 'why'], properties: { name: STR, why: STR, examples: STRS } } },
  shorts: STR, longform: STR, titleFormulas: STRS, gaps: STRS,
  ideas: { type: 'ARRAY', items: { type: 'OBJECT', required: ['title', 'format', 'hook', 'trendTag'], properties: { title: STR, format: STR, hook: STR, trendTag: STR } } } } };
async function loadBrief(scan, force) {
  const k = 'brief2:' + scan.q.toLowerCase() + '|' + scan.at;
  if (!force) { const c = LS.get(k, null); if (c) return c; }
  const A = analyze(scan);
  const vid = v => ({ title: v.title, format: v.isShort ? 'short' : 'long', views: v.views, viewsPerHour: Math.round(v.vph), timesSubs: v.ratio ? +v.ratio.toFixed(1) : null, ageDays: +(v.ageH / 24).toFixed(1), channel: v.ch });
  const data = { niche: scan.q, windowDays: scan.days, videosAnalyzed: A.F.all.list.length, shorts: A.F.short.list.length, longform: A.F.long.list.length,
    medianViewsShorts: Math.round(A.F.short.mv), medianViewsLong: Math.round(A.F.long.mv), trending: A.F.all.trend.slice(0, 12).map(vid),
    breakoutShorts: A.F.short.bo.slice(0, 8).map(vid), breakoutLong: A.F.long.bo.slice(0, 8).map(vid), hotKeywords: A.kw.slice(0, 15).map(x => x.t),
    titlePatterns: A.F.all.pats.slice(0, 6).map(p => `${p.label}: ${Math.round(p.top * 100)}% of top videos`),
    bestPostTimes: A.F.all.heat.best.map(c => `${DAYS[c.d]} ${blk(c.b, true)} (${c.avg.toFixed(1)}x median speed)`) };
  const prompt = `You are a sharp YouTube strategist. Read this live data about the "${scan.q}" niche and brief a creator who makes animated videos. Be specific to these videos: name real patterns you see in the titles and numbers, not generic advice.

Data:
${JSON.stringify(data)}

Write:
- headline: the single biggest finding, one sentence.
- summary: 2-3 sentences on what is working right now and why.
- trendsNow: 2-4 things people in this niche care about RIGHT NOW (new releases, formats or topics spiking in the last 2-4 weeks), each with evidence from the data (a title, views per hour or age).
- themes: the 3-4 content themes driving views, each with why it works and 1-2 example titles from the data.
- shorts: one sentence on what wins in Shorts here.
- longform: one sentence on what wins in longform here.
- titleFormulas: 3-4 reusable title formulas the winners use, like "Which X Is the Y? 1, 2 or 3?".
- gaps: 2-3 openings nobody is covering well yet.
- ideas: 4 original video ideas (a mix of "short" and "long") that ride a current trend INSIDE this niche (one channel, one topic: never drift to another topic), each with a title (pain point or curiosity + a number or timeframe + a promise, one word in CAPS), format, a one-line hook and trendTag ("TREND" or "EVERGREEN"). Most should be TREND. Original characters only, never another creator's characters or channel name.`;
  const b = await aiJSON(prompt, BRIEF_SCHEMA, [], 0.7);
  lsKeep('brief', k, b, 10); return b;
}
function briefHTML(b, scan) {
  return `<div class="pack">
  <section class="blk idea"><header><h3>AI briefing · ${esc(AI_NAME[aiProvider()] || 'AI')}</h3><button class="btn sm" data-act="brief-retry">Refresh</button></header><h2>${esc(aS(b.headline))}</h2><p class="log">${esc(aS(b.summary))}</p></section>
  ${aA(b.trendsNow).length ? `<section class="blk"><header><h3>Trending right now</h3></header>${aA(b.trendsNow).map(t => `<div class="theme"><b><span class="badge trend">Trend</span> ${esc(aS(t.trend))}</b><small>${esc(aS(t.evidence))}</small></div>`).join('')}</section>` : ''}
  <section class="blk"><header><h3>What's driving views</h3></header>${aA(b.themes).map(t => `<div class="theme"><b>${esc(aS(t.name))}</b><p>${esc(aS(t.why))}</p>${aA(t.examples).length ? `<small>${aA(t.examples).map(x => '“' + esc(aS(x)) + '”').join(' · ')}</small>` : ''}</div>`).join('')}</section>
  <div class="two"><section class="blk"><header><h3>What wins in Shorts</h3></header><p style="margin:0">${esc(aS(b.shorts))}</p></section><section class="blk"><header><h3>What wins in longform</h3></header><p style="margin:0">${esc(aS(b.longform))}</p></section></div>
  <section class="blk"><header><h3>Title formulas that win here</h3></header><div class="titles">${aA(b.titleFormulas).map(t => `<div class="trow"><span>${esc(aS(t))}</span><button class="btn sm" data-act="copy" data-c="${clip(aS(t))}">Copy</button></div>`).join('')}</div></section>
  <section class="blk"><header><h3>Openings nobody owns yet</h3></header><ul class="beats">${aA(b.gaps).map(g => `<li>${esc(aS(g))}</li>`).join('')}</ul></section>
  <section class="blk"><header><h3>Ideas to make</h3></header><div class="titles">${aA(b.ideas).map(i => `<div class="trow"><span>${esc(aS(i.title))}<small>${/evergreen/i.test(aS(i.trendTag)) ? 'Evergreen' : 'Trend'} · ${aS(i.format) === 'long' ? 'Longform' : 'Short'} · ${esc(aS(i.hook))}</small></span><button class="btn sm pri" data-act="idea-studio" data-k="${ideaRef({ niche: scan.q, fmt: aS(i.format) === 'long' ? 'long' : 'short', title: aS(i.title), hook: aS(i.hook) })}">Build</button></div>`).join('')}</div></section></div>`;
}
async function fillBrief(force) {
  const o = $('#briefOut'), scan = SCAN; if (!o || !scan) return;
  if (!aiProvider()) { o.innerHTML = noAiHint('an AI briefing on this niche'); return; }
  o.innerHTML = '<section class="blk"><p class="status" style="margin:0"><span class="spin"></span> Gemini is reading this niche…</p></section>';
  try { const b = await loadBrief(scan, force); if (SCAN === scan && $('#briefOut')) $('#briefOut').innerHTML = briefHTML(b, scan); }
  catch (e) { if ($('#briefOut')) $('#briefOut').innerHTML = `<div class="err">${esc(e.message)}</div><button class="btn sm" data-act="brief-retry">Try again</button>`; }
}

/* Video breakdown (reads the thumbnail image too) */
const BREAK_SCHEMA = { type: 'OBJECT', required: ['verdict', 'whyItWorked', 'thumbnail', 'title', 'seo', 'remixIdeas'], properties: {
  verdict: STR, whyItWorked: STRS, trendTag: STR, trendNote: STR, stallCheck: STR, lessons: STRS,
  thumbnail: { type: 'OBJECT', required: ['score', 'notes'], properties: { score: { type: 'NUMBER' }, notes: STR } },
  title: { type: 'OBJECT', required: ['score', 'notes', 'alternatives'], properties: { score: { type: 'NUMBER' }, notes: STR, alternatives: STRS } },
  seo: STRS, remixIdeas: { type: 'ARRAY', items: { type: 'OBJECT', required: ['title', 'angle'], properties: { title: STR, angle: STR } } } } };
async function thumbB64(v) {
  try {
    const u = (v.thumbs || []).find(t => t.k === 'high' || t.k === 'standard')?.url || v.thumb;
    const r = await fetch(u); if (!r.ok) return null;
    const b = await r.blob();
    const data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(b); });
    return { mime: b.type || 'image/jpeg', data };
  } catch { return null; }
}
const score10 = n => { n = Math.max(0, Math.min(10, +n || 0)); return `<span class="score">${Number.isInteger(n) ? n : n.toFixed(1)}/10</span>`; };
function breakHTML(b, v) {
  return `<section class="blk idea"><header><h3>AI breakdown · ${esc(AI_NAME[aiProvider()] || 'AI')}</h3><button class="btn sm" data-act="break-retry">Redo</button></header>
  ${b.trendTag ? `<div class="badges"><span class="badge ${/evergreen/i.test(aS(b.trendTag)) ? 'ever' : 'trend'}">${/evergreen/i.test(aS(b.trendTag)) ? 'Evergreen' : 'Trend'}</span></div>` : ''}
  <h2 style="font-size:17px;line-height:1.4">${esc(aS(b.verdict))}</h2>${b.trendNote ? `<p class="trendline">${esc(aS(b.trendNote))}</p>` : ''}<ul class="beats">${aA(b.whyItWorked).map(x => `<li>${esc(aS(x))}</li>`).join('')}</ul>
  ${b.stallCheck ? `<p class="trendline"><b>48-hour check:</b> ${esc(aS(b.stallCheck))}</p>` : ''}</section>
  ${aA(b.lessons).length ? `<section class="blk"><header><h3>Lessons for your channel</h3></header><ul class="beats">${aA(b.lessons).map(x => `<li>${esc(aS(x))}</li>`).join('')}</ul></section>` : ''}
  <section class="blk"><header><h3>Thumbnail ${score10(b.thumbnail?.score)}</h3></header><p style="margin:0">${esc(aS(b.thumbnail?.notes))}</p></section>
  <section class="blk"><header><h3>Title ${score10(b.title?.score)}</h3></header><p style="margin:0 0 8px">${esc(aS(b.title?.notes))}</p><div class="titles">${aA(b.title?.alternatives).map(t => `<div class="trow"><span>${esc(aS(t))}</span><button class="btn sm" data-act="copy" data-c="${clip(aS(t))}">Copy</button></div>`).join('')}</div></section>
  <section class="blk"><header><h3>SEO fixes</h3></header><ul class="beats">${aA(b.seo).map(x => `<li>${esc(aS(x))}</li>`).join('')}</ul></section>
  <section class="blk"><header><h3>Remix ideas</h3></header><div class="titles">${aA(b.remixIdeas).map(i => `<div class="trow"><span>${esc(aS(i.title))}<small>${esc(aS(i.angle))}</small></span><button class="btn sm pri" data-act="idea-studio" data-k="${ideaRef({ fromVideo: true, fmt: v.isShort ? 'short' : 'long', title: aS(i.title), hook: aS(i.angle) })}">Build</button></div>`).join('')}</div></section>`;
}
async function fillBreakdown(force) {
  const o = $('#aiBreak'), v = AV; if (!o || !v) return;
  if (!aiProvider()) { o.innerHTML = noAiHint('an AI breakdown of why this video works'); return; }
  const k = 'break2:' + v.id, c = !force && LS.get(k, null);
  if (c) { o.innerHTML = breakHTML(c, v); return; }
  o.innerHTML = '<section class="blk"><p class="status" style="margin:0"><span class="spin"></span> Gemini is breaking this video down…</p></section>';
  try {
    const img = aiProvider() === 'gemini' ? await thumbB64(v) : null;
    const data = { title: v.title, format: v.isShort ? 'Short' : 'longform', duration: clock(v.dur), views: v.views, likes: v.likes, comments: v.comments, engagementRate: pct(v.eng),
      viewsPerHour: Math.round(v.vph), channelSubscribers: v.subs, viewsDividedBySubs: v.ratio ? +v.ratio.toFixed(1) : null, ageDays: +(v.ageH / 24).toFixed(1),
      description: (v.desc || '').slice(0, 1500), tags: (v.tags || []).slice(0, 40) };
    const prompt = `You are a YouTube growth analyst. ${img ? 'The image is this video\'s thumbnail. ' : ''}Analyze this video's packaging and performance for a creator who makes animated videos.

Video data:
${JSON.stringify(data)}

Write:
- verdict: one sentence on why this video performed the way it did (compare its views to the channel's subscribers).
- whyItWorked: 3-5 specific reasons (title, thumbnail, topic, format, timing).
- trendTag: "TREND" if it rode something people cared about at the time it was posted, otherwise "EVERGREEN"; trendNote says which.
- stallCheck: one sentence using the 48-hour stall test: did it keep growing after the first 2-3 days (compare views per hour with its age), and which reason fits best (current demand, audience/topic match, upload rhythm, or packaging).
- lessons: 2-3 takeaways for an animation channel that follows "ride a trend inside your one topic, post on a fixed schedule".
- thumbnail: a 1-10 score and notes on what grabs attention and what to improve${img ? '' : ' (no image was given: judge from the title and say so)'}.
- title: a 1-10 score, notes, and 3 stronger alternative titles in the same style.
- seo: 2-4 specific fixes for the description, tags or hashtags.
- remixIdeas: 3 original ideas that ride the same appeal without copying, each with a title and a one-line angle. Never use the source channel's characters or name.`;
    const b = await aiJSON(prompt, BREAK_SCHEMA, img ? [img] : [], 0.6);
    lsKeep('break', k, b, 25);
    if (AV && AV.id === v.id && $('#aiBreak')) $('#aiBreak').innerHTML = breakHTML(b, v);
  } catch (e) { if ($('#aiBreak')) $('#aiBreak').innerHTML = `<div class="err">${esc(e.message)}</div><button class="btn sm" data-act="break-retry">Try again</button>`; }
}

/* Niche name for a video: AI first, keyword fallback */
async function nicheFor(v) {
  const k = 'niche:' + v.id, c = LS.get(k, null); if (c) return c;
  let n = deriveNiche(v);
  if (aiProvider()) {
    try {
      const r = await aiJSON(`Give the YouTube search phrase (2 to 4 lowercase words) that best describes the niche of this video: the phrase a creator would search to find similar videos. Do not use the channel's name.
Title: ${v.title}
Tags: ${(v.tags || []).slice(0, 20).join(', ')}
Description: ${(v.desc || '').slice(0, 300)}`, { type: 'OBJECT', required: ['niche'], properties: { niche: STR } }, [], 0.2);
      const x = aS(r.niche).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
      if (x && x.length <= 40) n = x;
    } catch {}
  }
  lsKeep('niche', k, n, 40); return n;
}

/* ---------- encrypted keys file (keys.vault.json in the repo) ---------- */
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const normPass = p => p.normalize('NFKC').trim().toLowerCase().replace(/[\s_]+/g, '-');
async function vaultExists() { try { const r = await fetch('keys.vault.json', { cache: 'no-store' }); return r.ok; } catch { return false; } }
async function unlockVault(pass) {
  const r = await fetch('keys.vault.json', { cache: 'no-store' }); if (!r.ok) throw new Error('No keys file found on the site.');
  const v = await r.json();
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(normPass(pass)), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64d(v.salt), iterations: v.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  let pt; try { pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(v.iv) }, key, b64d(v.ct)); } catch { throw new Error('Wrong password. Check the spelling and try again.'); }
  const k = JSON.parse(new TextDecoder().decode(pt));
  if (k.key) cfg.key = k.key; if (k.gkey) cfg.gkey = k.gkey; if (k.akey) cfg.akey = k.akey;
  LS.del('gmodels'); saveCfg(); return k;
}
function openUnlock() { $('#unlockErr').textContent = ''; $('#unlockPass').value = ''; const d = $('#unlock'); if (!d.open) d.showModal(); setTimeout(() => $('#unlockPass').focus(), 50); }
async function autoUnlock() {
  if (cfg.key && cfg.gkey) return;
  if (await vaultExists()) openUnlock(); else if (!cfg.key) openSettings();
}

/* ---------- settings ---------- */
function openSettings() {
  $('#setKey').value = cfg.key; $('#setAkey').value = cfg.akey; $('#setGkey').value = cfg.gkey; $('#testGOut').textContent = ''; $('#setModel').value = cfg.model;
  $('#setRegion').value = cfg.region; $('#setLang').value = cfg.lang; $('#testOut').textContent = '';
  $('#keyStatus').textContent = `Saved in this browser: YouTube ${cfg.key ? 'saved' : 'not set'}, Gemini ${cfg.gkey ? 'saved' : 'not set'}. Each browser (Safari, Chrome, a home-screen app, the Claude app's browser) keeps its own keys.`;
  $('#quotaNote').textContent = `Used today: ${num(quota().u)} of 10,000 free units. A niche scan costs about 300, analyzing a video costs 2. Scans are cached for 6 hours.`;
  $('#localKeys').hidden = FB_ON; $('#teamPanel').hidden = !isAdminFB(); renderAccount();
  if (isAdminFB()) { $('#fbYt').value = cfg.key; $('#fbGem').value = cfg.gkey; $('#fbKeysOut').textContent = ''; loadTeam(); }
  const d = $('#settings'); if (!d.open) d.showModal();
}
function readSetup() {
  const h = location.hash.slice(1); if (!/(^|&)(setup|key|gkey)=/.test(h)) return;
  const got = [];
  for (const part of h.split('&')) {
    const [k, v] = part.split('='); if (!v) continue;
    if ((k === 'key' || k === 'setup') && /^[A-Za-z0-9_.-]{20,}$/.test(v)) { cfg.key = v; got.push('YouTube'); }
    if (k === 'gkey' && /^[A-Za-z0-9_.-]{20,}$/.test(v)) { cfg.gkey = v; LS.del('gmodels'); got.push('Gemini'); }
  }
  saveCfg(); history.replaceState(null, '', location.pathname + location.search + '#niche');
  if (got.length) setTimeout(() => toast(got.join(' + ') + ' key saved on this device'), 300);
}

/* ---------- Firebase login gate (only when firebase-config.js is filled in) ---------- */
const FB = { user: null, prof: null, api: null };
const isAdminFB = () => FB_ON && FB.prof && FB.prof.role === 'admin';
function gate(state, msg = '') {
  const g = $('#gate'), b = $('#gateBody');
  if (state === 'open') { g.hidden = true; document.body.classList.remove('locked'); return; }
  g.hidden = false; document.body.classList.add('locked');
  if (state === 'loading') b.innerHTML = `<p class="status" style="margin:0"><span class="spin"></span> ${esc(msg || 'Loading…')}</p>`;
  else if (state === 'login' || state === 'signup') b.innerHTML = `<h2>${state === 'login' ? 'Sign in' : 'Create your account'}</h2>
    <form id="authForm" class="form" data-mode="${state}">
      <label>Email<input id="authEmail" type="email" autocomplete="email" autocapitalize="off" required></label>
      <label>Password<input id="authPass" type="password" autocomplete="${state === 'login' ? 'current-password' : 'new-password'}" minlength="6" required></label>
      <p class="note" id="authErr" style="margin:0;color:var(--coral)">${esc(msg)}</p>
      <button class="btn pri" id="authGo">${state === 'login' ? 'Sign in' : 'Create account'}</button>
    </form>
    <button class="btn" type="button" data-g="google">Continue with Google</button>
    <div class="row" style="justify-content:space-between;margin:0">${state === 'login' ? '<button class="btn sm" type="button" data-g="signup">Create account</button><button class="btn sm" type="button" data-g="reset">Forgot password?</button>' : '<button class="btn sm" type="button" data-g="login">I already have an account</button>'}</div>`;
  else if (state === 'verify') b.innerHTML = `<h2>Verify your email</h2><p>We sent a link to <b>${esc(FB.user?.email)}</b>. Tap it, then come back and tap Continue.</p>
    <button class="btn pri" data-g="recheck">Continue</button><div class="row" style="margin:0"><button class="btn sm" data-g="resend">Resend email</button><button class="btn sm" data-g="signout">Sign out</button></div>`;
  else if (state === 'pending') b.innerHTML = `<h2>Waiting for approval</h2><p>You're signed in as <b>${esc(FB.user?.email)}</b>. The HookLine admin needs to approve your account before you can use it.</p>
    <button class="btn" data-g="recheck">Check again</button><button class="btn sm" data-g="signout">Sign out</button>`;
  else if (state === 'blocked') b.innerHTML = `<h2>No access</h2><p>This account doesn't have access to HookLine.</p><button class="btn sm" data-g="signout">Sign out</button>`;
  else b.innerHTML = `<h2>Can't sign in right now</h2><p class="note">${esc(msg)}</p><button class="btn" data-g="retry">Try again</button>`;
}
const authMsg = e => {
  const c = (e && e.code) || '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return 'Wrong email or password.';
  if (/email-already-in-use/.test(c)) return 'That email already has an account. Sign in instead.';
  if (/weak-password/.test(c)) return 'Use at least 6 characters.';
  if (/too-many-requests/.test(c)) return 'Too many tries. Wait a minute and try again.';
  if (/popup-closed|cancelled-popup/.test(c)) return '';
  if (/popup-blocked|operation-not-supported|web-storage/.test(c)) return 'Google sign-in is blocked in this browser. Use email and password, or open HookLine in Safari.';
  if (/unauthorized-domain/.test(c)) return 'This site isn\'t on Firebase\'s authorized domains list yet.';
  if (/operation-not-allowed/.test(c)) return 'That sign-in method isn\'t turned on in Firebase yet.';
  return (e && e.message) || 'Something went wrong.';
};
async function onAuth(u) {
  FB.user = u; FB.prof = null;
  if (!u) { cfg.key = cfg.gkey = cfg.akey = ''; gate('login'); return; }
  gate('loading', 'Signing you in…');
  try {
    if (FB.api.owner && (u.email || '').toLowerCase() === FB.api.owner && !u.emailVerified) { gate('verify'); return; }
    FB.prof = await FB.api.profile(u);
    if (FB.prof.role === 'pending') { gate('pending'); return; }
    if (FB.prof.role !== 'member' && FB.prof.role !== 'admin') { gate('blocked'); return; }
    const k = await FB.api.keys();
    cfg.key = k.youtubeKey || ''; cfg.gkey = k.geminiKey || ''; cfg.akey = k.anthropicKey || '';
    LS.del('gmodels');
    gate('open'); syncAiToggle(); renderNiche(); renderAnalyzer();
    if (!cfg.key || !cfg.gkey) { if (isAdminFB()) { toast('Add the shared API keys'); openSettings(); } else toast('Your admin hasn\'t added the API keys yet'); }
  } catch (e) { gate('error', e.message || String(e)); }
}
function startFB() {
  gate('loading');
  const t = setTimeout(() => { if (!FB.api) gate('error', 'The login service didn\'t load. Check your connection.'); }, 15000);
  const begin = () => {
    clearTimeout(t); FB.api = window.HL_FB;
    if (!FB.api || FB.api.error) { gate('error', (FB.api && FB.api.error) || 'The login service didn\'t load.'); return; }
    FB.api.onUser(onAuth);
  };
  if (window.HL_FB) begin(); else window.addEventListener('hl-fb', begin, { once: true });
}
$('#gate').addEventListener('submit', async e => {
  const f = e.target.closest('#authForm'); if (!f) return; e.preventDefault();
  const btn = $('#authGo'), err = $('#authErr'), em = $('#authEmail').value.trim(), pw = $('#authPass').value;
  btn.disabled = true; err.textContent = '';
  try { if (f.dataset.mode === 'signup') { await FB.api.signUp(em, pw); toast('Account created. Check your email.'); } else await FB.api.signIn(em, pw); }
  catch (x) { err.textContent = authMsg(x); btn.disabled = false; }
});
$('#gate').addEventListener('click', async e => {
  const b = e.target.closest('[data-g]'); if (!b) return; const g = b.dataset.g;
  if (g === 'login' || g === 'signup') gate(g);
  else if (g === 'google') { try { await FB.api.google(); } catch (x) { const m = authMsg(x); if (m) { const er = $('#authErr'); if (er) er.textContent = m; else toast(m); } } }
  else if (g === 'reset') { const em = ($('#authEmail')?.value || '').trim(); if (!em) { $('#authErr').textContent = 'Type your email above first.'; return; } try { await FB.api.reset(em); $('#authErr').style.color = 'var(--green)'; $('#authErr').textContent = 'Reset link sent. Check your email.'; } catch (x) { $('#authErr').textContent = authMsg(x); } }
  else if (g === 'signout') FB.api.signOut();
  else if (g === 'resend') { try { await FB.api.resendVerify(); toast('Email sent'); } catch (x) { toast(authMsg(x)); } }
  else if (g === 'recheck') { gate('loading', 'Checking…'); try { onAuth(await FB.api.reload()); } catch (x) { gate('error', x.message); } }
  else if (g === 'retry') location.reload();
});
function renderAccount() {
  const box = $('#acctBox');
  box.hidden = !FB_ON;
  if (!FB_ON || !FB.user) return;
  box.innerHTML = `<span>Signed in as <b>${esc(FB.user.email)}</b><small>${FB.prof?.role === 'admin' ? 'Admin' : 'Member'}</small></span><button type="button" class="btn sm" id="acctOut">Sign out</button>`;
}
async function loadTeam() {
  const o = $('#teamList'); o.innerHTML = '<p class="note">Loading…</p>';
  try {
    const order = { pending: 0, admin: 1, member: 2, blocked: 3 };
    const us = (await FB.api.users()).sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9));
    const lab = { pending: 'Pending', member: 'Approved', admin: 'Admin', blocked: 'Blocked' };
    o.innerHTML = us.map(u => `<div class="member"><div><b>${esc(u.email || u.uid)}</b><span>${esc(lab[u.role] || u.role)}${u.uid === FB.user.uid ? ' · you' : ''}</span></div>${u.uid === FB.user.uid ? '' : `<select data-uid="${esc(u.uid)}" aria-label="Access for ${esc(u.email)}">${Object.keys(lab).map(r => `<option value="${r}"${u.role === r ? ' selected' : ''}>${lab[r]}</option>`).join('')}</select>`}</div>`).join('') || '<p class="note">No accounts yet.</p>';
  } catch (e) { o.innerHTML = `<p class="note" style="color:var(--coral)">${esc(e.message)}</p>`; }
}
$('#teamList').addEventListener('change', async e => {
  const s = e.target.closest('select[data-uid]'); if (!s) return;
  try { await FB.api.setRole(s.dataset.uid, s.value); toast('Access updated'); loadTeam(); } catch (x) { toast(x.message); }
});
$('#fbShow').addEventListener('click', () => { const show = $('#fbYt').type === 'password'; ['#fbYt', '#fbGem'].forEach(x => $(x).type = show ? 'text' : 'password'); $('#fbShow').textContent = show ? 'Hide' : 'Show'; });
$('#fbSaveKeys').addEventListener('click', async () => {
  const o = $('#fbKeysOut'); o.style.color = ''; o.textContent = 'Saving…';
  try {
    const k = { youtubeKey: $('#fbYt').value.trim(), geminiKey: $('#fbGem').value.trim() };
    await FB.api.saveKeys(k); cfg.key = k.youtubeKey; cfg.gkey = k.geminiKey; LS.del('gmodels'); syncAiToggle(); renderNiche();
    o.textContent = 'Saved for everyone'; o.style.color = 'var(--green)';
  } catch (e) { o.textContent = e.message; o.style.color = 'var(--coral)'; }
});
$('#acctBox').addEventListener('click', e => { if (e.target.closest('#acctOut')) { $('#settings').close(); FB.api.signOut(); } });

/* ---------- routing + events ---------- */
const VIEWS = ['niche', 'studio', 'analyzer', 'saved'];
function show() {
  let v = location.hash.slice(1); if (!VIEWS.includes(v)) v = 'niche';
  $$('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'saved') renderSaved();
}
const go = v => { if (location.hash !== '#' + v) location.hash = v; else show(); window.scrollTo(0, 0); };
const findVid = id => (SCAN && SCAN.videos.find(v => v.id === id)) || (AV && AV.id === id ? AV : null);

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-act],[data-v]'); if (!t) return;
  if (t.dataset.v && !t.dataset.act) { go(t.dataset.v); return; }
  const a = t.dataset.act, d = t.dataset;
  if (a === 'copy') copy(CLIP.get(d.c) || '');
  else if (a === 'q') { go('niche'); runScan(d.q).catch(() => {}); }
  else if (a === 'refresh') runScan(SCAN.q, { force: true }).catch(() => {});
  else if (a === 'sub') { NS.sub = d.k; renderNiche(); }
  else if (a === 'fmt') { NS.f = d.f; renderNiche(); }
  else if (a === 'kw') { $('#nicheQ').value = (SCAN.q + ' ' + d.k).trim(); $('#nicheQ').focus(); window.scrollTo(0, 0); toast('Tap Scan niche to search this'); }
  else if (a === 'cell') { $$('.cell.sel').forEach(c => c.classList.remove('sel')); t.classList.add('sel'); $('#cellinfo').innerHTML = `${DAYS[d.d]} ${blk(+d.b, true)} · ${d.n} video${d.n > 1 ? 's' : ''} posted · ${d.a}× the niche's median views per hour<div class="acts" style="margin-top:8px"><button class="btn sm" data-act="cell-show" data-d="${esc(d.d)}" data-b="${esc(d.b)}">Show ${+d.n > 1 ? 'these ' + esc(d.n) + ' videos' : 'this video'}</button></div>`; }
  else if (a === 'cell-show') { NS.pf.day = String(d.d); NS.pf.time = 'b' + d.b; NS.sub = 'trend'; renderNiche(); const f = $('.pfilter'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  else if (a === 'pf-clear') { NS.pf = { ...PF0, sort: NS.pf.sort }; renderNiche(); }
  else if (a === 'analyze') { go('analyzer'); analyzeVideo(d.id); }
  else if (a === 'an-recent') analyzeVideo(d.id);
  else if (a === 'seed') {
    const v = findVid(d.id); if (!v || $('#stGo').disabled) return;
    t.disabled = true; t.textContent = 'Loading…';
    let full = v; try { full = (await fetchVideoFull(d.id)).v; } catch {}
    t.disabled = false; t.textContent = 'Use in Studio';
    setSeed(full); if (SCAN) $('#stNiche').value = SCAN.q;
    ST.fmt = full.isShort ? 'short' : 'long'; syncFmt(); ST.style = 'match'; $('#stStyle').value = 'match'; $('#stCustomWrap').hidden = true; saveST();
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
  else if (a === 'an-gen') { if ($('#stGo').disabled) return; t.disabled = true; t.textContent = 'Working…'; const nn = await nicheFor(AV); t.disabled = false; setSeed(AV); $('#stNiche').value = nn; ST.fmt = AV.isShort ? 'short' : 'long'; syncFmt(); ST.style = 'match'; $('#stStyle').value = 'match'; $('#stCustomWrap').hidden = true; saveST(); go('studio'); generate(); }
  else if (a === 'an-scan') { const nn = await nicheFor(AV); go('niche'); runScan(nn).catch(() => {}); }
  else if (a === 'thumb') saveThumb(d.u);
  else if (a === 'pack-tab') { ST.view = +d.i; renderPacks(); }
  else if (a === 'save-pack') {
    const p = ST.packs.find(x => x.id === d.id); if (!p) return;
    const s = LS.get('saved', []).filter(x => x.id !== p.id); s.unshift(p);
    if (LS.set('saved', s.slice(0, 60))) { t.textContent = 'Saved'; t.disabled = true; toast('Saved'); } else toast('Storage full: delete some saved packs');
  }
  else if (a === 'del-saved') { LS.set('saved', LS.get('saved', []).filter(x => x.id !== d.id)); renderSaved(); toast('Deleted'); if (location.hash === '#studio') { ST.packs = []; renderPacks(); } }
  else if (a === 'open-saved') { const p = LS.get('saved', []).find(x => x.id === d.id); if (p) { ST.packs = [p]; ST.view = 0; go('studio'); renderPacks(true); } }
  else if (a === 'settings') openSettings();
  else if (a === 'regen') { if (!t.disabled) generate(); }
});
function syncAiToggle() {
  const p = aiProvider(); $('#stClaudeWrap').hidden = !p; $('#stAiHint').hidden = !!p;
  $('#stClaudeLabel').textContent = p === 'gemini' ? 'Write it with Gemini (free AI)' : 'Write it with AI (Claude)';
}
$('#testGkey').addEventListener('click', async () => {
  const k = $('#setGkey').value.trim(), o = $('#testGOut'); if (!k) { o.textContent = 'Paste a key first'; return; }
  o.textContent = 'Testing…'; o.style.color = '';
  try { LS.del('gmodels'); const t = await geminiText('Reply with JSON {"ok":true}', k); o.textContent = 'Gemini works (' + LS.get('gmodelUsed', '') + ')'; o.style.color = 'var(--green)'; }
  catch (e) { o.textContent = e.message; o.style.color = 'var(--coral)'; }
});
function syncFmt() { $$('#stFmt button').forEach(b => b.classList.toggle('on', b.dataset.f === ST.fmt)); }
$('#stFmt').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ST.fmt = b.dataset.f; syncFmt(); saveST(); });
$('#stStyle').addEventListener('change', e => { ST.style = e.target.value; $('#stCustomWrap').hidden = ST.style !== 'custom'; saveST(); });
$('#stTool').addEventListener('change', e => { ST.tool = e.target.value; saveST(); });
$('#stDays').addEventListener('click', e => { const b = e.target.closest('button[data-d]'); if (!b) return; const d = +b.dataset.d; ST.days = ST.days.includes(d) ? ST.days.filter(x => x !== d) : [...ST.days, d]; saveST(); });
$('#stHour').addEventListener('change', saveST);
$('#stChan').addEventListener('change', saveST);
$('#nicheForm').addEventListener('submit', e => { e.preventDefault(); runScan($('#nicheQ').value).catch(() => {}); });
$('#days').addEventListener('change', () => { if (SCAN) runScan(SCAN.q).catch(() => {}); });
$('#nicheOut').addEventListener('change', e => {
  const t = e.target.closest('[data-pf]'); if (!t || !SCAN) return;
  const k = t.dataset.pf; NS.pf[k] = t.value;
  if (k === 'when' && t.value === 'custom' && !NS.pf.from && !NS.pf.to) { NS.pf.from = toLocalInput(Math.max(SCAN.at - SCAN.days * 864e5, Date.now() - 7 * 864e5)); NS.pf.to = toLocalInput(Date.now()); }
  if (k === 'when' && t.value !== 'custom') { NS.pf.from = ''; NS.pf.to = ''; }
  renderNiche();
});
$('#studioForm').addEventListener('submit', e => { e.preventDefault(); generate(); });
$('#anForm').addEventListener('submit', e => { e.preventDefault(); analyzeVideo($('#anUrl').value); });
$('#anPaste').addEventListener('click', async () => {
  try { const t = await navigator.clipboard.readText(); $('#anUrl').value = t; if (vidId(t)) analyzeVideo(t); }
  catch { $('#anUrl').focus(); toast('Long-press the box and tap Paste'); }
});
$('#openSettings').addEventListener('click', openSettings);
$('#showKey').addEventListener('click', () => { const show = $('#setKey').type === 'password'; ['#setKey', '#setGkey', '#setAkey'].forEach(x => $(x).type = show ? 'text' : 'password'); $('#showKey').textContent = show ? 'Hide keys' : 'Show keys'; });
$$('[data-paste]').forEach(b => b.addEventListener('click', async () => {
  const i = $('#' + b.dataset.paste);
  try { i.value = (await navigator.clipboard.readText()).trim(); toast('Pasted. Tap Save'); } catch { i.focus(); toast('Long-press the box and tap Paste'); }
}));
$('#testKey').addEventListener('click', async () => {
  const k = $('#setKey').value.trim(), o = $('#testOut'); o.textContent = 'Testing…';
  try { await yt('videos', { part: 'id', id: 'dQw4w9WgXcQ' }, k); o.textContent = 'Key works'; o.style.color = 'var(--green)'; }
  catch (e) { o.textContent = e.message; o.style.color = 'var(--coral)'; }
});
$('#clearCache').addEventListener('click', () => { LS.get('scanidx', []).forEach(k => LS.del('scan:' + k)); LS.set('scanidx', []); toast('Cached scans cleared'); });
$('#setForm').addEventListener('submit', e => {
  if (e.submitter && e.submitter.value === 'save') {
    const changedRegion = cfg.region !== $('#setRegion').value || cfg.lang !== $('#setLang').value;
    if (!FB_ON) { cfg.key = $('#setKey').value.trim(); cfg.akey = $('#setAkey').value.trim(); cfg.gkey = $('#setGkey').value.trim(); cfg.model = $('#setModel').value.trim() || 'claude-sonnet-5-5'; }
    cfg.region = $('#setRegion').value; cfg.lang = $('#setLang').value; saveCfg();
    syncAiToggle(); toast('Settings saved');
    if (!SCAN) renderNiche(); else if (changedRegion) toast('Region changed: refresh your scan');
  }
});
$('#unlockForm').addEventListener('submit', async e => {
  e.preventDefault(); const btn = $('#unlockGo'), err = $('#unlockErr');
  btn.disabled = true; btn.textContent = 'Unlocking…'; err.textContent = '';
  try { const k = await unlockVault($('#unlockPass').value); $('#unlock').close(); syncAiToggle(); renderNiche(); renderAnalyzer(); toast([k.key && 'YouTube', k.gkey && 'Gemini'].filter(Boolean).join(' + ') + ' keys loaded'); }
  catch (x) { err.textContent = x.message; }
  finally { btn.disabled = false; btn.textContent = 'Unlock'; }
});
$('#unlockManual').addEventListener('click', () => { $('#unlock').close(); openSettings(); });
$('#vaultBtn').addEventListener('click', () => { $('#settings').close(); openUnlock(); });
window.addEventListener('hashchange', () => { readSetup(); syncAiToggle(); show(); });

/* ---------- init ---------- */
if (!FB_ON) readSetup();
renderQuota(); renderRecent(); renderAnRecent(); syncStudioForm();
const lastKey = LS.get('scanidx', [])[0];
if (lastKey) { SCAN = LS.get('scan:' + lastKey, null); if (SCAN) { $('#nicheQ').value = SCAN.q; $('#days').value = String(SCAN.days); } }
renderNiche(); renderAnalyzer(); renderPacks();
show();
if (FB_ON) startFB(); else setTimeout(autoUnlock, 300);
})();
