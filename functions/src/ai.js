/* AI actions shared by the web API and the MCP connector. Prompts are built here on the server from
   research data, so the endpoint can't be used as a general-purpose Gemini proxy. */
'use strict';
const { ApiError, charge, refund, geminiJSON, gemini, thumbImage, HLE, HLPlans } = require('./core');
const Learn = require('./learn'), Model = require('./model'), Global = require('./globalml'), Voice = require('./voice');

/* Both kinds of learning for a request: the creator's own channel (only theirs, from learn.js) when the niche
   matches one of their linked channels or a channel is named, and the niche-wide learning from public data. */
async function learning(deps, user, { niche, channel } = {}) {
  const profile = await Learn.learnedFor(deps, user, { channelId: channel, niche });
  const pb = Learn.playbook(profile), g = await Global.forNiche(deps, { niche, cat: profile && profile.cat });
  return { profile, pb, g, extra: Global.block(g), usable: !!(profile && Model.usable(profile.model)) };
}
// Forecast against the channel's typical views (when its model is reliable), else the niche model's packaging lift.
function rank(L, x) {
  if (L.usable) { const p = Model.predict(L.profile.model, x); return { score: p.mult, forecast: p }; }
  const gm = L.g && ((L.g.niche && L.g.nicheModel) || (L.g.cat && L.g.catModel));
  return { score: gm && gm.cvR2 >= 3 ? Global.score(gm, x) : 0, forecast: null };
}
const learnedTag = L => L.pb ? { channel: L.pb.channel, channelId: L.pb.channelId, confidence: L.pb.confidence, rules: L.pb.rules.slice(0, 5), titleMax: L.pb.titleMax, tags: L.pb.tags, accuracy: L.pb.model ? L.pb.model.accuracy : null } : null;
const nicheTag = L => { const x = L.g && (L.g.niche || L.g.cat); return x ? { label: x.label, videos: x.videos } : null; };

const MAX_JSON = 60000;
const tierFor = user => user.role === 'admin' ? 'flash' : HLPlans.planOf(user.plan).model;
const tooBig = x => JSON.stringify(x || null).length > MAX_JSON;

