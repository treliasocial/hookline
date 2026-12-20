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
   The profile refreshes about once a day; the history builds up over time (28 days kept, per YouTube's rules).
   Stored server-only in chprofiles/{uid}_{channel} and chdaily/{uid}_{channel}. */
'use strict';
const { ApiError, scanNiche, geminiJSON, charge, refund, HLE, HLPlans } = require('./core');
const YT_ = () => require('./youtube')._x;

const PROFILE_TTL = 20 * 36e5, MANUAL_GAP = 2 * 6e4; // Relearn re-reads the channel unless it did so in the last 2 minutes
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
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
  const info = item ? snap(item) : ch;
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
  if (vids.length < 6 || vocab.length < 4) return { assign: vids.map(() => 0), clusters: [{ terms: vocab.slice(0, 4) }] };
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
function drivers(rows, names, lambda = 2) {
  const n = rows.length, p = names.length;
  if (n < 8) return { effects: [], r2: null };
  const X = rows.map(r => r.x), y = rows.map(r => r.y);
  const mu = names.map((_, j) => X.reduce((a, r) => a + r[j], 0) / n), sd = names.map((_, j) => Math.sqrt(X.reduce((a, r) => a + (r[j] - mu[j]) ** 2, 0) / n) || 1);
  const Z = X.map(r => r.map((v, j) => (v - mu[j]) / sd[j])), ym = y.reduce((a, v) => a + v, 0) / n, yc = y.map(v => v - ym);
  const A = names.map((_, i) => names.map((_, j) => Z.reduce((a, r) => a + r[i] * r[j], 0) + (i === j ? lambda : 0)));
  const b = names.map((_, i) => Z.reduce((a, r, k) => a + r[i] * yc[k], 0));
  const beta = solve(A, b), pred = Z.map(r => r.reduce((a, v, j) => a + v * beta[j], 0));
  const ssr = yc.reduce((a, v, k) => a + (v - pred[k]) ** 2, 0), sst = yc.reduce((a, v) => a + v * v, 0) || 1;
  const effects = names.map((nm, j) => {
    const on = X.filter(r => r[j] === 1).length, off = n - on, raw = beta[j] / sd[j];
    return { key: nm.key, label: nm.label, effect: Math.round((Math.exp(raw) - 1) * 100), on, off, control: !!nm.control };
  }).filter(e => !e.control && e.on >= 3 && e.off >= 3 && Math.abs(e.effect) >= 12 && Math.abs(e.effect) <= 400).sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)).slice(0, 5);
  return { effects, r2: Math.max(0, Math.round((1 - ssr / sst) * 100)) };
}

