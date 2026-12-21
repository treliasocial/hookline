/* HookLine's channel model: supervised learning on one channel's own results, retrained every relearn.

   Target: each public video's age-adjusted views, as log(views / what this channel's videos of the same format
   and age usually get), so a 3-day-old Short and a 60-day-old one compare fairly.
   Features: packaging (numbers, CAPS, questions, brackets, emoji, first person, title length, tag count),
   timing (evening, weekend), length, content pillar, the channel's own frequent title words, and whether the
   video used a keyword that was hot in its niche around the time it went out.
   Fit: ridge regression weighted toward recent uploads (60-day half-life). The ridge strength is picked by
   5-fold cross-validation, and the held-out accuracy (cvR2) is reported, so HookLine knows how far to trust it.

   The loop (learn.js track()):
   1. Every new upload gets a forecast from the model before its results exist (it isn't in the training data yet).
   2. After 48 hours the real numbers grade it: worked / as usual / underperformed, against typical and against
      its forecast, with why (which features pushed it up or down, retention, engagement, subscribers per 1,000
      views, and whether views stalled after day one).
   3. The next relearn trains on it, and the share of forecasts within 1.5x of the real result is tracked over time.
   Packs and ideas are scored with the same model, so the suggestions follow what the channel's data says works. */
'use strict';
const { HLE } = require('./core');

const r1 = x => Math.round(x * 10) / 10;
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function solve(A, b) { // Gaussian elimination with partial pivoting
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c] || 1e-9;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / d; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / (r[i] || 1e-9));
}
function localParts(t, tz) {
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(t));
    return { d: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(f.find(x => x.type === 'weekday').value), h: +f.find(x => x.type === 'hour').value % 24 };
  } catch (e) { const d = new Date(t); return { d: (d.getUTCDay() + 6) % 7, h: d.getUTCHours() }; }
}
const words = s => HLE.tok(String(s || '')).filter(w => !HLE.STOP.has(w) && !/^\d+$/.test(w) && w.length > 2);

/* ---------- features ---------- */
// meta: { tz, pillars: [{ name, terms }], words: [..], trend: [..] }. x: { title, tags, at, isShort, dur, pillar, trend }.
// A value of null means "unknown" (an idea with no post time yet): it counts as the channel average.
function spec(meta) {
  const tp = x => x.at ? localParts(x.at, meta.tz) : null;
  return [
    { key: 'long10', label: 'Longform over 10 minutes', f: x => x.dur == null ? null : !x.isShort && x.dur > 600 },
    { key: 'num', label: 'A number in the title', f: x => /\d/.test(x.title) },
    { key: 'caps', label: 'A word in CAPS in the title', f: x => /\b[A-Z]{3,}\b/.test(x.title) },
    { key: 'q', label: 'A question in the title', f: x => /\?/.test(x.title) },
    { key: 'paren', label: 'Brackets in the title, like (Part 2)', f: x => /[()[\]]/.test(x.title) },
    { key: 'longtitle', label: 'Titles over 60 characters', f: x => [...x.title].length > 60 },
    { key: 'tags', label: '10 or more tags', f: x => x.tags == null ? null : x.tags.length >= 10 },
    { key: 'emoji', label: 'Emoji in the title', f: x => /\p{Extended_Pictographic}/u.test(x.title) },
    { key: 'first', label: 'First-person titles (I, my)', f: x => /\b(I|I'm|I've|my|me)\b/.test(x.title) },
    { key: 'weekend', label: 'Posting on the weekend', f: x => { const p = tp(x); return p ? p.d >= 5 : null; } },
    { key: 'evening', label: 'Posting 5 to 10 PM', f: x => { const p = tp(x); return p ? p.h >= 17 && p.h < 22 : null; } },
    { key: 'trend', label: 'Using a keyword that was hot in the niche', f: x => x.trend == null ? null : !!x.trend },
    ...(meta.pillars || []).slice(0, 4).map((p, i) => ({ key: 'pillar' + i, label: `${p.name} videos`, f: x => x.pillar == null ? null : x.pillar === i })),
    ...(meta.words || []).map(w => ({ key: 'w:' + w, label: `"${w}" in the title`, f: x => words(x.title).includes(w) }))
  ];
}
// Which pillar a piece of text belongs to: the one sharing the most words with its terms and name (or -1).
function pillarOf(meta, text) {
  const ws = new Set(words(text)); let best = -1, bs = 0;
  (meta.pillars || []).slice(0, 4).forEach((p, i) => { const sc = [...new Set([...(p.terms || []), ...words(p.name)])].filter(w => ws.has(w)).length; if (sc > bs) { bs = sc; best = i; } });
  return best;
}
const trendHit = (meta, title, tags) => { const t = new Set(meta.trend || []); return [...words(title), ...words((tags || []).join(' '))].some(w => t.has(w)); };

