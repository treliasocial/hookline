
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
  if (!doc.ch) { const c = (doc.learned && doc.learned.channelId) || (curCh() || {}).id; if (c) doc.ch = c; }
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
// Saved shows one channel at a time: the one picked in the header. SV.none shows the packs that have no channel yet.
const svCh = () => homeChannels().length > 1 ? (SV.none ? 'none' : curCh().id) : 'all';
const savedIn = k => k === 'all' ? SAVED : SAVED.filter(p => (packCh(p) || 'none') === k);
function renderSavedCount() { const c = $('#savedCount'); if (c) { const n = savedIn(svCh()).length; c.hidden = !n; c.textContent = n; } }
const statusLabel = s => (STATUS.find(x => x[0] === (s || 'idea')) || STATUS[0])[1];
const fmtBadge = p => `<span class="badge${p.fmt === 'long' ? ' long' : ' trend'}">${p.fmt === 'long' ? 'Longform' : 'Short'}</span>`;
function renderSaved() {
  if (S.mode === 'server' && !CH.list) { // which packs show depends on the linked channels, so wait for them
    $('#savedOut').innerHTML = '<p class="status"><span class="spin"></span>Loading your saved packs…</p>';
    loadChannels().then(() => { renderSavedCount(); if (location.hash.startsWith('#saved')) renderSaved(); }); return;
  }
  if (SV.none && !savedIn('none').length) SV.none = false;
  const chs = homeChannels(), k = svCh(), cur = chs.find(c => c.id === k);
  LS.set('sv', { f: SV.f });
  const tools = $('#savedTools');
  tools.innerHTML = `<button class="btn sm" data-act="export-csv">${ic('download')}Export CSV</button>`;
  const o = $('#savedOut');
  if (!SAVED.length) { o.innerHTML = `<div class="empty"><h3>Nothing saved yet</h3><p>Generate a pack in the Studio and press Save pack. It shows up here.</p><a class="btn pri" href="#studio">Open the Studio</a></div>`; return; }
  const cap = savedCap();
  $('#savedSub').textContent = cap != null ? `${cur ? `${savedIn(k).length} for ${cur.title}. ` : ''}${SAVED.length} of ${cap} saved packs used on the ${planInfo().name} plan${cur ? ', all channels together' : ''}.` : `${savedIn(k).length} saved pack${savedIn(k).length === 1 ? '' : 's'}${cur ? ` for ${cur.title}` : ''}, newest first.`;
  if (!$('#savedQ')) {
    o.innerHTML = `<div class="saved-bar"><input id="savedQ" type="search" placeholder="Search saved packs" aria-label="Search saved packs" value="${esc(SV.q || '')}">
      <div class="seg" role="radiogroup" aria-label="Format">${[['all', 'All'], ['short', 'Shorts'], ['long', 'Longform']].map(([k, l]) => `<button role="radio" aria-checked="${SV.f === k}" data-act="sv-f" data-k="${k}">${l}</button>`).join('')}</div></div><div id="savedList"></div>`;
  } else $$('[data-act=sv-f]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.k === SV.f)));
  const un = chs.length > 1 ? savedIn('none').length : 0; let nt = $('#savedNone');
  if (!nt) { nt = document.createElement('div'); nt.id = 'savedNone'; $('#savedList').before(nt); }
  nt.innerHTML = un ? `<div class="test-note leak">${ic('info')}<p>${SV.none ? 'These packs have no channel yet. Pick one for each and it moves there.' : `<b>${un} pack${un === 1 ? ' has' : 's have'} no channel yet</b>, so ${un === 1 ? "it isn't" : "they aren't"} shown under any channel.`}</p><button class="btn sm" data-act="sv-none">${SV.none ? 'Back to ' + esc(curCh().title) : 'Show ' + (un === 1 ? 'it' : 'them')}</button></div>` : '';
  renderSavedList();
}
function renderSavedList() {
  const q = (SV.q || '').toLowerCase().trim();
  const chs = homeChannels(), k = svCh(), cur = chs.find(c => c.id === k), all = savedIn(k);
  if (!all.length && cur) { $('#savedList').innerHTML = `<div class="empty"><h3>Nothing saved for ${esc(cur.title)} yet</h3><p>Packs you save while this channel is picked show up here.</p><a class="btn pri" href="#studio">Open the Studio</a></div>`; return; }
  const move = p => chs.length > 1 ? `<select class="sv-move" data-id="${esc(p.id)}" aria-label="Channel for ${esc(p.idea?.name || 'Untitled')}">${packCh(p) ? '' : '<option value="" selected>Pick a channel</option>'}${chs.map(c => `<option value="${esc(c.id)}"${packCh(p) === c.id ? ' selected' : ''}>${esc(c.title)}</option>`).join('')}</select>` : '';
  const list = all.filter(p => (SV.f === 'all' || p.fmt === SV.f) && (!q || [p.idea?.name, p.niche, ...(p.titles || [])].join(' ').toLowerCase().includes(q)));
  $('#savedList').innerHTML = list.length ? `<div class="slist">${list.map(p => `<article class="lrow">${p.seed ? `<div class="th"><img loading="lazy" src="${esc(p.seed.thumb)}" alt=""></div>` : `<div class="ph">${esc(p.thumbText || p.idea?.name || '')}</div>`}
      <div><b>${esc(p.idea?.name || 'Untitled')}</b><div class="meta">${fmtBadge(p)}<span>${esc(p.niche)}</span><span>Saved ${esc(new Date(p.at).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</span>${p.postAt && p.postAt > Date.now() ? `<span>Post ${esc(fmtWhen(p.postAt))}</span>` : ''}</div></div>
      <div class="acts">${move(p)}<button class="btn sm pri" data-act="open-saved" data-id="${esc(p.id)}">Open</button><button class="btn sm" data-act="copy" data-c="${clip(packText(p))}">${ic('copy')}Copy</button><button class="btn sm danger" data-act="del-saved" data-id="${esc(p.id)}">${ic('trash')}Delete</button></div></article>`).join('')}</div>`
    : `<p class="note">No saved packs match${q ? ` “${esc(SV.q)}”` : ''}.</p>`;
}
function exportCsv() {
  if (!unlimited() && !planInfo().exportCsv) { openSheet(`<div class="sheet-hd"><h2>CSV export is on Creator and Studio</h2><button class="ib" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div><p>Export your library and planner to a spreadsheet with titles, descriptions, tags and post times.</p><div class="row"><button class="btn pri" data-act="checkout" data-plan="creator" data-iv="month">Upgrade to Creator</button><a class="btn" href="#plans" data-act="sheet-close">Compare plans</a></div>`); return; }
  const cols = ['Idea', 'Format', 'Niche', 'Post at', 'Title 1', 'Title 2', 'Title 3', 'Description', 'Tags', 'Hashtags', 'Thumbnail text', 'Hook'];
  const q = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  const out = savedIn(svCh()), rows = out.map(p => [p.idea?.name, p.fmt, p.niche, p.postAt ? new Date(p.postAt).toISOString() : '', ...(p.titles || []).concat(['', '', '']).slice(0, 3), p.description, (p.tags || []).join(', '), (p.hashtags || []).join(' '), p.thumbText, p.idea?.hook].map(q).join(','));
  const blob = new Blob(['\ufeff' + [cols.map(q).join(','), ...rows].join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'hookline-packs.csv'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Exported ' + out.length + ' packs');
}
document.addEventListener('change', e => {
  const t = e.target;
  if (t.classList.contains('sv-move') && t.value) {
    const c = homeChannels().find(x => x.id === t.value);
    updatePack(t.dataset.id, { ch: t.value }); renderSaved(); renderSavedCount(); toast(`Moved to ${c ? c.title : 'that channel'}`);
  }
});
document.addEventListener('click', e => { if (e.target.closest('[data-act=sv-none]')) { SV.none = !SV.none; renderSavedCount(); renderSaved(); } });
