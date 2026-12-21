/* Niche learning, shared across HookLine: what works in each niche and each YouTube category, learned only from
   PUBLIC YouTube data that niche scans fetch with HookLine's own API key (the titles, view counts, subscriber
   counts, lengths and tag counts of public videos).

   It never sees a linked channel's data: no YouTube Analytics, no private, unlisted or scheduled videos, nothing
   fetched with a creator's sign-in. YouTube's developer rules don't allow compiling signed-in channel data across
   accounts, and channel learning (learn.js, model.js) stays inside each account. The only way in is absorb(),
   which core.scanNiche calls with a fresh public scan.

   Per niche (the scan's search phrase) and per YouTube category it keeps up to 600 recent public videos, drops
   any sample older than 30 days (YouTube's limit for storing API data), and retrains a cross-validated ridge
   model of views, controlling for the video's age and the channel's size, on packaging (numbers, CAPS,
   questions, brackets, emoji, first person, title length, tag count), Shorts vs longform, length, and the
   niche's frequent title words. Its findings go into every prompt HookLine sends to Gemini, so suggestions
   start from what works across the niche, and the creator's own channel results refine them.
   Stored in globalml/niche_{slug} and globalml/cat_{id}. */
'use strict';
const { HLE } = require('./core');
const Model = require('./model');

const MAX = 600, KEEP = 30 * 864e5, MIN_N = 60;
const slug = q => String(q || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60);
const path = key => 'globalml/' + key;
const FEATS = [
  ['short', 'Shorts', s => s.sh === 1],
  ['long10', 'Longform over 10 minutes', s => s.sh !== 1 && s.d > 600],
  ['num', 'A number in the title', s => /\d/.test(s.t)],
  ['caps', 'A word in CAPS in the title', s => /\b[A-Z]{3,}\b/.test(s.t)],
  ['q', 'A question in the title', s => /\?/.test(s.t)],
  ['paren', 'Brackets in the title, like (Part 2)', s => /[()[\]]/.test(s.t)],
  ['longtitle', 'Titles over 60 characters', s => [...s.t].length > 60],
  ['emoji', 'Emoji in the title', s => /\p{Extended_Pictographic}/u.test(s.t)],
  ['first', 'First-person titles (I, my)', s => /\b(I|I'm|I've|my|me)\b/.test(s.t)],
  ['tags', '10 or more tags', s => s.tg >= 10]
];

function train(samples, nicheWords = []) {
  const n = samples.length; if (n < MIN_N) return null;
  const nw = new Set(nicheWords), df = new Map();
  samples.forEach(s => new Set(Model.words(s.t)).forEach(w => df.set(w, (df.get(w) || 0) + 1)));
  const vocab = [...df.entries()].filter(([w, c]) => c >= Math.max(6, n * 0.04) && c <= n * 0.5 && !nw.has(w)).sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x[0]);
  const feats = [...FEATS, ...vocab.map(w => ['w:' + w, `"${w}" in the title`, s => Model.words(s.t).includes(w)])];
  const raw = samples.map(s => feats.map(f => f[2](s) ? 1 : 0));
  const keep = feats.map((_, j) => { const on = raw.filter(r => r[j]).length; return on >= 5 && on <= n - 5; });
  const F = feats.filter((_, j) => keep[j]);
  // Controls: how old the video is and how big its channel is (not reported, only held constant).
  const X = samples.map((s, i) => [...raw[i].filter((_, j) => keep[j]), Math.log1p(s.a / 24), Math.log1p(s.sub)]);
  const y = samples.map(s => Math.log1p(s.v));
  const f = Model.fitCV(X, y, null), p = F.length;
  const effects = F.map((x, j) => ({ key: x[0], label: x[1], effect: Math.round((Math.exp(f.beta[j] / f.sd[j]) - 1) * 100), on: X.filter(r => r[j] === 1).length }))
    .filter(e => e.on >= 10 && n - e.on >= 10 && Math.abs(e.effect) >= 10 && Math.abs(e.effect) <= 400).sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)).slice(0, 6);
  return { v: 1, n, cvR2: f.cvR2, lambda: f.lambda, keys: F.map(x => x[0]), labels: F.map(x => x[1]), words: vocab,
    beta: f.beta.slice(0, p), mu: f.mu.slice(0, p), sd: f.sd.slice(0, p), effects };
}