/* ---------- build the profile ---------- */
async function learn(deps, user, ch) {
  const now = deps.now || Date.now(), tz = user.tz || 'UTC';
  const { info, videos, stats } = await gather(deps, user, ch);
  // Topics are learned from every video the channel has made public or scheduled, so new and small channels
  // get a niche and pillars right away. Performance (views, what drives them, best times) only uses public
  // videos older than 2 days, so brand-new uploads don't skew it.
  const topics = videos.filter(v => v.privacy === 'public' || v.privacy === 'unlisted' || (v.publishAt && Date.parse(v.publishAt) > now - 864e5));
  const topicSet = topics.length ? topics : videos;
  const live = videos.filter(v => v.privacy === 'public' && v.publishedAt && now - Date.parse(v.publishedAt) > 2 * 864e5);
  const medBy = { short: median(live.filter(v => v.isShort).map(v => v.views)) || 1, long: median(live.filter(v => !v.isShort).map(v => v.views)) || 1 };
  const mult = v => v.views / (v.isShort ? medBy.short : medBy.long);
  const P = pillars(topicSet), clusterOf = new Map(topicSet.map((v, k) => [v.id, P.assign[k]]));
  // Name the clusters (and the niche) with Gemini; fall back to their top words.
  let names = P.clusters.map(c => c.terms.slice(0, 2).join(' ') || 'Main topic'), niche = P.clusters[0] && P.clusters[0].terms.slice(0, 2).join(' '), focus = '';
  if (topicSet.length) {
    try {
      const prompt = `A YouTube channel called "${info.title}" was clustered by the words in its video titles and tags. Name each cluster as a content pillar (2-4 plain words a viewer would recognise), name the channel's niche as a YouTube search phrase (2-4 lowercase words), and describe its content focus in one short sentence.
Clusters: ${JSON.stringify(P.clusters.map((c, i) => ({ cluster: i, topWords: c.terms, exampleTitles: topicSet.filter((_, k) => P.assign[k] === i).sort((a, b) => b.views - a.views).slice(0, 5).map(v => v.title) })))}`;
      const r = await geminiJSON(deps, { prompt, temp: 0.2, tier: 'lite', schema: { type: 'OBJECT', required: ['niche', 'focus', 'pillars'], properties: { niche: { type: 'STRING' }, focus: { type: 'STRING' }, pillars: { type: 'ARRAY', items: { type: 'STRING' } } } } });
      names = P.clusters.map((c, i) => String((r.value.pillars || [])[i] || names[i]).replace(/[<>]/g, '').slice(0, 40));
      niche = String(r.value.niche || niche || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
      focus = String(r.value.focus || '').replace(/[<>]/g, '').slice(0, 200);
    } catch (e) { /* keep the word-based names */ }
  }
  const pills = P.clusters.map((c, i) => {
    const all = topicSet.filter((_, k) => P.assign[k] === i), vs = live.filter(v => clusterOf.get(v.id) === i), ret = vs.map(v => stats[v.id] && stats[v.id].retention).filter(Boolean);
    return { name: names[i], terms: c.terms, n: all.length, share: topicSet.length ? Math.round(all.length / topicSet.length * 100) : 0, mult: vs.length ? r1(median(vs.map(mult))) : 1, retention: ret.length ? Math.round(median(ret)) : null, top: vs.sort((a, b) => mult(b) - mult(a)).slice(0, 2).map(v => v.title) };
  }).filter(p => p.n).sort((a, b) => b.n - a.n);
  // Regression features (1/0 flags plus age as a control).
  const F = [
    { key: 'short', label: 'Shorts', f: v => v.isShort ? 1 : 0 },
    { key: 'long10', label: 'Longform over 10 minutes', f: v => !v.isShort && v.dur > 600 ? 1 : 0 },
    { key: 'num', label: 'A number in the title', f: v => /\d/.test(v.title) ? 1 : 0 },
    { key: 'caps', label: 'A word in CAPS in the title', f: v => /\b[A-Z]{3,}\b/.test(v.title) ? 1 : 0 },
    { key: 'q', label: 'A question in the title', f: v => /\?/.test(v.title) ? 1 : 0 },
    { key: 'paren', label: 'Brackets in the title, like (Part 2)', f: v => /[()[\]]/.test(v.title) ? 1 : 0 },
    { key: 'longtitle', label: 'Titles over 60 characters', f: v => v.title.length > 60 ? 1 : 0 },
    { key: 'tags', label: '10 or more tags', f: v => (v.tags || []).length >= 10 ? 1 : 0 },
    { key: 'weekend', label: 'Posting on the weekend', f: v => localParts(Date.parse(v.publishedAt), tz).d >= 5 ? 1 : 0 },
    { key: 'evening', label: 'Posting 5 to 10 PM', f: v => { const h = localParts(Date.parse(v.publishedAt), tz).h; return h >= 17 && h < 22 ? 1 : 0; } },
    ...pills.slice(0, 4).map((p, i) => ({ key: 'pillar' + i, label: `${p.name} videos`, f: v => clusterOf.get(v.id) === P.clusters.findIndex(c => c.terms === p.terms) ? 1 : 0 })),
    { key: 'age', label: 'Age', control: true, f: v => Math.log1p((now - Date.parse(v.publishedAt)) / 864e5) }
  ];
  const model = drivers(live.map(v => ({ x: F.map(f => f.f(v)), y: Math.log1p(v.views) })), F);
  // Best windows from the channel's own results (weekday x 3-hour block, 2+ videos).
  const win = new Map();
  for (const v of live) { const { d, h } = localParts(Date.parse(v.publishedAt), tz), k = d * 8 + Math.floor(h / 3); if (!win.has(k)) win.set(k, []); win.get(k).push(mult(v)); }
  const best = [...win.entries()].filter(([, a]) => a.length >= 2).map(([k, a]) => ({ d: Math.floor(k / 8), b: k % 8, mult: r1(median(a)), n: a.length })).sort((a, b) => b.mult - a.mult).slice(0, 3);
  const fmt = isS => { const vs = live.filter(v => v.isShort === isS), ret = vs.map(v => stats[v.id] && stats[v.id].retention).filter(Boolean); return { n: vs.length, medViews: Math.round(median(vs.map(v => v.views))), retention: ret.length ? Math.round(median(ret)) : null }; };
  const pubs = videos.filter(v => v.publishedAt && v.privacy === 'public').map(v => Date.parse(v.publishedAt)).sort((a, b) => b - a);
  const gaps = pubs.slice(0, 11).map((t, i, a) => i ? (a[i - 1] - t) / 864e5 : null).filter(x => x != null);
  const scheduled = videos.filter(v => v.publishAt && Date.parse(v.publishAt) > now).map(v => Date.parse(v.publishAt)).sort((a, b) => a - b);
  const old = await deps.store.get(pkey(user.uid, ch.id));
  const today = HLPlans.dayKey(new Date(now), tz).slice(1);
  const history = [...((old && old.history) || []).filter(h => h.d !== today), { d: today, subs: info.subs, views: info.views, videos: info.videos }].slice(-28);
  const profile = {
    at: now, channel: { id: ch.id, title: info.title, subs: info.subs, views: info.views, videos: info.videos }, n: live.length, studied: topicSet.length,
    niche: niche || '', focus, pillars: pills,
    drivers: model.effects, fit: model.r2, confidence: live.length >= 30 ? 'high' : live.length >= 12 ? 'medium' : 'low',
    best, formats: { short: fmt(true), long: fmt(false) },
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
  if (cur && (now - cur.at < (refresh ? MANUAL_GAP : PROFILE_TTL))) return { profile: cur, ch };
  return { profile: await learn(deps, user, ch), ch };
}

/* ---------- daily ideas ---------- */
const IDEA_SCHEMA = { type: 'OBJECT', required: ['focus', 'ideas'], properties: {
  focus: { type: 'STRING' },
  ideas: { type: 'ARRAY', items: { type: 'OBJECT', required: ['title', 'format', 'pillar', 'why', 'hook'], properties: {
    title: { type: 'STRING' }, format: { type: 'STRING', enum: ['short', 'long'] }, pillar: { type: 'STRING' }, why: { type: 'STRING' }, hook: { type: 'STRING' } } } } } };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const blk = b => { const h = x => ((x % 12) || 12) + (x % 24 < 12 ? ' AM' : ' PM'); return h(b * 3) + ' to ' + h(b * 3 + 3); };
async function writeIdeas(deps, user, profile) {
  let research = null;
  if (profile.niche) {
    try { const { scan } = await scanNiche(deps, user, { q: profile.niche, days: 30, free: true }); research = HLE.research(HLE.scanContext(scan, profile.formats.short.n >= profile.formats.long.n ? 'short' : 'long', { niche: profile.niche })); }
    catch (e) { research = null; }
  }
  const ch = profile.channel, now = deps.now || Date.now();
  const summary = {
    channel: ch.title, niche: profile.niche, focus: profile.focus, videosStudied: profile.n,
    pillars: profile.pillars.map(p => ({ name: p.name, shareOfUploads: p.share + '%', typicalViewsVsChannel: p.mult + 'x', retention: p.retention, bestTitles: p.top })),
    whatDrivesViews: profile.drivers.map(d => `${d.label}: ${d.effect > 0 ? '+' : ''}${d.effect}% views (${d.on} videos)`),
    bestWindows: profile.best.map(b => `${DAYS[b.d]} ${blk(b.b)}: ${b.mult}x typical`),
    formats: profile.formats, breakouts: profile.breakouts.map(b => `${b.title} (${b.mult}x)`),
    rhythm: profile.cadence
  };
  const prompt = `You are this YouTube channel's growth strategist. Today is ${new Date(now).toDateString()}. Using what HookLine learned from the channel's own videos and what's trending in its niche right now, write today's plan.

Channel profile (learned from its uploads and analytics):
${JSON.stringify(summary)}

Niche research (live YouTube data, may be empty):
${JSON.stringify(research)}

Return:
- focus: one or two short sentences telling the creator the single most useful thing to do today, based on the rhythm, best windows and what's working (for example: post a Short tonight because the last upload was 5 days ago and evenings do 2x).
- ideas: exactly 3 ORIGINAL video ideas that fit the channel's pillars (one channel, one topic) and ride something working in the niche now. Prefer the formats and pillars that perform best for this channel, but make one idea a fresh angle the channel hasn't tried. Each: title under 70 characters in the style that works for this channel; format "short" or "long"; pillar (one of the pillar names, or "New angle"); why: one sentence naming the specific evidence (a pillar's performance, a driver, or a breakout in the niche); hook: the first line or first 2 seconds.
No copyrighted characters, no other creators' names.`;
  const r = await geminiJSON(deps, { prompt, schema: IDEA_SCHEMA, temp: 0.9, tier: user.role === 'admin' ? 'flash' : HLPlans.planOf(user.plan).model });
  const ideas = (r.value.ideas || []).slice(0, 3).map(x => ({ title: String(x.title || '').replace(/[<>]/g, '').slice(0, 100), format: x.format === 'long' ? 'long' : 'short', pillar: String(x.pillar || '').slice(0, 40), why: String(x.why || '').replace(/[<>]/g, '').slice(0, 240), hook: String(x.hook || '').replace(/[<>]/g, '').slice(0, 200) })).filter(x => x.title);
  if (!ideas.length) throw new ApiError(502, 'ai', 'Gemini returned an answer HookLine couldn\'t read.');
  return { focus: String(r.value.focus || '').replace(/[<>]/g, '').slice(0, 300), ideas, niche: profile.niche, trending: !!research, model: r.model };
}
// Profile + today's ideas. The first set each day is included with every plan; "New ideas" uses one AI brief.
async function insights(deps, user, chId, { refresh, more } = {}) {
  const before = refresh ? await deps.store.get(pkey(user.uid, String(chId).replace(/[^\w-]/g, ''))) : null;
  const { profile, ch } = await profileFor(deps, user, chId, { refresh });
  const now = deps.now || Date.now(), today = HLPlans.dayKey(new Date(now), user.tz).slice(1), k = dkey(user.uid, ch.id);
  let daily = await deps.store.get(k);
  // After a relearn that changed what the channel is about, today's ideas are rewritten to match (no charge).
  const shifted = refresh && before && profile.at !== before.at && (profile.niche !== before.niche || profile.pillars.map(p => p.name).join('|') !== before.pillars.map(p => p.name).join('|'));
  if (!daily || daily.day !== today || more || shifted || (daily.ideas || []).length === 0) {
    if (more) await charge(deps.store, user, 'insights', 1, { now });
    try { daily = { day: today, at: now, ...(await writeIdeas(deps, user, profile)) }; await deps.store.set(k, daily); }
    catch (e) { if (more) await refund(deps.store, user, 'insights', 1, now); if (!daily || more) daily = { day: today, at: now, ideas: [], focus: '', error: e.message }; }
  }
  return { profile, daily };
}

module.exports = { insights, learn, pillars, drivers, median };
