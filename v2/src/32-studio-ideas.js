
/* ---------- studio: how you make videos, idea suggestions, and scripts ---------- */
// The Studio works for every kind of channel. AI channels get build prompts for their tools; channels that
// film, voice or record their own videos get a read-aloud script and a shot list instead.
const STYLE_SETS = {
  ai: [['match', 'Match the video or niche'], ['stickman', 'Stickman animation'], ['3d', '3D animation'], ['aivideo', 'AI video (Veo, Kling, Sora)'], ['voxel', 'Blocky voxel animation'], ['asmr', 'ASMR and satisfying'], ['faceless', 'Faceless narration'], ['custom', 'Custom']],
  film: [['match', 'Match what works in the niche'], ['talking', 'Talking to camera'], ['voiceover', 'My voiceover over footage'], ['tutorial', 'Tutorial or screen recording'], ['vlog', 'Vlog'], ['gaming', 'Gameplay with commentary'], ['review', 'Review or unboxing'], ['podcast', 'Podcast or interview clips'], ['cooking', 'Cooking, crafts or DIY'], ['custom', 'Custom']]
};
const canIdeas = () => S.mode === 'server' ? hasFeat('ideas') : aiReady();
const canScript = () => S.mode === 'server' ? hasFeat('script') : aiReady();

