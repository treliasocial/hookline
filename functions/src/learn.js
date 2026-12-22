/* Channel learning: HookLine studies a linked channel's own uploads and turns them into a profile it can
   act on, then writes three ideas a day from that profile plus what's trending in the niche.

   What it learns, all from the channel's last 50 uploads and 90 days of YouTube Analytics:
   - Content pillars: k-means clustering of each video's title and tag words (TF-IDF, cosine), named by
     Gemini from the clusters' top words. Each pillar gets its share of uploads and how it performs.
   - What drives views on THIS channel: a ridge regression of log(views) on packaging and timing signals
     (Short or long, numbers or CAPS in the title, questions, length, posting day and hour, pillar),
     controlling for video age. Effects are reported as "+38% views", only with enough videos on both sides.
   - Breakouts (views against the channel's typical video of the same format), best posting windows from its
     own results, Shorts vs longform, upload rhythm, retention, and a daily growth history.
   It keeps learning as the channel changes: recent uploads count more (a 60-day half-life in the regression
   and the best windows), each pillar is compared newest-uploads-against-older on age-adjusted views so the
   profile can say "rising" or "cooling", a scheduled job relearns every linked channel daily (relearnAll),
   and a finished upload marks the profile for a relearn on next use.
   playbook() turns the profile into rules every writer follows: which pillars to lean into, title length,
   tag count, posting windows, a mix for the next uploads with one test slot. Packs, metadata, daily ideas,
   channel fixes and the MCP tools all read it.
   The profile refreshes about once a day; the history builds up over time (28 days kept, per YouTube's rules).
   Stored server-only in chprofiles/{uid}_{channel} and chdaily/{uid}_{channel}. */
'use strict';
const { ApiError, scanNiche, geminiJSON, charge, refund, HLE, HLPlans } = require('./core');
const YT_ = () => require('./youtube')._x;
const Voice = () => require('./voice');
const Model = require('./model');
const Global = () => require('./globalml');

const PROFILE_TTL = 20 * 36e5, MANUAL_GAP = 2 * 6e4; // Relearn re-reads the channel unless it did so in the last 2 minutes
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// Weighted median: each value counts as much as its weight (recent videos weigh more).
const wmedian = (vals, ws) => { if (!vals.length) return 0; const z = vals.map((v, i) => [v, ws[i] || 1]).sort((a, b) => a[0] - b[0]), half = z.reduce((a, x) => a + x[1], 0) / 2; let acc = 0; for (const [v, w] of z) { acc += w; if (acc >= half) return v; } return z[z.length - 1][0]; };
const PROFILE_V = 4; // v4: names come only from posted/scheduled videos, their categories and the channel description
const HALF_LIFE = 60; // days: a video from 2 months ago counts half as much as one from today
const r1 = x => Math.round(x * 10) / 10;
const pkey = (uid, ch) => `chprofiles/${uid}_${String(ch).replace(/[^\w-]/g, '')}`;
const dkey = (uid, ch) => `chdaily/${uid}_${String(ch).replace(/[^\w-]/g, '')}`;
function localParts(t, tz) {
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(t));
    const wd = f.find(x => x.type === 'weekday').value, h = +f.find(x => x.type === 'hour').value % 24;
    return { d: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wd), h };
  } catch (e) { const d = new Date(t); return { d: (d.getUTCDay() + 6) % 7, h: d.getUTCHours() }; }
}

/* ---------- data ---------- */
async function gather(deps, user, ch) {
  const { callJSON, qs, vidOut, snap, YT, YTA, day } = YT_(), now = deps.now || Date.now();
  const cj = await callJSON(deps, user.uid, ch, qs(YT + 'channels', { part: 'snippet,statistics,contentDetails', mine: 'true' }));
  const item = (cj.items || []).find(x => x.id === ch.id) || (cj.items || [])[0];
  if (!item) throw new ApiError(409, 'reauth', `YouTube didn't return ${ch.title || 'this channel'} for its sign-in. Reconnect it so HookLine reads the right channel.`);
  const info = { ...snap(item), about: String((item.snippet || {}).description || '').slice(0, 800) };
  let videos = [];
  if (info.uploads) {
    const pl = await callJSON(deps, user.uid, ch, qs(YT + 'playlistItems', { part: 'contentDetails', playlistId: info.uploads, maxResults: 50 }));
    const ids = (pl.items || []).map(x => x.contentDetails && x.contentDetails.videoId).filter(Boolean);
    if (ids.length) {
      const vj = await callJSON(deps, user.uid, ch, qs(YT + 'videos', { part: 'snippet,statistics,status,contentDetails', id: ids.join(','), maxResults: 50 }));
      videos = (vj.items || []).map(vidOut);
    }
  }
  const stats = {};
  try {
    const aj = await callJSON(deps, user.uid, ch, qs(YTA, { ids: 'channel==MINE', startDate: day(now, 90), endDate: day(now, 1), metrics: 'views,estimatedMinutesWatched,averageViewPercentage,subscribersGained', dimensions: 'video', sort: '-views', maxResults: 50 }));
    for (const r of aj.rows || []) stats[r[0]] = { minutes: +r[2] || 0, retention: +r[3] || 0, subs: +r[4] || 0 };
  } catch (e) { if (e.code === 'reauth') throw e; }
  return { info, videos, stats };
}

