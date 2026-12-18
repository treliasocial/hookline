
/* ---------- niche ---------- */
let SCAN = null;
const AN = new WeakMap();
const analyze = scan => { if (!AN.has(scan)) AN.set(scan, HLE.analyze(scan)); return AN.get(scan); };
const NS = Object.assign({ sub: 'trend', f: 'all' }, LS.get('ns', {}));
const PF0 = { when: 'any', from: '', to: '', day: 'any', time: 'any', sort: 'rank' };
NS.pf = Object.assign({}, PF0, NS.pf || {});
const PF_WHEN = [['any', 'Any time'], ['24', 'Last 24 hours'], ['72', 'Last 3 days'], ['168', 'Last 7 days'], ['336', 'Last 14 days'], ['720', 'Last 30 days'], ['custom', 'Custom range']];
const PF_PARTS = [['p0', 'Late night, 12–6 AM', 0, 6, 'late at night (12–6 AM)'], ['p1', 'Morning, 6 AM–12 PM', 6, 12, 'in the morning (6 AM–12 PM)'],
  ['p2', 'Afternoon, 12–6 PM', 12, 18, 'in the afternoon (12–6 PM)'], ['p3', 'Evening, 6 PM–12 AM', 18, 24, 'in the evening (6 PM–12 AM)']];
