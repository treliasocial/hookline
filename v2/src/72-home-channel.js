
/* ---------- home with a linked channel: today's ideas and what HookLine learned from the channel ---------- */
// The server studies the channel's own uploads (content pillars, what drives its views, best times, rhythm)
// and writes three ideas each morning from that plus what's trending in its niche. An older server without
// the insights route falls back to the classic Home with the channel's numbers added.
const HI = { ch: LS.get('homeCh', null), data: {}, err: {}, busy: {}, ovBusy: {}, legacy: false };
const hasFeat = f => S.mode === 'server' && !!(S.me && S.me.server && (S.me.server.features || []).includes(f));
const onHome = () => (location.hash.replace('#', '') || 'home') === 'home';
const homeChannels = () => S.mode === 'server' && CH.list ? CH.list : [];
const xUsual = m => (m >= 10 ? Math.round(m) : m.toFixed(1)) + '× usual';
const slotTxt = b => `${DAYS[b.d]}, ${hr(b.b * 3, true)} to ${hr(b.b * 3 + 3, true)}`;

async function loadInsights(id, { refresh, more } = {}) {
  if (HI.busy[id]) return;
  HI.busy[id] = more ? 'more' : refresh ? 'refresh' : 'load'; if (onHome()) renderHome();
  try {
    HI.data[id] = more ? await api(`/api/youtube/channels/${encodeURIComponent(id)}/ideas`, {})
      : await api(`/api/youtube/channels/${encodeURIComponent(id)}/insights${refresh ? '?refresh=1' : ''}`);
    HI.err[id] = null; LS.set('hi:' + id, HI.data[id]);
    if (more) { refreshMe().then(renderUsage); toast('Three new ideas'); }
    if (refresh) { const p = HI.data[id].profile; toast(`Relearned from ${p.studied || p.n} videos`); }
  } catch (e) {
    if (e.status === 404 && /^Not found\.?$/.test(e.message)) HI.legacy = true;
    else if (!(more && e.status === 402)) HI.err[id] = e;
  }
  HI.busy[id] = false; if (onHome()) renderHome();
}
async function loadOv(id) {
  if (HI.ovBusy[id] || CH.ov[id]) return;
  HI.ovBusy[id] = true;
  try { CH.ov[id] = await api('/api/youtube/channels/' + encodeURIComponent(id)); }
  catch (e) { CH.ov[id] = { error: e.message, code: e.code, videos: [] }; }
  HI.ovBusy[id] = false; if (onHome()) renderHome();
}

// Last 28 days from YouTube Analytics, with the views-per-day chart from the Channels page.
function pulseHTML(ch) {
  const ov = CH.ov[ch.id];
  if (!ov) return `<div class="panel"><div class="panel-h"><span>Last 28 days</span></div><p class="status" style="margin:0"><span class="spin"></span>Reading the channel from YouTube…</p></div>`;
  if (ov.error) return ov.code === 'reauth' ? '' : `<div class="panel"><div class="panel-h"><span>Last 28 days</span></div><p class="note" style="margin:0">${esc(ov.error)}</p></div>`;
  const a = ov.analytics, net = a ? a.subsGained - a.subsLost : 0;
  const stats = a ? [[num(a.views), 'views'], [num(Math.round(a.minutes / 60)), 'watch hours'], [(net > 0 ? '+' : '') + num(net), 'subscribers'], [`${Math.floor(a.avgViewSec / 60)}:${String(a.avgViewSec % 60).padStart(2, '0')}`, 'average view']]
    : [[ch.hiddenSubs || ch.subs == null ? 'Hidden' : num(ch.subs), 'subscribers'], [num(ch.views), 'total views'], [num(ch.videos), 'videos']];
  return `<div class="panel"><div class="panel-h"><span>${a ? 'Last 28 days' : 'Channel totals'}</span><a href="#channels" data-act="hi-open-ch">Videos and uploads</a></div>
    <div class="stat-row${a ? '' : ' s3'}">${stats.map(([v, l]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>
    ${a ? viewsChart(a.days) : '<p class="note" style="margin:0">YouTube Analytics didn\'t answer for this channel, so only the public numbers show.</p>'}</div>`;
}