/* ---------- pillars: TF-IDF + k-means (cosine) ---------- */
function pillars(vids) {
  const docs = vids.map(v => { const words = HLE.tok(v.title + ' ' + (v.tags || []).slice(0, 15).join(' ')).filter(w => !HLE.STOP.has(w) && !/^\d+$/.test(w) && w.length > 2); return words; });
  const df = new Map(); docs.forEach(d => new Set(d).forEach(w => df.set(w, (df.get(w) || 0) + 1)));
  const vocab = [...df.entries()].filter(([, n]) => n >= 2 && n < docs.length * 0.9).map(([w]) => w);
  if (vids.length < 6 || vocab.length < 4) {
    // Too few videos to cluster: one pillar, described by the words its videos actually use most.
    const all = [...df.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w);
    return { assign: vids.map(() => 0), clusters: [{ terms: (vocab.length >= 2 ? vocab : all).slice(0, 5) }] };
  }
  const ix = new Map(vocab.map((w, i) => [w, i])), N = docs.length;
  const vecs = docs.map(d => {
    const v = new Float64Array(vocab.length), tf = new Map(); d.forEach(w => ix.has(w) && tf.set(w, (tf.get(w) || 0) + 1));
    for (const [w, c] of tf) v[ix.get(w)] = (1 + Math.log(c)) * Math.log(1 + N / df.get(w));
    const n = Math.hypot(...v) || 1; for (let i = 0; i < v.length; i++) v[i] /= n; return v;
  });
  const cos = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  const k = Math.min(4, Math.max(2, Math.round(Math.sqrt(N / 3))));
  // k-means++ style start, made deterministic: the first video, then each farthest from the chosen ones.
  const cents = [Float64Array.from(vecs[0])];
  while (cents.length < k) { let best = 0, bd = -1; vecs.forEach((v, i) => { const d = 1 - Math.max(...cents.map(c => cos(c, v))); if (d > bd) { bd = d; best = i; } }); cents.push(Float64Array.from(vecs[best])); }
  let assign = vecs.map(() => 0);
  for (let it = 0; it < 20; it++) {
    const next = vecs.map(v => { let bi = 0, bs = -2; cents.forEach((c, i) => { const s = cos(c, v); if (s > bs) { bs = s; bi = i; } }); return bi; });
    const moved = next.some((a, i) => a !== assign[i]); assign = next;
    cents.forEach((c, ci) => { c.fill(0); let m = 0; vecs.forEach((v, i) => { if (assign[i] === ci) { m++; for (let j = 0; j < v.length; j++) c[j] += v[j]; } }); const n = Math.hypot(...c) || 1; if (m) for (let j = 0; j < c.length; j++) c[j] /= n; });
    if (!moved && it) break;
  }
  const used = [...new Set(assign)].sort((a, b) => a - b), remap = new Map(used.map((c, i) => [c, i]));
  assign = assign.map(a => remap.get(a));
  const clusters = used.map(ci => ({ terms: [...cents[ci]].map((w, j) => [w, vocab[j]]).sort((a, b) => b[0] - a[0]).slice(0, 5).filter(x => x[0] > 0).map(x => x[1]) }));
  return { assign, clusters };
}

/* ---------- what drives views: ridge regression on the channel's own videos ---------- */
function solve(A, b) { // Gaussian elimination with partial pivoting
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c] || 1e-9;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / d; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / (r[i] || 1e-9));
}
// Weighted ridge: rows may carry w (recency weight); weights are scaled to average 1 so lambda keeps its strength.
function drivers(rows, names, lambda = 2) {
  const n = rows.length, p = names.length;
  if (n < 8) return { effects: [], r2: null };
  const X = rows.map(r => r.x), y = rows.map(r => r.y), w0 = rows.map(r => r.w > 0 ? r.w : 1), wm = w0.reduce((a, v) => a + v, 0) / n, W = w0.map(v => v / wm);
  const mu = names.map((_, j) => X.reduce((a, r, k) => a + W[k] * r[j], 0) / n), sd = names.map((_, j) => Math.sqrt(X.reduce((a, r, k) => a + W[k] * (r[j] - mu[j]) ** 2, 0) / n) || 1);
  const Z = X.map(r => r.map((v, j) => (v - mu[j]) / sd[j])), ym = y.reduce((a, v, k) => a + W[k] * v, 0) / n, yc = y.map(v => v - ym);
  const A = names.map((_, i) => names.map((_, j) => Z.reduce((a, r, k) => a + W[k] * r[i] * r[j], 0) + (i === j ? lambda : 0)));
  const b = names.map((_, i) => Z.reduce((a, r, k) => a + W[k] * r[i] * yc[k], 0));
  const beta = solve(A, b), pred = Z.map(r => r.reduce((a, v, j) => a + v * beta[j], 0));
  const ssr = yc.reduce((a, v, k) => a + W[k] * (v - pred[k]) ** 2, 0), sst = yc.reduce((a, v, k) => a + W[k] * v * v, 0) || 1;
  const effects = names.map((nm, j) => {
    const on = X.filter(r => r[j] === 1).length, off = n - on, raw = beta[j] / sd[j];
    return { key: nm.key, label: nm.label, effect: Math.round((Math.exp(raw) - 1) * 100), on, off, control: !!nm.control };
  }).filter(e => !e.control && e.on >= 3 && e.off >= 3 && Math.abs(e.effect) >= 12 && Math.abs(e.effect) <= 400).sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)).slice(0, 5);
  return { effects, r2: Math.max(0, Math.round((1 - ssr / sst) * 100)) };
}

/* Age-adjusted performance: a video's views against what this channel's videos of the same format and age
   usually get (log views ~ format + log age). New uploads haven't had time to pile up views, so comparing them
   on raw views would make every pillar look like it's cooling. Returns a multiple per video id, or null. */
function ageAdjusted(live, now) {
  if (live.length < 8) return null;
  const rows = live.map(v => [1, v.isShort ? 1 : 0, Math.log1p((now - Date.parse(v.publishedAt)) / 864e5)]), y = live.map(v => Math.log1p(v.views));
  const A = [0, 1, 2].map(i => [0, 1, 2].map(j => rows.reduce((a, r) => a + r[i] * r[j], 0) + (i === j ? 0.01 : 0))), b = [0, 1, 2].map(i => rows.reduce((a, r, k) => a + r[i] * y[k], 0));
  const beta = solve(A, b);
  return new Map(live.map((v, k) => [v.id, Math.exp(y[k] - rows[k].reduce((a, x, j) => a + x * beta[j], 0))]));
}

// Words that are hot in the niche right now (public scan: frequent keywords, breakout and fastest-rising titles),
// minus the niche's own words and the channel's staples (words in most of its titles), which never vary.
function trendWords(scan, niche, own) {
  if (!scan) return [];
  const A = HLE.analyze(scan), nw = new Set(Model.words(niche)), df = new Map();
  own.forEach(v => new Set(Model.words(v.title)).forEach(w => df.set(w, (df.get(w) || 0) + 1)));
  const staple = w => own.length >= 6 && (df.get(w) || 0) > own.length * 0.5;
  const cand = [...A.kw.slice(0, 20).flatMap(k => Model.words(k.t)), ...A.F.all.bo.slice(0, 8).flatMap(v => Model.words(v.title)), ...A.F.all.trend.slice(0, 8).flatMap(v => Model.words(v.title))];
  return [...new Set(cand)].filter(w => !nw.has(w) && !staple(w)).slice(0, 25);
}

/* The feedback loop on real results, kept per channel in chvids/{uid}_{channel} (this account only):
   view snapshots for each upload, a forecast made before its results exist, and a grade once it is 48 hours old.
   Entries not refreshed for 30 days are dropped, per YouTube's data rules. */
