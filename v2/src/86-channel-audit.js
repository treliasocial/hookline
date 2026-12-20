
/* ---------- channel setup check: find gaps in settings and playlists, fix them with one press ---------- */
const AU = { data: {}, busy: {}, err: {}, applying: {} };
const SEV = { high: 'Fix first', medium: 'Worth fixing', low: 'Small win' }, SEV_W = { high: 12, medium: 6, low: 2 };
const AREAS = [['settings', 'Channel settings'], ['playlists', 'Playlists'], ['videos', 'Videos']];
const COUNTRIES = [['US', 'United States'], ['GB', 'United Kingdom'], ['CA', 'Canada'], ['AU', 'Australia'], ['IN', 'India'], ['PH', 'Philippines'], ['NG', 'Nigeria'], ['ZA', 'South Africa'], ['IE', 'Ireland'], ['NZ', 'New Zealand'], ['DE', 'Germany'], ['FR', 'France'], ['ES', 'Spain'], ['IT', 'Italy'], ['NL', 'Netherlands'], ['MX', 'Mexico'], ['BR', 'Brazil'], ['AR', 'Argentina'], ['CO', 'Colombia'], ['JP', 'Japan'], ['KR', 'South Korea'], ['ID', 'Indonesia'], ['MY', 'Malaysia'], ['SG', 'Singapore'], ['AE', 'United Arab Emirates'], ['SA', 'Saudi Arabia'], ['TR', 'Turkey'], ['PL', 'Poland'], ['SE', 'Sweden'], ['PK', 'Pakistan']];
const LANG_NAMES = { en: 'English', es: 'Spanish', pt: 'Portuguese', fr: 'French', de: 'German', it: 'Italian', ja: 'Japanese', ko: 'Korean', hi: 'Hindi', id: 'Indonesian', ar: 'Arabic', ru: 'Russian', tr: 'Turkish', vi: 'Vietnamese', th: 'Thai', pl: 'Polish', nl: 'Dutch', tl: 'Filipino', 'zh-Hans': 'Chinese (Simplified)', 'zh-Hant': 'Chinese (Traditional)' };
const studioURL = id => `https://studio.youtube.com/channel/${encodeURIComponent(id)}/editing/profile`;

async function runAudit(id, fresh) {
  AU.busy[id] = true; AU.err[id] = null; paintAudit(id);
  try {
    const d = AU.data[id] = await api(`/api/youtube/channels/${encodeURIComponent(id)}/audit${fresh ? '?fresh=1' : ''}`); refreshMe().then(renderUsage);
    if (fresh || Date.now() - d.at < 6e4) { const open = d.findings.length - (d.pending || []).length; toast(`Check finished: ${open > 0 ? open + ' thing' + (open === 1 ? '' : 's') + ' to look at' : 'nothing left to fix'}`); }
  }
  catch (e) { if (e.status !== 402) AU.err[id] = e; }
  AU.busy[id] = false; paintAudit(id);
}
const SCANNING = '<p class="status au-scan"><span class="spin"></span>Reading your channel settings, every playlist and your latest 50 videos from YouTube…</p>';
// Opening a channel shows its last check for free (if there is one); Check again runs a new one.
async function loadLastAudit(id) {
  if (!hasFeat('audit3') || AU.data[id] || AU.busy[id] || AU.tried?.[id]) return;
  (AU.tried = AU.tried || {})[id] = 1;
  try { const d = await api(`/api/youtube/channels/${encodeURIComponent(id)}/audit?cached=1`); if (!d.none && !AU.data[id]) { AU.data[id] = d; paintAudit(id); } } catch (e) { /* show the intro */ }
}
function paintAudit(id) { const box = $('#chAudit'); if (box && CH.open === id) box.innerHTML = auditHTML(id); }

