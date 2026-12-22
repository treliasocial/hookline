
/* ---------- content calendar: planned packs, scheduled and published YouTube videos, and the AI planner ---------- */
const CAL = { m: (() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d; })(), loading: false, ITEMS: [] };
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const dayKeyL = d => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
const KIND = { plan: 'Planned', sched: 'Scheduled on YouTube', live: 'Published' };

async function loadCalendarData() {
  if (S.mode === 'server') {
    await loadChannels();
    const todo = (CH.list || []).filter(c => c.status !== 'reauth' && !CH.ov[c.id]);
    await Promise.all(todo.map(c => api('/api/youtube/channels/' + encodeURIComponent(c.id)).then(ov => { CH.ov[c.id] = ov; }).catch(() => {})));
  }
}
// One channel at a time, the one picked on Home. CAL.ch 'all' or 'none' overrides it for this visit.
const calCh = () => homeChannels().length > 1 ? CAL.ch || curCh().id : 'all';
const calIn = (items, k) => k === 'all' ? items : items.filter(it => (it.ch || 'none') === k);
function calItems() {
  const now = Date.now(), out = [], byVid = new Map();
  for (const [chId, ov] of Object.entries(CH.ov)) {
    const c = chById(chId);
    for (const v of ov.videos || []) {
      const sched = v.publishAt && Date.parse(v.publishAt) > now;
      const t = sched ? Date.parse(v.publishAt) : v.privacy === 'public' && v.publishedAt ? Date.parse(v.publishedAt) : null;
      if (!t) continue;
      const it = { t, kind: sched ? 'sched' : 'live', title: v.title, fmt: v.isShort ? 'short' : 'long', ch: chId, chTitle: c ? c.title : '', vid: v.id };
      byVid.set(v.id, it); out.push(it);
    }
  }
  for (const p of SAVED) {
    if (!p.postAt) continue;
    const yt = p.youtube && p.youtube.videoId;
    if (yt && byVid.has(yt)) { byVid.get(yt).pack = p.id; continue; }
    out.push({ t: p.postAt, kind: yt ? 'sched' : 'plan', title: (p.titles && p.titles[0]) || (p.idea && p.idea.name) || 'Untitled pack', fmt: p.fmt, pack: p.id, ch: packCh(p), chTitle: (chById(packCh(p)) || {}).title || '' });
  }
  return out.sort((a, b) => a.t - b.t);
}
const calChip = (it, i, long) => `<button class="cal-e is-${it.kind}" data-act="cal-open" data-i="${i}" aria-label="${esc(KIND[it.kind])}: ${esc(it.title)}, ${esc(fmtWhen(it.t))}">
  <span class="tm">${esc(long ? fmtTime(it.t) : hr(new Date(it.t).getHours()))}</span><span class="tt">${esc(it.title)}</span>${long ? `<span class="kd">${esc(KIND[it.kind])}${it.fmt ? ', ' + (it.fmt === 'short' ? 'Short' : 'longform') : ''}${it.chTitle ? ', ' + esc(it.chTitle) : ''}</span>` : ''}</button>`;