async function track(deps, user, ch, { videos, live, adj, model, stats, now, rec }) {
  const path = `chvids/${user.uid}_${String(ch.id).replace(/[^\w-]/g, '')}`, led = (await deps.store.get(path)) || {}, L = led.v || {};
  const liveIds = new Set(live.map(v => v.id));
  for (const v of videos) {
    const isSched = !!v.publishAt && Date.parse(v.publishAt) > now;
    if (!(v.privacy === 'public' && v.publishedAt) && !isSched) { delete L[v.id]; continue; } // unlisted, private, unposted: not tracked
    const e = L[v.id] || (L[v.id] = { snaps: [] }); e.t = String(v.title || '').slice(0, 100); e.s = !!v.isShort; e.r = now;
    e.p = Date.parse(v.publishedAt || v.publishAt || '') || null;
    if (v.privacy === 'public' && v.publishedAt) {
      const h = Math.max(0, Math.round((now - Date.parse(v.publishedAt)) / 36e5)), last = e.snaps[e.snaps.length - 1];
      if (!last || h - last.h >= 6) e.snaps.push({ h, v: v.views }); else { last.h = h; last.v = v.views; }
      if (e.snaps.length > 8) { // keep the first, the ones nearest 1, 2, 3, 7 and 28 days, and the latest
        const keep = new Set([0, e.snaps.length - 1]); for (const t of [24, 48, 72, 168, 672]) { let bi = 0, bd = Infinity; e.snaps.forEach((x, i) => { const d = Math.abs(x.h - t); if (d < bd) { bd = d; bi = i; } }); keep.add(bi); }
        e.snaps = e.snaps.filter((_, i) => keep.has(i)).slice(-8);
      }
    }
    // Forecast every upload the model hasn't learned from yet (new, scheduled or private), before its results exist.
    if (!e.pred && model && !liveIds.has(v.id)) { const p = Model.predict(model, rec(v)); if (p) e.pred = { m: p.mult, at: now, cv: model.cvR2, why: p.why.map(x => `${x.label} (${x.effect > 0 ? '+' : ''}${x.effect}%)`) }; }
  }
  for (const id of Object.keys(L)) if (now - (L[id].r || 0) > 30 * 864e5) delete L[id];
  // Channel norms for the quality checks, per format.
  const norm = isS => { const vs = live.filter(v => v.isShort === isS), md = a => a.length ? median(a) : null;
    return { retention: md(vs.map(v => stats[v.id] && stats[v.id].retention).filter(Boolean)), engagement: md(vs.filter(v => v.views >= 50).map(v => (v.likes + v.comments) / v.views * 100)), subsPer1k: md(vs.filter(v => v.views >= 100 && stats[v.id]).map(v => stats[v.id].subs / v.views * 1000)) }; };
  const norms = { short: norm(true), long: norm(false) };
  const recent = [], errs = [];
  for (const v of [...live].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))) {
    const e = L[v.id], a = adj && adj.get(v.id); if (!e || !a) continue;
    if (now - Date.parse(v.publishedAt) <= 60 * 864e5 && e.pred) errs.push(Math.abs(Math.log(a / e.pred.m)));
    if (recent.length < 10 && model) { const g = Model.grade(model, v, { actual: a, pred: e.pred, snaps: e.snaps, stats, norms }); e.g = { r: g.result, a: g.actual, at: now }; recent.push(g); }
  }
  await deps.store.set(path, { v: L, at: now });
  const e20 = errs.slice(0, 20);
  return { recent, track: { checked: e20.length, hits: e20.filter(x => x <= Math.log(1.5)).length, typicalMiss: e20.length ? r1(Math.exp(median(e20))) : null } };
}