async function update(deps, key, label, vids, q, now, extra = {}) {
  const doc = (await deps.store.get(path(key))) || { key, s: {} }, S = doc.s || {};
  for (const v of vids) S[v.id] = { t: String(v.title).slice(0, 100), sh: v.isShort ? 1 : 0, d: Math.round(v.dur || 0), sub: Math.max(0, +v.subs || 0), v: Math.max(0, +v.views || 0), a: Math.max(1, Math.round(v.ageH || 1)), tg: (v.tags || []).length, c: String(v.cat || ''), at: now, q: String(q || '').slice(0, 40) };
  for (const id of Object.keys(S)) if (now - (S[id].at || 0) > KEEP) delete S[id];
  const ids = Object.keys(S).sort((a, b) => S[b].at - S[a].at); for (const id of ids.slice(MAX)) delete S[id];
  const samples = Object.values(S), cats = {}; samples.forEach(s => { if (s.c) cats[s.c] = (cats[s.c] || 0) + 1; });
  const model = train(samples, Model.words(q));
  await deps.store.set(path(key), { key, label, s: S, n: samples.length, at: now, model, cat: Object.entries(cats).sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || null, ...extra });
}

// Called by core.scanNiche with a fresh PUBLIC scan (fetched with HookLine's API key). Nothing else calls it.
async function absorb(deps, scan) {
  if (!scan || !Array.isArray(scan.videos) || !scan.q) return;
  const now = deps.now || Date.now(), vids = scan.videos.filter(v => v && v.id && v.title && v.ageH > 6 && v.views >= 0);
  if (vids.length < 3) return;
  await update(deps, 'niche_' + slug(scan.q), scan.q, vids, scan.q, now);
  const byCat = new Map(); vids.forEach(v => { if (v.cat) { if (!byCat.has(v.cat)) byCat.set(v.cat, []); byCat.get(v.cat).push(v); } });
  for (const [c, list] of byCat) if (list.length >= 3) await update(deps, 'cat_' + String(c).replace(/\D/g, ''), (HLE.CATS && HLE.CATS[c]) || 'Category ' + c, list, scan.q, now);
}

// The niche and category learning that fits a request: { niche, cat } summaries, or nulls.
async function forNiche(deps, { niche, cat } = {}) {
  const sum = d => d && d.model && d.n >= MIN_N ? { label: d.label, videos: d.n, accuracy: d.model.cvR2, effects: d.model.effects, updatedAt: new Date(d.at).toISOString() } : null;
  try {
    const nd = niche ? await deps.store.get(path('niche_' + slug(niche))) : null;
    const c = cat || (nd && nd.cat);
    const cd = c ? await deps.store.get(path('cat_' + String(c).replace(/\D/g, ''))) : null;
    return { niche: sum(nd), cat: sum(cd), nicheModel: nd && nd.model, catModel: cd && cd.model };
  } catch (e) { return { niche: null, cat: null }; }
}
// Packaging lift for a title from a niche model, against the niche's average video (age and channel size held equal).
function score(m, x) {
  if (!m) return null;
  const s = { t: String(x.title || ''), sh: x.isShort ? 1 : 0, d: x.dur == null ? (x.isShort ? 40 : 540) : x.dur, tg: (x.tags || []).length };
  const F = new Map([...FEATS.map(f => [f[0], f[2]]), ...(m.words || []).map(w => ['w:' + w, q => Model.words(q.t).includes(w)])]);
  let y = 0; m.keys.forEach((k, j) => { const f = F.get(k); if (f) y += m.beta[j] * ((f(s) ? 1 : 0) - m.mu[j]) / m.sd[j]; });
  return Math.round(Math.exp(y) * 10) / 10;
}
// Prompt block: what works across the niche, from public data. Channel results come first when they disagree.
function block(g) {
  const parts = [g && g.niche, g && g.cat].filter(x => x && x.effects.length && x.accuracy >= 3);
  if (!parts.length) return '';
  return `
WHAT WORKS ACROSS THIS NICHE ON YOUTUBE (HookLine's niche learning from public videos by all creators, last 30 days). Use it as the starting point; this creator's own channel results win where they disagree:
${parts.map(x => `- ${x.label} (${x.videos} public videos): ${x.effects.map(e => `${e.label} ${e.effect > 0 ? '+' : ''}${e.effect}% views`).join('; ')}`).join('\n')}
`;
}

module.exports = { absorb, forNiche, score, block, train, slug };
