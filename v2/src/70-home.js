
/* ---------- home ---------- */
function renderHome() {
  const o = $('#homeOut'); if (!o) return;
  $('#homeDate').textContent = new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  const now = Date.now();
  const upcoming = SAVED.filter(p => p.postAt && p.postAt > now - 36e5 && (p.status || 'idea') !== 'posted').sort((a, b) => a.postAt - b.postAt);
  const next = upcoming[0];
  const p0 = prof();
  const nextUp = next ? `<div class="panel next-up"><div class="panel-h"><span>Next up</span><a href="#saved" data-act="sv-cal">Calendar</a></div>
      <span class="when"><span class="tally"></span>${esc(fmtWhen(next.postAt))}</span>
      <h4>${esc(next.idea?.name || 'Untitled')}</h4>
      <p class="note">${next.fmt === 'long' ? 'Longform' : 'Short'} for ${esc(next.niche)}, ${esc(statusLabel(next.status).toLowerCase())}</p>
      <div class="row" style="margin-top:12px"><button class="btn sm pri" data-act="open-saved" data-id="${esc(next.id)}">Open pack</button>${(next.status || 'idea') !== 'made' ? `<button class="btn sm" data-act="mark" data-id="${esc(next.id)}" data-s="made">Mark as made</button>` : `<button class="btn sm" data-act="mark" data-id="${esc(next.id)}" data-s="posted">Mark as posted</button>`}</div>
      ${upcoming.length > 1 ? `<div class="linklist" style="margin-top:14px">${upcoming.slice(1, 4).map(p => `<button data-act="open-saved" data-id="${esc(p.id)}"><span class="t"><b>${esc(p.idea?.name || 'Untitled')}</b><span>${esc(fmtWhen(p.postAt))}</span></span>${ic('chev')}</button>`).join('')}</div>` : ''}</div>`
    : `<div class="panel next-up"><div class="panel-h"><span>Next up</span></div><h4>Nothing scheduled yet</h4><p class="note">${p0.days.length ? 'Generate a pack and save it. It takes the next open slot on your upload schedule.' : 'Set your upload days in the Studio, then generate a pack. Each one takes the next open slot.'}</p><div class="row" style="margin-top:12px"><a class="btn sm pri" href="#studio">Open the Studio</a></div></div>`;
  const usage = S.mode === 'server' && S.me ? `<div class="panel"><div class="panel-h"><span>${S.me.unlimited ? 'This month (admin, no limits)' : esc(planInfo().name) + ' plan this month'}</span>${S.me.unlimited ? '' : '<a href="#plans">Plans</a>'}</div><div class="meters">${Object.keys(HLP.METERS).map(k => meterHTML(k)).join('')}</div></div>`
    : S.mode === 'direct' ? `<div class="panel"><div class="panel-h"><span>Direct mode</span></div><p class="note" style="margin:0">HookLine is using the owner's keys with no plan limits. Today: <span class="num">${esc(num(quotaLocal().u))}</span> of 10,000 YouTube units.</p></div>` : '';
  let last = '';
  if (SCAN) {
    const A = analyze(SCAN), b0 = A.F.all.heat.best[0], bo = A.F.all.bo[0];
    last = `<div class="panel"><div class="panel-h"><span>Last scan</span><a href="#niche">Open</a></div>
      <p style="margin:0 0 10px;display:flex;gap:10px;align-items:center"><span class="tally"></span><b style="font-weight:500">${esc(SCAN.q)}</b><span class="note">${since((now - SCAN.at) / 36e5)}</span></p>
      <div class="kpis" style="grid-template-columns:repeat(3,1fr)"><div class="kpi"><b>${A.F.all.list.length}</b><span>videos</span></div><div class="kpi"><b>${b0 ? DAYS[b0.d] + ' ' + hr(b0.b * 3) : '–'}</b><span>best time</span></div><div class="kpi"><b>${bo && bo.ratio != null ? fx(bo.ratio) : '–'}</b><span>top breakout vs subs</span></div></div>
      ${bo ? `<p class="note" style="margin:10px 0 0">Top breakout: “${esc(bo.title)}”</p>` : ''}</div>`;
  }
  const recent = SAVED.slice(0, 4);
  const lib = recent.length ? `<div class="panel"><div class="panel-h"><span>Recently saved</span><a href="#saved">All saved</a></div><div class="linklist">${recent.map(p => `<button data-act="open-saved" data-id="${esc(p.id)}"><span class="t"><b>${esc(p.idea?.name || 'Untitled')}</b><span>${p.fmt === 'long' ? 'Longform' : 'Short'}, ${esc(statusLabel(p.status).toLowerCase())}</span></span>${ic('chev')}</button>`).join('')}</div></div>` : '';
  const rq = recentQ();
  o.innerHTML = `${rq.length ? `<div class="chips">${rq.slice(0, 6).map(q => `<button class="chip" data-act="q" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>` : ''}
    <div class="home-grid"><div class="stack">${nextUp}${last}</div><div class="stack">${usage}${lib}</div></div>`;
}