/* ---------- build the profile ---------- */
async function learn(deps, user, ch, { unattended } = {}) {
  const now = deps.now || Date.now(), tz = user.tz || 'UTC';
  const { info, videos, stats } = await gather(deps, user, ch);
  // Learning only uses what the channel has posted (public) or scheduled to post. Unlisted, private and old
  // unposted videos are left out: they aren't the channel's content anymore, or never were. Performance (views,
  // what drives them, best times) only uses public videos older than 2 days, so brand-new uploads don't skew it.
  const sched = v => !!v.publishAt && Date.parse(v.publishAt) > now;
  const topicSet = videos.filter(v => (v.privacy === 'public' && v.publishedAt) || sched(v));
  const live = videos.filter(v => v.privacy === 'public' && v.publishedAt && now - Date.parse(v.publishedAt) > 2 * 864e5);
  const medBy = { short: median(live.filter(v => v.isShort).map(v => v.views)) || 1, long: median(live.filter(v => !v.isShort).map(v => v.views)) || 1 };
  const mult = v => v.views / (v.isShort ? medBy.short : medBy.long);
  const wOf = v => Math.pow(0.5, Math.max(0, now - Date.parse(v.publishedAt)) / 864e5 / HALF_LIFE);
  const adj = ageAdjusted(live, now);
  const old = await deps.store.get(pkey(user.uid, ch.id));
  const P = pillars(topicSet), clusterOf = new Map(topicSet.map((v, k) => [v.id, P.assign[k]]));
  // Name the clusters (and the niche) with Gemini; fall back to their top words.
  let names = P.clusters.map(c => c.terms.slice(0, 2).join(' ') || 'Main topic'), niche = P.clusters[0] && P.clusters[0].terms.slice(0, 2).join(' '), focus = '';
  if (topicSet.length) {
    try {
      const catName = id => (HLE.CATS && HLE.CATS[id]) || '';
      // Last time's names are offered only from a profile learned the same way (v4+), and only for a cluster that
      // shares words with that pillar, so names stay stable without dragging in topics from old or hidden videos.
      const prev = old && old.v >= PROFILE_V ? (old.pillars || []) : [];
      const clusters = P.clusters.map((c, i) => { const vs = topicSet.filter((_, k) => P.assign[k] === i).sort((a, b) => b.views - a.views);
        const hint = prev.find(p => (p.terms || []).filter(t => c.terms.includes(t)).length >= 2);
        return { cluster: i, topWords: c.terms, exampleTitles: vs.slice(0, 5).map(v => v.title), tags: [...new Set(vs.flatMap(v => (v.tags || []).slice(0, 8)))].slice(0, 12), youtubeCategories: [...new Set(vs.map(v => catName(v.categoryId)).filter(Boolean))], ...(hint ? { lastName: hint.name } : {}) }; });
      const prompt = `A YouTube channel called "${info.title}" was clustered by the words in its posted and scheduled videos. Name each cluster as a content pillar (2-4 plain words a viewer would recognise), name the channel's niche as a YouTube search phrase (2-4 lowercase words), and describe its focus in one sentence.
Base every name only on these videos (titles, tags, YouTube categories) and the channel description. Never add a genre, game or topic that they don't show (for example, don't call an animation channel "gaming" unless its videos are about games). If a cluster has a lastName and is still that topic, reuse lastName exactly.
Channel description: ${JSON.stringify(info.about || '')}
Clusters: ${JSON.stringify(clusters)}`;
      const r = await geminiJSON(deps, { prompt, temp: 0.2, tier: 'lite', schema: { type: 'OBJECT', required: ['niche', 'focus', 'pillars'], properties: { niche: { type: 'STRING' }, focus: { type: 'STRING' }, pillars: { type: 'ARRAY', items: { type: 'STRING' } } } } });
      names = P.clusters.map((c, i) => String((r.value.pillars || [])[i] || names[i]).replace(/[<>]/g, '').slice(0, 40));
      niche = String(r.value.niche || niche || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
      focus = String(r.value.focus || '').replace(/[<>]/g, '').slice(0, 200);
    } catch (e) { /* keep the word-based names */ }
  } else if (info.about || info.title) {
    // Nothing posted or scheduled yet: no pillars of its own. The niche comes from the channel's own title and
    // description, so ideas can start from the niche without borrowing anything from another channel.
    try {
      const r = await geminiJSON(deps, { prompt: `A new YouTube channel has no public or scheduled videos yet. From its name and description only, name its niche as a YouTube search phrase (2-4 lowercase words), or return an empty string if they don't say what it's about.\nName: ${JSON.stringify(info.title)}\nDescription: ${JSON.stringify(info.about || '')}`, temp: 0.2, tier: 'lite', schema: { type: 'OBJECT', required: ['niche'], properties: { niche: { type: 'STRING' } } } });
      niche = String(r.value.niche || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    } catch (e) { niche = ''; }
  }
  const pills = P.clusters.map((c, i) => {
    const all = topicSet.filter((_, k) => P.assign[k] === i), vs = live.filter(v => clusterOf.get(v.id) === i), ret = vs.map(v => stats[v.id] && stats[v.id].retention).filter(Boolean);
    const m = vs.length ? r1(median(vs.map(mult))) : 1;
    // Newest uploads against older ones, on age-adjusted views: is this pillar rising or cooling?
    let recent = null, trend = vs.length < 3 ? 'new' : 'steady';
    if (adj && vs.length >= 4) {
      const byDate = [...vs].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)), cut = Math.max(2, Math.round(byDate.length * 0.4));
      const nw = median(byDate.slice(0, cut).map(v => adj.get(v.id))), ol = median(byDate.slice(cut).map(v => adj.get(v.id)));
      if (ol > 0) { const ratio = nw / ol; recent = r1(m * Math.sqrt(ratio)); trend = ratio >= 1.3 && recent - m >= 0.2 ? 'rising' : ratio <= 0.75 && m - recent >= 0.2 ? 'cooling' : 'steady'; }
    }
    return { name: names[i], terms: c.terms, n: all.length, share: topicSet.length ? Math.round(all.length / topicSet.length * 100) : 0, mult: m, recent, trend, score: recent != null ? r1(0.6 * recent + 0.4 * m) : m,
      retention: ret.length ? Math.round(median(ret)) : null, top: vs.sort((a, b) => mult(b) - mult(a)).slice(0, 2).map(v => v.title) };
  }).filter(p => p.n).sort((a, b) => b.n - a.n);
  const today = HLPlans.dayKey(new Date(now), tz).slice(1);
  // What's hot in the niche (public scan data), kept as daily snapshots so each video can be checked against
  // what was trending around the time it went out. The daily job only reads a scan someone already made.
  let hot = [];
  if (niche) { try { const { scan } = await scanNiche(deps, user, { q: niche, days: 30, free: true, cachedOnly: !!unattended }); hot = trendWords(scan, niche, topicSet); } catch (e) { hot = []; } }
  const trends = [...((old && old.niche === niche && old.trends) || []).filter(t => t.d !== today), ...(hot.length ? [{ d: today, kw: hot }] : [])].slice(-28);
  const kwAt = t => { let b = null, bd = Infinity; for (const x of trends) { const dd = Math.abs(Date.parse(x.d) - t); if (dd < bd) { bd = dd; b = x; } } return b && bd <= 10 * 864e5 ? b.kw : trends.length ? trends[trends.length - 1].kw : []; };
  const pIdx = v => { const ci = clusterOf.get(v.id); if (ci == null) return -1; return pills.findIndex(p => p.terms === P.clusters[ci].terms); };
  const rec = v => { const at = Date.parse(v.publishedAt || v.publishAt || '') || null, kw = new Set(at ? kwAt(at) : []); return { title: v.title, tags: v.tags || [], at, isShort: v.isShort, dur: v.dur, pillar: pIdx(v), trend: [...Model.words(v.title), ...Model.words((v.tags || []).join(' '))].some(w => kw.has(w)) }; };
  // The model: ridge regression on age-adjusted views, strength picked by cross-validation (model.js).
  const model = adj ? Model.train(live.map(v => ({ x: rec(v), y: Math.log(Math.max(0.02, adj.get(v.id))), w: wOf(v) })), { tz, pillars: pills, trend: hot.length ? hot : kwAt(now) }) : null;
  // Best windows from the channel's own results, separately for Shorts and longform (they find their audience at
  // different times): weekday x 3-hour block, 2+ videos of that format in the window, 6+ of that format overall.
  const winsFor = isS => {
    const vs = live.filter(v => v.isShort === isS); if (vs.length < 6) return [];
    const win = new Map();
    for (const v of vs) { const { d, h } = localParts(Date.parse(v.publishedAt), tz), k = d * 8 + Math.floor(h / 3); if (!win.has(k)) win.set(k, []); win.get(k).push([mult(v), wOf(v)]); }
    return [...win.entries()].filter(([, a]) => a.length >= 2).map(([k, a]) => ({ d: Math.floor(k / 8), b: k % 8, mult: r1(wmedian(a.map(x => x[0]), a.map(x => x[1]))), n: a.length, fmt: isS ? 'short' : 'long' })).sort((a, b) => b.mult - a.mult || b.n - a.n).slice(0, 3);
  };
  const bestBy = { short: winsFor(true), long: winsFor(false) };
  const best = live.filter(v => v.isShort).length >= live.filter(v => !v.isShort).length ? bestBy.short : bestBy.long; // older app versions read this
  const fmt = isS => { const vs = live.filter(v => v.isShort === isS), ret = vs.map(v => stats[v.id] && stats[v.id].retention).filter(Boolean); return { n: vs.length, medViews: Math.round(median(vs.map(v => v.views))), retention: ret.length ? Math.round(median(ret)) : null }; };
  const pubs = videos.filter(v => v.publishedAt && v.privacy === 'public').map(v => Date.parse(v.publishedAt)).sort((a, b) => b - a);
  const gaps = pubs.slice(0, 11).map((t, i, a) => i ? (a[i - 1] - t) / 864e5 : null).filter(x => x != null);
  const scheduled = videos.filter(v => v.publishAt && Date.parse(v.publishAt) > now).map(v => Date.parse(v.publishAt)).sort((a, b) => a - b);
  const tracked = await track(deps, user, ch, { videos, live, adj, model, stats, now, rec, old, today });
  const cats = {}; topicSet.forEach(v => { if (v.categoryId) cats[v.categoryId] = (cats[v.categoryId] || 0) + 1; });
  const history = [...((old && old.history) || []).filter(h => h.d !== today), { d: today, subs: info.subs, views: info.views, videos: info.videos }].slice(-28);
  const profile = {
    v: PROFILE_V, empty: !topicSet.length, about: (info.about || '').slice(0, 300), titles: topicSet.slice(0, 10).map(v => String(v.title).slice(0, 100)), at: now, tz, channel: { id: ch.id, title: info.title, subs: info.subs, views: info.views, videos: info.videos }, n: live.length, studied: topicSet.length,
    span: live.length ? { from: new Date(Math.min(...live.map(v => Date.parse(v.publishedAt)))).toISOString(), to: new Date(Math.max(...live.map(v => Date.parse(v.publishedAt)))).toISOString() } : null,
    niche: niche || '', focus, pillars: pills,
    drivers: Model.effects(model), fit: model ? model.fit : null, confidence: live.length >= 30 ? 'high' : live.length >= 12 ? 'medium' : 'low',
    model, cat: Object.entries(cats).sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || null, trends,
    recent: tracked.recent, track: tracked.track, accHist: [...((old && old.accHist) || []).filter(h => h.d !== today), ...(tracked.track.checked ? [{ d: today, checked: tracked.track.checked, hits: tracked.track.hits }] : [])].slice(-28),
    best, bestBy, formats: { short: fmt(true), long: fmt(false) },
    cadence: { perWeek: gaps.length ? r1(7 / Math.max(0.5, median(gaps))) : null, daysSinceLast: pubs.length ? r1((now - pubs[0]) / 864e5) : null, nextScheduled: scheduled[0] || null },
    breakouts: live.map(v => ({ id: v.id, title: v.title, thumb: v.thumb, views: v.views, mult: r1(mult(v)), isShort: v.isShort, publishedAt: v.publishedAt })).filter(v => v.mult >= 1.5).sort((a, b) => b.mult - a.mult).slice(0, 4),
    history
  };
  await deps.store.set(pkey(user.uid, ch.id), profile);
  return profile;
}