function auditHTML(id) {
  const d = AU.data[id], busy = AU.busy[id], err = AU.err[id];
  const cost = unlimited() ? '' : ` Uses 1 AI brief (${Math.max(0, left('insights'))} left).`;
  if (!d) return `<div class="panel au-intro"><div><b>Channel setup check</b><p class="note">HookLine checks your channel description, keywords, trailer, playlists and uploads for gaps, writes the fixes, and makes each change on YouTube when you press Apply.${cost}</p>
      ${err ? `<div class="err">${esc(err.message)}</div>` : ''}</div>
      ${busy ? '<button class="btn" disabled><span class="spin"></span>Checking…</button>' : `<button class="btn pri" data-act="au-run" data-id="${esc(id)}" data-fresh="1">${ic('studio')}Check my channel</button>`}</div>${busy ? SCANNING : ''}`;
  const open = d.fixes.filter(f => !f.done && f.kind !== 'studio'), ready = open.filter(f => f.input !== 'country');
  const fixHTML = f => fixCard(id, f);
  const used = new Set();
  const fixesOf = f => {
    if (['description', 'keywords', 'country', 'language', 'trailer'].includes(f.fix)) return d.fixes.filter(x => x.id === f.fix);
    if (f.fix === 'playlists') { if (used.has('pl')) return []; used.add('pl'); return d.fixes.filter(x => x.kind === 'plnew' || x.kind === 'pladd'); }
    if (f.fix === 'pldesc') return d.fixes.filter(x => x.kind === 'pldesc');
    if (f.fix === 'plpublic') return d.fixes.filter(x => x.kind === 'plpublic');
    if (f.fix === 'vcat') return d.fixes.filter(x => x.kind === 'vcat');
    if (f.fix === 'vtags') return d.fixes.filter(x => x.id === 'vtags_ai');
    if (f.fix === 'vdesc') return d.fixes.filter(x => x.id === 'vdesc_ai');
    return [];
  };
  const rows = d.findings.map(f => ({ f, fixes: fixesOf(f) }));
  const fixed = rows.filter(r => r.fixes.length && r.fixes.every(x => x.done));
  const liveScore = Math.min(100, d.score + fixed.reduce((s, r) => s + SEV_W[r.f.sev], 0));
  const passedHTML = area => { const ps = (d.passed || []).filter(p => p.area === area); return ps.length ? `<div class="au-pass"><span class="au-pass-h">Looks good</span><ul>${ps.map(p => `<li>${ic('check')}<span><b>${esc(p.title)}</b> ${esc(p.id === 'language' ? LANG_NAMES[p.detail] || p.detail : p.id === 'country' ? ((COUNTRIES.find(c => c[0] === p.detail) || [])[1] || p.detail) : p.detail)}</span></li>`).join('')}</ul></div>` : ''; };
  const groups = AREAS.map(([area, label]) => {
    const rs = rows.filter(r => r.f.area === area); if (!rs.length && !(d.passed || []).some(p => p.area === area)) return '';
    return `<div class="au-group"><h4>${label}</h4>${rs.map(({ f, fixes }) => {
      const extra = f.fix === 'studio' ? `<a class="btn sm" href="${studioURL(id)}" target="_blank" rel="noopener">${ic('ext')}Open YouTube Studio</a>` : '';
      const aiBtn = (f.fix === 'vtags' || f.fix === 'vdesc') && !fixes.length ? aiFixCard(id, d, f.fix) : '';
      const vids = (f.fix === 'vdesc' || f.fix === 'videos') && f.id === 'vdesc' && !fixes.length && d.videos.thinDesc.length ? `<p class="note au-or">Or open one and fix it with AI suggestions:</p><div class="linklist au-vids">${d.videos.thinDesc.map(v => `<button data-act="vid-edit" data-ch="${esc(id)}" data-id="${esc(v.id)}"><img class="bo-th" src="${esc(v.thumb)}" alt="" referrerpolicy="no-referrer"><span class="t"><b>${esc(v.title)}</b><span>Edit this video</span></span>${ic('edit')}</button>`).join('')}</div>` : '';
      const allDone = fixes.length && fixes.every(x => x.done), right = fixes.map(fixHTML).join('') + aiBtn + vids;
      return `<div class="au-f${allDone ? ' done' : ''}${right ? '' : ' solo'}"><div class="au-l"><div class="au-fh"><span class="au-sev ${allDone ? 'fixed' : f.sev}">${allDone ? 'Applied' : SEV[f.sev]}</span><b>${esc(f.title)}</b></div><p class="note">${esc(f.detail)}</p>${extra}</div>${right ? `<div class="au-r">${right}</div>` : ''}</div>`;
    }).join('')}${passedHTML(area)}</div>`;
  }).join('');
  const score = liveScore >= 85 ? 'good' : liveScore >= 60 ? 'ok' : 'low', left2 = d.findings.length - fixed.length;
  return `<div class="panel au">
    <div class="au-top"><div class="au-score ${score}" role="img" aria-label="Setup score ${liveScore} out of 100"><b>${liveScore}</b><span>of 100</span></div>
      <div class="au-sum"><b>Channel setup</b><p>${esc(d.summary)}</p><span class="note">${d.scanned ? `Read ${d.scanned.videos} videos and ${d.scanned.playlists} playlist${d.scanned.playlists === 1 ? '' : 's'}. ` : ''}${(d.passed || []).length ? `${(d.passed || []).length} checks passed, ` : ''}${left2 ? `${left2} thing${left2 === 1 ? '' : 's'} to look at` : 'all done'}${fixed.length ? `, ${fixed.length} applied` : ''}. Checked ${esc(since((Date.now() - d.at) / 36e5))}.</span></div>
      <div class="au-acts">${ready.length > 1 ? `<button class="btn pri" data-act="au-all" data-id="${esc(id)}"${AU.applying[id] ? ' disabled' : ''}>${AU.applying[id] === 'all' ? '<span class="spin"></span>Applying…' : `Apply all ${ready.length} fixes`}</button>` : ''}
        ${busy ? '<button class="btn" disabled><span class="spin"></span>Checking…</button>' : `<button class="btn ghost" data-act="au-run" data-id="${esc(id)}" data-fresh="1" title="${esc(cost.trim())}">${ic('refresh')}Check again</button>`}</div></div>
    ${busy ? SCANNING : ''}${err ? `<div class="err">${esc(err.message)}</div>` : ''}
    ${d.findings.length ? '' : '<p class="note" style="margin:14px 0 0">Nothing to fix. Here\'s everything HookLine checked.</p>'}${groups}</div>`;
}