function syncMake() {
  const set = STYLE_SETS[ST.make === 'film' ? 'film' : 'ai'];
  if (!set.some(([v]) => v === ST.style)) ST.style = 'match';
  $('#stStyle').innerHTML = set.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('#stStyle').value = ST.style;
  $$('#stMake button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.m === (ST.make || 'ai'))));
  $('#stToolWrap').hidden = ST.make === 'film';
  $('#stCustomWrap').hidden = ST.style !== 'custom';
  syncSuggest();
}
function syncSuggest() {
  const w = $('#stSugWrap'); if (!w) return;
  w.hidden = !canIdeas();
  const mine = $('#stIdea').value.trim();
  $('#stSuggest').innerHTML = `${ic('studio')}${mine ? 'Check my idea' : 'Suggest ideas'}`;
  $('#stSugNote').textContent = (mine ? 'Checks it against the niche\'s breakouts and trends.' : 'From the niche\'s breakouts and trends right now.') + (unlimited() || S.mode !== 'server' ? '' : ` Uses 1 AI brief (${Math.max(0, left('insights'))} left).`);
}

/* ---------- idea suggestions ---------- */
// The post time HookLine recommends for a format: the next open slot on the creator's schedule, otherwise
// the niche's fastest window from the scan.
function recTime(c) {
  const s = bookSlot(c, true);
  if (!s) return null;
  return { when: s.when, why: s.cadence ? `your next upload slot${s.hit ? `, and one of this niche's best windows (${s.avg.toFixed(1)}× usual speed)` : ''}` : `${s.label} is when this niche's videos grow fastest (${s.avg.toFixed(1)}× usual speed${s.n ? `, ${s.n} video${s.n === 1 ? '' : 's'}` : ''})` };
}
async function suggestIdeas() {
  saveST(); syncSuggest();
  const out = $('#studioOut'), btn = $('#stSuggest');
  let niche = $('#stNiche').value.trim();
  if (!niche && ST.seed) { niche = deriveNiche(ST.seed); $('#stNiche').value = niche; }
  if (!niche) { toast('Add a niche first'); $('#stNiche').focus(); return; }
  const mine = $('#stIdea').value.trim();
  btn.disabled = true;
  try {
    out.innerHTML = `<p class="status"><span class="spin"></span>Reading the “${esc(niche)}” niche…</p>`;
    const scan = SCAN && SCAN.q.toLowerCase() === niche.toLowerCase() && Date.now() - SCAN.at < 6 * 36e5 ? SCAN : await runScan(niche);
    const ctxs = ['short', 'long'].map(f => context(scan, f, niche));
    out.innerHTML = `<p class="status"><span class="spin"></span>${mine ? 'Checking your idea against' : 'Finding ideas in'} what's breaking out…</p>`;
    const past = ctxs.flatMap(c => LS.get('names:' + c.niche.toLowerCase() + '|' + c.fmt, [])).slice(0, 15);
    const r = await aiIdeas(ctxs, mine, past);
    ST.ideas = { niche, mine, at: Date.now(), n: ctxs[0].n + ctxs[1].n, ...r }; LS.set('ideas', ST.ideas);
    renderIdeas(true);
    if (innerWidth < 1100) out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    if (e.status === 402) { out.innerHTML = ''; return; }
    out.innerHTML = `<div class="err">${esc(e.message)}</div>`;
  } finally { btn.disabled = false; syncSuggest(); refreshMe().then(renderUsage); }
}
const VERDICT = { strong: ['Strong idea', 'on'], promising: ['Promising, with changes', 'trend'], weak: ['Needs a different angle', 'off'] };
function renderIdeas(fresh) {
  const o = $('#studioOut'), I = ST.ideas; if (!I) return renderPacks();
  const scan = SCAN && SCAN.q.toLowerCase() === I.niche.toLowerCase() ? SCAN : null;
  const ctx = f => scan ? context(scan, f, I.niche) : null;
  const v = VERDICT[I.verdict];
  const head = `<section class="blk"><header><h3>${I.mine ? 'Your idea, checked' : 'Ideas for ' + esc(I.niche)}</h3><span class="note">From ${esc(num(I.n))} videos in the niche, ${esc(since((Date.now() - I.at) / 36e5))}</span></header>
    ${I.mine ? `<p class="mine">“${esc(I.mine)}”</p>${v ? `<div class="badges"><span class="badge ${v[1]}">${v[0]}</span></div>` : ''}${I.summary ? `<p style="margin:8px 0 0">${esc(I.summary)}</p>` : ''}
      ${I.evidence.length ? `<h3 class="sub">What the data says</h3><ul class="ev">${I.evidence.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${I.risks.length ? `<h3 class="sub">Watch out for</h3><ul class="ev">${I.risks.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`
      : '<p class="note" style="margin:0">Each one rides something working in the niche right now. Build a pack from the one you like.</p>'}</section>`;
  const cards = I.ideas.map((x, i) => {
    const c = ctx(x.format), t = c ? recTime(c) : null;
    return `<section class="blk st-idea"><div class="badges"><span class="badge">${x.format === 'long' ? 'Longform' : 'Short'}</span><span class="badge ${x.trendTag === 'EVERGREEN' ? '' : 'trend'}">${x.trendTag === 'EVERGREEN' ? 'Evergreen' : 'Trend'}</span>${I.mine && i === 0 ? '<span class="badge on">Your idea, sharpened</span>' : ''}</div>
      <h3 class="st-t">${esc(x.title)}</h3>
      ${x.angle ? `<p class="st-a">${esc(x.angle)}</p>` : ''}
      ${x.hook ? `<p class="st-h"><b>Opening:</b> “${esc(x.hook)}”</p>` : ''}
      ${x.why ? `<p class="note st-w"><b>Why now:</b> ${esc(x.why)}</p>` : ''}
      ${t ? `<p class="st-time">${ic('cal')}<span><b>Post it ${esc(t.when)}</b><small>${esc(t.why)}</small></span></p>` : ''}
      <div class="row"><button class="btn sm pri" data-act="st-build" data-i="${i}">Build pack</button><button class="btn sm ghost" data-act="copy" data-c="${clip(x.title)}">${ic('copy')}Copy title</button></div></section>`;
  }).join('');
  o.innerHTML = `<div class="pack">${head}${cards}<div class="pack-acts"><button class="btn" data-act="st-suggest">${ic('refresh')}${I.mine ? 'Check again' : 'More ideas'}</button>${ST.packs.length ? '<button class="btn ghost" data-act="st-packs">Back to your pack</button>' : ''}</div></div>`;
  $('#stGo').classList.remove('pri');
  if (fresh) $$('#studioOut .blk').forEach((b, i) => { b.style.animationDelay = Math.min(i, 8) * 30 + 'ms'; b.classList.add('fresh'); });
}
function buildFromIdea(i) {
  const x = ST.ideas && ST.ideas.ideas[+i]; if (!x) return;
  ST.fmt = x.format; syncFmt();
  ST.angle = `Make this exact video: "${x.title}". What happens: ${x.angle} Opening line: "${x.hook}". Keep the title close to this one.`; ST.ideaTitle = x.title; ST.fromIdeas = true;
  generate();
}

/* ---------- scripts ---------- */
function scriptBlock(p) {
  const sc = p.script, film = p.make === 'film';
  const title = film ? 'Script and shot list' : 'Narration script';
  if (!sc || sc.outline) {
    const can = canScript(), o = HLE.outlineScript(p);
    const btn = can ? `<button class="btn sm pri" data-act="st-script" data-id="${esc(p.id)}">${ic('studio')}Write the script</button>` : '';
    const cost = can && !unlimited() && S.mode === 'server' ? `<span class="note">Uses 1 AI pack (${Math.max(0, left('packs'))} left).</span>` : '';
    if (!film && !can) return '';
    return `<section class="blk"><header><h3>${title}</h3></header>
      <p style="margin:0 0 10px">${film ? 'Word-for-word lines to read, what to film for each part, on-screen text and a shot list grouped by setup.' : 'Voice-over lines timed to the beats, with what to show for each part.'}</p>
      ${can ? `<div class="row">${btn}${cost}</div>` : `<p class="note" style="margin:0 0 8px">Here's the outline to talk through. Full written scripts arrive with HookLine's next server update.</p>${scriptBody(o)}`}</section>`;
  }
  return `<section class="blk"><header><h3>${title}</h3><span class="note">${esc(sc.length)}</span></header>${scriptBody(sc)}
    <div class="row" style="margin-top:12px"><button class="btn sm" data-act="copy" data-c="${clip(scriptText(sc))}">${ic('copy')}Copy script</button><button class="btn sm" data-act="st-read" data-id="${esc(p.id)}">Read it full screen</button>${canScript() ? `<button class="btn sm ghost" data-act="st-script" data-id="${esc(p.id)}">${ic('refresh')}Rewrite</button>` : ''}</div></section>`;
}
function scriptBody(sc) {
  return `<div class="script">${sc.sections.map(x => `<div class="sc-row"><div class="sc-t"><b>${esc(x.part)}</b><span>${esc(x.time)}</span></div><div class="sc-b">
      ${x.say ? `<p class="say">${esc(x.say)}</p>` : ''}${x.show ? `<p class="show"><b>Show:</b> ${esc(x.show)}</p>` : ''}${x.text ? `<p class="show"><b>On screen:</b> “${esc(x.text)}”</p>` : ''}</div></div>`).join('')}</div>
    ${sc.cta ? `<p class="trendline" style="margin-top:12px"><b>Last line:</b> ${esc(sc.cta)}</p>` : ''}
    ${sc.shots.length ? `<h3 class="sub">Shot list</h3><ol class="beats">${sc.shots.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    ${sc.tips.length ? `<h3 class="sub">Tips for this one</h3><ul class="ev">${sc.tips.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`;
}
const scriptText = sc => sc.sections.map(x => `[${x.part}${x.time ? ' · ' + x.time : ''}]\n${x.say}${x.show ? `\n(Show: ${x.show})` : ''}${x.text ? `\n(On screen: ${x.text})` : ''}`).join('\n\n') + (sc.cta ? `\n\n${sc.cta}` : '') + (sc.shots.length ? `\n\nSHOT LIST\n${sc.shots.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : '');
const findPack = id => ST.packs.find(x => x.id === id) || SAVED.find(x => x.id === id);
async function writeScript(id, btn) {
  const p = findPack(id); if (!p) return;
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Writing the script…';
  try {
    const sc = await aiScript(p);
    p.script = sc;
    const live = ST.packs.find(x => x.id === id); if (live) { live.script = sc; LS.set('packs', ST.packs); }
    if (SAVED.some(x => x.id === id)) await updatePack(id, { script: sc });
    renderPacks(); refreshMe().then(renderUsage);
    toast('Script written');
  } catch (e) { if (e.status !== 402) toast(e.message); btn.disabled = false; btn.innerHTML = `${ic('studio')}Write the script`; }
}
function readScript(id) {
  const p = findPack(id); if (!p || !p.script) return;
  openSheet(`<div class="sheet-in"><div class="sheet-hd"><h2>${esc(p.titles?.[0] || p.idea.name)}</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
    <div class="prompter">${p.script.sections.map(x => x.say ? `<p><span>${esc(x.part)}</span>${esc(x.say)}</p>` : '').join('')}${p.script.cta ? `<p><span>Last line</span>${esc(p.script.cta)}</p>` : ''}</div></div>`, { wide: true });
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'st-suggest') suggestIdeas();
  else if (a === 'st-build') buildFromIdea(t.dataset.i);
  else if (a === 'st-packs') renderPacks();
  else if (a === 'st-ideas') renderIdeas();
  else if (a === 'st-script') writeScript(t.dataset.id, t);
  else if (a === 'st-read') readScript(t.dataset.id);
  else if (a === 'redo-tags') { const p = findPack(t.dataset.id); if (p) { t.disabled = true; redoTags(p).catch(e => { if (e.status !== 402) toast(e.message); t.disabled = false; }); } }
});
$('#stMake').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ST.make = b.dataset.m; syncMake(); saveST(); syncCost(); });
$('#stIdea').addEventListener('input', syncSuggest);
$('#stNiche').addEventListener('input', () => renderSeed());
ST.ideas = LS.get('ideas', null);
