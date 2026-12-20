
/* ---------- saved packs: library + planner (Firestore, cached on this device) ---------- */
let SAVED = LS.get('saved', []);
const SV = Object.assign({ f: 'all', q: '' }, LS.get('sv', {}));
const cacheSaved = () => { if (!LS.set('saved', SAVED.slice(0, 200))) LS.set('saved', SAVED.slice(0, 40)); renderSavedCount(); };
const savedCap = () => unlimited() ? null : planInfo().saved;
async function loadSaved() {
  if (!FB.api || !FB.api.packs) return;
  try {
    SAVED = await FB.api.packs();
    // One-time copy of packs saved in the v1 app on this device.
    let v1done = true; try { v1done = !!localStorage.getItem('hl_v1done'); } catch {}
    if (!v1done) {
      try { localStorage.setItem('hl_v1done', '1'); } catch {}
      let old = []; try { old = JSON.parse(localStorage.getItem('hl_saved') || '[]'); } catch {}
      const fresh = old.filter(p => p && p.id && !SAVED.some(x => x.id === p.id)).slice(0, savedCap() ?? 200);
      for (const p of fresh) { p.status = p.status || 'idea'; await FB.api.savePack(p).catch(() => {}); SAVED.push(p); }
      if (fresh.length) toast(`Copied ${fresh.length} saved pack${fresh.length > 1 ? 's' : ''} from the old app`);
      SAVED.sort((a, b) => b.at - a.at);
    }
    cacheSaved();
    if (location.hash.startsWith('#saved')) renderSaved();
    if (location.hash.startsWith('#calendar')) renderCalendar();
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
const fmtBadge = p => `<span class="badge${p.fmt === 'long' ? ' long' : ' trend'}">${p.fmt === 'long' ? 'Longform' : 'Short'}</span>`;
function renderSaved() {
  LS.set('sv', { f: SV.f });
  const tools = $('#savedTools');
  tools.innerHTML = `<button class="btn sm" data-act="export-csv">${ic('download')}Export CSV</button>`;
  const o = $('#savedOut');
  if (!SAVED.length) { o.innerHTML = `<div class="empty"><h3>Nothing saved yet</h3><p>Generate a pack in the Studio and press Save pack. It shows up here.</p><a class="btn pri" href="#studio">Open the Studio</a></div>`; return; }
  const cap = savedCap();
  $('#savedSub').textContent = cap != null ? `${SAVED.length} of ${cap} saved packs on the ${planInfo().name} plan, newest first.` : `${SAVED.length} saved pack${SAVED.length === 1 ? '' : 's'}, newest first.`;
  if (!$('#savedQ')) {
    o.innerHTML = `<div class="saved-bar"><input id="savedQ" type="search" placeholder="Search saved packs" aria-label="Search saved packs" value="${esc(SV.q || '')}">
      <div class="seg" role="radiogroup" aria-label="Format">${[['all', 'All'], ['short', 'Shorts'], ['long', 'Longform']].map(([k, l]) => `<button role="radio" aria-checked="${SV.f === k}" data-act="sv-f" data-k="${k}">${l}</button>`).join('')}</div></div><div id="savedList"></div>`;
  } else $$('[data-act=sv-f]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.k === SV.f)));
  renderSavedList();
}
function renderSavedList() {
  const q = (SV.q || '').toLowerCase().trim();
  const list = SAVED.filter(p => (SV.f === 'all' || p.fmt === SV.f) && (!q || [p.idea?.name, p.niche, ...(p.titles || [])].join(' ').toLowerCase().includes(q)));
  $('#savedList').innerHTML = list.length ? `<div class="slist">${list.map(p => `<article class="lrow">${p.seed ? `<div class="th"><img loading="lazy" src="${esc(p.seed.thumb)}" alt=""></div>` : `<div class="ph">${esc(p.thumbText || p.idea?.name || '')}</div>`}
      <div><b>${esc(p.idea?.name || 'Untitled')}</b><div class="meta">${fmtBadge(p)}<span>${esc(p.niche)}</span><span>Saved ${esc(new Date(p.at).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</span>${p.postAt && p.postAt > Date.now() ? `<span>Post ${esc(fmtWhen(p.postAt))}</span>` : ''}</div></div>
      <div class="acts"><button class="btn sm pri" data-act="open-saved" data-id="${esc(p.id)}">Open</button><button class="btn sm" data-act="copy" data-c="${clip(packText(p))}">${ic('copy')}Copy</button><button class="btn sm danger" data-act="del-saved" data-id="${esc(p.id)}">${ic('trash')}Delete</button></div></article>`).join('')}</div>`
    : `<p class="note">No saved packs match${q ? ` “${esc(SV.q)}”` : ''}.</p>`;
}
function exportCsv() {
  if (!unlimited() && !planInfo().exportCsv) { openSheet(`<div class="sheet-hd"><h2>CSV export is on Creator and Studio</h2><button class="ib" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div><p>Export your library and planner to a spreadsheet with titles, descriptions, tags and post times.</p><div class="row"><button class="btn pri" data-act="checkout" data-plan="creator" data-iv="month">Upgrade to Creator</button><a class="btn" href="#plans" data-act="sheet-close">Compare plans</a></div>`); return; }
  const cols = ['Idea', 'Format', 'Niche', 'Post at', 'Title 1', 'Title 2', 'Title 3', 'Description', 'Tags', 'Hashtags', 'Thumbnail text', 'Hook'];
  const q = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  const rows = SAVED.map(p => [p.idea?.name, p.fmt, p.niche, p.postAt ? new Date(p.postAt).toISOString() : '', ...(p.titles || []).concat(['', '', '']).slice(0, 3), p.description, (p.tags || []).join(', '), (p.hashtags || []).join(' '), p.thumbText, p.idea?.hook].map(q).join(','));
  const blob = new Blob(['\ufeff' + [cols.map(q).join(','), ...rows].join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'hookline-packs.csv'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Exported ' + SAVED.length + ' packs');
}
