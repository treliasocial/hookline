/* Natural writing check for everything HookLine writes for a creator: titles, descriptions, hooks, scripts.
   The prompts already carry HLE.VOICE; this catches what slips through. Lines with an AI tell (hype words,
   "not just X, it's Y", "In this video we", strings of emoji) or a title over the channel's learned length
   go back to Gemini once, in one small call, with the exact phrases to remove. Then HLE.deslop fixes the
   mechanical tells. It never throws: if the rewrite fails, the original lines come back cleaned. */
'use strict';
const { geminiJSON, HLE } = require('./core');

const SCHEMA = { type: 'OBJECT', required: ['lines'], properties: { lines: { type: 'ARRAY', items: { type: 'OBJECT', required: ['id', 'text'], properties: { id: { type: 'STRING' }, text: { type: 'STRING' } } } } } };

// items: [{ id, text, kind: 'title' | 'text' }]. Returns a Map id -> cleaned text.
async function polish(deps, items, { titleMax = 100, channel = '' } = {}) {
  const out = new Map(), todo = [];
  for (const it of items || []) {
    if (!it || typeof it.text !== 'string' || !it.text.trim()) continue;
    const tells = HLE.voiceCheck(it.text).filter(t => t !== 'dashes'), long = it.kind === 'title' && [...it.text].length > titleMax;
    out.set(it.id, HLE.deslop(it.text));
    if (tells.length || long) todo.push({ id: it.id, kind: it.kind || 'text', text: it.text, fix: [...tells.map(t => 'remove ' + t), ...(long ? [`make it ${titleMax} characters or fewer`] : [])] });
  }
  if (!todo.length) return out;
  try {
    const prompt = `These lines were written for a YouTube creator${channel ? ' ("' + String(channel).slice(0, 60) + '")' : ''} and some sound AI-written. Rewrite ONLY what each "fix" asks, so the line sounds like the creator wrote it themselves: plain everyday words, contractions, concrete details instead of hype. Keep the meaning, facts, names, numbers, keywords, hashtags, links, timestamps and line breaks. Titles stay titles (same hook, same CAPS word if any). No em dashes, at most one exclamation mark, no strings of emoji.
${HLE.VOICE}

Lines: ${JSON.stringify(todo.map(t => ({ id: t.id, kind: t.kind, text: t.text.slice(0, 5000), fix: t.fix })))}
Return every line by id.`;
    const r = await geminiJSON(deps, { prompt, schema: SCHEMA, temp: 0.4, tier: 'lite' });
    const byId = new Map(todo.map(t => [t.id, t]));
    for (const l of (r.value && r.value.lines) || []) {
      const t = byId.get(String(l.id)), text = typeof l.text === 'string' ? l.text.replace(/[<>]/g, '').trim() : '';
      if (!t || !text) continue;
      // Keep a rewrite only if it is at least as clean and didn't lose the hashtags or most of the length.
      const tags = (t.text.match(/#[\p{L}\p{N}_]+/gu) || []).filter(h => !text.includes(h));
      if (tags.length || text.length < Math.min(t.text.length * 0.35, 40)) continue;
      if (HLE.voiceCheck(text).length > HLE.voiceCheck(t.text).length) continue;
      out.set(t.id, HLE.deslop(text));
    }
  } catch (e) { /* keep the cleaned originals */ }
  // Titles that are still too long get cut at a word boundary rather than mid-word.
  for (const it of items || []) {
    if (!it || it.kind !== 'title' || !out.has(it.id)) continue;
    const t = out.get(it.id);
    if ([...t].length > titleMax) { const cut = t.slice(0, titleMax + 1).replace(/\s+\S*$/, '').replace(/[\s,:;–-]+$/, ''); out.set(it.id, cut.length > titleMax * 0.6 ? cut : t.slice(0, titleMax)); }
  }
  return out;
}

// Convenience: polish a pack's viewer-facing text in place (titles, description, hook, logline, thumb text).
async function polishPack(deps, p, opts = {}) {
  const items = [...(p.titles || []).map((t, i) => ({ id: 't' + i, text: t, kind: 'title' })),
    { id: 'desc', text: p.description || '', kind: 'text' }, { id: 'hook', text: (p.idea && p.idea.hook) || '', kind: 'text' },
    { id: 'log', text: (p.idea && p.idea.logline) || '', kind: 'text' }, { id: 'name', text: (p.idea && p.idea.name) || '', kind: 'title' }];
  const m = await polish(deps, items, opts);
  p.titles = (p.titles || []).map((t, i) => m.get('t' + i) || t);
  if (m.has('desc')) p.description = m.get('desc');
  if (p.idea) { if (m.has('hook')) p.idea.hook = m.get('hook'); if (m.has('log')) p.idea.logline = m.get('log'); if (m.has('name')) p.idea.name = m.get('name'); }
  return p;
}

module.exports = { polish, polishPack };