async function profileFor(deps, user, chId, { refresh } = {}) {
  const { getCh } = YT_(), ch = await getCh(deps.store, user.uid, chId), now = deps.now || Date.now();
  const cur = await deps.store.get(pkey(user.uid, ch.id));
  // Older profiles learned from unlisted and unposted videos, or reused names from them, so they're relearned once.
  if (cur && cur.pillars && cur.v === PROFILE_V && !cur.dirty && (now - cur.at < (refresh ? MANUAL_GAP : PROFILE_TTL))) return { profile: cur, ch };
  return { profile: await learn(deps, user, ch), ch };
}

/* ---------- playbook: the learned profile as rules every writer follows ---------- */
const DAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const hr12 = x => ((x % 12) || 12) + (x % 24 < 12 ? ' AM' : ' PM');
// Of the next 5 uploads: 4 split across pillars by how well they do, 1 kept for a new angle.
function mixPlan(pills) {
  const pool = pills.filter(p => p.advice !== 'less').length ? pills.filter(p => p.advice !== 'less') : pills.slice(0, 1);
  const tot = pool.reduce((a, p) => a + Math.max(0.3, p.score), 0) || 1, raw = pool.map(p => ({ p, x: 4 * Math.max(0.3, p.score) / tot }));
  raw.forEach(r => { r.n = Math.floor(r.x); }); let left = 4 - raw.reduce((a, r) => a + r.n, 0);
  [...raw].sort((a, b) => (b.x - b.n) - (a.x - a.n)).forEach(r => { if (left > 0) { r.n++; left--; } });
  return [...raw.filter(r => r.n).map(r => ({ pillar: r.p.name, uploads: r.n })), { pillar: 'New angle', uploads: 1 }];
}
function playbook(profile) {
  if (!profile || !profile.channel || !profile.pillars) return null;
  const firm = profile.confidence !== 'low', pc = e => Math.abs(e) + '%', rules = [];
  const drv = k => (profile.drivers || []).find(d => d.key === k);
  const strong = (d, dir) => !!d && firm && (dir > 0 ? d.effect >= 20 : d.effect <= -20);
  if (!firm) rules.push(`Early read: only ${profile.n} public videos to learn from, so treat these as hints, not rules.`);
  const pills = profile.pillars.map(p => ({ name: p.name, score: p.score != null ? p.score : p.mult, mult: p.mult, recent: p.recent == null ? null : p.recent, trend: p.trend || 'steady', share: p.share, videos: p.n }))
    .map(p => ({ ...p, advice: p.videos < 3 || p.trend === 'new' ? 'test' : p.score >= 1.5 ? 'more' : p.score >= 0.9 || p.trend === 'rising' ? 'keep' : 'less' }))
    .sort((a, b) => b.score - a.score);
  if (pills.length > 1) {
    const top = pills[0];
    rules.push(`${top.name} videos get ${top.score}x this channel's typical views${top.trend === 'rising' ? ' and are rising lately' : top.trend === 'cooling' ? ', though they are cooling lately' : ''}. Lean into them.`);
    for (const p of pills.slice(1)) {
      if (p.trend === 'rising') rules.push(`${p.name} videos are rising lately (${p.score}x typical views). Keep some in the mix.`);
      else if (p.advice === 'less') rules.push(`${p.name} videos get ${p.score}x typical views${p.trend === 'cooling' ? ' and are cooling' : ''}. Make fewer unless there is a fresh angle.`);
    }
    if (top.share < 35 && top.advice === 'more') rules.push(`${top.name} is only ${top.share}% of uploads so far, so there is room to post more of it.`);
  }
  let titleMax = 70; const lt = drv('longtitle');
  if (strong(lt, -1)) { titleMax = 60; rules.push(`Titles over 60 characters get ${pc(lt.effect)} fewer views here. Keep every title under 60 characters.`); }
  else if (strong(lt, 1)) { titleMax = 90; rules.push(`Titles over 60 characters get ${pc(lt.effect)} more views here, so a full descriptive title is fine.`); }
  for (const [k, yes, no] of [['num', 'Put a number in the title.', 'Skip numbers in titles.'], ['caps', 'Use one word in CAPS.', 'Skip CAPS words in titles.'], ['q', 'A question title works here.', 'Skip question titles.'], ['paren', 'Use brackets like (Part 2).', 'Skip brackets in titles.']]) {
    const d = drv(k); if (strong(d, 1)) rules.push(`${d.label} gets ${pc(d.effect)} more views here. ${yes}`); else if (strong(d, -1)) rules.push(`${d.label} gets ${pc(d.effect)} fewer views here. ${no}`);
  }
  // What the model learned from title words and from riding the niche's trends.
  for (const d of (profile.drivers || []).filter(d => d.key.startsWith('w:') || d.key === 'trend')) {
    if (!strong(d, 1) && !strong(d, -1)) continue;
    if (d.key === 'trend') rules.push(d.effect > 0 ? `Videos that used a keyword hot in the niche at the time got ${pc(d.effect)} more views. Tie each video to something trending in the niche now.` : `Chasing niche trend keywords got ${pc(d.effect)} fewer views here. Stay close to the channel's own topics.`);
    else rules.push(`${d.label} gets ${pc(d.effect)} ${d.effect > 0 ? 'more' : 'fewer'} views here.`);
  }
  // What worked and what didn't among the latest graded uploads, on their real results.
  const rc = profile.recent || [], won = rc.filter(g => g.result === 'worked').slice(0, 3), lost = rc.filter(g => g.result === 'underperformed').slice(0, 2);
  if (won.length) rules.push(`Recent uploads that worked: ${won.map(g => `"${g.title}" (${g.actual}x typical${g.why.length ? ', ' + g.why.slice(0, 2).join(', ') : ''})`).join('; ')}. Build on what they share.`);
  if (lost.length) rules.push(`Recent uploads that underperformed: ${lost.map(g => `"${g.title}" (${g.actual}x)`).join('; ')}. Avoid repeating what they share.`);
  let tags = null; const tg = drv('tags');
  if (strong(tg, -1)) { tags = { min: 5, max: 9 }; rules.push(`Videos with 10 or more tags get ${pc(tg.effect)} fewer views here. Use 5 to 9 tags that match the video closely.`); }
  else if (strong(tg, 1)) { tags = { min: 12, max: 20 }; rules.push(`Videos with 10 or more tags get ${pc(tg.effect)} more views here. Use 12 to 20 tags.`); }
  const f = profile.formats || { short: { n: 0 }, long: { n: 0 } };
  if (f.short.n >= 3 && f.long.n >= 3) {
    const r = f.short.medViews / Math.max(1, f.long.medViews);
    if (r >= 1.5) rules.push(`Shorts get ${r1(r)}x the views of longform here (${f.short.medViews.toLocaleString('en-US')} vs ${f.long.medViews.toLocaleString('en-US')} typical). Lead with Shorts.`);
    else if (r <= 0.67) rules.push(`Longform gets ${r1(1 / r)}x the views of Shorts here (${f.long.medViews.toLocaleString('en-US')} vs ${f.short.medViews.toLocaleString('en-US')} typical). Lead with longform and cut Shorts from it.`);
  } else if (f.short.n >= 3 && f.long.n < 3) rules.push(`Almost every upload is a Short (${f.short.medViews.toLocaleString('en-US')} typical views). Longform is untested here: try it as a test, not as the main plan.`);
  else if (f.long.n >= 3 && f.short.n < 3) rules.push(`Almost every upload is longform (${f.long.medViews.toLocaleString('en-US')} typical views). Shorts cut from them are untested here: try a few as tests.`);
  const ev = drv('evening'), we = drv('weekend');
  if (strong(ev, 1)) rules.push(`Posting 5 to 10 PM gets ${pc(ev.effect)} more views. Schedule uploads in that window.`);
  else if (strong(ev, -1)) rules.push(`Posting 5 to 10 PM gets ${pc(ev.effect)} fewer views here. Schedule outside that window.`);
  if (strong(we, 1)) rules.push(`Weekend uploads get ${pc(we.effect)} more views. Favor Saturday and Sunday.`);
  else if (strong(we, -1)) rules.push(`Weekend uploads get ${pc(we.effect)} fewer views. Favor weekdays.`);
  // Posting windows per format. Profiles from before the split only have pooled windows, so they say so.
  const by = profile.bestBy || null, tzs = profile.tz ? ' (' + profile.tz + ')' : '';
  const win = (b, fmt) => ({ format: fmt, day: DAYS_LONG[b.d], d: b.d, from: hr12(b.b * 3), to: hr12(b.b * 3 + 3), startHour: b.b * 3, mult: b.mult, videos: b.n });
  const windows = by ? ['short', 'long'].flatMap(k => (by[k] || []).filter(b => b.mult >= 1.1).map(b => win(b, k))) : (profile.best || []).filter(b => b.mult >= 1.1).map(b => win(b, 'all'));
  for (const [k, name, plural] of [['short', 'Shorts', 'Shorts'], ['long', 'longform', 'longform videos']]) {
    if (!by) break;
    const ws = windows.filter(w => w.format === k), n = (f[k] || {}).n || 0;
    if (ws.length) rules.push(`Best ${name} windows from this channel's own ${plural}${tzs}: ${ws.map(w => `${w.day} ${w.from} to ${w.to} (${w.mult}x typical, ${w.videos} ${plural})`).join('; ')}.${ws.every(w => w.videos < 4) ? ' Each rests on only a few videos, so treat it as a strong hint and always check the calendar for a free slot.' : ''}`);
    else if (n && n < 6) rules.push(`${name === 'Shorts' ? 'Shorts' : 'Longform'}: only ${n} public ${n === 1 ? (k === 'short' ? 'Short' : 'longform video') : plural} so far, too few to learn its own posting times. Use HookLine's niche windows for ${name} (get_best_post_times with format ${k}) until there are more.`);
    else if (n) rules.push(`${name === 'Shorts' ? 'Shorts' : 'Longform'}: no posting time stands out yet (no day and time has 2 or more ${plural} doing better than usual). Use HookLine's niche windows for ${name} (get_best_post_times with format ${k}).`);
  }
  if (!by && windows.length) rules.push(`Best posting windows from this channel's own uploads, Shorts and longform together${tzs}: ${windows.map(w => `${w.day} ${w.from} to ${w.to} (${w.mult}x typical, ${w.videos} videos)`).join('; ')}. Relearn to split them by format.`);
  const c = profile.cadence || {};
  if (c.daysSinceLast != null && c.perWeek && c.daysSinceLast > Math.max(2, 14 / c.perWeek)) rules.push(`The last upload was ${Math.round(c.daysSinceLast)} days ago and the usual rhythm is about ${c.perWeek >= 1 ? Math.round(c.perWeek) : c.perWeek} a week. Get the next one out soon.`);
  const mix = pills.length ? mixPlan(pills) : [];
  if (mix.length) rules.push(`Of the next 5 uploads: ${mix.map(m => `${m.uploads} ${m.pillar}`).join(', ')}. The new angle keeps HookLine learning what else works.`);
  const m = profile.model, t = profile.track || {};
  return { channel: profile.channel.title, channelId: profile.channel.id, learnedAt: new Date(profile.at).toISOString(), videos: profile.n, studied: profile.studied || profile.n, confidence: profile.confidence, timeZone: profile.tz || null,
    rules, titleMax, tags, pillars: pills, windows, mix,
    model: m ? { trainedOn: m.n, accuracy: m.cvR2, usable: Model.usable(m), checked: t.checked || 0, hits: t.hits || 0, typicalMiss: t.typicalMiss || null,
      summary: Model.usable(m) ? `On uploads it hasn't seen, the model explains about ${Math.max(0, m.cvR2)}% of the difference in views between this channel's videos.${t.checked ? ` Its forecasts for recent uploads landed within 1.5x of the real result on ${t.hits} of ${t.checked}.` : ''}` : `Not enough consistent signal yet to forecast views reliably (held-out accuracy ${m.cvR2}%). It sharpens with every upload.` } : null,
    recent: rc.slice(0, 6).map(g => ({ title: g.title, result: g.result, actual: g.actual, predicted: g.predicted || null, vsForecast: g.vsForecast || null, why: g.why, quality: g.quality, stall: g.stall || null })) };
}