/* ---------- training ---------- */
function ridge(Z, yc, W, lambda) {
  const p = Z[0].length;
  const A = [...Array(p)].map((_, i) => [...Array(p)].map((_, j) => Z.reduce((a, r, k) => a + W[k] * r[i] * r[j], 0) + (i === j ? lambda : 0)));
  const b = [...Array(p)].map((_, i) => Z.reduce((a, r, k) => a + W[k] * r[i] * yc[k], 0));
  return solve(A, b);
}
function standardize(X, W) {
  const n = X.length, p = X[0].length;
  const mu = [...Array(p)].map((_, j) => X.reduce((a, r, k) => a + W[k] * r[j], 0) / n);
  const sd = [...Array(p)].map((_, j) => Math.sqrt(X.reduce((a, r, k) => a + W[k] * (r[j] - mu[j]) ** 2, 0) / n) || 1);
  return { mu, sd, Z: X.map(r => r.map((v, j) => (v - mu[j]) / sd[j])) };
}
const GRID = [0.5, 1, 2, 4, 8, 16, 32, 64];
// rows: [{ x (record), y, w }]. ctx: { tz, pillars, trend }. Returns a stored model (plain JSON, no nested arrays).
function train(rows, ctx) {
  const n = rows.length;
  if (n < 8) return null;
  // The channel's own frequent title words become features (not pillar terms, which pillars already cover).
  const pterms = new Set((ctx.pillars || []).flatMap(p => (p.terms || []).slice(0, 3)));
  const df = new Map(); rows.forEach(r => new Set(words(r.x.title)).forEach(w => df.set(w, (df.get(w) || 0) + 1)));
  const vocab = [...df.entries()].filter(([w, c]) => c >= 3 && c <= n * 0.6 && !pterms.has(w)).sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0]);
  const meta = { tz: ctx.tz || 'UTC', pillars: (ctx.pillars || []).slice(0, 4).map(p => ({ name: p.name, terms: (p.terms || []).slice(0, 5) })), words: vocab, trend: (ctx.trend || []).slice(0, 30) };
  const F = spec(meta);
  // Drop features with no variation in this channel (always on or always off).
  const raw = rows.map(r => F.map(f => { const v = f.f(r.x); return v == null ? 0 : +v; }));
  const keep = F.map((_, j) => { const on = raw.filter(r => r[j] === 1).length; return on >= 2 && on <= n - 2; });
  const Fk = F.filter((_, j) => keep[j]); if (!Fk.length) return null;
  const X = raw.map(r => r.filter((_, j) => keep[j]));
  const f = fitCV(X, rows.map(r => r.y), rows.map(r => r.w));
  return { v: 2, n, lambda: f.lambda, cvR2: f.cvR2, fit: f.fit, ym: f.ym, meta,
    keys: Fk.map(x => x.key), labels: Fk.map(x => x.label), beta: f.beta, mu: f.mu, sd: f.sd,
    on: Fk.map((_, j) => X.filter(r => r[j] === 1).length) };
}
/* Ridge regression with the strength picked by K-fold cross-validation (folds interleaved by row order).
   X: rows of numbers, y: targets, w: optional weights (scaled to average 1). Returns the fit on all rows plus
   the held-out accuracy cvR2 (percent of variance explained on rows the model didn't see; can be negative). */
function fitCV(X, y, w) {
  const n = X.length, w0 = (w || []).map(v => v > 0 ? v : 1), wm = w0.length ? w0.reduce((a, v) => a + v, 0) / n : 1, W = X.map((_, i) => (w0[i] || 1) / wm);
  const K = Math.min(5, n), cvErr = lambda => {
    let se = 0, base = 0;
    for (let k = 0; k < K; k++) {
      const tr = X.map((_, i) => i).filter(i => i % K !== k), te = X.map((_, i) => i).filter(i => i % K === k);
      const Wt = tr.map(i => W[i]), st = standardize(tr.map(i => X[i]), Wt), ym = tr.reduce((a, i) => a + W[i] * y[i], 0) / tr.reduce((a, i) => a + W[i], 0);
      const beta = ridge(st.Z, tr.map(i => y[i] - ym), Wt, lambda);
      for (const i of te) { const pred = ym + X[i].reduce((a, v, j) => a + beta[j] * (v - st.mu[j]) / st.sd[j], 0); se += W[i] * (y[i] - pred) ** 2; base += W[i] * (y[i] - ym) ** 2; }
    }
    return { mse: se, base };
  };
  let best = null; for (const l of GRID) { const e = cvErr(l); if (!best || e.mse < best.mse) best = { lambda: l, ...e }; }
  const st = standardize(X, W), ym = y.reduce((a, v, k) => a + W[k] * v, 0) / n, yc = y.map(v => v - ym);
  const beta = ridge(st.Z, yc, W, best.lambda), pred = st.Z.map(r => r.reduce((a, v, j) => a + v * beta[j], 0));
  const ssr = yc.reduce((a, v, k) => a + W[k] * (v - pred[k]) ** 2, 0), sst = yc.reduce((a, v, k) => a + W[k] * v * v, 0) || 1;
  return { lambda: best.lambda, cvR2: best.base > 0 ? Math.round((1 - best.mse / best.base) * 100) : 0, fit: Math.max(0, Math.round((1 - ssr / sst) * 100)), ym, beta, mu: st.mu, sd: st.sd };
}
// Effects as "+38% views", only with enough videos on both sides (the old drivers list, from the new model).
function effects(m, { max = 5 } = {}) {
  if (!m) return [];
  return m.keys.map((key, j) => ({ key, label: m.labels[j], effect: Math.round((Math.exp(m.beta[j] / m.sd[j]) - 1) * 100), on: m.on[j], off: m.n - m.on[j] }))
    .filter(e => e.on >= 3 && e.off >= 3 && Math.abs(e.effect) >= 12 && Math.abs(e.effect) <= 400).sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)).slice(0, max);
}
const usable = m => !!m && m.cvR2 >= 5;