async function renderCalendar() {
  const o = $('#calOut'); if (!o) return;
  if (!CAL.loaded && !CAL.loading) {
    CAL.loading = true; o.innerHTML = '<p class="status"><span class="spin"></span>Loading your plan and channels…</p>';
    await loadCalendarData(); CAL.loading = false; CAL.loaded = true;
  }
  const every = calItems(), chs = homeChannels();
  if (CAL.ch === 'none' && !calIn(every, 'none').length) CAL.ch = null;
  const chk = calCh(), items = CAL.ITEMS = calIn(every, chk), m = CAL.m, today = new Date();
  const first = new Date(m), start = new Date(first); start.setDate(1 - (first.getDay() + 6) % 7);
  const last = new Date(m.getFullYear(), m.getMonth() + 1, 0), end = new Date(last); end.setDate(last.getDate() + (7 - (last.getDay() + 6) % 7 - 1));
  const byDay = new Map(); items.forEach((it, i) => { const k = dayKeyL(new Date(it.t)); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(i); });
  const cells = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const ids = byDay.get(dayKeyL(d)) || [], out = d.getMonth() !== m.getMonth();
    cells.push(`<div class="cal-d${out ? ' out' : ''}${sameDay(d, today) ? ' today' : ''}"><span class="dn">${d.getDate()}</span>${ids.slice(0, 3).map(i => calChip(items[i], i)).join('')}${ids.length > 3 ? `<button class="cal-more" data-act="cal-day" data-d="${+d}">${ids.length - 3} more</button>` : ''}</div>`);
  }
  const inMonth = items.map((it, i) => [it, i]).filter(([it]) => { const d = new Date(it.t); return d.getMonth() === m.getMonth() && d.getFullYear() === m.getFullYear(); });
  const agendaDays = []; let lastK = '';
  for (const [it, i] of inMonth) { const k = dayKeyL(new Date(it.t)); if (k !== lastK) { agendaDays.push({ d: it.t, list: [] }); lastK = k; } agendaDays.at(-1).list.push(calChip(it, i, true)); }
  const counts = { plan: 0, sched: 0, live: 0 }; inMonth.forEach(([it]) => counts[it.kind]++);
  const nolinked = S.mode === 'server' && CH.list && !CH.list.length;
  const bad = leakedPacks();
  o.innerHTML = (bad.length ? `<div class="test-note leak">${ic('info')}<p><b>${bad.length} planned pack${bad.length === 1 ? '' : 's'} picked up tags and hashtags from “${esc(ST.seed.title)}”</b>, a video from a different niche. HookLine can redo them from each pack's own niche.</p><button class="btn sm pri" data-act="leak-fix"${CAL.fixing ? ' disabled' : ''}>${CAL.fixing ? '<span class="spin"></span>Fixing…' : 'Fix them'}</button></div>` : '') + `<div class="cal-bar">
      <div class="cal-nav"><button class="ib" data-act="cal-prev" aria-label="Previous month">${ic('back')}</button><h3>${esc(m.toLocaleDateString([], { month: 'long', year: 'numeric' }))}</h3><button class="ib" data-act="cal-next" aria-label="Next month">${ic('chev')}</button>
        <button class="btn sm ghost" data-act="cal-today">Today</button></div>
      <div class="row">${chs.length > 1 ? `<label class="hc-pick"><span class="sr">Channel</span><select id="calCh">${[...chs.map(c => [c.id, c.title]), ...(calIn(every, 'none').length ? [['none', 'No channel yet']] : []), ['all', 'All channels']].map(([v, l]) => `<option value="${esc(v)}"${v === chk ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>` : ''}<button class="btn pri" data-act="cal-plan">${ic('studio')}Plan with AI</button></div></div>
    <div class="cal-key"><span class="ck is-plan">Planned <b class="num">${counts.plan}</b></span><span class="ck is-sched">Scheduled on YouTube <b class="num">${counts.sched}</b></span><span class="ck is-live">Published <b class="num">${counts.live}</b></span>
      ${nolinked ? '<a class="note" href="#channels">Link a YouTube channel to see its uploads here</a>' : ''}</div>
    <div class="panel cal-panel"><div class="cal-grid" role="grid" aria-label="${esc(m.toLocaleDateString([], { month: 'long', year: 'numeric' }))}">
      ${DAYS.map(d => `<div class="cal-h" role="columnheader">${d}</div>`).join('')}${cells.join('')}</div>
      <div class="agenda">${agendaDays.length ? agendaDays.map(g => `<div class="ag-day"><h4>${esc(fmtDay(g.d))}</h4>${g.list.join('')}</div>`).join('') : '<p class="note">Nothing planned this month yet. Press Plan with AI to fill your upload days.</p>'}</div></div>`;
}
// Packs built while an unrelated "Use in Studio" video was set carry that video's tags and hashtags.
function leakedPacks() {
  const sd = ST.seed; if (!sd) return [];
  const hs = new Set((sd.hashtags || []).map(h => h.toLowerCase())), tg = new Set((sd.tags || []).map(t => t.toLowerCase()));
  const k = calCh();
  return SAVED.filter(p => (k === 'all' || (packCh(p) || 'none') === k) && p.niche && !seedFits(sd, p.niche) && (p.seedId === sd.id || (p.hashtags || []).some(h => hs.has(String(h).toLowerCase())) || (p.tags || []).filter(t => tg.has(String(t).toLowerCase())).length >= 3));
}
async function fixLeaked() {
  const list = leakedPacks(); if (!list.length) return;
  CAL.fixing = true; renderCalendar(); let n = 0;
  for (const p of list) { try { await redoTags(p, true); n++; } catch (e) { if (e.status === 402) break; toast(e.message); break; } }
  CAL.fixing = false; renderCalendar(); toast(`Fixed tags and hashtags on ${n} pack${n === 1 ? '' : 's'}`);
}
function openCalItem(i) {
  const it = CAL.ITEMS[i]; if (!it) return;
  if (it.vid && CH.ov[it.ch]) return editSheet(it.ch, it.vid);
  const p = SAVED.find(x => x.id === it.pack); if (p) openPack(p);
}
function dayList(ms) {
  const d = new Date(+ms), list = CAL.ITEMS.map((it, i) => [it, i]).filter(([it]) => sameDay(new Date(it.t), d));
  openSheet(`<div class="sheet-in"><div class="sheet-hd"><h2>${esc(fmtDay(d))}</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
    <div class="agenda on">${list.map(([it, i]) => calChip(it, i, true)).join('')}</div></div>`);
}

/* ---------- AI planner: fill the next weeks of upload slots with packs ---------- */
const PLAN_MAX = 14;
function planSlots({ days, hour, span, best, fmt }) {
  const now = Date.now(), out = [], cur = curCh(), hour1 = t => Math.round(t / 36e5);
  // A slot is taken by this channel's packs (or ones with no channel) and its videos already scheduled on YouTube.
  const taken = new Set(SAVED.filter(p => p.postAt && (!cur || !packCh(p) || packCh(p) === cur.id)).map(p => hour1(p.postAt)));
  if (cur) ((CH.ov[cur.id] || {}).videos || []).forEach(v => { if (v.publishAt) taken.add(hour1(Date.parse(v.publishAt))); });
  for (let i = 0; i < span && out.length < PLAN_MAX; i++) {
    const d = new Date(); d.setDate(d.getDate() + i); d.setMinutes(0, 0, 0);
    const wd = (d.getDay() + 6) % 7;
    if (days.length) { if (!days.includes(wd)) continue; d.setHours(hour); }
    else { const s = (best || []).find(x => x.d === wd); if (!s) continue; d.setHours(s.b * 3 + 1); }
    if (+d < now + 30 * 6e4 || taken.has(Math.round(+d / 36e5))) continue;
    out.push({ at: +d, fmt: fmt === 'both' ? (out.length % 2 ? 'long' : 'short') : fmt });
  }
  return out;
}
function planSheet() {
  const p = prof(), cur = curCh(), prf = cur && ((HI.data[cur.id] || LS.get('hi:' + cur.id, null) || {}).profile), niche = (homeChannels().length > 1 ? (prf && prf.niche) || '' : ST.niche || p.chan) || (SCAN && SCAN.q) || '';
  const dayBtns = DAYS.map((d, i) => `<button type="button" class="day${p.days.includes(i) ? ' on' : ''}" data-act="pl-day" data-d="${i}" aria-pressed="${p.days.includes(i)}">${d}</button>`).join('');
  openSheet(`<form class="sheet-in form" id="planForm">
    <div class="sheet-hd"><h2>Plan with AI</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
    <p class="note" style="margin-top:-6px">HookLine scans the niche, then writes one pack for each upload slot and puts it on ${cur ? `<b>${esc(cur.title)}</b>'s` : 'your'} calendar.</p>
    <label>Niche<input id="plNiche" value="${esc(niche)}" placeholder="e.g. stickman animation" required></label>
    <div class="grid2"><label>How far ahead<select id="plSpan"><option value="7">Next 7 days</option><option value="14" selected>Next 2 weeks</option><option value="30">Next 30 days</option></select></label>
      <label>Format<select id="plFmt"><option value="short"${ST.fmt === 'short' ? ' selected' : ''}>Shorts</option><option value="long"${ST.fmt === 'long' ? ' selected' : ''}>Longform</option><option value="both"${ST.fmt === 'both' ? ' selected' : ''}>Mix of both</option></select></label></div>
    <div><span class="lbl">Upload days</span><div class="days" id="plDays">${dayBtns}</div></div>
    <label id="plHourWrap">Post time<select id="plHour">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === (p.hour ?? 18) ? ' selected' : ''}>${hr(h, true)}</option>`).join('')}</select></label>
    <div class="pl-prev" id="plPrev"></div>
    ${aiReady() ? `<label class="check"><input type="checkbox" id="plAi" checked>Write with ${esc(aiName())}</label>` : ''}
    <div id="plErr"></div>
    <div class="row"><button class="btn pri lg" id="plGo">Write the plan</button><span class="note" id="plCost"></span></div></form>`);
  ['plSpan', 'plFmt', 'plHour', 'plAi'].forEach(id => { const el = $('#' + id); if (el) el.addEventListener('change', planPreview); });
  planPreview();
}
const planDays = () => $$('#plDays .day.on').map(b => +b.dataset.d);
function planPreview() {
  const days = planDays(), span = +$('#plSpan').value, fmt = $('#plFmt').value;
  $('#plHourWrap').hidden = !days.length;
  const prev = $('#plPrev');
  if (!days.length) { prev.innerHTML = '<p class="note">No upload days picked, so HookLine uses the niche\'s best posting times from the scan.</p>'; $('#plCost').textContent = ''; return; }
  const slots = planSlots({ days, hour: +$('#plHour').value, span, fmt });
  prev.innerHTML = slots.length ? `<p class="lbl">${slots.length} slot${slots.length > 1 ? 's' : ''}</p><ul class="pl-list">${slots.map(s => `<li><span>${esc(fmtWhen(s.at))}</span><span class="note">${s.fmt === 'short' ? 'Short' : 'Longform'}</span></li>`).join('')}</ul>`
    : '<p class="note">Those days are already planned. Pick more days or look further ahead.</p>';
  const ai = $('#plAi') && $('#plAi').checked, l = left('packs');
  $('#plCost').textContent = !ai ? 'Built from templates, no AI packs used.' : unlimited() ? '' : l >= slots.length ? `Uses ${slots.length} of your ${l} AI packs left this month.` : `You have ${l} AI pack${l === 1 ? '' : 's'} left, so the rest are built from templates.`;
}
async function writePlan() {
  const niche = $('#plNiche').value.trim(), err = $('#plErr');
  if (!niche) { err.innerHTML = '<div class="err">Add a niche first.</div>'; return; }
  const days = planDays(), hour = +$('#plHour').value, span = +$('#plSpan').value, fmt = $('#plFmt').value, useAi = !!($('#plAi') && $('#plAi').checked);
  const cur = curCh(), p = prof(); p.days = days; p.hour = hour; if (!p.chan) p.chan = niche; ST.niche = niche; saveST(true);
  const box = $('#sheetBody');
  box.innerHTML = `<div class="sheet-in"><div class="sheet-hd"><h2>Writing your plan</h2></div><p class="status" id="plStep"><span class="spin"></span>Reading the “${esc(niche)}” niche…</p><ul class="pl-done" id="plDone"></ul></div>`;
  let scan = null;
  try { scan = SCAN && SCAN.q.toLowerCase() === niche.toLowerCase() && Date.now() - SCAN.at < 6 * 36e5 ? SCAN : await getScan(niche, 30, false); SCAN = scan; putCached(HLE.scanKey(niche, 30, cfg.region, cfg.lang), scan); }
  catch (e) { if (e.status === 402) { closeSheet(); return; } box.innerHTML = `<div class="sheet-in"><div class="err">${esc(e.message)}</div><button class="btn" data-act="sheet-close">Close</button></div>`; return; }
  const A = analyze(scan), best = (A.F[fmt === 'both' ? 'all' : fmt] || A.F.all).heat.best;
  const slots = planSlots({ days, hour, span, best, fmt });
  if (!slots.length) { box.innerHTML = `<div class="sheet-in"><p>Every slot in that window is already planned.</p><button class="btn" data-act="sheet-close">Close</button></div>`; return; }
  let ai = useAi && aiReady(), written = 0;
  const past = LS.get('names:' + niche.toLowerCase() + '|short', []).concat(LS.get('names:' + niche.toLowerCase() + '|long', [])).slice(0, 15);
  for (const [i, sl] of slots.entries()) {
    const st = $('#plStep'); if (st) st.innerHTML = `<span class="spin"></span>Writing ${i + 1} of ${slots.length}: ${esc(fmtWhen(sl.at))}`;
    const c = { ...context(scan, sl.fmt, niche), days, hour, chan: p.chan };
    let base = null, mode = 'formula', warn = '';
    if (ai && (unlimited() || left('packs') > 0)) {
      try { const r = await aiPacks([c], past, HLE.ANGLES[(i * 5 + Math.floor(Math.random() * HLE.ANGLES.length)) % HLE.ANGLES.length], cur ? cur.id : undefined); base = r.find(x => x.format === sl.fmt) || r[0]; if (base && base.titles.length && base.idea.name) mode = 'ai'; else base = null; }
      catch (e) { if (e.status === 402) ai = false; else warn = `${aiName()} couldn't write this one (${e.message}), so the template engine was used.`; }
    }
    if (!base) base = formula(c);
    const pack = buildPack(c, base, { mode, at: Date.now(), slot: { at: sl.at, when: fmtWhen(sl.at), label: 'Content calendar', cadence: true }, warn, id: Date.now() + '-' + i + '-' + sl.fmt });
    if (cur) pack.ch = cur.id;
    if (!(await savePack(pack))) break;
    written++; past.unshift(pack.idea.name);
    const k = c.days.length ? 'cadence:' + c.chan.toLowerCase() : 'booked:' + niche.toLowerCase() + '|' + sl.fmt;
    LS.set(k, [...LS.get(k, []), sl.at]);
    const done = $('#plDone'); if (done) done.insertAdjacentHTML('beforeend', `<li>${ic('check')}<span><b>${esc(fmtWhen(sl.at))}</b> ${esc(pack.titles[0] || pack.idea.name)}</span></li>`);
  }
  refreshMe().then(renderUsage);
  const stepEl = $('#plStep');
  if (stepEl) { stepEl.outerHTML = `<p>${written} pack${written === 1 ? '' : 's'} added to your calendar.</p>`; const si = box.querySelector('.sheet-in'); if (si) si.insertAdjacentHTML('beforeend', '<div class="row"><button class="btn pri" data-act="sheet-close">See the calendar</button></div>'); }
  toast(`${written} pack${written === 1 ? '' : 's'} planned`);
  if (location.hash.startsWith('#calendar')) renderCalendar();
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'cal-prev' || a === 'cal-next') { CAL.m.setMonth(CAL.m.getMonth() + (a === 'cal-next' ? 1 : -1)); renderCalendar(); }
  else if (a === 'cal-today') { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); CAL.m = d; renderCalendar(); }
  else if (a === 'cal-open') { closeSheet(); openCalItem(+t.dataset.i); }
  else if (a === 'leak-fix') fixLeaked();
  else if (a === 'cal-day') dayList(t.dataset.d);
  else if (a === 'cal-plan') planSheet();
  else if (a === 'cal-plan-niche') { if (SCAN) ST.niche = SCAN.q; planSheet(); }
  else if (a === 'pl-day') { t.classList.toggle('on'); t.setAttribute('aria-pressed', String(t.classList.contains('on'))); planPreview(); }
});
document.addEventListener('submit', e => { if (e.target.id === 'planForm') { e.preventDefault(); writePlan(); } });
document.addEventListener('change', e => {
  if (e.target.id !== 'calCh') return; // picking a channel here picks it on Home and Saved too
  const v = e.target.value;
  if (v === 'all' || v === 'none') CAL.ch = v; else pickCh(v);
  renderCalendar(); $('#calCh')?.focus();
});
