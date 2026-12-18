
/* ---------- saved packs: library + planner (Firestore, cached on this device) ---------- */
let SAVED = LS.get('saved', []);
const SV = Object.assign({ view: 'board', f: 'all' }, LS.get('sv', {}));
const cacheSaved = () => { if (!LS.set('saved', SAVED.slice(0, 200))) LS.set('saved', SAVED.slice(0, 40)); renderSavedCount(); };
const savedCap = () => unlimited() ? null : planInfo().saved;
async function loadSaved() {
  if (!FB.api || !FB.api.packs) return;
  try {
    SAVED = await FB.api.packs();
    // One-time copy of packs saved in the v1 app on this device.
    if (!LS.get('v1imported', false)) {
      LS.set('v1imported', true);
      let old = []; try { old = JSON.parse(localStorage.getItem('hl_saved') || '[]'); } catch {}
      const fresh = old.filter(p => p && p.id && !SAVED.some(x => x.id === p.id)).slice(0, savedCap() ?? 200);
      for (const p of fresh) { p.status = p.status || 'idea'; await FB.api.savePack(p).catch(() => {}); SAVED.push(p); }
      if (fresh.length) toast(`Copied ${fresh.length} saved pack${fresh.length > 1 ? 's' : ''} from the old app`);
      SAVED.sort((a, b) => b.at - a.at);
    }
    cacheSaved();
    if (location.hash.startsWith('#saved')) renderSaved();
    if (location.hash.startsWith('#home') || !location.hash) renderHome();
  } catch (e) { console.warn('saved packs', e); }
}
async function savePack(p) {
  const cap = savedCap();
  if (cap != null && SAVED.length >= cap) { showLimit({ meter: 'saved', plan: planInfo().id, message: `The ${planInfo().name} plan keeps up to ${cap} saved packs. Delete one or upgrade for an unlimited library.` }); return false; }
  const doc = { ...p, status: p.status || (p.postAt ? 'scheduled' : 'idea') };
  SAVED = [doc, ...SAVED.filter(x => x.id !== doc.id)]; cacheSaved();
  try { if (FB.api && FB.api.savePack) await FB.api.savePack(doc); } catch (e) { toast('Saved on this device only: ' + e.message); }
  return true;
}
async function updatePack(id, patch) {
  const p = SAVED.find(x => x.id === id); if (!p) return;
  Object.assign(p, patch); cacheSaved();
  try { if (FB.api && FB.api.updatePack) await FB.api.updatePack(id, patch); } catch (e) { toast('Couldn\'t sync: ' + e.message); }
}
async function deletePack(id) {
  SAVED = SAVED.filter(x => x.id !== id); cacheSaved();
  try { if (FB.api && FB.api.deletePack) await FB.api.deletePack(id); } catch {}
}
function renderSavedCount() { const c = $('#savedCount'); if (c) { c.hidden = !SAVED.length; c.textContent = SAVED.length; } }
const statusLabel = s => (STATUS.find(x => x[0] === (s || 'idea')) || STATUS[0])[1];
const fmtBadge = p => `<span class="badge${p.fmt === 'long' ? ' long' : ''}">${p.fmt === 'long' ? 'Long' : 'Short'}</span>`;
function pcard(p) {
  return `<button class="pcard" data-act="open-saved" data-id="${esc(p.id)}"><b>${esc(p.idea?.name || 'Untitled')}</b><span class="meta">${fmtBadge(p)}<span>${esc(p.niche)}</span></span>${p.postAt ? `<span class="when">${esc(fmtWhen(p.postAt))}</span>` : ''}</button>`;
}
function renderSaved() {
  LS.set('sv', SV);
  const tools = $('#savedTools');
  tools.innerHTML = `<div class="seg" role="radiogroup" aria-label="Layout">${[['board', 'Board'], ['cal', 'Calendar'], ['list', 'List']].map(([k, l]) => `<button role="radio" aria-checked="${SV.view === k}" data-act="sv-view" data-k="${k}">${l}</button>`).join('')}</div>
    <div class="seg" role="radiogroup" aria-label="Format">${[['all', 'All'], ['short', 'Shorts'], ['long', 'Longform']].map(([k, l]) => `<button role="radio" aria-checked="${SV.f === k}" data-act="sv-f" data-k="${k}">${l}</button>`).join('')}</div>
    <button class="btn sm" data-act="export-csv">${ic('download')}Export CSV</button>`;
  const o = $('#savedOut');
  const list = SAVED.filter(p => SV.f === 'all' || p.fmt === SV.f);
  if (!SAVED.length) { o.innerHTML = `<div class="empty"><h3>Nothing saved yet</h3><p>Generate a pack in the Studio and press Save pack. It lands here on your upload schedule, ready to move from idea to posted.</p><a class="btn pri" href="#studio">Open the Studio</a></div>`; return; }
  const cap = savedCap();
  const capNote = cap != null ? `<p class="note">${SAVED.length} of ${cap} saved packs on the ${esc(planInfo().name)} plan.</p>` : '';
  if (SV.view === 'board') {
    o.innerHTML = capNote + `<div class="board">${STATUS.map(([k, l]) => { const items = list.filter(p => (p.status || 'idea') === k).sort((a, b) => (a.postAt || 9e15) - (b.postAt || 9e15)); return `<section class="col" aria-label="${l}"><div class="col-h ${k}"><span>${l}</span><span class="num">${items.length}</span></div>${items.map(pcard).join('') || '<p class="col-empty">Nothing here</p>'}</section>`; }).join('')}</div>`;
  } else if (SV.view === 'cal') {
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const sched = list.filter(p => p.postAt && p.postAt >= +now && (p.status || 'idea') !== 'posted').sort((a, b) => a.postAt - b.postAt);
    const days = new Map();
    for (const p of sched) { const d = new Date(p.postAt); d.setHours(0, 0, 0, 0); const k = +d; if (!days.has(k)) days.set(k, []); days.get(k).push(p); }
    const unsched = list.filter(p => !p.postAt && (p.status || 'idea') !== 'posted');
    o.innerHTML = capNote + `<div class="agenda">${[...days].map(([d, ps]) => `<section class="aday${d === +now ? ' today' : ''}"><h3>${esc(fmtDay(d))}${d === +now ? ', today' : ''}</h3>${ps.map(p => `<button class="arow" data-act="open-saved" data-id="${esc(p.id)}"><span class="num">${esc(fmtTime(p.postAt))}</span><span><b>${esc(p.idea?.name || 'Untitled')}</b><span class="note">${p.fmt === 'long' ? 'Longform' : 'Short'} for ${esc(p.niche)}, ${esc(statusLabel(p.status).toLowerCase())}</span></span>${ic('chev')}</button>`).join('')}</section>`).join('') || '<p class="note">No upcoming posts. Open a pack and set a post time, or set your upload days in the Studio so new packs land on your schedule.</p>'}
      ${unsched.length ? `<section class="aday"><h3>No post time yet <span class="num">${unsched.length}</span></h3>${unsched.map(p => `<button class="arow" data-act="open-saved" data-id="${esc(p.id)}"><span class="num">–</span><span><b>${esc(p.idea?.name || 'Untitled')}</b><span class="note">${p.fmt === 'long' ? 'Longform' : 'Short'} for ${esc(p.niche)}</span></span>${ic('chev')}</button>`).join('')}</section>` : ''}</div>`;
  } else {
    o.innerHTML = capNote + list.map(p => `<article class="lrow">${p.seed ? `<div class="th"><img loading="lazy" src="${esc(p.seed.thumb)}" alt=""></div>` : `<div class="ph">${esc(p.thumbText)}</div>`}
      <div><b>${esc(p.idea?.name || 'Untitled')}</b><span class="note">${p.fmt === 'short' ? 'Short' : 'Longform'} for ${esc(p.niche)}, ${esc(statusLabel(p.status).toLowerCase())}${p.postAt ? ', ' + esc(fmtWhen(p.postAt)) : ''}</span></div>
      <div class="row"><button class="btn sm" data-act="open-saved" data-id="${esc(p.id)}">Open</button><button class="btn sm" data-act="copy" data-c="${clip(packText(p))}">${ic('copy')}Copy</button><button class="btn sm danger" data-act="del-saved" data-id="${esc(p.id)}" aria-label="Delete ${esc(p.idea?.name || 'pack')}">${ic('trash')}</button></div></article>`).join('');
  }
}
function exportCsv() {
  if (!unlimited() && !planInfo().exportCsv) { openSheet(`<div class="sheet-hd"><h2>CSV export is on Creator and Studio</h2><button class="ib" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div><p>Export your library and planner to a spreadsheet with titles, descriptions, tags and post times.</p><div class="row"><button class="btn pri" data-act="checkout" data-plan="creator" data-iv="month">Upgrade to Creator</button><a class="btn" href="#plans" data-act="sheet-close">Compare plans</a></div>`); return; }
  const cols = ['Idea', 'Format', 'Niche', 'Status', 'Post at', 'Title 1', 'Title 2', 'Title 3', 'Description', 'Tags', 'Hashtags', 'Thumbnail text', 'Hook'];
  const q = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  const rows = SAVED.map(p => [p.idea?.name, p.fmt, p.niche, statusLabel(p.status), p.postAt ? new Date(p.postAt).toISOString() : '', ...(p.titles || []).concat(['', '', '']).slice(0, 3), p.description, (p.tags || []).join(', '), (p.hashtags || []).join(' '), p.thumbText, p.idea?.hook].map(q).join(','));
  const blob = new Blob(['\ufeff' + [cols.map(q).join(','), ...rows].join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'hookline-packs.csv'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Exported ' + SAVED.length + ' packs');
}