// The learned profile that fits this request: the channel asked for, else the linked channel whose niche and
// pillars share words with the niche being written for. Null when nothing fits (a niche for another channel).
async function learnedFor(deps, user, { channelId, niche } = {}) {
  try {
    if (channelId) return (await profileFor(deps, user, channelId)).profile;
    const words = x => new Set(HLE.tok(String(x || '')).filter(w => !HLE.STOP.has(w) && w.length > 2));
    const q = words(niche); if (!q.size) return null;
    const chans = await deps.store.list(`users/${user.uid}/youtube`, { limit: 20 });
    let best = null, bs = 0, second = 0;
    for (const c of chans) {
      const p = await deps.store.get(pkey(user.uid, c.id)); if (!p || !p.pillars || p.v !== PROFILE_V || p.empty) continue;
      const pw = new Set([...words(p.niche), ...words(p.focus), ...p.pillars.flatMap(x => [...words(x.name), ...(x.terms || [])])]);
      const sc = [...q].filter(w => pw.has(w)).length / q.size;
      if (sc > bs) { second = bs; bs = sc; best = { p, id: c.id }; } else if (sc > second) second = sc;
    }
    // Only a clear match: most of the niche's words, and clearly ahead of any other linked channel.
    if (!best || bs < 0.5 || bs - second < 0.25) return null;
    if (best.p.dirty || (deps.now || Date.now()) - best.p.at > 3 * PROFILE_TTL) { try { return (await profileFor(deps, user, best.id)).profile; } catch (e) { /* use the stored one */ } }
    return best.p;
  } catch (e) { return null; }
}