async function packs(deps, user, { ctxs, past = [], angle, channel }) {
  if (!Array.isArray(ctxs) || !ctxs.length || ctxs.length > 2 || tooBig(ctxs)) throw new ApiError(400, 'input', 'Send one or two research contexts.');
  ctxs = ctxs.map(c => ({ ...c, fmt: c.fmt === 'long' ? 'long' : 'short', make: c.make === 'film' ? 'film' : 'ai', days: Array.isArray(c.days) ? c.days.filter(d => d >= 0 && d < 7) : [], hour: Math.min(23, Math.max(0, +c.hour || 0)) }));
  const L = await learning(deps, user, { niche: ctxs[0].niche || ctxs[0].chan, channel: typeof channel === 'string' ? channel : undefined });
  await charge(deps.store, user, 'packs', ctxs.length, { now: deps.now });
  try {
    const { text, model } = await gemini(deps, { prompt: HLE.packPrompt(ctxs, { past: (past || []).slice(0, 15).map(String), angle, learned: L.pb, extra: L.extra, titleCount: L.usable ? 6 : 3 }), schema: HLE.PACK_SCHEMA, temp: 1.1, tier: tierFor(user) });
    const out = HLE.readPacks(text);
    if (!out.length) throw new ApiError(502, 'ai', 'Gemini returned an answer HookLine couldn\'t read.');
    for (const p of out) {
      await Voice.polishPack(deps, p, { titleMax: L.pb ? L.pb.titleMax : 100, channel: L.pb && L.pb.channel });
      const isShort = (p.format || ctxs[0].fmt) !== 'long';
      const scored = p.titles.map((t, i) => ({ t, i, ...rank(L, { title: t, tags: p.tags, isShort }) })).sort((a, b) => b.score - a.score || a.i - b.i);
      p.titles = scored.slice(0, 3).map(x => x.t);
      const top = scored[0] && scored[0].forecast;
      p.forecast = top ? { mult: top.mult, why: top.why.slice(0, 3).map(w => `${w.label} (${w.effect > 0 ? '+' : ''}${w.effect}%)`), accuracy: L.profile.model.cvR2 } : null;
      if (L.pb && L.pb.tags) p.tags = p.tags.slice(0, L.pb.tags.max);
      p.learned = learnedTag(L); p.nicheLearning = nicheTag(L);
    }
    return { packs: out, model, learned: learnedTag(L) };
  } catch (e) { await refund(deps.store, user, 'packs', ctxs.length, deps.now); throw e; }
}
async function brief(deps, user, data) {
  if (!data || typeof data !== 'object' || tooBig(data)) throw new ApiError(400, 'input', 'Missing niche data.');
  await charge(deps.store, user, 'insights', 1, { now: deps.now });
  try { const r = await geminiJSON(deps, { prompt: HLE.briefPrompt(data), schema: HLE.BRIEF_SCHEMA, temp: 0.7, tier: tierFor(user) }); return { brief: r.value, model: r.model }; }
  catch (e) { await refund(deps.store, user, 'insights', 1, deps.now); throw e; }
}
async function breakdown(deps, user, video) {
  if (!video || typeof video !== 'object' || tooBig(video)) throw new ApiError(400, 'input', 'Missing video data.');
  await charge(deps.store, user, 'insights', 1, { now: deps.now });
  try {
    const img = await thumbImage(deps.fetch, video);
    const r = await geminiJSON(deps, { prompt: HLE.breakdownPrompt(HLE.breakdownData(video), !!img), schema: HLE.BREAK_SCHEMA, images: img ? [img] : [], temp: 0.6, tier: tierFor(user) });
    return { breakdown: r.value, model: r.model };
  } catch (e) { await refund(deps.store, user, 'insights', 1, deps.now); throw e; }
}
async function nicheName(deps, user, video) {
  if (!video || tooBig(video)) throw new ApiError(400, 'input', 'Missing video data.');
  const r = await geminiJSON(deps, { prompt: HLE.nichePrompt(video), schema: HLE.NICHE_SCHEMA, temp: 0.2, tier: 'lite' });
  const x = String(r.value.niche || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
  return { niche: x.slice(0, 40) };
}

const cleanCtx = c => ({ ...c, fmt: c.fmt === 'long' ? 'long' : 'short', make: c.make === 'film' ? 'film' : 'ai', days: Array.isArray(c.days) ? c.days.filter(d => d >= 0 && d < 7) : [], hour: Math.min(23, Math.max(0, +c.hour || 0)) });
// Trend ideas for a niche, or the creator's own idea checked against the live research. One AI brief.
async function ideas(deps, user, { ctxs, idea = '', past = [], channel }) {
  if (!Array.isArray(ctxs) || !ctxs.length || ctxs.length > 2 || tooBig(ctxs)) throw new ApiError(400, 'input', 'Send the niche research first.');
  if (typeof idea !== 'string' || idea.length > 600) throw new ApiError(400, 'input', 'Keep your idea under 600 characters.');
  ctxs = ctxs.map(cleanCtx);
  const L = await learning(deps, user, { niche: ctxs[0].niche || ctxs[0].chan, channel: typeof channel === 'string' ? channel : undefined });
  await charge(deps.store, user, 'insights', 1, { now: deps.now });
  try {
    const r = await geminiJSON(deps, { prompt: HLE.ideasPrompt(ctxs, { idea, past: (past || []).slice(0, 15).map(String), learned: L.pb, extra: L.extra }), schema: HLE.IDEAS_SCHEMA, temp: idea ? 0.6 : 1.0, tier: tierFor(user) });
    const out = HLE.readIdeas(r.value);
    if (!out.ideas.length) throw new ApiError(502, 'ai', 'Gemini returned an answer HookLine couldn\'t read.');
    const m = await Voice.polish(deps, out.ideas.flatMap((x, i) => [{ id: 't' + i, text: x.title, kind: 'title' }, { id: 'a' + i, text: x.angle }, { id: 'h' + i, text: x.hook }]), { titleMax: L.pb ? L.pb.titleMax : 100, channel: L.pb && L.pb.channel });
    out.ideas.forEach((x, i) => { x.title = m.get('t' + i) || x.title; x.angle = m.get('a' + i) || x.angle; x.hook = m.get('h' + i) || x.hook;
      const k = rank(L, { title: x.title, isShort: x.format === 'short' }); if (k.forecast) x.forecast = k.forecast.mult; });
    return { ...out, model: r.model, learned: learnedTag(L), nicheLearning: nicheTag(L) };
  } catch (e) { await refund(deps.store, user, 'insights', 1, deps.now); throw e; }
}
// A read-aloud script with what to show and a shot list, for one pack. One AI content pack.
async function script(deps, user, { pack }) {
  if (!pack || typeof pack !== 'object' || !pack.idea || tooBig(pack)) throw new ApiError(400, 'input', 'Send the pack to write a script for.');
  const p = { niche: String(pack.niche || '').slice(0, 80), fmt: pack.fmt === 'long' ? 'long' : 'short', style: String(pack.style || 'match').slice(0, 20), make: pack.make === 'film' ? 'film' : 'ai',
    chan: String(pack.chan || '').slice(0, 80), idea: pack.idea, hookPlan: Array.isArray(pack.hookPlan) ? pack.hookPlan.slice(0, 8) : [], titles: Array.isArray(pack.titles) ? pack.titles.slice(0, 3) : [], endScreen: String(pack.endScreen || '').slice(0, 200) };
  await charge(deps.store, user, 'packs', 1, { now: deps.now });
  try {
    const r = await geminiJSON(deps, { prompt: HLE.scriptPrompt(p), schema: HLE.SCRIPT_SCHEMA, temp: 0.8, tier: tierFor(user) });
    const out = HLE.readScript(r.value);
    if (!out.sections.length) throw new ApiError(502, 'ai', 'Gemini returned an answer HookLine couldn\'t read.');
    const m = await Voice.polish(deps, [...out.sections.slice(0, 16).map((x, i) => ({ id: 's' + i, text: x.say })), { id: 'cta', text: out.cta }]);
    out.sections.forEach((x, i) => { if (m.has('s' + i)) x.say = m.get('s' + i); }); if (m.has('cta')) out.cta = m.get('cta');
    return { script: out, model: r.model };
  } catch (e) { await refund(deps.store, user, 'packs', 1, deps.now); throw e; }
}

module.exports = { packs, brief, breakdown, nicheName, ideas, script, tierFor, learning, rank };