const PF_SORT = [['rank', 'Ranked'], ['new', 'Newest first'], ['old', 'Oldest first']];
const pfDated = pf => pf.when !== 'any' && (pf.when !== 'custom' || !!(pf.from || pf.to));
const pfTimed = pf => pf.day !== 'any' || pf.time !== 'any';
const pfActive = pf => pfDated(pf) || pfTimed(pf);
const pfCount = pf => [pf.when !== 'any', pf.day !== 'any', pf.time !== 'any', pf.sort !== 'rank'].filter(Boolean).length;
function pfMatch(v, pf, dateOnly) {
  const t = new Date(v.pub), ms = +t;
  if (pf.when === 'custom') {
    if (pf.from && ms < +new Date(pf.from)) return false;
    if (pf.to && ms >= +new Date(pf.to) + 6e4) return false;
  } else if (pf.when !== 'any' && Date.now() - ms > +pf.when * 36e5) return false;
  if (dateOnly) return true;
  const wd = (t.getDay() + 6) % 7, h = t.getHours();
  if (pf.day === 'wk' && wd > 4) return false;
  if (pf.day === 'we' && wd < 5) return false;
  if (/^\d$/.test(pf.day) && wd !== +pf.day) return false;
  if (pf.time[0] === 'b' && Math.floor(h / 3) !== +pf.time.slice(1)) return false;
  const part = PF_PARTS.find(x => x[0] === pf.time);
  if (part && (h < part[2] || h >= part[3])) return false;
  return true;
}
let PFS = null; const PFC = new Map();
function viewScan(scan, dateOnly) {
  const pf = NS.pf;
  if (!(dateOnly ? pfDated(pf) : pfActive(pf))) return scan;
  if (PFS !== scan) { PFC.clear(); PFS = scan; }
  const k = JSON.stringify([pf.when, pf.from, pf.to, dateOnly ? '' : pf.day, dateOnly ? '' : pf.time, Math.floor(Date.now() / 6e4)]);
  if (!PFC.has(k)) PFC.set(k, { ...scan, videos: scan.videos.filter(v => pfMatch(v, pf, dateOnly)), filtered: true, dated: pfDated(pf) });
  return PFC.get(k);
}
const sortV = list => NS.pf.sort === 'rank' ? list : [...list].sort((a, b) => (NS.pf.sort === 'new' ? 1 : -1) * (new Date(b.pub) - new Date(a.pub)));
function pfDesc(pf, dateOnly) {
  const out = [];
  if (pf.when === 'custom') {
    if (pf.from && pf.to) out.push('between ' + posted(pf.from) + ' and ' + posted(pf.to));
    else if (pf.from) out.push('after ' + posted(pf.from)); else if (pf.to) out.push('before ' + posted(pf.to));
  } else if (pf.when !== 'any') out.push('in the ' + PF_WHEN.find(x => x[0] === pf.when)[1].toLowerCase());
  if (!dateOnly) {
    if (pf.day === 'wk') out.push('on weekdays'); else if (pf.day === 'we') out.push('on weekends');
    else if (pf.day !== 'any') out.push('on ' + DAYS_LONG[+pf.day] + 's');
    if (pf.time[0] === 'b') out.push('between ' + hr(+pf.time.slice(1) * 3, true) + ' and ' + hr(+pf.time.slice(1) * 3 + 3, true));
    else if (pf.time !== 'any') out.push(PF_PARTS.find(x => x[0] === pf.time)[4]);
  }
  return out.join(', ');
}
function pfHTML(scan, shown, timesTab) {
  const pf = NS.pf, opt = (v, l, cur) => `<option value="${v}"${cur === v ? ' selected' : ''}>${esc(l)}</option>`;
  const maxH = scan.days * 24;
  const whenO = PF_WHEN.filter(([v]) => v === 'any' || v === 'custom' || v === pf.when || +v < maxH).map(([v, l]) => opt(v, l, pf.when)).join('');
  const dayO = [['any', 'Any day'], ['wk', 'Weekdays'], ['we', 'Weekends'], ...DAYS_LONG.map((d, i) => [String(i), d])].map(([v, l]) => opt(v, l, pf.day)).join('');
  const timeO = opt('any', 'Any time of day', pf.time) + `<optgroup label="Part of day">${PF_PARTS.map(p => opt(p[0], p[1], pf.time)).join('')}</optgroup>`
    + `<optgroup label="3-hour block">${[...Array(8)].map((_, b) => opt('b' + b, blk(b, true), pf.time)).join('')}</optgroup>`;
  const lo = toLocalInput(scan.at - scan.days * 864e5), hi = toLocalInput(Date.now()), n = pfCount(pf);
  const lab = (on, txt, sel) => `<label class="${on ? 'on' : ''}">${txt}${sel}</label>`;
  let h = `<details class="pf"${NS.pfOpen ? ' open' : ''} id="pfBox"><summary>${ic('search')}Filter and sort${n ? ` <span class="n">${n}</span>` : ''}</summary><div class="pfilter">
    ${lab(pf.when !== 'any', 'Posted', `<select data-pf="when">${whenO}</select>`)}
    ${lab(pf.day !== 'any', 'Day', `<select data-pf="day">${dayO}</select>`)}
    ${lab(pf.time !== 'any', 'Time', `<select data-pf="time">${timeO}</select>`)}
    ${lab(pf.sort !== 'rank', 'Sort', `<select data-pf="sort">${PF_SORT.map(([v, l]) => opt(v, l, pf.sort)).join('')}</select>`)}
    ${pf.when === 'custom' ? `<div class="pf-range"><label>From<input type="datetime-local" data-pf="from" value="${esc(pf.from)}" min="${lo}" max="${hi}"></label><label>To<input type="datetime-local" data-pf="to" value="${esc(pf.to)}" min="${lo}" max="${hi}"></label></div>` : ''}
  </div></details>`;
  if (pfActive(pf)) {
    const d = pfDesc(pf, timesTab);
    h += `<div class="pfstat"><span>Showing <b class="num">${shown}</b> of ${scan.videos.length} videos${d ? ' posted ' + esc(d) : ''}${timesTab && pfTimed(pf) ? '. The heat map always shows every day and time, so only the Posted filter applies here' : ''}. Times are in ${esc(TZ)}.</span><button class="btn sm" data-act="pf-clear">Clear filters</button></div>`;
  }
  return h;
}
const recentQ = () => LS.get('recentQ', []);
function addRecent(q) { LS.set('recentQ', [q, ...recentQ().filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 8)); renderRecent(); }
function renderRecent() { $('#recent').innerHTML = recentQ().map(q => `<button class="chip" data-act="q" data-q="${esc(q)}">${esc(q)}</button>`).join(''); }
function putCached(k, scan) {
  const idx = LS.get('scanidx', []).filter(x => x !== k); idx.unshift(k);
  while (idx.length > 6) LS.del('scan:' + idx.pop());
  LS.set('scanidx', idx);
  if (!LS.set('scan:' + k, scan)) { while (idx.length > 1) LS.del('scan:' + idx.pop()); LS.set('scanidx', idx); LS.set('scan:' + k, scan); }
}
async function runScan(q, { force = false } = {}) {
  q = (q || '').trim(); if (!q) return null;
  $('#nicheQ').value = q;
  const days = +$('#days').value || 30, k = HLE.scanKey(q, days, cfg.region, cfg.lang);
  const c = !force && LS.get('scan:' + k, null);
  if (c && Date.now() - c.at < 6 * 36e5) { SCAN = c; addRecent(q); renderNiche(); return SCAN; }
  $('#nicheOut').innerHTML = `<p class="status"><span class="spin"></span>Scanning “${esc(q)}”: reading up to 150 recent videos…</p>`;
  try { SCAN = await getScan(q, days, force); putCached(k, SCAN); addRecent(q); renderNiche(); ping(); return SCAN; }
  catch (e) { $('#nicheOut').innerHTML = e.status === 402 ? `<div class="aihint"><span>${esc(e.message)}</span><a class="btn sm pri" href="#plans">See plans</a></div>` : `<div class="err">${esc(e.message)}</div>`; throw e; }
}
function vrow(v, i) {
  return `<article class="vrow">${i != null ? `<span class="rk">${i + 1}</span>` : '<span class="rk"></span>'}<div class="th"><img loading="lazy" src="${esc(v.thumb)}" alt=""><span class="fm ${v.isShort ? 's' : 'l'}">${v.isShort ? 'Short' : 'Long'}</span><span class="d">${clock(v.dur)}</span></div>
  <div><h4>${esc(v.title)}</h4><div class="by">${esc(v.ch)}${v.subs != null ? `, ${esc(num(v.subs))} subscribers` : ''}</div>
  <div class="stats"><span><b>${esc(num(v.views))}</b>views</span><span><b>${esc(num(v.vph))}</b>per hour</span>${v.ratio != null ? `<span class="x"><b>${fx(v.ratio)}</b>subs</span>` : ''}<span title="${esc(posted(v.pub))}">${since((Date.now() - new Date(v.pub)) / 36e5)}</span></div>
  <div class="vacts"><button class="btn sm" data-act="analyze" data-id="${esc(v.id)}">${ic('scan')}Analyze</button><button class="btn sm" data-act="seed" data-id="${esc(v.id)}">${ic('studio')}Use in Studio</button></div></div></article>`;
}
const HC = [[227, 231, 247], [157, 177, 244], [61, 99, 236], [26, 42, 138]];
function heatColor(t) {
  t = Math.max(0, Math.min(1, t)) * (HC.length - 1); const i = Math.min(HC.length - 2, Math.floor(t)), f = t - i;
  return `rgb(${HC[i].map((x, k) => Math.round(x + (HC[i + 1][k] - x) * f))})`;
}
function slotsHTML(best) {
  if (!best.length) return '<p class="note">Not enough videos to rank posting times.</p>';
  return '<div class="slots">' + best.map((c, i) => `<div class="slot"><span class="n">${i + 1}</span><div><b>${DAYS_LONG[c.d]}, ${blk(c.b, true)}</b><span>${c.n} video${c.n > 1 ? 's' : ''} grew ${c.avg.toFixed(1)}× the median speed. Next: ${esc(fmtWhen(nextSlot(c.d, c.b)))}</span></div></div>`).join('') + '</div>';
}
function heatHTML(H) {
  const bestSet = new Set(H.best.map(c => c.d + '-' + c.b));
  let h = '<div class="heat"><span></span>' + [...Array(8)].map((_, b) => `<span class="h">${hr(b * 3)}</span>`).join('');
  H.g.forEach((row, d) => {
    h += `<span class="dl">${DAYS[d]}</span>`;
    row.forEach((c, b) => {
      h += c.n ? `<button class="cell${bestSet.has(d + '-' + b) ? ' best' : ''}" data-act="cell" data-d="${d}" data-b="${b}" data-n="${c.n}" data-a="${c.avg.toFixed(1)}" style="background:${heatColor(c.conf / H.max)}" aria-label="${DAYS_LONG[d]} ${blk(b, true)}: ${c.n} videos, ${c.avg.toFixed(1)} times median speed"></button>` : '<span class="cell"></span>';
    });
  });
  return h + '</div>';
}
function barsHTML(arr, labels) {
  const rows = labels.map((l, i) => { const a = arr[i]; return a ? { l, avg: a.s / a.n, conf: (a.s / a.n) * a.n / (a.n + 1), n: a.n } : { l, avg: 0, conf: 0, n: 0 }; });
  const m = Math.max(0.01, ...rows.map(r => r.conf));
  return '<div class="bars">' + rows.map(r => `<div class="br"><span>${r.l}</span><i style="width:${Math.max(2, r.conf / m * 100).toFixed(0)}%;opacity:${r.n ? 1 : .25}"></i><span>${r.n ? r.avg.toFixed(1) + '×' : '–'}</span></div>`).join('') + '</div>';
}
function emptyNiche() {
  const ex = ['stickman animation', 'minecraft animation', 'satisfying asmr', 'roblox funny moments', 'ai short film'];
  return `<div class="empty"><h3>Scan a niche to see what's working</h3><p>You'll get the fastest-growing videos, the breakouts that beat their channel's size, the hours they were posted and the keywords that win.</p>
  <div class="chips">${ex.map(q => `<button class="chip" data-act="q" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div></div>`;
}
function renderNiche() {
  const o = $('#nicheOut');
  if (!SCAN) { o.innerHTML = emptyNiche(); return; }
  LS.set('ns', NS);
  const S2 = NS.sub === 'ai' ? SCAN : viewScan(SCAN, NS.sub === 'times');
  const A = analyze(S2), F = A.F[NS.f], all = A.F.all;
  const ns = A.F.short.list.length, nl = A.F.long.list.length;
  const top20 = [...all.list].sort((a, b) => b.vph - a.vph).slice(0, 20);
  const shortShare = top20.length ? top20.filter(v => v.isShort).length / top20.length : 0;
  const fast = F.list.reduce((m, v) => v.vph > (m?.vph || 0) ? v : m, null);
  const b0 = F.heat.best[0], age = (Date.now() - SCAN.at) / 36e5;
  let h = `<div class="scanline"><span class="what"><span class="tally"></span><b>${esc(SCAN.q)}</b></span><span class="meta">Last ${SCAN.days} days in ${esc(SCAN.region || cfg.region)}, scanned ${since(age)}</span>
    <span class="btns"><button class="btn sm" data-act="refresh">${ic('refresh')}Refresh</button><button class="btn sm" data-act="to-studio">Open in Studio</button></span></div>
  <div class="kpis">
    <div class="kpi"><b>${all.list.length}</b><span>${S2 !== SCAN ? 'of ' + SCAN.videos.length + ' videos, ' : 'videos, '}${ns} Shorts and ${nl} long</span></div>
    <div class="kpi"><b>${esc(num(F.mv))}</b><span>median views${NS.f === 'all' ? '' : NS.f === 'short' ? ' for Shorts' : ' for longform'}</span></div>
    <div class="kpi"><b>${fast ? esc(num(fast.vph)) : '–'}</b><span>views per hour, fastest video</span></div>
    <div class="kpi"><b>${b0 ? DAYS[b0.d] + ' ' + hr(b0.b * 3, true) : '–'}</b><span>best time to post; ${Math.round(shortShare * 100)}% of the top 20 are Shorts</span></div>
  </div>
  <div class="subnav"><div class="seg" role="tablist" aria-label="View">${[['ai', 'Brief'], ['trend', 'Trending'], ['bo', 'Breakouts'], ['times', 'Times'], ['kw', 'Keywords']].map(([k, l]) => `<button role="tab" aria-selected="${NS.sub === k}" data-act="sub" data-k="${k}" class="${NS.sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="seg" role="radiogroup" aria-label="Format">${[['all', 'All'], ['short', 'Shorts'], ['long', 'Longform']].map(([k, l]) => `<button role="radio" aria-checked="${NS.f === k}" data-act="fmt" data-f="${k}">${l}</button>`).join('')}</div></div>`;
  if (NS.sub !== 'ai' && NS.sub !== 'kw') h += pfHTML(SCAN, all.list.length, NS.sub === 'times');
  const none = S2 !== SCAN && !all.list.length ? `<p class="lead">No videos in this scan were posted ${esc(pfDesc(NS.pf, NS.sub === 'times'))}. <button class="btn sm" data-act="pf-clear">Clear filters</button></p>` : '';
  const ranked = NS.pf.sort === 'rank';
  if (NS.sub === 'ai') h += '<div id="briefOut" style="margin-top:16px"></div>';
  else if (none) h += none;
  else if (NS.sub === 'trend') {
    h += `<p class="lead">${S2.dated ? 'Fastest-growing videos (views per hour) posted in your date range' : S2.filtered ? 'Fastest-growing videos that match your filters' : 'Fastest-growing videos (views per hour) from the last 7 days'}${ranked ? '' : ', ' + (NS.pf.sort === 'new' ? 'newest' : 'oldest') + ' first'}.</p><div class="vlist">${sortV(F.trend).map((v, i) => vrow(v, ranked ? i : null)).join('') || '<p class="note">No videos in this format.</p>'}</div>`;
  } else if (NS.sub === 'bo') {
    const sec = (f, label) => `<h3 class="sub" style="font-size:15px;color:var(--ink);margin-top:20px">${label}</h3><div class="vlist">${sortV(A.F[f].bo.slice(0, NS.f === 'all' ? 8 : 15)).map((v, i) => vrow(v, ranked ? i : null)).join('') || '<p class="note">None found in this scan.</p>'}</div>`;
    h += `<p class="lead">Videos that beat their channel's size. “× subs” is views divided by the channel's subscribers.</p>`;
    h += NS.f === 'all' ? sec('short', 'Breakout Shorts') + sec('long', 'Breakout longform') : sec(NS.f, NS.f === 'short' ? 'Breakout Shorts' : 'Breakout longform');
  } else if (NS.sub === 'times') {
    h += `<div class="heatwrap"><div class="panel"><div class="panel-h"><span>When the best ${NS.f === 'short' ? 'Shorts' : NS.f === 'long' ? 'longform videos' : 'videos'} were posted</span><span class="num dim">${F.heat.n} videos</span></div>
      ${heatHTML(F.heat)}<div class="legend"><span>slower</span><span class="bar"></span><span>faster than the niche median</span></div><div class="cellinfo" id="cellinfo">Tap a square for details. Dots mark the top 3. Times are in ${esc(TZ)}.</div></div>
      <div class="stack"><div class="panel"><div class="panel-h"><span>Best slots to post</span></div>${slotsHTML(F.heat.best)}</div>
      <div class="panel"><div class="panel-h"><span>By day</span></div>${barsHTML(F.heat.days, DAYS)}</div>
      <div class="panel"><div class="panel-h"><span>By time of day</span></div>${barsHTML(F.heat.blocks, [...Array(8)].map((_, b) => hr(b * 3)))}</div></div></div>`;
  } else {
    h += `<div class="two" style="margin-top:16px"><div class="panel"><div class="panel-h"><span>Hot topics in this niche</span></div><p class="note" style="margin-top:-6px">Words and tags that show up in fast-growing videos. Tap one to narrow your search.</p>
      <div class="kw">${A.kw.map((k, i) => `<button class="chip${i < 5 ? ' hot' : ''}" data-act="kw" data-k="${esc(k.t)}">${esc(k.t)}<small>${k.n}</small></button>`).join('') || '<p class="note">Not enough repeat keywords.</p>'}</div></div>
      <div class="panel"><div class="panel-h"><span>Title patterns that win${NS.f === 'all' ? '' : NS.f === 'short' ? ' in Shorts' : ' in longform'}</span></div><p class="note" style="margin-top:-6px">Share of the top quarter of videos using each pattern.</p>
      ${F.pats.map(p => `<div class="pat"><div>${esc(p.label)}<small>${p.lift >= 1.15 ? fx(p.lift) + ' more common than average' : 'Common across the niche'}</small></div><span>${Math.round(p.top * 100)}%</span></div>`).join('') || '<p class="note">No clear pattern.</p>'}</div></div>`;
  }
  o.innerHTML = h;
  if (NS.sub === 'ai') fillBrief();
}

/* AI brief */
const IDEAS = new Map();
const ideaRef = o => { const k = 'i' + IDEAS.size; IDEAS.set(k, o); return k; };
const aS = x => typeof x === 'string' ? x : '', aA = x => Array.isArray(x) ? x : [];
function lsKeep(group, k, v, max = 20) {
  const idx = LS.get('idx:' + group, []).filter(x => x !== k); idx.unshift(k);
  while (idx.length > max) LS.del(idx.pop());
  LS.set('idx:' + group, idx); LS.set(k, v);
}
const noAiHint = what => `<div class="aihint"><span>${S.mode === 'direct' ? `Add the Gemini key under Account to get ${what}.` : `AI isn't available right now.`}</span>${S.mode === 'direct' && isAdmin() ? '<a class="btn sm pri" href="#account">Open Account</a>' : ''}</div>`;
function briefHTML(b, scan) {
  return `<div class="pack">
  <section class="blk idea"><header><h3>AI brief by ${esc(aiName())}</h3><button class="btn sm" data-act="brief-retry">${ic('refresh')}Refresh</button></header><h2>${esc(aS(b.headline))}</h2><p class="log">${esc(aS(b.summary))}</p></section>
  ${aA(b.trendsNow).length ? `<section class="blk"><header><h3>Trending right now</h3></header>${aA(b.trendsNow).map(t => `<div class="theme"><b><span class="badge trend">Trend</span>${esc(aS(t.trend))}</b><small>${esc(aS(t.evidence))}</small></div>`).join('')}</section>` : ''}
  <section class="blk"><header><h3>What's driving views</h3></header>${aA(b.themes).map(t => `<div class="theme"><b>${esc(aS(t.name))}</b><p>${esc(aS(t.why))}</p>${aA(t.examples).length ? `<small>${aA(t.examples).map(x => '“' + esc(aS(x)) + '”').join(', ')}</small>` : ''}</div>`).join('')}</section>
  <div class="two"><section class="blk"><header><h3>What wins in Shorts</h3></header><p style="margin:0">${esc(aS(b.shorts))}</p></section><section class="blk"><header><h3>What wins in longform</h3></header><p style="margin:0">${esc(aS(b.longform))}</p></section></div>
  <section class="blk"><header><h3>Title formulas that win here</h3></header><div class="titles">${aA(b.titleFormulas).map(t => `<div class="trow"><span>${esc(aS(t))}</span><button class="btn sm" data-act="copy" data-c="${clip(aS(t))}">Copy</button></div>`).join('')}</div></section>
  <section class="blk"><header><h3>Openings nobody owns yet</h3></header><ul class="beats">${aA(b.gaps).map(g => `<li>${esc(aS(g))}</li>`).join('')}</ul></section>
  <section class="blk"><header><h3>Ideas to make</h3></header><div class="titles">${aA(b.ideas).map(i => `<div class="trow"><span>${esc(aS(i.title))}<small>${/evergreen/i.test(aS(i.trendTag)) ? 'Evergreen' : 'Trend'}, ${aS(i.format) === 'long' ? 'longform' : 'Short'}. ${esc(aS(i.hook))}</small></span><button class="btn sm pri" data-act="idea-studio" data-k="${ideaRef({ niche: scan.q, fmt: aS(i.format) === 'long' ? 'long' : 'short', title: aS(i.title), hook: aS(i.hook) })}">Build</button></div>`).join('')}</div></section></div>`;
}
async function fillBrief(force) {
  const o = $('#briefOut'), scan = SCAN; if (!o || !scan) return;
  if (!aiReady()) { o.innerHTML = noAiHint('an AI brief on this niche'); return; }
  const k = 'brief:' + scan.q.toLowerCase() + '|' + scan.at, c = !force && LS.get(k, null);
  if (c) { o.innerHTML = briefHTML(c, scan); return; }
  if (!force && !unlimited()) {
    o.innerHTML = `<section class="blk"><header><h3>AI brief</h3></header><p style="margin:0 0 10px">${esc(aiName())} reads this scan and tells you the biggest finding, what's trending now, the themes driving views, title formulas, gaps nobody owns and four ideas.</p><div class="row"><button class="btn pri sm" data-act="brief-retry">Write the brief</button><span class="note">Uses 1 of your ${left('insights')} AI insights left this month.</span></div></section>`;
    return;
  }
  o.innerHTML = `<section class="blk"><p class="status" style="margin:0"><span class="spin"></span>${esc(aiName())} is reading this niche…</p></section>`;
  try { const b = await aiBrief(scan); lsKeep('brief', k, b, 10); if (SCAN === scan && $('#briefOut')) $('#briefOut').innerHTML = briefHTML(b, scan); }
  catch (e) { if ($('#briefOut')) $('#briefOut').innerHTML = `<div class="err">${esc(e.message)}</div><button class="btn sm" data-act="brief-retry">Try again</button>`; }
}