// Daily job: relearn every linked channel so the profile follows the channel as it changes, even when nobody
// opens the app. Skips channels learned in the last 12 hours and stops early if YouTube quota runs low.
async function relearnAll(deps, { limit = 500 } = {}) {
  const now = deps.now || Date.now(), out = { learned: 0, skipped: 0, failed: 0 };
  const owners = await deps.store.list('ytowners', { limit });
  for (const o of owners) {
    try {
      const u = o.uid && await deps.store.get('users/' + o.uid);
      if (!u || u.role === 'blocked') { out.skipped++; continue; }
      const cur = await deps.store.get(pkey(o.uid, o.id));
      if (cur && cur.pillars && cur.v === PROFILE_V && !cur.dirty && now - cur.at < 12 * 36e5) { out.skipped++; continue; }
      const { getCh } = YT_(), ch = await getCh(deps.store, o.uid, o.id);
      if (ch.status === 'reauth') { out.skipped++; continue; }
      await learn(deps, { ...u, uid: o.uid }, ch, { unattended: true }); out.learned++;
    } catch (e) { out.failed++; if (e && e.code === 'quota') break; }
  }
  return out;
}

/* ---------- daily ideas ---------- */
const IDEA_SCHEMA = { type: 'OBJECT', required: ['focus', 'ideas'], properties: {
  focus: { type: 'STRING' },
  ideas: { type: 'ARRAY', items: { type: 'OBJECT', required: ['title', 'format', 'pillar', 'why', 'hook'], properties: {
    title: { type: 'STRING' }, format: { type: 'STRING', enum: ['short', 'long'] }, pillar: { type: 'STRING' }, why: { type: 'STRING' }, hook: { type: 'STRING' }, rides: { type: 'STRING' } } } } } };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const blk = b => { const h = x => ((x % 12) || 12) + (x % 24 < 12 ? ' AM' : ' PM'); return h(b * 3) + ' to ' + h(b * 3 + 3); };