function fixCard(id, f) {
  const k = `${esc(id)}" data-fix="${esc(f.id)}`, units = f.units ? `<span class="note">${f.kind === 'plnew' || f.kind === 'pladd' ? `${f.videos.length} video${f.videos.length === 1 ? '' : 's'}` : ''}</span>` : '';
  const busy = AU.applying[id] === f.id;
  const btn = (label) => f.done ? `<span class="au-done">${ic('check')}Applied on YouTube</span>` : `<button class="btn sm pri" data-act="au-apply" data-id="${k}"${AU.applying[id] ? ' disabled' : ''}>${busy ? '<span class="spin"></span>Applying…' : label}</button>`;
  let body = '';
  if (f.done) { const wait = ((AU.data[id] || {}).pending || []).includes(f.id); return `<div class="au-fix done"><div class="au-fx-h"><b>${esc(f.label)}</b></div><span class="au-done">${ic('check')}Applied on YouTube</span>${wait ? '<span class="note">YouTube can take a few minutes to show this change. Check again later to confirm it.</span>' : ''}</div>`; }
  if (f.field === 'description' || f.field === 'keywords') body = `<label class="au-lbl">${f.field === 'description' ? '<span class="sr">New description</span>' : '<span class="note">Phrases go in quotes</span>'}<textarea data-au="${esc(f.id)}" rows="${f.field === 'description' ? 6 : 2}"${f.done ? ' disabled' : ''}>${esc(f.value)}</textarea></label>`;
  else if (f.field === 'defaultLanguage') body = `<label class="au-lbl"><span class="sr">Language</span><select data-au="${esc(f.id)}"${f.done ? ' disabled' : ''}>${(f.options || []).map(l => `<option value="${esc(l)}"${l === f.value ? ' selected' : ''}>${esc(LANG_NAMES[l] || l)}</option>`).join('')}</select></label>`;
  else if (f.field === 'country') body = `<label class="au-lbl"><span class="sr">Country</span><select data-au="${esc(f.id)}"${f.done ? ' disabled' : ''}><option value="">Choose your country</option>${COUNTRIES.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('')}</select></label>`;
  else if (f.field === 'unsubscribedTrailer' && f.video) body = `<div class="au-vid"><img src="${esc(f.video.thumb)}" alt="" referrerpolicy="no-referrer"><div><b>${esc(f.video.title)}</b>${f.why ? `<span class="note">${esc(f.why)}</span>` : ''}</div></div>`;
  else if (f.kind === 'plnew') body = `<div class="grid2 au-pl"><label class="au-lbl">Playlist title<input data-au="${esc(f.id)}" data-k="title" value="${esc(f.title)}" maxlength="150"${f.done ? ' disabled' : ''}></label><label class="au-lbl">Description<input data-au="${esc(f.id)}" data-k="description" value="${esc(f.description)}" maxlength="1000"${f.done ? ' disabled' : ''}></label></div>${f.videos.length ? `<ul class="au-list">${f.videos.map(v => `<li>${esc(v.title)}</li>`).join('')}</ul>` : ''}`;
  else if (f.kind === 'pladd') body = `<ul class="au-list">${f.videos.map(v => `<li>${esc(v.title)}</li>`).join('')}</ul>`;
  else if (f.kind === 'pldesc') body = `<label class="au-lbl"><span class="sr">Description for ${esc(f.title)}</span><textarea data-au="${esc(f.id)}" rows="2"${f.done ? ' disabled' : ''}>${esc(f.value)}</textarea></label>`;
  else if (f.kind === 'vcat') body = `<label class="au-lbl">Category for all of them<select data-au="${esc(f.id)}">${(f.options || []).map(([cid, n]) => `<option value="${esc(cid)}"${cid === f.value ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <div class="au-pick">${f.videos.map(v => `<label class="check"><input type="checkbox" data-auv="${esc(f.id)}" value="${esc(v.id)}" checked><span>${esc(v.title)}${v.from ? ` <span class="note">now in ${esc(v.from)}</span>` : ''}</span></label>`).join('')}</div>`;
  else if (f.kind === 'vtags') body = `${f.niche ? `<p class="note" style="margin:0">From what people search for in “${esc(f.niche)}” right now. Edit any of them, untick a video to skip it.</p>` : ''}<div class="au-items">${f.items.map(x => `<div class="au-item"><label class="check"><input type="checkbox" data-auv="${esc(f.id)}" value="${esc(x.id)}" checked><b>${esc(x.title)}</b></label>
      <input data-aui="${esc(f.id)}" data-v="${esc(x.id)}" value="${esc(x.tags.join(', '))}" aria-label="Tags for ${esc(x.title)}">${x.before && x.before.length ? `<span class="note">Now: ${esc(x.before.join(', '))}</span>` : '<span class="note">Now: no tags</span>'}</div>`).join('')}</div>`;
  else if (f.kind === 'vdesc') body = `<p class="note" style="margin:0">Written for each video from the niche's search terms. Edit any of them, untick a video to skip it.</p><div class="au-items">${f.items.map(x => `<div class="au-item"><label class="check"><input type="checkbox" data-auv="${esc(f.id)}" value="${esc(x.id)}" checked><b>${esc(x.title)}</b></label>
      <textarea data-aui="${esc(f.id)}" data-v="${esc(x.id)}" rows="4" aria-label="Description for ${esc(x.title)}">${esc(x.value)}</textarea></div>`).join('')}</div>`;
  const label = { plnew: 'Create playlist', pladd: 'Add videos', plpublic: 'Make public', vcat: 'Move the ticked videos', vtags: 'Save tags to YouTube', vdesc: 'Save descriptions to YouTube' }[f.kind] || 'Apply';
  return `<div class="au-fix"><div class="au-fx-h"><b>${esc(f.label)}</b>${units}</div>${body}<div class="row">${btn(label)}</div></div>`;
}

function fixEdits(f) {
  const els = $$(`[data-au="${f.id}"]`), e = {};
  for (const el of els) { if (el.dataset.k) e[el.dataset.k] = el.value; else e.value = el.value; }
  const boxes = $$(`[data-auv="${f.id}"]`);
  if (boxes.length) e.videos = boxes.filter(b => b.checked).map(b => b.value);
  const per = $$(`[data-aui="${f.id}"]`);
  if (per.length) { e.items = {}; per.forEach(el => { e.items[el.dataset.v] = el.value; }); }
  return e;
}
// "Fix with AI" for the flagged videos: tags or descriptions written from the niche's live search data.
function aiFixCard(id, d, kind) {
  if (!hasFeat('audit2')) return '';
  if (!d.aiReady || !d.aiReady[kind]) return `<div class="au-fix"><p class="note" style="margin:0">Press Check again to use Fix with AI on these videos.</p></div>`;
  const busy = AU.applying[id] === 'ai-' + kind, cost = unlimited() ? '' : ` Uses 1 AI brief (${Math.max(0, left('insights'))} left).`;
  return `<div class="au-fix"><div class="au-fx-h"><b>${kind === 'vtags' ? 'Fix with AI: tags' : 'Fix with AI: descriptions'}</b></div>
    <p class="note" style="margin:0">${kind === 'vtags' ? 'HookLine reads what people search for in your niche right now and picks the right tags for each video.' : 'HookLine writes a description for each video with the words people search for in your niche, keeping anything already there.'} You see every change before it goes to YouTube.${cost}</p>
    <div class="row"><button class="btn sm pri" data-act="au-ai" data-id="${esc(id)}" data-kind="${kind}"${AU.applying[id] ? ' disabled' : ''}>${busy ? '<span class="spin"></span>Writing…' : `${ic('studio')}Fix with AI`}</button></div></div>`;
}
async function runAiFix(id, kind) {
  AU.applying[id] = 'ai-' + kind; paintAudit(id);
  try { AU.data[id] = await api(`/api/youtube/channels/${encodeURIComponent(id)}/audit/ai`, { kind }); refreshMe().then(renderUsage); }
  catch (e) { if (e.status !== 402) toast(e.message); }
  AU.applying[id] = null; paintAudit(id);
}
async function applyFix(id, fixId, quiet) {
  const d = AU.data[id], f = d && d.fixes.find(x => x.id === fixId); if (!f || f.done) return true;
  const edits = fixEdits(f);
  if (f.field === 'country' && !edits.value) { if (!quiet) toast('Choose your country first'); return false; }
  if (edits.videos && !edits.videos.length) { if (!quiet) toast('Tick at least one video'); return false; }
  if (!quiet) { AU.applying[id] = fixId; paintAudit(id); }
  try {
    const r = await api(`/api/youtube/channels/${encodeURIComponent(id)}/audit/apply`, { fix: fixId, ...edits });
    // Keep anything typed into fixes that haven't been applied yet.
    const typed = {}; d.fixes.filter(x => !x.done && x.id !== fixId).forEach(x => { typed[x.id] = fixEdits(x); });
    AU.data[id] = r.audit;
    AU.data[id].fixes.forEach(x => { const t = typed[x.id]; if (t) { if (t.value != null) x.value = t.value; if (t.title != null) x.title = t.title; if (t.description != null) x.description = t.description; } });
    delete CH.ov[id];
    if (!quiet) toast(f.kind === 'plnew' ? 'Playlist created on YouTube' : ['vcat', 'vtags', 'vdesc'].includes(f.kind) ? `${(edits.videos || []).length} video${(edits.videos || []).length === 1 ? '' : 's'} updated on YouTube` : 'Changed on YouTube');
    return true;
  } catch (e) { toast(e.message); return false; }
  finally { if (!quiet) { AU.applying[id] = null; paintAudit(id); } }
}
async function applyAll(id) {
  const d = AU.data[id]; if (!d) return;
  AU.applying[id] = 'all'; paintAudit(id);
  let n = 0;
  for (const f of d.fixes.filter(x => !x.done && x.kind !== 'studio' && x.input !== 'country')) { if (await applyFix(id, f.id, true)) n++; else break; }
  AU.applying[id] = null; paintAudit(id);
  toast(`${n} fix${n === 1 ? '' : 'es'} applied on YouTube`);
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'au-run') runAudit(t.dataset.id, !!t.dataset.fresh);
  else if (a === 'au-apply') applyFix(t.dataset.id, t.dataset.fix);
  else if (a === 'au-all') applyAll(t.dataset.id);
  else if (a === 'au-ai') runAiFix(t.dataset.id, t.dataset.kind);
});