function todayHTML(ch, d, busy, err) {
  const head = (btn = '') => `<div class="panel-h"><span>Today for ${esc(ch.title)}</span>${btn}</div>`;
  if (err && !d) return `<div class="panel next-up today">${head()}<p class="note">${esc(err.code === 'reauth' ? err.message : 'HookLine couldn\'t study this channel: ' + err.message)}</p>
    <div class="row" style="margin-top:12px">${err.code === 'reauth' ? `<button class="btn sm pri" data-act="ch-link" data-re="${esc(ch.id)}">Reconnect ${esc(ch.title)}</button>` : '<button class="btn sm" data-act="hi-retry">Try again</button>'}</div></div>`;
  if (!d) return `<div class="panel next-up today">${head()}<p class="status" style="margin:0;color:var(--on-dark-2)"><span class="spin"></span>Studying ${esc(ch.title)}'s last 50 videos and what's trending in its niche. The first time takes about half a minute.</p></div>`;
  const y = d.daily || {}, ideas = y.ideas || [];
  const moreBtn = busy === 'more' ? '<button class="btn sm" disabled><span class="spin"></span>Writing…</button>'
    : `<button class="btn sm" data-act="hi-more" title="${unlimited() ? '' : `Uses 1 AI brief (${Math.max(0, left('insights'))} left)`}">${ic('refresh')}New ideas</button>`;
  if (y.note && !ideas.length) return `<div class="panel next-up today">${head()}<p class="note">${esc(y.note)}</p></div>`;
  if (!ideas.length) return `<div class="panel next-up today">${head(moreBtn)}<p class="note">${esc(y.error ? 'Today\'s ideas didn\'t come through: ' + y.error : 'No ideas yet today.')}</p><div class="row" style="margin-top:12px"><button class="btn sm" data-act="hi-retry">Try again</button></div></div>`;
  return `<div class="panel next-up today">${head(moreBtn)}
    ${y.focus ? `<p class="hi-focus">${esc(y.focus)}</p>` : ''}
    <ul class="hi-ideas">${ideas.map((x, i) => `<li class="hi-idea">
      <div class="hi-tag"><span class="hi-fmt">${x.format === 'long' ? 'Longform' : 'Short'}</span>${x.pillar ? `<span>${esc(x.pillar)}</span>` : ''}</div>
      <h4>${esc(x.title)}</h4>
      ${x.hook ? `<p class="hi-hook">Opening: “${esc(x.hook)}”</p>` : ''}
      <p class="hi-why">${esc(x.why)}</p>
      ${x.rides ? `<p class="hi-rides">Rides <a href="${esc(x.rides.url)}" target="_blank" rel="noopener">“${esc(x.rides.title)}”</a>: ${esc(num(x.rides.views))} views, ${esc(x.rides.ageDays < 1 ? 'today' : Math.round(x.rides.ageDays) + ' day' + (Math.round(x.rides.ageDays) === 1 ? '' : 's') + ' old')}${x.rides.timesSubs ? `, ${esc(fx(x.rides.timesSubs))} its channel's subscribers` : ''}</p>` : ''}
      ${x.forecast ? `<p class="hi-fc">Forecast: ${x.forecast >= 0.9 && x.forecast <= 1.1 ? 'about your typical views' : `about ${esc(fx(x.forecast))} your typical views`}${(x.forecastWhy || []).length ? `, from ${esc(x.forecastWhy.join(' and '))}` : ''}</p>` : ''}
      <div class="row">${x.planned ? `<a class="btn sm" href="#calendar">${ic('cal')}Planned for ${esc(fmtWhen(x.planned))}</a>` : `<button class="btn sm pri" data-act="hi-write" data-i="${i}">${ic('studio')}Write pack</button><button class="btn sm" data-act="hi-plan" data-i="${i}">${ic('cal')}Plan it</button>`}</div></li>`).join('')}</ul>
    <p class="note fine-dark">New ideas arrive every morning, built from ${esc(ch.title)}'s own results${y.trending ? ' and what\'s breaking out in “' + esc(y.niche) + '” right now' : ''}.</p></div>`;
}

function learnedHTML(ch, d, busy) {
  if (!d) return '';
  const p = d.profile, ago = since((Date.now() - p.at) / 36e5);
  if (p.empty) return `<div class="panel learned"><div class="panel-h"><span>What HookLine learned</span></div>
    <p class="note" style="margin:0">${esc(ch.title)} has no public or scheduled videos yet, so there's nothing of its own to learn from. HookLine leaves out unlisted, private and old unposted videos. ${p.niche ? `Ideas start from its niche, "${esc(p.niche)}", until it posts.` : ''}</p></div>`;
  const pills = p.pillars.length > 1 ? `<div class="lr-sec"><h5>Content pillars</h5>${p.pillars.map(x => `<div class="pill-row"><span class="pr-nm">${esc(x.name)}</span><span class="pr-bar" role="img" aria-label="${x.share}% of uploads"><i style="width:${Math.max(4, x.share)}%"></i></span><span class="pr-m${x.mult >= 1.2 ? ' up' : x.mult <= 0.8 ? ' down' : ''}">${esc(xUsual(x.mult))}</span>${x.trend === 'rising' || x.trend === 'cooling' ? `<span class="pr-tr ${x.trend === 'rising' ? 'up' : 'down'}">${x.trend === 'rising' ? 'Rising lately' : 'Cooling lately'}${x.recent ? `: newest uploads ${esc(xUsual(x.recent))}` : ''}</span>` : ''}</div>`).join('')}
    <p class="note" style="margin:6px 0 0">Bar: share of your uploads. Right: typical views against your usual for the same format.</p></div>` : '';
  const drv = `<div class="lr-sec"><h5>What gets views on this channel</h5>${p.drivers.length ? p.drivers.map(x => `<div class="lr-kv"><span>${esc(x.label)} <span class="note">(${x.on} videos)</span></span><span class="v ${x.effect > 0 ? 'up' : 'down'}">${x.effect > 0 ? '+' : '−'}${Math.abs(x.effect)}% views</span></div>`).join('')
    : `<p class="note" style="margin:0">${p.n < 8 ? `HookLine needs at least 8 public videos older than 2 days to tell what drives views. It has ${p.n} so far.` : 'No signal stands out yet: your videos do about the same with or without each one. This fills in as you post.'}</p>`}</div>`;
  const pb = hasFeat('learn2') && d.playbook;
  const res = { worked: ['Worked', 'up'], 'as usual': ['As usual', ''], underperformed: ['Below usual', 'down'] };
  const recent = pb && (pb.recent || []).length ? `<div class="lr-sec"><h5>How your latest uploads did</h5>${pb.recent.slice(0, 5).map(g => `<div class="lr-res"><div class="lr-kv"><span class="t">${esc(g.title)}</span><span class="v ${res[g.result][1]}">${res[g.result][0]}, ${esc(xUsual(g.actual))}</span></div>
      <p class="note">${[g.predicted ? `Forecast ${esc(fx(g.predicted))}, ${esc(g.vsForecast)}` : '', g.why.length ? esc(g.why.slice(0, 2).join(', ')) : '', g.stall ? esc(g.stall) : '', (g.quality || []).length ? esc(g.quality[0]) : ''].filter(Boolean).join('. ')}</p></div>`).join('')}
    ${pb.model ? `<p class="note" style="margin:8px 0 0">${esc(pb.model.summary)}</p>` : ''}</div>` : '';
  const rules = pb && pb.rules.length ? `<div class="lr-sec"><h5>What HookLine follows when it writes for you</h5><ul class="lr-rules">${pb.rules.filter(r => !/^Recent uploads/.test(r)).slice(0, 6).map(r => `<li>${esc(r)}</li>`).join('')}</ul>
    <p class="note" style="margin:6px 0 0">Packs, ideas, titles and descriptions follow these. Your channel's learning stays in your account.</p></div>` : '';
  // Shorts and longform find their audience at different times, so each gets its own windows.
  const rows = ws => ws.map(b => `<div class="lr-kv"><span>${esc(slotTxt(b))}${b.n ? ` <span class="note">(${b.n} videos)</span>` : ''}</span><span class="v${b.mult >= 1.2 ? ' up' : ''}">${esc(xUsual(b.mult))}</span></div>`).join('');
  const fmtWins = (k, label) => { const ws = (p.bestBy[k] || []).filter(b => b.mult >= 1.1), n = p.formats[k].n;
    const kind = label === 'Shorts' ? 'Shorts' : 'longform';
    const why = n < 6 ? `Only ${n} ${label === 'Shorts' ? (n === 1 ? 'Short' : 'Shorts') : 'longform video' + (n === 1 ? '' : 's')} so far, too few to tell. HookLine uses the niche's ${kind} times until it has 6.`
      : `No time stands out yet: no day and time has 2 or more of your ${label === 'Shorts' ? 'Shorts' : 'longform videos'} doing better than usual. HookLine uses the niche's ${kind} times for now.`;
    return ws.length ? `<p class="lr-sub">${label}</p>${rows(ws)}` : n ? `<p class="lr-sub">${label}</p><p class="note" style="margin:2px 0 4px">${why}</p>` : ''; };
  const winHTML = p.bestBy ? fmtWins('short', 'Shorts') + fmtWins('long', 'Longform') : rows(p.best.filter(b => b.mult >= 1.1));
  const best = winHTML ? `<div class="lr-sec"><h5>Your best posting times</h5>${winHTML}<p class="note" style="margin:6px 0 0">From your own videos, in your time zone (${esc(TZ)})${p.bestBy ? '' : ', Shorts and longform together. Press Relearn to split them'}.</p></div>` : '';
  const f = p.formats, fl = (k, l) => f[k].n ? `<div class="lr-kv"><span>${l} <span class="note">(${f[k].n} videos)</span></span><span class="v">${esc(num(f[k].medViews))} typical views${f[k].retention ? `, ${f[k].retention}% viewed` : ''}</span></div>` : '';
  const fm = f.short.n || f.long.n ? `<div class="lr-sec"><h5>Shorts and longform</h5>${fl('short', 'Shorts')}${fl('long', 'Longform')}</div>` : '';
  const c = p.cadence, rh = [c.perWeek ? `About ${c.perWeek >= 1 ? Math.round(c.perWeek) : c.perWeek} upload${c.perWeek >= 1.5 ? 's' : ''} a week` : '', c.daysSinceLast != null ? `last one ${c.daysSinceLast < 1 ? 'today' : Math.round(c.daysSinceLast) + ' day' + (Math.round(c.daysSinceLast) === 1 ? '' : 's') + ' ago'}` : '', c.nextScheduled ? `next scheduled ${fmtWhen(c.nextScheduled)}` : 'nothing scheduled on YouTube'].filter(Boolean).join(', ');
  return `<div class="panel learned"><div class="panel-h"><span>What HookLine learned</span><span class="num">From ${p.studied || p.n} videos</span></div>
    <div class="lr-sec"><p class="lr-niche">${esc(p.niche || 'Niche not clear yet')}</p>${p.focus ? `<p class="note" style="margin:4px 0 0">${esc(p.focus)}</p>` : ''}${p.niche ? `<button class="btn sm" style="margin-top:10px" data-act="q" data-q="${esc(p.niche)}">${ic('scan')}Scan this niche</button>` : ''}</div>
    ${pills}${rules}${recent}${drv}${best}${fm}
    <div class="lr-sec"><h5>Upload rhythm</h5><p style="margin:0;font-size:13px">${esc(rh.charAt(0).toUpperCase() + rh.slice(1))}.</p></div>
    <div class="lr-foot"><span class="note">${p.confidence === 'high' ? 'Plenty of videos to learn from.' : p.confidence === 'medium' ? 'Good start. It gets sharper with every upload.' : 'Early read: only a few videos so far.'} Updated ${esc(ago)}.</span>${busy === 'refresh' ? '<button class="btn sm" disabled><span class="spin"></span>Relearning…</button>' : `<button class="btn sm ghost" data-act="hi-refresh" title="Re-reads the channel's latest 50 videos and its analytics">${ic('refresh')}Relearn</button>`}</div></div>`;
}

function breakoutsHTML(ch, d) {
  const b = d ? d.profile.breakouts : [];
  if (!b.length) return '';
  return `<div class="panel"><div class="panel-h"><span>Breakouts</span><span class="num">Beat your usual views</span></div>
    <div class="linklist">${b.map(v => `<button data-act="vid-edit" data-ch="${esc(ch.id)}" data-id="${esc(v.id)}"><img class="bo-th" src="${esc(v.thumb)}" alt="" referrerpolicy="no-referrer"><span class="t"><b>${esc(v.title)}</b><span>${esc(xUsual(v.mult))}, ${esc(num(v.views))} views, ${v.isShort ? 'Short' : 'longform'}</span></span>${ic('edit')}</button>`).join('')}</div></div>`;
}

// Which channel a saved pack belongs to: the one it was planned for, uploaded to, or written from.
// Packs saved before HookLine recorded a channel belong to the first linked channel if it was the only one linked
// back then; otherwise nobody knows, so they're "none" until the person picks a channel for them.
function packCh(p) {
  const chs = homeChannels(), known = id => id && chs.some(c => c.id === id);
  const rec = [p.ch, p.youtube && p.youtube.channelId, p.learned && p.learned.channelId].filter(Boolean);
  if (rec.length) return rec.find(known) || null;
  if (chs.length === 1) return chs[0].id;
  const by = [...chs].sort((a, b) => (a.connectedAt || 0) - (b.connectedAt || 0));
  return by.length > 1 && by[1].connectedAt && p.at < by[1].connectedAt ? by[0].id : null;
}
// The channel picked on Home, shared with Saved.
const learnedNiche = id => id ? ((HI.data[id] || LS.get('hi:' + id, null) || {}).profile || {}).niche || '' : '';
// The one channel picker, in the header. Every page works on the picked channel.
function pickCh(id) {
  const was = (curCh() || {}).id; HI.ch = id; LS.set('homeCh', id); SV.none = false;
  // A Studio niche that came from the last channel follows the switch; one the person typed stays.
  if (was !== id && learnedNiche(id) && (!ST.niche || ST.niche === learnedNiche(was))) { ST.niche = learnedNiche(id); syncStudioForm(); }
  renderChPick(); renderSavedCount();
  const v = (location.hash.replace('#', '') || 'home').split(/[/?]/)[0];
  if (v === 'home') renderHome(); else if (v === 'saved') renderSaved(); else if (v === 'calendar') renderCalendar();
  else if (v === 'channels' && CH.open && CH.open !== id) { CH.open = id; renderChannels(); }
}
function renderChPick() {
  const w = $('#chWrap'), chs = homeChannels(), c = curCh(); if (!w) return;
  w.hidden = chs.length < 2; if (w.hidden) return;
  $('#chBtn').setAttribute('aria-label', `Channel: ${c.title}. Switch channel`);
  $('#chBtn').innerHTML = `${avatar(c, 32)}<b>${esc(c.title)}</b><span class="cv">${ic('chev')}</span>`;
}
function toggleChMenu(open) {
  const m = $('#chMenu'), b = $('#chBtn'); if (!m) return;
  const show = open == null ? m.hidden : open, cur = curCh();
  if (show) m.innerHTML = `<div class="um-sec first"><span class="lbl">Channel</span>${homeChannels().map(c => `<button type="button" role="menuitemradio" class="acc" aria-checked="${c.id === cur.id}" data-pick="${esc(c.id)}">${avatar(c, 36)}<span class="t"><b>${esc(c.title)}</b><span>${esc(subsTxt(c))}</span></span>${c.id === cur.id ? ic('check') : ''}</button>`).join('')}</div>
    <div class="um-sec"><a role="menuitem" class="acc" href="#channels" data-chall>${ic('user')}<span class="t"><b>Manage channels</b></span></a></div>`;
  m.hidden = !show; b.setAttribute('aria-expanded', String(show));
  if (show) setTimeout(() => (m.querySelector('[aria-checked=true]') || m.querySelector('button'))?.focus(), 0);
}
document.addEventListener('click', e => {
  if (e.target.closest('#chBtn')) { toggleChMenu(); return; }
  const p = e.target.closest('[data-pick]');
  if (p) { pickCh(p.dataset.pick); toggleChMenu(false); $('#chBtn').focus(); return; }
  if (e.target.closest('[data-chall]')) CH.open = null;
  if (!e.target.closest('#chMenu') || e.target.closest('[data-chall]')) toggleChMenu(false);
});
document.addEventListener('keydown', e => {
  const m = $('#chMenu'); if (!m || m.hidden) return;
  if (e.key === 'Escape') { toggleChMenu(false); $('#chBtn').focus(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const l = [...m.querySelectorAll('.acc')], i = l.indexOf(document.activeElement); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); e.preventDefault(); }
});
const curCh = () => { const chs = homeChannels(); return chs.find(c => c.id === HI.ch) || chs[0] || null; };
function comingHTML(ch, chs) {
  // Only this channel's packs. Packs not tied to a channel show only when one channel is linked.
  const now = Date.now(), mine = p => { const c = packCh(p); return c ? c === ch.id : chs.length === 1; };
  const up = SAVED.filter(p => p.postAt && p.postAt > now - 36e5 && mine(p)).sort((a, b) => a.postAt - b.postAt).slice(0, 4);
  return `<div class="panel"><div class="panel-h"><span>Coming up</span><a href="#calendar">Calendar</a></div>
    ${up.length ? `<div class="linklist">${up.map(p => `<button data-act="open-saved" data-id="${esc(p.id)}"><span class="t"><b>${esc(p.titles?.[0] || p.idea?.name || 'Untitled')}</b><span>${esc(fmtWhen(p.postAt))}, ${p.fmt === 'long' ? 'longform' : 'Short'}</span></span>${ic('chev')}</button>`).join('')}</div>`
      : `<p class="note" style="margin:0">Nothing planned for ${esc(ch.title)} yet. Press Plan it on one of today's ideas and it lands on your calendar.</p>`}</div>`;
}

function renderHomeChannel(o, chs) {
  const ch = chs.find(c => c.id === HI.ch) || chs[0]; HI.ch = ch.id;
  if (!HI.data[ch.id]) { const c = LS.get('hi:' + ch.id, null); if (c && c.profile) HI.data[ch.id] = c; }
  const d = HI.data[ch.id], busy = HI.busy[ch.id], err = HI.err[ch.id];
  const today = (S.me && S.me.day ? S.me.day : HLP.dayKey(new Date(), TZ)).replace(/^d/, '');
  // A profile cached from before the server learned only from posted and scheduled videos is fetched again.
  const need = hasFeat('learn4') ? 4 : hasFeat('learn3') ? 3 : 0, stale = d && (d.profile?.v || 0) < need;
  if (!busy && !err && (!d || stale || d.daily?.day !== today || Date.now() - (d.profile?.at || 0) > 20 * 36e5) && !HI.fetched?.[ch.id]) { (HI.fetched = HI.fetched || {})[ch.id] = 1; loadInsights(ch.id); }
  if (!CH.ov[ch.id]) loadOv(ch.id);
  const strip = `<div class="hc-strip">${avatar(ch, 40)}<div class="t"><b>${esc(ch.title)}</b><span>${esc(subsTxt(ch))}${d ? `, learned from ${d.profile.studied || d.profile.n} videos` : ''}</span></div></div>`;
  const usage = S.me ? `<div class="panel"><div class="panel-h"><span>${S.me.unlimited ? 'Usage (admin, no limits)' : esc(planInfo().name) + ' plan usage'}</span>${S.me.unlimited ? '' : '<a href="#plans">Plans</a>'}</div><div class="meters">${Object.keys(HLP.METERS).map(k => meterHTML(k)).join('')}</div></div>` : '';
  o.innerHTML = `${strip}<div class="home-grid"><div class="stack">${todayHTML(ch, d, busy, err)}${pulseHTML(ch)}${breakoutsHTML(ch, d)}</div>
    <div class="stack">${learnedHTML(ch, d, busy)}${comingHTML(ch, chs)}${usage}</div></div>`;
}

/* ---------- acting on an idea ---------- */
const ideaAngle = x => `Make this exact video idea: "${x.title}". Opening line: "${x.hook}". Keep the title close to this one.${x.rides ? ` It rides what's working in "${x.rides.title}" (${x.rides.views} views, ${x.rides.ageDays} days old): take its format or hook, never its characters or title.` : ''}`;
function writeIdea(i) {
  const d = HI.data[HI.ch], x = d && d.daily.ideas[+i]; if (!x) return;
  ST.niche = d.profile.niche || ST.niche; ST.fmt = x.format; ST.angle = ideaAngle(x); ST.ideaTitle = x.title; ST.forCh = HI.ch;
  go('studio'); syncStudioForm(); generate();
}
async function planIdea(i, btn) {
  const d = HI.data[HI.ch], x = d && d.daily.ideas[+i]; if (!x) return;
  const niche = d.profile.niche || ST.niche; if (!niche) { toast('HookLine hasn\'t worked out this channel\'s niche yet'); return; }
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Planning…';
  try {
    const scan = SCAN && SCAN.q.toLowerCase() === niche.toLowerCase() && Date.now() - SCAN.at < 6 * 36e5 ? SCAN : await getScan(niche, 30, false);
    const p = prof(), A = analyze(scan);
    const own = (d.profile.bestBy ? d.profile.bestBy[x.format] || [] : []).filter(b => b.mult >= 1.1), best = own.length ? own : (A.F[x.format] || A.F.all).heat.best;
    const sl = planSlots({ days: p.days, hour: p.hour ?? 18, span: 21, best, fmt: x.format })[0];
    if (!sl) { toast('Every slot in the next 3 weeks is taken. Open the calendar to make room.'); return; }
    const c = { ...context(scan, x.format, niche), days: p.days, hour: p.hour ?? 18, chan: p.chan || d.profile.channel.title };
    let base = null, mode = 'formula';
    if (aiReady() && (unlimited() || left('packs') > 0)) {
      try { const r = await aiPacks([c], [], ideaAngle(x), HI.ch); base = r.find(y => y.format === x.format) || r[0]; if (base && base.titles.length && base.idea.name) mode = 'ai'; else base = null; }
      catch (e) { if (e.status !== 402) toast(`${aiName()} couldn't write it, so the template engine was used`); }
    }
    if (!base) base = formula(c);
    base = { ...base, titles: [x.title, ...base.titles.filter(t => t !== x.title)].slice(0, 5) };
    const pack = buildPack(c, base, { mode, at: Date.now(), slot: { at: sl.at, when: fmtWhen(sl.at), label: 'Content calendar', cadence: true }, id: Date.now() + '-idea-' + x.format });
    pack.ch = HI.ch; // this channel's plan: shows under its Coming up, never another channel's
    if (!(await savePack(pack))) return;
    const k = c.days.length ? 'cadence:' + c.chan.toLowerCase() : 'booked:' + niche.toLowerCase() + '|' + x.format;
    LS.set(k, [...LS.get(k, []), sl.at]);
    x.planned = sl.at; LS.set('hi:' + HI.ch, d); refreshMe().then(renderUsage);
    toast('Planned for ' + fmtWhen(sl.at));
  } catch (e) { if (e.status !== 402) toast(e.message); }
  finally { if (onHome()) renderHome(); }
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'hi-more') loadInsights(HI.ch, { more: true });
  else if (a === 'hi-refresh') loadInsights(HI.ch, { refresh: true });
  else if (a === 'hi-retry') { HI.err[HI.ch] = null; loadInsights(HI.ch); }
  else if (a === 'hi-write') writeIdea(t.dataset.i);
  else if (a === 'hi-plan') planIdea(t.dataset.i, t);
  else if (a === 'hi-open-ch') { CH.open = HI.ch; }
});