async function writeIdeas(deps, user, profile, { past = [] } = {}) {
  if (!profile.pillars.length && !profile.niche) return { focus: '', ideas: [], note: `${profile.channel.title} has no public or scheduled videos yet, and its description doesn't say what it's about, so HookLine has nothing of its own to learn from. Post or schedule a video, or add a channel description, and ideas start the next morning.` };
  let research = null, pool = new Map();
  if (profile.niche) {
    try { const { scan } = await scanNiche(deps, user, { q: profile.niche, days: 30, free: true }); research = HLE.research(HLE.scanContext(scan, profile.formats.short.n >= profile.formats.long.n ? 'short' : 'long', { niche: profile.niche }));
      // Videos an idea may ride: real ones from this niche's live scan (last 30 days), none from this channel.
      for (const v of scan.videos || []) if (v.chId !== profile.channel.id) pool.set(String(v.title).toLowerCase().trim(), v); }
    catch (e) { research = null; }
  }
  const ch = profile.channel, now = deps.now || Date.now();
  const summary = {
    channel: ch.title, niche: profile.niche, focus: profile.focus, videosStudied: profile.n, youtubeCategory: (HLE.CATS && HLE.CATS[profile.cat]) || '',
    channelDescription: profile.about || '', postedAndScheduledTitles: profile.titles || [],
    pillars: profile.pillars.map(p => ({ name: p.name, shareOfUploads: p.share + '%', typicalViewsVsChannel: p.mult + 'x', retention: p.retention, bestTitles: p.top })),
    whatDrivesViews: profile.drivers.map(d => `${d.label}: ${d.effect > 0 ? '+' : ''}${d.effect}% views (${d.on} videos)`),
    bestWindows: profile.bestBy ? { shorts: profile.bestBy.short.map(b => `${DAYS[b.d]} ${blk(b.b)}: ${b.mult}x typical`), longform: profile.bestBy.long.map(b => `${DAYS[b.d]} ${blk(b.b)}: ${b.mult}x typical`) } : profile.best.map(b => `${DAYS[b.d]} ${blk(b.b)}: ${b.mult}x typical`),
    formats: profile.formats, breakouts: profile.breakouts.map(b => `${b.title} (${b.mult}x)`),
    rhythm: profile.cadence
  };
  const pb = playbook(profile), g = await Global().forNiche(deps, { niche: profile.niche, cat: profile.cat });
  const prompt = `You are this YouTube channel's growth strategist. Today is ${new Date(now).toDateString()}. Using what HookLine learned from the channel's own videos and what's trending in its niche right now, write today's plan.

Channel profile (learned from its uploads and analytics):
${JSON.stringify(summary)}
${HLE.learnedBlock(pb)}${Global().block(g)}
Niche research (live YouTube data, may be empty):
${JSON.stringify(research)}

Return:
- focus: one or two short sentences telling the creator the single most useful thing to do today, based on the rhythm, best windows and what's working (for example: post a Short tonight because the last upload was 5 days ago and evenings do 2x).
- ideas: exactly 3 ORIGINAL video ideas that fit the channel's pillars (one channel, one topic) and ride something working in the niche now. Prefer the formats and pillars that perform best for this channel, but make one idea a fresh angle the channel hasn't tried. Stay inside what this channel actually makes (its posted and scheduled titles, YouTube category and description). Never move it into another genre, game or topic it doesn't make, even if that is trending.
Follow the mix in the rules above: most ideas from the pillars that are doing best now, one new angle.
Fresh and trending: at least 2 of the 3 ideas must ride something breaking out or rising fast in this niche right now (breakouts and trendingNow in the research). For those, set rides to that video's exact title from the research, and in why say what about it is working (its views, speed or age). Take the trend's format, topic or hook, never its characters, channel name or title, and keep the idea inside this channel's pillars and cast. Leave rides empty only for an idea that rides nothing.${past.length ? `
Do NOT repeat or lightly reword the ideas from the last few days: ${JSON.stringify(past.slice(0, 15))}` : ''}
Each: title under ${pb ? pb.titleMax : 70} characters in the style that works for this channel; format "short" or "long"; pillar (one of the pillar names, or "New angle"); why: one sentence naming the specific evidence (a pillar's performance, a driver, or a breakout in the niche); hook: the first line or first 2 seconds.
No copyrighted characters, no other creators' names.

${HLE.VOICE}`;
  const r = await geminiJSON(deps, { prompt, schema: IDEA_SCHEMA, temp: 0.9, tier: user.role === 'admin' ? 'flash' : HLPlans.planOf(user.plan).model });
  const now0 = deps.now || Date.now();
  const ridesOf = t => { const v = pool.get(String(t || '').toLowerCase().trim()) || [...pool.values()].find(x => t && String(t).length > 12 && String(x.title).toLowerCase().includes(String(t).toLowerCase().trim())); return v ? { id: v.id, title: v.title, channel: v.ch, views: v.views, viewsPerHour: Math.round(v.vph || 0), timesSubs: v.ratio != null ? r1(v.ratio) : null, ageDays: r1(v.ageH / 24), url: 'https://www.youtube.com/watch?v=' + v.id, checkedAt: now0 } : null; };
  const ideas = (r.value.ideas || []).slice(0, 3).map(x => ({ title: String(x.title || '').replace(/[<>]/g, '').slice(0, 100), format: x.format === 'long' ? 'long' : 'short', pillar: String(x.pillar || '').slice(0, 40), why: String(x.why || '').replace(/[<>]/g, '').slice(0, 240), hook: String(x.hook || '').replace(/[<>]/g, '').slice(0, 200), rides: ridesOf(x.rides) })).filter(x => x.title);
  if (!ideas.length) throw new ApiError(502, 'ai', 'Gemini returned an answer HookLine couldn\'t read.');
  let focus = String(r.value.focus || '').replace(/[<>]/g, '').slice(0, 300);
  const m = await Voice().polish(deps, [{ id: 'focus', text: focus }, ...ideas.flatMap((x, i) => [{ id: 't' + i, text: x.title, kind: 'title' }, { id: 'h' + i, text: x.hook }])], { titleMax: pb ? pb.titleMax : 100, channel: ch.title });
  focus = m.get('focus') || focus; ideas.forEach((x, i) => { x.title = m.get('t' + i) || x.title; x.hook = m.get('h' + i) || x.hook; });
  // Each idea gets the model's forecast against this channel's typical views; best first.
  // Ideas that ride a real trend come first among equal forecasts; the forecast decides the rest.
  if (profile.model) { ideas.forEach(x => { const p = Model.predict(profile.model, { title: x.title, isShort: x.format === 'short' }); if (p && Model.usable(profile.model)) { x.forecast = p.mult; x.forecastWhy = p.why.slice(0, 2).map(w => `${w.label} (${w.effect > 0 ? '+' : ''}${w.effect}%)`); } }); ideas.sort((a, b) => (b.forecast || 0) - (a.forecast || 0) || (b.rides ? 1 : 0) - (a.rides ? 1 : 0)); }
  return { focus, ideas, niche: profile.niche, trending: !!research, model: r.model };
}
// Profile + today's ideas. The first set each day is included with every plan; "New ideas" uses one AI brief.
async function insights(deps, user, chId, { refresh, more: more0 } = {}) {
  let more = more0;
  const { profile, ch } = await profileFor(deps, user, chId, { refresh });
  const now = deps.now || Date.now(), today = HLPlans.dayKey(new Date(now), user.tz).slice(1), k = dkey(user.uid, ch.id);
  let daily = await deps.store.get(k);
  // After a relearn that changed what the channel is about, today's ideas are rewritten to match (no charge).
  // Ideas are rewritten (no charge) whenever the profile they were written for changed: a relearn that moved
  // the niche or pillars, or a profile learned the new way.
  const basis = `${profile.v}|${profile.niche}|${profile.pillars.map(p => p.name).join('|')}`;
  const shifted = !!daily && daily.basis !== basis;
  if (!daily || daily.day !== today || more || shifted || (daily.ideas || []).length === 0) {
    if (more && (profile.pillars.length || profile.niche)) await charge(deps.store, user, 'insights', 1, { now }); else more = false;
    const past = [...((daily && daily.ideas) || []).map(x => x.title), ...((daily && daily.past) || [])].filter(Boolean).slice(0, 15);
    try { daily = { day: today, at: now, ...(await writeIdeas(deps, user, profile, { past: shifted ? [] : past })), past: shifted ? [] : past, basis }; await deps.store.set(k, daily); }
    catch (e) { if (more) await refund(deps.store, user, 'insights', 1, now); if (!daily || more) daily = { day: today, at: now, ideas: [], focus: '', error: e.message }; }
  }
  return { profile, daily, playbook: playbook(profile) };
}

module.exports = { insights, learn, pillars, drivers, median, playbook, mixPlan, learnedFor, relearnAll, profileFor, ageAdjusted, pkey, writeIdeas };
