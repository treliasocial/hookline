/* AI actions shared by the web API and the MCP connector. Prompts are built here on the server from
   research data, so the endpoint can't be used as a general-purpose Gemini proxy. */
'use strict';
const { ApiError, charge, refund, geminiJSON, gemini, thumbImage, HLE, HLPlans } = require('./core');

const MAX_JSON = 60000;
const tierFor = user => user.role === 'admin' ? 'flash' : HLPlans.planOf(user.plan).model;
const tooBig = x => JSON.stringify(x || null).length > MAX_JSON;

async function packs(deps, user, { ctxs, past = [], angle }) {
  if (!Array.isArray(ctxs) || !ctxs.length || ctxs.length > 2 || tooBig(ctxs)) throw new ApiError(400, 'input', 'Send one or two research contexts.');
  ctxs = ctxs.map(c => ({ ...c, fmt: c.fmt === 'long' ? 'long' : 'short', make: c.make === 'film' ? 'film' : 'ai', days: Array.isArray(c.days) ? c.days.filter(d => d >= 0 && d < 7) : [], hour: Math.min(23, Math.max(0, +c.hour || 0)) }));
  await charge(deps.store, user, 'packs', ctxs.length, { now: deps.now });
  try {
    const { text, model } = await gemini(deps, { prompt: HLE.packPrompt(ctxs, { past: (past || []).slice(0, 15).map(String), angle }), schema: HLE.PACK_SCHEMA, temp: 1.1, tier: tierFor(user) });
    const out = HLE.readPacks(text);
    if (!out.length) throw new ApiError(502, 'ai', 'Gemini returned an answer HookLine couldn\'t read.');
    return { packs: out, model };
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
async function ideas(deps, user, { ctxs, idea = '', past = [] }) {
  if (!Array.isArray(ctxs) || !ctxs.length || ctxs.length > 2 || tooBig(ctxs)) throw new ApiError(400, 'input', 'Send the niche research first.');
  if (typeof idea !== 'string' || idea.length > 600) throw new ApiError(400, 'input', 'Keep your idea under 600 characters.');
  ctxs = ctxs.map(cleanCtx);
  await charge(deps.store, user, 'insights', 1, { now: deps.now });
  try {
    const r = await geminiJSON(deps, { prompt: HLE.ideasPrompt(ctxs, { idea, past: (past || []).slice(0, 15).map(String) }), schema: HLE.IDEAS_SCHEMA, temp: idea ? 0.6 : 1.0, tier: tierFor(user) });
    const out = HLE.readIdeas(r.value);
    if (!out.ideas.length) throw new ApiError(502, 'ai', 'Gemini returned an answer HookLine couldn\'t read.');
    return { ...out, model: r.model };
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
    return { script: out, model: r.model };
  } catch (e) { await refund(deps.store, user, 'packs', 1, deps.now); throw e; }
}

module.exports = { packs, brief, breakdown, nicheName, ideas, script, tierFor };
