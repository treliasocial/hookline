
/* ---------- studio ---------- */
const ST = Object.assign({ fmt: 'short', style: 'stickman', tool: 'claude', make: 'ai', niche: '', custom: '', profiles: [], prof: '', hour: 18 }, LS.get('st', {}));
if (!ST.profiles.length) ST.profiles = [{ id: 'p1', chan: ST.chan || '', days: ST.days || [], hour: ST.hour ?? 18 }];
if (!ST.profiles.some(p => p.id === ST.prof)) ST.prof = ST.profiles[0].id;
ST.seed = LS.get('seed', null); ST.packs = LS.get('packs', []); ST.view = 0; ST.savedView = false;
const prof = () => ST.profiles.find(p => p.id === ST.prof) || ST.profiles[0];
const maxProfiles = () => unlimited() ? 5 : planInfo().profiles;
function saveST(sync = true) {
  const p = prof(); p.chan = $('#stChan').value.trim(); p.hour = +$('#stHour').value;
  ST.niche = $('#stNiche').value; ST.custom = $('#stCustom').value;
  LS.set('st', { fmt: ST.fmt, style: ST.style, tool: ST.tool, make: ST.make, niche: ST.niche, custom: ST.custom, profiles: ST.profiles, prof: ST.prof });
  renderChanSum();
  if (sync && FB.api && FB.api.saveMeta && S.user) { clearTimeout(saveST.t); saveST.t = setTimeout(() => FB.api.saveMeta({ profiles: ST.profiles, prof: ST.prof }).catch(() => {}), 800); }
}
function renderChanSum() {
  const p = prof(), d = p.days.length ? [...p.days].sort().map(i => DAYS[i]).join(', ') + ' at ' + hr(p.hour, true) : 'No schedule yet';
  $('#stChanSum').textContent = (p.chan ? p.chan + '. ' : '') + d;
  $$('#stDays button').forEach(b => b.classList.toggle('on', p.days.includes(+b.dataset.d)));
  const wrap = $('#stProfWrap'), max = maxProfiles();
  wrap.hidden = max < 2;
  if (max >= 2) $('#stProfile').innerHTML = ST.profiles.map((x, i) => `<option value="${x.id}"${x.id === ST.prof ? ' selected' : ''}>${esc(x.chan || 'Profile ' + (i + 1))}</option>`).join('') + (ST.profiles.length < max ? '<option value="new">Add a channel profile</option>' : '');
}
const hashesOf = v => [...new Set(((v.title || '') + ' ' + (v.desc || '')).match(/#[\p{L}\p{N}_]+/gu) || [])];
function setSeed(v) {
  ST.seed = v ? { id: v.id, title: v.title, ch: v.ch, thumb: v.thumb, tags: (v.tags || []).slice(0, 80), hashtags: hashesOf(v).slice(0, 15), views: v.views, ratio: v.ratio, isShort: v.isShort, desc: (v.desc || '').slice(0, 1500) } : null;
  LS.set('seed', ST.seed); renderSeed();
}
function renderSeed() {
  const s = ST.seed, n = ($('#stNiche') || {}).value || '';
  if (s && n.trim() && !seedFits(s, n)) { $('#stSeed').innerHTML = `<div class="seed off"><img src="${esc(s.thumb)}" alt=""><div><span>Not used for “${esc(n.trim())}”: this video is from a different niche</span><b>${esc(s.title)}</b></div><button type="button" class="btn sm ghost" data-act="clear-seed">Remove</button></div>`; return; }
  $('#stSeed').innerHTML = s ? `<div class="seed"><img src="${esc(s.thumb)}" alt=""><div><span>Building on this video: same theme, tags and hashtags</span><b>${esc(s.title)}</b><span>${esc(s.ch)}, ${esc(num(s.views))} views</span></div><button type="button" class="ib" data-act="clear-seed" aria-label="Remove the inspiration video">${ic('x')}</button></div>`
    : '<p class="note">Tip: tap “Use in Studio” on any breakout video to build on it.</p>';
}
function deriveNiche(v) {
  const chName = (v.ch || '').toLowerCase(), tt = new Set(tok(v.title));
  const hashes = ((v.title + ' ' + (v.desc || '')).match(/#[\p{L}\p{N}_]+/gu) || []).map(h => h.slice(1).toLowerCase());
  const cands = [...(v.tags || []).map(t => t.toLowerCase().trim()), ...hashes]
    .filter(t => t && t.length <= 30 && t.split(' ').length <= 3 && !/^shorts?$|^viral$|^fyp$|^trending$/.test(t) && !(chName && (chName.includes(t) || t.includes(chName))));
  let best = null, bs = -1;
  cands.forEach((t, i) => { const w = t.split(' '); const s = w.filter(x => tt.has(x)).length * 2 + (w.length === 2 ? 1 : 0) + Math.max(0, (10 - i) / 10); if (s > bs) { bs = s; best = t; } });
  if (best) return best;
  return tok(v.title).filter(w => !STOP.has(w) && !/^\d+$/.test(w)).slice(0, 2).join(' ') || 'animation';
}
async function nicheFor(v) {
  const k = 'niche:' + v.id, c = LS.get(k, null); if (c) return c;
  let n = deriveNiche(v);
  if (aiReady()) { try { const x = await aiNiche(v); if (x) n = x; } catch {} }
  lsKeep('niche', k, n, 40); return n;
}
const subjectOf = HLE.subjectOf;
function seedTerms(seed, niche) {
  const nw = new Set(tok(niche)), t = tok(seed.title.replace(/#[\p{L}\p{N}_]+/gu, ' ')).filter(w => !STOP.has(w)), out = [];
  t.forEach((x, i) => { const y = t[i + 1]; if (y && !nw.has(x) && !nw.has(y)) out.push(x + ' ' + y); });
  t.forEach(x => { if (!nw.has(x) && x.length > 3 && !/^\d+$/.test(x)) out.push(x); });
  return out;
}
// A "Use in Studio" video only shapes packs for its own niche. Without this its tags and hashtags leaked into
// every later pack (a Murder Drones video's hashtags showing up on stickman packs).
function seedFits(seed, niche) {
  if (!seed || !niche) return false;
  const words = tok(niche).filter(w => !STOP.has(w) && !GENERIC.has(w) && w.length > 2);
  if (!words.length) return false;
  const hay = new Set(tok([seed.title, (seed.desc || '').slice(0, 400), (seed.tags || []).join(' '), (seed.hashtags || []).map(h => h.slice(1)).join(' ')].join(' ')));
  return words.some(w => hay.has(w));
}
function context(scan, fmt, niche) {
  const A = scan ? analyze(scan) : null, FA = A ? A.F[fmt] : null, p = prof();
  const seed = seedFits(ST.seed, niche) ? ST.seed : null, subject = subjectOf(niche), sw = new Set(tok(subject));
  const kws = A ? A.kw.map(k => k.t) : [];
  const nw = new Set(tok(niche)), chw = new Set(seed ? tok(seed.ch) : []);
  const cands = [...(seed ? seedTerms(seed, niche) : []), ...kws, ...(seed ? (seed.tags || []).map(g => g.toLowerCase()) : [])];
  const hot = [], squash = x => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const chans = new Set(scan ? scan.videos.map(v => squash(v.ch)) : []); if (seed) chans.add(squash(seed.ch));
  for (const c of cands) {
    const w = tok(c);
    if (!w.length || w.length > 3 || w.some(x => sw.has(x) || nw.has(x) || chw.has(x) || GENERIC.has(x)) || w.every(x => STOP.has(x)) || w.some(x => /^\d+$/.test(x))) continue;
    if (chans.has(squash(c))) continue;
    if (!hot.some(h => squash(h) === squash(c) || squash(h).includes(squash(c)) || squash(c).includes(squash(h)))) hot.push(tcase(w.join(' ')));
    if (hot.length >= 8) break;
  }
  return {
    niche, fmt, seed, subject, hot, kws, pats: FA ? FA.pats : (seed ? patterns([{ ...seed, vph: 1 }]) : []),
    bo: FA ? FA.bo.slice(0, 5) : [], mv: FA ? FA.mv : 0, slots: FA && FA.heat.best.length ? FA.heat.best : A ? A.F.all.heat.best : [], n: FA ? FA.list.length : 0, scanAt: scan ? scan.at : null,
    style: ST.style, custom: $('#stCustom').value.trim(), tool: ST.tool, make: ST.make, notes: $('#stNotes').value.trim(),
    trend: FA ? FA.trend.filter(v => v.ageH <= 24 * 28).slice(0, 8) : [], chan: (p.chan || niche).trim(), days: [...p.days], hour: p.hour
  };
}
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
  if (hs.length) { base.hashtags = hs.slice(0, 5); base.description = base.description.replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '').trimEnd() + '\n\n' + base.hashtags.join(' '); }
}
// Rewrites a pack's tags and hashtags from its own niche (the fix for packs that picked up another video's).
async function redoTags(p, quiet) {
  const scan = SCAN && SCAN.q.toLowerCase() === p.niche.toLowerCase() && Date.now() - SCAN.at < 6 * 36e5 ? SCAN : await getScan(p.niche, 30, false);
  const f = formula(context(scan, p.fmt, p.niche));
  const description = (p.description || '').replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '').trimEnd() + '\n\n' + f.hashtags.join(' ');
  const patch = { tags: f.tags, hashtags: f.hashtags, description, seedId: null };
  const live = ST.packs.find(x => x.id === p.id); if (live) { Object.assign(live, patch); LS.set('packs', ST.packs); }
  if (SAVED.some(x => x.id === p.id)) await updatePack(p.id, patch); else Object.assign(p, patch);
  if (!quiet) { renderPacks(); toast('Tags and hashtags redone for ' + p.niche); }
}
// Turns a research context and a written idea (Gemini or the template engine) into a pack.
function buildPack(c, base, { mode, at = Date.now(), slot = null, warn = '', id }) {
  if (c.seed) themeToSeed(base, c);
  const p = {
    id: id || at + '-' + c.fmt, at, niche: c.niche, fmt: c.fmt, style: c.style, tool: c.tool, make: c.make || 'ai', mode, seedId: c.seed ? c.seed.id : null, engine: mode === 'ai' ? aiName() : '',
    seed: c.seed ? { id: c.seed.id, title: c.seed.title, ch: c.seed.ch, thumb: c.seed.thumb } : null,
    idea: base.idea, titles: base.titles, description: base.description, tags: base.tags, hashtags: base.hashtags, thumbText: base.thumbText,
    trendTag: base.trendTag, trend: base.trend, onNiche: base.onNiche, nicheNote: base.nicheNote, hookPlan: base.hookPlan || [], thumbs: base.thumbs || [],
    endScreen: base.endScreen || '', shortsCuts: c.fmt === 'long' ? (base.shortsCuts || []) : [], chan: c.chan,
    times: c.slots.map(s => ({ label: `${DAYS[s.d]} ${blk(s.b, true)}`, next: fmtWhen(nextSlot(s.d, s.b)), avg: s.avg, n: s.n })),
    slot, postAt: slot ? slot.at : null, status: 'idea', n: c.n, warn, tz: TZ,
    learned: base.learned || null, forecast: base.forecast || null, nicheLearning: base.nicheLearning || null, ch: (base.learned && base.learned.channelId) || null
  };
  p.prompt = HLE.buildPrompt(p, c);
  const nk = 'names:' + c.niche.toLowerCase() + '|' + c.fmt, names = LS.get(nk, []);
  p.num = LS.get('count:' + nk, 0) + 1; LS.set('count:' + nk, p.num);
  LS.set(nk, [p.idea.name, ...names.filter(x => x !== p.idea.name)].slice(0, 20));
  return p;
}
function packCost() {
  const n = ST.fmt === 'both' ? 2 : 1;
  if (!aiReady() || !$('#stAi').checked) return 'Built from templates, no AI.';
  if (unlimited()) return '';
  const l = left('packs');
  return l < n ? 'No AI packs left this month.' : `Uses ${n} of your ${l} AI pack${l === 1 ? '' : 's'} left.`;
}
function syncCost() { $('#stCost').textContent = packCost(); }

async function generate() {
  saveST();
  const out = $('#studioOut');
  let niche = $('#stNiche').value.trim();
  if (!niche && ST.seed) { niche = deriveNiche(ST.seed); $('#stNiche').value = niche; }
  if (!niche) { toast('Add a niche first'); $('#stNiche').focus(); return; }
  const btn = $('#stGo'); btn.disabled = true; ST.savedView = false;
  ST.fromIdeas = !!(ST.angle && ST.fromIdeas);
  const angle = ST.angle || undefined, ideaTitle = ST.ideaTitle, forCh = ST.forCh || (homeChannels().length > 1 ? curCh().id : undefined); ST.angle = ST.ideaTitle = ST.forCh = null; // set by a Home or Studio idea
  $$('[data-act=regen]').forEach(b => b.disabled = true);
  try {
    out.innerHTML = `<p class="status"><span class="spin"></span>Reading the “${esc(niche)}” niche…</p>`;
    let scan = null, warn = '';
    try { scan = SCAN && SCAN.q.toLowerCase() === niche.toLowerCase() && Date.now() - SCAN.at < 6 * 36e5 ? SCAN : await runScan(niche); }
    catch (e) { warn = `Couldn't load niche data (${e.message}). This pack is built from the inspiration video only, with no post times.`; }
    const fmts = ST.fmt === 'both' ? ['short', 'long'] : [ST.fmt];
    const ctxs = fmts.map(f => context(scan, f, niche));
    let ai = null, mode = 'formula';
    if (aiReady() && $('#stAi').checked) {
      out.innerHTML = `<p class="status"><span class="spin"></span>${esc(aiName())} is writing your pack…</p>`;
      const past = ctxs.flatMap(c => LS.get('names:' + c.niche.toLowerCase() + '|' + c.fmt, [])).slice(0, 15);
      try { ai = await aiPacks(ctxs, past, angle, forCh); mode = 'ai'; }
      catch (e) { if (e.status === 402) { out.innerHTML = ''; return; } warn += (warn ? ' ' : '') + `${aiName()} couldn't write this one (${e.message}), so the template engine was used.`; }
    }
    const at = Date.now(), prevView = ST.view, prevLen = ST.packs.length;
    ST.packs = ctxs.map(c => {
      const g = (ai && (ai.find(p => p.format === c.fmt) || ai[ctxs.indexOf(c)])) || null;
      let base = g && g.titles.length && g.idea.name ? g : formula(c);
      const byAi = !!g && base === g; // decided before the idea's title is pinned, which copies the object
      if (ideaTitle) base = { ...base, titles: [ideaTitle, ...base.titles.filter(t => t !== ideaTitle)].slice(0, 5) };
      return buildPack(c, base, { mode: byAi ? mode : 'formula', at, slot: bookSlot(c), warn, id: at + '-' + c.fmt });
    });
    ST.view = Math.min(prevLen === fmts.length ? prevView : 0, fmts.length - 1); LS.set('packs', ST.packs);
    renderPacks(true);
    if (innerWidth < 1100) out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast(ST.packs.length > 1 ? 'New Shorts and longform packs' : 'New pack written');
  } catch (e) {
    out.innerHTML = `<div class="err">Something went wrong: ${esc(e.message)}</div>`;
  } finally { btn.disabled = false; btn.textContent = 'Generate pack'; syncCost(); }
}

const packText = p => packText0(p) + (p.script && !p.script.outline ? '\n\nSCRIPT\n' + scriptText(p.script) : '');
const packText0 = p => `IDEA: ${p.idea.name}${p.trendTag ? ` [${p.trendTag}]` : ''}\n${p.idea.logline}${p.trend ? `\nWHY NOW: ${p.trend}` : ''}${p.nicheNote ? `\nNICHE: ${p.nicheNote}` : ''}\n\nHOOK: ${p.idea.hook}${(p.hookPlan || []).length ? `\n\nOPENING:\n${p.hookPlan.map((b, i) => `${i + 1}. ${b}`).join('\n')}` : ''}${p.endScreen ? `\n\nEND SCREEN: ${p.endScreen}` : ''}${(p.shortsCuts || []).length ? `\n\n3 SHORTS TO CUT:\n${p.shortsCuts.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : ''}\n\nBEATS:\n${p.idea.beats.map((b, i) => `${i + 1}. ${b}`).join('\n')}\n\nTITLES:\n${p.titles.map(t => '- ' + t).join('\n')}\n\nDESCRIPTION:\n${p.description}\n\nTAGS:\n${p.tags.join(', ')}\n\nHASHTAGS: ${p.hashtags.join(' ')}\n\nTHUMBNAIL TEXT: ${p.thumbText}\n\nPOST THIS IDEA: ${p.postAt ? fmtWhen(p.postAt) + ' (' + TZ + ')' : p.slot ? p.slot.when : 'not scheduled'}\n\nBEST WINDOWS:\n${(p.times || []).map(t => `- ${t.label} (next: ${t.next})`).join('\n') || '- no data'}\n\nBUILD PROMPT:\n${p.prompt}`;
const LONG_SEC = 9 * 60;
const BENCH_ROWS = [['Retention under 30%', 'Hook, pacing or structure', 'Rework the first 60 seconds, cut slow parts, add open loops'], ['Click-through under 5% at scale', 'Packaging', 'New title and thumbnail angle'], ['Good retention and click-through, few impressions', 'Topic isn\'t current', 'Tie the next video to a trend'], ['Dies right after the subscriber burst', 'Audience mismatch', 'Get back to your one topic']];
function benchHTML(p) {
  if (p.fmt === 'short') return `<p style="margin:0 0 8px">The 10-minute retention numbers don't apply to Shorts. What decides growth here: riding a current trend, staying on your one topic and posting on schedule.</p><p class="note" style="margin:0">Check it at 2 to 6 hours, 48 hours and 7 days. If it dies right after the first burst, the topic drifted from your channel. If views are flat, the next Short needs a current trend.</p>`;
  return `<div class="bench"><div><b>${clock(LONG_SEC * 0.3)}+</b><span>minimum average view duration (30%)</span></div><div><b>${clock(LONG_SEC * 0.35)}–${clock(LONG_SEC * 0.4)}</b><span>where YouTube keeps pushing it (35–40%)</span></div><div><b>5–10%</b><span>click-through to hold around 100K impressions</span></div></div>
    <p class="note" style="margin:12px 0 6px">For a video of about 9 minutes. Click-through starts high with subscribers and drops as impressions widen; that drop is normal. Check at 2 to 6 hours, 48 hours and 7 days:</p>
    <table class="mini"><thead><tr><th>If you see</th><th>Likely cause</th><th>Fix</th></tr></thead><tbody>${BENCH_ROWS.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function checklistItems(p) {
  const tw = new Set(tok((p.titles || []).join(' ')));
  const overlap = tok(p.thumbText || '').filter(w => w.length > 3 && tw.has(w));
  return [
    ['Trend', p.trendTag !== 'EVERGREEN', p.trendTag === 'EVERGREEN' ? 'Evergreen on purpose. Most uploads should ride a trend when growth is the goal.' : 'Tied to something people in this niche care about now.'],
    ['Niche', p.onNiche !== false, p.onNiche === false ? 'Drifts from your channel topic: ' + (p.nicheNote || 'rework it or post it elsewhere.') : (p.nicheNote || 'Matches your one topic in every signal.')],
    ['Cadence', !!(p.slot && p.slot.cadence), p.slot && p.slot.cadence ? `Lands on your schedule (${p.slot.label.replace('Your schedule: ', '')})${p.fmt === 'long' ? ', with 3 Shorts cut from it' : ''}.` : 'Set your upload days under “Your channel” so every idea lands on a fixed schedule.'],
    ['Benchmarks', true, p.fmt === 'long' ? `Retention ${clock(LONG_SEC * 0.3)}+ and click-through 5–10% targets set.` : 'Shorts: trend, topic and schedule decide growth.'],
    ['Packaging', !overlap.length && (p.hookPlan || []).length > 0, overlap.length ? `Cover text repeats “${overlap.join(', ')}” from the title. The thumbnail should show, the title explain.` : 'The thumbnail shows it, the title explains it, and the hook follows the template.'],
    ['Patience', true, 'Judge it on retention and click-through, not on how one upload did.']
  ];
}
const STATUS = [['idea', 'Idea'], ['scripted', 'Scripted'], ['made', 'Made'], ['scheduled', 'Scheduled'], ['posted', 'Posted']];
// What the pack was built from: this account's channel learning and the niche learning from public videos.
function learnedNote(p) {
  const l = p.learned, nl = p.nicheLearning; if (!l && !nl) return '';
  const lim = l ? [`titles under ${l.titleMax} characters`, l.tags ? `${l.tags.min} to ${l.tags.max} tags` : ''].filter(Boolean).join(', ') : '';
  return `<p class="learnline">${l ? `Built from what HookLine learned from <b>${esc(l.channel)}</b> (${esc(lim)})` : ''}${l && nl ? ' and ' : nl ? 'Built from ' : ''}${nl ? `what works across ${esc(nl.label)} (${esc(num(nl.videos))} public videos)` : ''}.${p.forecast ? ` Forecast: about <b>${esc(fx(p.forecast.mult))}</b> your typical views${(p.forecast.why || []).length ? `, mostly from ${esc(p.forecast.why.slice(0, 2).join(' and '))}` : ''}.` : ''}</p>`;
}
function packHTML(p, saved) {
  const blk2 = (title, body, copyText, extra = '') => `<section class="blk"><header><h3>${title}</h3>${extra}${copyText != null ? `<button class="btn sm" data-act="copy" data-c="${clip(copyText)}">${ic('copy')}Copy</button>` : ''}</header>${body}</section>`;
  const tagStr = p.tags.join(', '), isSaved = saved || SAVED.some(x => x.id === p.id);
  const engine = p.mode === 'gemini' || p.mode === 'ai' || p.mode === 'claude' ? `Written by <b>${esc(p.engine || (p.mode === 'claude' ? 'Claude' : 'Gemini'))}</b>${p.source === 'connector' ? ' through an AI connection' : ''}` : 'Template engine';
  return `<div class="pack">
    ${p.warn ? `<div class="err">${esc(p.warn)}</div>` : ''}
    ${saved ? `<section class="blk"><header><h3>When to post</h3><a class="btn sm ghost" href="#saved">Back to Saved</a></header><div class="planbar">
      <label>Post at (${esc(TZ)})<input type="datetime-local" data-plan-at="${esc(p.id)}" value="${p.postAt ? toLocalInput(p.postAt) : ''}"></label></div></section>` : ''}
    <section class="blk idea"><header><h3>${p.fmt === 'short' ? 'Short' : 'Longform'}${p.num ? ' idea ' + p.num : ''} for ${esc(p.niche)}</h3><span class="engine">${engine}${p.n ? `, from ${p.n} videos` : ''}</span></header>
      ${p.mode === 'formula' ? `<p class="note" style="margin:0 0 6px">Built from templates filled with the niche's hot topics, not AI.</p>` : ''}
      ${p.trendTag ? `<div class="badges"><span class="badge ${p.trendTag === 'EVERGREEN' ? '' : 'trend'}">${p.trendTag === 'EVERGREEN' ? 'Evergreen' : 'Trend'}</span><span class="badge ${p.onNiche === false ? 'off' : 'on'}">${p.onNiche === false ? 'Off topic' : 'On topic'}</span>${p.chan ? `<span class="badge">${esc(p.chan)}</span>` : ''}</div>` : ''}
      <h2>${esc(p.idea.name)}</h2><p class="log">${esc(p.idea.logline)}</p>
      ${learnedNote(p)}
      ${p.trend ? `<p class="trendline"><b>Why now:</b> ${esc(p.trend)}</p>` : ''}
      <div class="hook"><b>Hook:</b> ${esc(p.idea.hook)}</div>
      ${(p.hookPlan || []).length ? `<h3 class="sub">${p.fmt === 'short' ? 'First 3 seconds' : 'First 60 seconds'}</h3><ol class="beats">${p.hookPlan.map(b => `<li>${esc(b)}</li>`).join('')}</ol>` : ''}
      <h3 class="sub">Beats</h3><ol class="beats">${p.idea.beats.map(b => `<li>${esc(b)}</li>`).join('')}</ol>
      ${p.endScreen ? `<p class="trendline"><b>End screen:</b> ${esc(p.endScreen)}</p>` : ''}</section>
    ${p.make === 'film' ? scriptBlock(p) : ''}
    ${blk2('Titles', `<div class="titles">${p.titles.map(t => `<div class="trow"><span>${esc(t)}<small>${[...t].length} characters</small></span><button class="btn sm" data-act="copy" data-c="${clip(t)}">Copy</button></div>`).join('')}</div>`, null)}
    ${blk2('Description', `<pre class="txt">${esc(p.description)}</pre>`, p.description)}
    ${blk2(`Tags, ${tagStr.length} of 500 characters`, `<div class="tags">${p.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>`, tagStr)}
    <div class="two">${blk2('Hashtags', `<div class="tags">${p.hashtags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div><button class="btn sm ghost redo" data-act="redo-tags" data-id="${esc(p.id)}">${ic('refresh')}Redo tags and hashtags for “${esc(p.niche)}”</button>`, p.hashtags.join(' '))}
    ${blk2('Thumbnail', `<p class="thumbtext">${esc(p.thumbText)}</p>${(p.thumbs || []).map((t, i) => `<p class="note" style="margin:4px 0 0"><b>Concept ${i + 1}:</b> ${esc(t.visual)}${t.text && t.text !== p.thumbText ? `, text “${esc(t.text)}”` : ''}</p>`).join('')}`, p.thumbText)}</div>
    ${(p.shortsCuts || []).length ? blk2('3 Shorts to cut from this video', `<ol class="beats">${p.shortsCuts.map(x => `<li>${esc(x)}</li>`).join('')}</ol><p class="note" style="margin:6px 0 0">Spread them across the week to keep your cadence.</p>`, p.shortsCuts.map((x, i) => `${i + 1}. ${x}`).join('\n')) : ''}
    ${blk2(`Post time, ${esc(TZ)}`, (p.postAt || p.slot ? `<div class="postnow"><span>Post this idea</span><b>${esc(p.postAt ? fmtWhen(p.postAt) : p.slot.when)}</b>${p.slot ? `<small>${p.slot.cadence ? `The next open slot on your upload schedule.${p.slot.hit ? ` It's also one of this niche's best windows (${p.slot.avg.toFixed(1)}× median speed).` : ''}` : `${esc(p.slot.label)} is one of this niche's best windows (${p.slot.avg.toFixed(1)}× median speed). Set your upload days under “Your channel” to post on a fixed schedule.`}</small>` : ''}</div><h3 class="sub">Best windows in this niche</h3>` : '') + ((p.times || []).length ? '<div class="slots">' + p.times.map((t, i) => `<div class="slot"><span class="n">${i + 1}</span><div><b>${esc(t.label)}</b><span>Next: ${esc(t.next)}. ${t.avg.toFixed(1)}× median speed from ${t.n} video${t.n > 1 ? 's' : ''}</span></div></div>`).join('') + '</div>' : '<p class="note">No niche data, so no post times. Scan the niche and generate again.</p>'), p.postAt ? fmtWhen(p.postAt) : p.slot ? p.slot.when : null)}
    ${blk2('Benchmarks to check after upload', benchHTML(p), null)}
    ${p.make === 'film' ? '' : blk2(`Build prompt for ${esc({ claude: 'Claude', chatgpt: 'ChatGPT', video: 'a video AI', other: 'your AI tool' }[p.tool] || 'AI')}`, `<pre class="txt prompt">${esc(p.prompt)}</pre>`, p.prompt)}
    ${p.make === 'film' ? '' : scriptBlock(p)}
    ${p.trendTag ? blk2('Growth checklist', `<ul class="checklist">${checklistItems(p).map(([k, ok, note]) => `<li class="${ok ? 'ok' : 'warn'}">${ic(ok ? 'check' : 'alert')}<b>${k}</b><span>${esc(note)}</span></li>`).join('')}</ul>`, null) : ''}
    <div class="pack-acts">${saved ? '' : `<button class="btn" data-act="regen">${ic('refresh')}New idea</button>`}<button class="btn" data-act="copy" data-c="${clip(packText(p))}">${ic('copy')}Copy whole pack</button>${saved ? `${S.mode === 'server' ? `<button class="btn pri" data-act="pack-upload" data-id="${esc(p.id)}">${ic('upload')}${p.youtube && p.youtube.videoId ? 'Upload again' : 'Upload to YouTube'}</button>` : ''}<button class="btn danger" data-act="del-saved" data-id="${esc(p.id)}">${ic('trash')}Delete</button>` : `<button class="btn pri" data-act="save-pack" data-id="${esc(p.id)}"${isSaved ? ' disabled' : ''}>${isSaved ? 'Saved' : 'Save pack'}</button>`}</div>
  </div>`;
}
function renderPacks(fresh) {
  const o = $('#studioOut');
  if (!ST.packs.length) { $('#stGo').classList.add('pri'); o.innerHTML = `<div class="out-empty"><h3>Your pack shows up here</h3><p>Pick a niche and press Generate pack, or Suggest ideas to see what's working first. HookLine reads the niche first, so the idea rides what's working this week.</p></div>`; return; }
  const p = ST.packs[Math.min(ST.view, ST.packs.length - 1)];
  $('#stGo').classList.toggle('pri', ST.savedView); // once a pack is showing, Save pack is the one main action
  o.innerHTML = (ST.fromIdeas && ST.ideas && !ST.savedView ? `<button class="btn sm ghost back-ideas" data-act="st-ideas">${ic('back')}Back to the ideas</button>` : '') + (ST.packs.length > 1 ? `<div class="seg" style="margin-bottom:12px" role="tablist">${ST.packs.map((x, i) => `<button role="tab" aria-selected="${i === ST.view}" data-act="pack-tab" data-i="${i}" class="${i === ST.view ? 'on' : ''}">${x.fmt === 'short' ? 'Shorts pack' : 'Longform pack'}</button>`).join('')}</div>` : '') + packHTML(p, ST.savedView);
  if (fresh) $$('#studioOut .blk').forEach((b, i) => { b.style.animationDelay = Math.min(i, 8) * 30 + 'ms'; b.classList.add('fresh'); });
}
function syncStudioForm() {
  $('#stHour').innerHTML = [...Array(24)].map((_, h) => `<option value="${h}">${hr(h, true)}</option>`).join('');
  const p = prof();
  $('#stNiche').value = ST.niche || '';
  syncFmt();
  syncMake(); $('#stStyle').value = ST.style; $('#stTool').value = ST.tool; $('#stCustom').value = ST.custom || '';
  $('#stChan').value = p.chan || ''; $('#stHour').value = String(p.hour ?? 18); renderChanSum();
  if (!p.chan && !p.days.length) $('#stChanBox').open = true;
  $('#stCustomWrap').hidden = ST.style !== 'custom';
  syncAiToggle(); renderSeed();
}
function syncFmt() { $$('#stFmt button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.f === ST.fmt))); syncCost(); }
function syncAiToggle() {
  $('#stAiWrap').hidden = !aiReady(); syncSuggest();
  $('#stAiLabel').textContent = `Write it with ${aiName()}`;
  syncCost();
}
