/* AI actions shared by the web API and the MCP connector. Prompts are built here on the server from
   research data, so the endpoint can't be used as a general-purpose Gemini proxy. */
'use strict';
const { ApiError, charge, refund, geminiJSON, gemini, thumbImage, HLE, HLPlans } = require('./core');

const MAX_JSON = 60000;
const tierFor = user => user.role === 'admin' ? 'flash' : HLPlans.planOf(user.plan).model;
const tooBig = x => JSON.stringify(x || null).length > MAX_JSON;

async function packs(deps, user, { ctxs, past = [], angle }) {
  if (!Array.isArray(ctxs) || !ctxs.length || ctxs.length > 2 || tooBig(ctxs)) throw new ApiError(400, 'input', 'Send one or two research contexts.');
  ctxs = ctxs.map(c => ({ ...c, fmt: c.fmt === 'long' ? 'long' : 'short', days: Array.isArray(c.days) ? c.days.filter(d => d >= 0 && d < 7) : [], hour: Math.min(23, Math.max(0, +c.hour || 0)) }));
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

module.exports = { packs, brief, breakdown, nicheName, tierFor };