/* ---------- prediction ---------- */
// x: { title, tags?, at?, isShort?, dur?, pillar?, trend? }. Missing pillar/trend are worked out from the text.
function predict(m, x) {
  if (!m) return null;
  const rec = { title: String(x.title || ''), tags: x.tags == null ? null : x.tags, at: x.at || null, isShort: x.isShort, dur: x.dur == null ? (x.isShort == null ? null : x.isShort ? 40 : 540) : x.dur,
    pillar: x.pillar != null ? x.pillar : pillarOf(m.meta, (x.title || '') + ' ' + (x.tags || []).join(' ')), trend: x.trend != null ? x.trend : trendHit(m.meta, x.title, x.tags) };
  const F = new Map(spec(m.meta).map(f => [f.key, f])), parts = [];
  let y = m.ym;
  m.keys.forEach((k, j) => {
    const f = F.get(k), v = f ? f.f(rec) : null; if (v == null) return;
    const c = m.beta[j] * (+v - m.mu[j]) / m.sd[j]; y += c;
    if (+v === 1 && Math.abs(c) > 0.07) parts.push({ label: m.labels[j], effect: Math.round((Math.exp(c) - 1) * 100) });
  });
  return { mult: r1(Math.exp(y)), why: parts.sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)).slice(0, 4) };
}

/* ---------- grading a video on its real results ---------- */
// v: video, actual: age-adjusted multiple, snaps: [{ h, v }], norms: channel medians per format.
function grade(m, v, { actual, pred, snaps, stats, norms, tz }) {
  const out = { id: v.id, title: v.title, isShort: v.isShort, publishedAt: v.publishedAt, actual: r1(actual),
    result: actual >= 1.3 ? 'worked' : actual <= 0.75 ? 'underperformed' : 'as usual', why: [], quality: [] };
  if (pred) { out.predicted = pred.m; const r = actual / pred.m; out.vsForecast = r >= 1.5 ? 'beat the forecast' : r <= 0.67 ? 'below the forecast' : 'close to the forecast'; }
  const p = predict(m, { title: v.title, tags: v.tags, at: Date.parse(v.publishedAt), isShort: v.isShort, dur: v.dur });
  if (p) out.why = p.why.filter(x => (out.result === 'underperformed') ? x.effect < 0 || x.effect > 0 : true).slice(0, 3).map(x => `${x.label} (${x.effect > 0 ? '+' : ''}${x.effect}%)`);
  const N = norms[v.isShort ? 'short' : 'long'] || {}, s = stats[v.id];
  const cmp = (val, base, label, unit = '') => { if (val == null || !base) return; const r = val / base; if (r >= 1.2) out.quality.push(`${label} above usual (${r1(val)}${unit} vs ${r1(base)}${unit})`); else if (r <= 0.8) out.quality.push(`${label} below usual (${r1(val)}${unit} vs ${r1(base)}${unit})`); };
  if (s && s.retention) cmp(s.retention, N.retention, 'Viewed', '%');
  if (v.views >= 50) cmp((v.likes + v.comments) / v.views * 100, N.engagement, 'Likes and comments', '%');
  if (s && v.views >= 100) cmp(s.subs / v.views * 1000, N.subsPer1k, 'Subscribers per 1,000 views');
  // The 48-hour test: did views keep coming after the first day?
  const at = h => { const a = (snaps || []).filter(x => x.h <= h + 6).sort((x, y) => y.h - x.h)[0]; return a && a.h >= h - 12 ? a : null; };
  const d1 = at(24), d3 = at(72);
  if (d1 && d3 && d1.v > 20) { const r = ((d3.v - d1.v) / (d3.h - d1.h)) / (d1.v / d1.h); out.stall = r < 0.15 ? 'Views stalled after the first day' : r >= 0.5 ? 'Kept growing after the first day' : 'Slowed after the first day'; }
  return out;
}

module.exports = { train, fitCV, effects, predict, grade, usable, spec, pillarOf, trendHit, solve, words, median, localParts };
