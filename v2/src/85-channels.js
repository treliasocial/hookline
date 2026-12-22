
/* ---------- channels: link YouTube channels, see their numbers, upload and schedule ---------- */
// Works like vidIQ's "Link your channel": Google sign-in, pick the channel, allow every box, come back.
const CH = { list: null, max: 1, configured: true, open: null, ov: {}, err: '', busy: false };
const UPL = { active: 0 };
const YT_TERMS = 'https://www.youtube.com/t/terms', G_PRIVACY = 'https://policies.google.com/privacy', G_PERMS = 'https://myaccount.google.com/permissions';
const CATS = [['1', 'Film & Animation'], ['20', 'Gaming'], ['24', 'Entertainment'], ['23', 'Comedy'], ['27', 'Education'], ['22', 'People & Blogs'], ['26', 'Howto & Style'], ['28', 'Science & Technology'], ['10', 'Music'], ['17', 'Sports']];
const YT_ERR = {
  denied: 'You didn\'t allow access on Google\'s screen, so nothing was linked.',
  scopes: 'Google only passed on some of the permissions. Link again and tick every box on Google\'s screen.',
  nochannel: 'That Google account has no YouTube channel. Link again and pick the account or channel you post from.',
  limit: 'Your plan\'s channel limit is full. Upgrade, or unlink a channel first.',
  expired: 'That sign-in took too long. Link the channel again.',
  state: 'That sign-in link wasn\'t valid. Link the channel again.',
  google: 'Google didn\'t finish the sign-in. Try linking again.',
  taken: 'That YouTube channel is already linked to a different HookLine account. Sign in to HookLine with that account, or unlink it there first. If Google showed someone else\'s account, pick your own on Google\'s screen.'
};
const chById = id => (CH.list || []).find(c => c.id === id);
const mb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(0.1, n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + ' MB';
const avatar = (c, size = 44) => c.thumb ? `<img class="ch-av" src="${esc(c.thumb)}" alt="" width="${size}" height="${size}" referrerpolicy="no-referrer">` : `<span class="ch-av ph" style="width:${size}px;height:${size}px">${esc((c.title || '?').slice(0, 1))}</span>`;
const subsTxt = c => c.hiddenSubs || c.subs == null ? 'Subscribers hidden' : num(c.subs) + ' subscribers';
const consentNote = () => `<p class="note fine">Linking a channel means you agree to the <a href="${YT_TERMS}" target="_blank" rel="noopener">YouTube Terms of Service</a>. <a href="${G_PRIVACY}" target="_blank" rel="noopener">Google's Privacy Policy</a> and <a href="privacy.html" target="_blank">HookLine's privacy policy</a> explain how your data is used. You can unlink a channel here at any time, or remove HookLine in your <a href="${G_PERMS}" target="_blank" rel="noopener">Google account permissions</a>.</p>`;

async function loadChannels(force) {
  if (S.mode !== 'server') return;
  if (CH.list && !force) return;
  try {
    const r = await api('/api/youtube/channels'); CH.list = r.channels; renderChPick(); renderSavedCount(); CH.max = r.max; CH.configured = r.configured; CH.err = '';
    (r.removed || []).forEach(c => toast(`${c.title} was removed from this account: it's linked to a different HookLine account.`));
  }
  catch (e) { CH.err = e.message; CH.list = CH.list || []; }
}

// Reads ?yt=connected|reconnected|error&ch=&reason= that Google's round trip leaves on #channels.
function channelReturn(raw) {
  const m = /[?](.*)$/.exec(raw || ''); if (!m) return;
  const p = new URLSearchParams(m[1]); if (!p.get('yt')) return;
  history.replaceState(null, '', location.pathname + location.search + '#channels');
  if (p.get('yt') === 'error') { CH.err = YT_ERR[p.get('reason')] || YT_ERR.google; CH.open = null; }
  else {
    const id = p.get('ch'); CH.err = ''; CH.open = id; CH.list = null; delete CH.ov[id]; toast(p.get('yt') === 'reconnected' ? 'Channel reconnected' : 'Channel linked');
    // Start learning the channel right away, and make it the one Home shows.
    if (id) { HI.ch = id; LS.set('homeCh', id); renderChPick(); delete HI.data[id]; LS.del('hi:' + id); if (HI.fetched) delete HI.fetched[id]; if (hasFeat('insights')) loadInsights(id, { refresh: true }); }
  }
}

async function renderChannels() {
  const o = $('#chOut'); if (!o) return;
  if (S.mode !== 'server') {
    o.innerHTML = `<div class="empty"><h3>Linking channels needs the HookLine server</h3><p>Once the server is live, every HookLine account can link its own YouTube channels here, see their numbers, and upload and schedule videos from a saved pack.</p></div>`;
    return;
  }
  if (!CH.list) { o.innerHTML = '<p class="status"><span class="spin"></span>Loading your channels…</p>'; await loadChannels(); }
  if (CH.open && chById(CH.open)) return renderChannel(CH.open);
  CH.open = null;
  const L = CH.list, full = L.length >= CH.max;
  const err = CH.err ? `<div class="err" role="alert">${esc(CH.err)}</div>` : '';
  if (!CH.configured) { o.innerHTML = `${err}<div class="empty"><h3>Channel linking is almost ready</h3><p>The server is live, but its Google sign-in for YouTube isn't set up yet. Once it is, the Link a channel button appears here.</p></div>`; return; }
  if (!L.length) {
    o.innerHTML = `${err}<div class="link-hero panel">
      <div class="lh-txt"><h3>Link your YouTube channel</h3>
      <p>HookLine reads your channel's numbers and uploads and schedules your videos, straight from a saved pack.</p>
      <ol class="lh-steps"><li>Sign in with the Google account your channel lives on.</li><li>Pick the channel on Google's list.</li><li>Tick every box and press Allow.</li></ol>
      <button class="btn pri lg" data-act="ch-link">${ic('play')}Link a YouTube channel</button>
      ${consentNote()}</div></div>`;
    return;
  }
  o.innerHTML = `${err}<div class="panel ch-list">${L.map(c => `<div class="ch-row">
      ${avatar(c)}<div class="ch-t"><b>${esc(c.title)}</b><span>${esc(c.handle ? c.handle + ', ' : '')}${esc(subsTxt(c))}, ${esc(num(c.videos || 0))} videos</span>
      ${c.status === 'reauth' ? '<span class="badge off">HookLine lost access. Reconnect it</span>' : ''}</div>
      <div class="ch-acts">${c.status === 'reauth' ? `<button class="btn sm pri" data-act="ch-link" data-re="${esc(c.id)}">Reconnect</button>` : `<button class="btn sm" data-act="ch-open" data-id="${esc(c.id)}">Open</button>`}
      <button class="btn sm ghost danger" data-act="ch-unlink" data-id="${esc(c.id)}">Unlink</button></div></div>`).join('')}</div>
    <div class="ch-more"><button class="btn" data-act="ch-link"${full ? ' disabled' : ''}>${ic('plus')}Link another channel</button>
      <span class="note">${L.length} of ${CH.max} linked on your plan${full && planInfo().id !== 'studio' && !unlimited() ? '. <a href="#plans">Upgrade for more</a>' : ''}</span></div>
    ${consentNote()}`;
}

function viewsChart(days) {
  if (!days || !days.length) return '<p class="note">No views in the last 28 days yet.</p>';
  const W = 560, H = 140, gap = 3, bw = (W - gap * (days.length - 1)) / days.length, m = Math.max(1, ...days.map(d => d.views));
  const best = days.reduce((a, d, i) => d.views > days[a].views ? i : a, 0);
  const dl = s => new Date(s + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `<svg class="vchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Views per day, highest ${esc(num(days[best].views))} on ${esc(dl(days[best].d))}">
    ${days.map((d, i) => { const h = Math.max(2, d.views / m * H); return `<rect x="${(i * (bw + gap)).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="3" class="${i === best ? 'pk' : ''}"><title>${esc(dl(d.d))}: ${esc(num(d.views))} views</title></rect>`; }).join('')}
</svg><div class="vchart-x"><span>${esc(dl(days[0].d))}</span><span>${esc(dl(days.at(-1).d))}</span></div>
    <p class="note" style="margin:6px 0 0">Best day: <b class="num">${esc(num(days[best].views))}</b> views on ${esc(dl(days[best].d))}</p>`;
}
const vState = v => {
  if (v.publishAt && Date.parse(v.publishAt) > Date.now()) return `<span class="badge trend">Scheduled</span><span>${esc(fmtWhen(Date.parse(v.publishAt)))}</span>`;
  if (v.upload !== 'processed' && v.upload !== 'uploaded') return `<span class="badge off">${esc(v.upload)}</span>`;
  return `<span class="badge${v.privacy === 'public' ? ' on' : ''}">${{ public: 'Public', private: 'Private', unlisted: 'Unlisted' }[v.privacy] || esc(v.privacy)}</span>`;
};

// Uploads filter: which kinds show in "Recent and scheduled uploads". Unlisted is off by default; the choice is
// remembered on this browser.
const VKINDS = [['public', 'Public'], ['scheduled', 'Scheduled'], ['private', 'Private'], ['unlisted', 'Unlisted']];
const vKind = v => v.publishAt && Date.parse(v.publishAt) > Date.now() ? 'scheduled' : v.privacy === 'public' || v.privacy === 'unlisted' ? v.privacy : 'private';
const vFilter = () => ({ public: true, scheduled: true, private: true, unlisted: false, ...LS.get('vidFilter', {}) });
function vidsHTML(id) {
  const ov = CH.ov[id]; if (!ov) return '';
  const now = Date.now(), f = vFilter();
  const all = [...ov.videos].sort((x, y) => { const sx = x.publishAt && Date.parse(x.publishAt) > now, sy = y.publishAt && Date.parse(y.publishAt) > now; return sx !== sy ? (sx ? -1 : 1) : sx ? Date.parse(x.publishAt) - Date.parse(y.publishAt) : 0; });
  if (!all.length) return `<p class="note">No uploads yet. Press Upload video to send your first one.</p>`;
  const count = k => all.filter(v => vKind(v) === k).length, vids = all.filter(v => f[vKind(v)]);
  const chips = VKINDS.filter(([k]) => count(k)).map(([k, l]) => `<button class="chip" data-act="vf" data-k="${k}" aria-pressed="${f[k] ? 'true' : 'false'}">${l}<small>${count(k)}</small></button>`).join('');
  return `<div class="vfilter" role="group" aria-label="Show uploads">${chips}</div>
    ${vids.length ? `<div class="ch-vids">${vids.map(v => `<div class="lrow">
        <div class="th"><img loading="lazy" src="${esc(v.thumb)}" alt=""><span class="d">${clock(v.dur)}</span></div>
        <div><b>${esc(v.title)}</b><div class="meta">${vState(v)}<span>${v.isShort ? 'Short' : 'Long'}</span>${v.privacy === 'public' ? `<span class="num">${esc(num(v.views))} views</span><span>${esc(posted(v.publishedAt))}</span>` : ''}</div></div>
        <div class="acts"><button class="btn sm" data-act="vid-edit" data-ch="${esc(id)}" data-id="${esc(v.id)}" aria-label="Edit ${esc(v.title)}">${ic('edit')}Edit</button>${v.privacy === 'public' ? `<button class="btn sm ghost" data-act="analyze" data-id="${esc(v.id)}">Analyze</button>` : ''}</div></div>`).join('')}</div>`
      : `<p class="note" style="margin:10px 0 0">Nothing to show with these filters. Turn one on above.</p>`}`;
}

async function renderChannel(id, fresh) {
  const o = $('#chOut'), c = chById(id); if (!c) { CH.open = null; return renderChannels(); }
  const head = `<div class="ch-head"><button class="btn sm ghost" data-act="ch-back">${ic('back')}All channels</button></div>
    <div class="ch-top">${avatar(c, 56)}<div class="ch-t"><h3>${esc(c.title)}</h3><span>${esc(c.handle ? c.handle + ', ' : '')}${esc(subsTxt(c))}</span></div>
    <div class="ch-acts"><a class="btn sm" href="https://www.youtube.com/channel/${esc(c.id)}" target="_blank" rel="noopener">${ic('ext')}YouTube</a><button class="btn sm" data-act="ch-refresh" data-id="${esc(c.id)}">${ic('refresh')}Refresh</button><button class="btn sm" data-act="ch-cal">${ic('cal')}Calendar</button><button class="btn sm pri" data-act="ch-upload" data-id="${esc(c.id)}">${ic('upload')}Upload video</button></div></div>`;
  let ov = CH.ov[id];
  if (!ov || fresh) {
    o.innerHTML = head + '<p class="status"><span class="spin"></span>Reading the channel from YouTube…</p>';
    try { ov = CH.ov[id] = await api('/api/youtube/channels/' + encodeURIComponent(id) + (fresh ? '?fresh=1' : '')); }
    catch (e) {
      if (e.code === 'reauth') { c.status = 'reauth'; o.innerHTML = head + `<div class="err" role="alert">${esc(e.message)}</div><button class="btn pri" data-act="ch-link" data-re="${esc(id)}">Reconnect ${esc(c.title)}</button>`; return; }
      o.innerHTML = head + `<div class="err" role="alert">${esc(e.message)}</div>`; return;
    }
    Object.assign(c, ov.channel);
  }
  const a = ov.analytics, now = Date.now();
  const net = a ? a.subsGained - a.subsLost : 0;
  const kpis = a ? `<div class="kpis">
      <div class="kpi"><b>${esc(num(a.views))}</b><span>views, last 28 days</span></div>
      <div class="kpi"><b>${esc(num(Math.round(a.minutes / 60)))}</b><span>watch hours, 28 days</span></div>
      <div class="kpi"><b>${net > 0 ? '+' : ''}${esc(num(net))}</b><span>subscribers, 28 days</span></div>
      <div class="kpi"><b>${Math.floor(a.avgViewSec / 60)}:${String(a.avgViewSec % 60).padStart(2, '0')}</b><span>average view</span></div></div>`
    : `<p class="note">YouTube Analytics didn't answer for this channel, so only the public numbers show.</p>`;
  if (hasFeat('audit')) loadLastAudit(id);
  o.innerHTML = head + kpis + (hasFeat('audit') ? `<div id="chAudit" class="ch-audit">${auditHTML(id)}</div>` : '') + `<div class="ch-grid">
    <div class="panel"><div class="panel-h"><span>Views per day</span><span class="num">last 28 days</span></div>${a ? viewsChart(a.days) : '<p class="note">No analytics yet.</p>'}</div>
    <div class="panel"><div class="panel-h"><span>Recent and scheduled uploads</span><span class="num">${ov.cached ? 'updated ' + since((now - ov.at) / 36e5) : 'just updated'}</span></div>
      <div id="chVids">${vidsHTML(id)}</div></div></div>`;
}

/* ---------- linking ---------- */
async function linkChannel(btn, reconnect) {
  if (btn) btn.disabled = true;
  try { const r = await api('/api/youtube/connect', reconnect ? { reconnect } : {}); location.assign(r.url); }
  catch (e) { if (btn) btn.disabled = false; if (e.status !== 402) { CH.err = e.message; renderChannels(); } }
}
async function unlinkChannel(id) {
  const c = chById(id); if (!c) return;
  if (!confirm(`Unlink ${c.title}? HookLine loses access to it right away and deletes what it stored about it. Videos on YouTube stay as they are.`)) return;
  try { await api('/api/youtube/channels/' + encodeURIComponent(id), undefined, 'DELETE'); CH.list = CH.list.filter(x => x.id !== id); renderChPick(); renderSavedCount(); delete CH.ov[id]; CH.open = null; toast('Unlinked'); renderChannels(); }
  catch (e) { toast(e.message); }
}

/* ---------- upload and schedule ---------- */
const nextHour = () => { const d = new Date(Date.now() + 2 * 36e5); d.setMinutes(0, 0, 0); return +d; };
function uploadSheet({ channelId, pack } = {}) {
  const L = (CH.list || []).filter(c => c.status !== 'reauth');
  if (!L.length) { go('channels'); toast('Link a YouTube channel first'); return; }
  const own = pack && packCh(pack), ch = L.find(c => c.id === (channelId || own || (curCh() || {}).id)) || L[0];
  const at = pack && pack.postAt && pack.postAt > Date.now() + 15 * 6e4 ? pack.postAt : nextHour();
  const tagsOut = pack ? (pack.hashtags || []).filter(h => !String(pack.description || '').toLowerCase().includes(String(h).toLowerCase())) : [];
  const desc = pack ? [pack.description, tagsOut.join(' ')].filter(Boolean).join('\n\n') : '';
  openSheet(`<form class="sheet-in form" id="upForm" data-pack="${esc(pack ? pack.id : '')}">
    <div class="sheet-hd"><h2>Upload to YouTube</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
    ${L.length > 1 ? `<label>Channel<select id="upCh">${L.map(c => `<option value="${esc(c.id)}"${c.id === ch.id ? ' selected' : ''}>${esc(c.title)}</option>`).join('')}</select></label>` : `<input type="hidden" id="upCh" value="${esc(ch.id)}"><p class="up-ch">${avatar(ch, 32)}<span>${esc(ch.title)}</span></p>`}
    <div class="ed-cols has-media" id="upCols"><div class="ed-media">
    <label>Video file<input type="file" id="upFile" accept="video/*" required></label>
    <div class="ed-player empty" id="upPrev"><p>Your video plays here once you pick the file.</p></div><div class="ed-meta" id="upMeta"></div></div>
    <div class="ed-main">
    <label><span class="lbl-row">Title<span class="cnt" id="upTitleN"></span></span><input id="upTitle" maxlength="100" required value="${esc(pack ? (pack.titles || [])[0] || pack.idea?.name || '' : '')}"></label>
    <label>Description<textarea id="upDesc" rows="8">${esc(desc)}</textarea></label>
    <label>Tags, separated by commas<input id="upTags" value="${esc(pack ? (pack.tags || []).join(', ') : '')}"></label>
    </div><div class="ed-side">
    <div class="grid2"><label>When<select id="upWhen"><option value="schedule">Schedule</option><option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public now</option></select></label>
      <label id="upAtWrap">Post time (${esc(TZ)})<input type="datetime-local" id="upAt" value="${toLocalInput(at)}"></label></div>
    <div class="grid2"><label>Category<select id="upCat">${CATS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></label>
      <label>Thumbnail (JPG or PNG, optional)<input type="file" id="upThumb" accept="image/jpeg,image/png"></label></div>
    <fieldset class="aud"><legend class="lbl">Is it made for kids?</legend>
      <label class="check"><input type="radio" name="upKids" value="0" checked>No, it's not made for kids</label>
      <label class="check"><input type="radio" name="upKids" value="1">Yes, it's made for kids</label></fieldset>
    <label class="check"><input type="checkbox" id="upSynth">It has realistic altered or AI-made content that viewers could mistake for real</label>
    </div></div>
    <div class="sheet-foot"><div id="upProg" hidden><div class="meter"><div class="mh"><span id="upStep">Uploading</span><b id="upPct">0%</b></div><div class="track"><i id="upBar" style="width:0"></i></div></div></div>
    <div id="upErr"></div>
    <div class="row"><button class="btn pri lg" id="upGo">${ic('upload')}Upload</button><span class="note">${unlimited() ? '' : esc(Math.max(0, left('uploads'))) + ' uploads left this month'}</span></div></div>
  </form>`, { wide: true });
  const syncWhen = () => { $('#upAtWrap').hidden = $('#upWhen').value !== 'schedule'; $('#upGo').lastChild.textContent = $('#upWhen').value === 'schedule' ? 'Upload and schedule' : 'Upload'; };
  const syncN = () => { $('#upTitleN').textContent = $('#upTitle').value.length + '/100'; };
  $('#upWhen').addEventListener('change', syncWhen); $('#upTitle').addEventListener('input', syncN); syncWhen(); syncN();
  $('#upFile').addEventListener('change', previewUpload);
}
// Plays the picked file right in the sheet (nothing is uploaded until Upload is pressed).
let upURL = null;
function previewUpload() {
  const f = $('#upFile').files[0], box = $('#upPrev'), meta = $('#upMeta'); if (!box) return;
  meta.innerHTML = f ? `<b>${esc(f.name)}</b><span class="note">${esc(mb(f.size))}</span>` : '';
  if (upURL) { URL.revokeObjectURL(upURL); upURL = null; }
  if (!f) { box.className = 'ed-player empty'; box.innerHTML = '<p>Your video plays here once you pick the file.</p>'; return; }
  upURL = URL.createObjectURL(f);
  box.className = 'ed-player'; box.innerHTML = `<video src="${upURL}" controls playsinline preload="metadata"></video>`;
  const vid = box.querySelector('video');
  vid.addEventListener('loadedmetadata', () => { const tall = vid.videoHeight > vid.videoWidth, sec = Math.round(vid.duration || 0);
    meta.innerHTML = `<b>${esc(f.name)}</b><span class="note">${tall ? 'Vertical' : 'Horizontal'}, ${vid.videoWidth}×${vid.videoHeight}, ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}, ${esc(mb(f.size))}</span>`; box.classList.toggle('short', tall); $('#upCols').classList.toggle('is-short', tall); });
  vid.addEventListener('error', () => { box.className = 'ed-player empty'; box.innerHTML = `<p>This browser can't preview ${esc(f.name)}, but it can still be uploaded.</p>`; });
}

function xhrPut(url, body, headers, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    if (onProgress) x.upload.onprogress = e => onProgress(e.loaded);
    x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch {} resolve({ status: x.status, json: j, range: /^range:/im.test(x.getAllResponseHeaders()) ? x.getResponseHeader('range') : null }); };
    x.onerror = () => { const e = new Error('network'); e.network = true; reject(e); };
    x.send(body);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Sends the file in chunks: straight to YouTube when the browser can, through HookLine when it can't.
async function sendFile(file, up, onProgress) {
  const total = file.size, endOf = r => r ? +String(r).split('-').pop() + 1 : 0;
  let off = 0, relay = false, tries = 0;
  const direct = (blob, range, prog) => xhrPut(up.uploadUrl, blob, { 'Content-Range': range }, prog).then(r => {
    if (r.status === 200 || r.status === 201) return { done: true, videoId: r.json && r.json.id };
    if (r.status === 308) return { done: false, range: r.range, known: r.range != null };
    const e = new Error((r.json && r.json.error && r.json.error.message) || 'YouTube stopped the upload (' + r.status + ').'); e.status = r.status; throw e;
  });
  const viaHL = async (blob, range, prog) => {
    const t = await FB.api.token();
    const r = await xhrPut(API + '/api/youtube/uploads/' + up.uploadId + '/chunk', blob || new Blob([]), { authorization: 'Bearer ' + t, 'Content-Type': 'application/octet-stream', 'Content-Range': range }, prog);
    if (r.status >= 400) { const e = new Error((r.json && r.json.message) || 'Upload failed (' + r.status + ').'); e.status = r.status; throw e; }
    return { ...r.json, known: true };
  };
  while (true) {
    const end = Math.min(off + up.chunk, total) - 1, range = `bytes ${off}-${end}/${total}`;
    let r;
    try { r = await (relay ? viaHL : direct)(file.slice(off, end + 1), range, n => onProgress(off + n)); tries = 0; }
    catch (e) {
      if (e.network && !relay && off === 0) { relay = true; continue; }
      if (e.status && e.status < 500 && e.status !== 408 && e.status !== 429) throw e;
      if (++tries > 5) throw new Error('The connection kept dropping. Check your signal and try again.');
      await sleep(1500 * tries);
      try { const s = await viaHL(null, `bytes */${total}`); relay = true; if (s.done) return s.videoId; off = endOf(s.range); } catch { /* try the chunk again */ }
      continue;
    }
    if (r.done) return r.videoId;
    if (!r.known) { // the browser can't read YouTube's Range header: ask through HookLine where it got to
      const s = await viaHL(null, `bytes */${total}`); relay = true;
      if (s.done) return s.videoId; off = endOf(s.range); continue;
    }
    off = endOf(r.range);
  }
}
async function apiRaw(path, blob, type) {
  const t = await FB.api.token();
  const r = await fetch(API + path, { method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': type }, body: blob });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.message || 'HookLine error ' + r.status); e.code = j.error; throw e; }
  return j;
}
async function runUpload(form) {
  const file = $('#upFile').files[0], thumb = $('#upThumb').files[0], err = $('#upErr');
  err.innerHTML = '';
  const fail = m => { err.innerHTML = `<div class="err" role="alert">${esc(m)}</div>`; };
  if (!file) return fail('Pick the video file to upload.');
  if (thumb && thumb.size > 2 * 1024 * 1024) return fail('The thumbnail must be under 2 MB.');
  const when = $('#upWhen').value, chId = $('#upCh').value, packId = form.dataset.pack;
  const body = { title: $('#upTitle').value, description: $('#upDesc').value, tags: $('#upTags').value.split(',').map(s => s.trim()).filter(Boolean),
    categoryId: $('#upCat').value, madeForKids: form.querySelector('[name=upKids]:checked').value === '1', synthetic: $('#upSynth').checked,
    size: file.size, mime: file.type || 'video/mp4', packId };
  if (when === 'schedule') { const t = +new Date($('#upAt').value); if (!t) return fail('Pick a post time.'); body.publishAt = new Date(t).toISOString(); } else body.privacy = when;
  const go = $('#upGo'); go.disabled = true; $$('#upForm input, #upForm select, #upForm textarea').forEach(x => x.disabled = true);
  $('#upProg').hidden = false; UPL.active++;
  const bar = $('#upBar'), pct = $('#upPct'), step = $('#upStep');
  const show = n => { const p = Math.min(100, n / file.size * 100); bar.style.width = p.toFixed(1) + '%'; pct.textContent = Math.floor(p) + '%'; step.textContent = `Uploading ${mb(n)} of ${mb(file.size)}`; };
  try {
    step.textContent = 'Opening the upload on YouTube';
    const up = await api('/api/youtube/channels/' + encodeURIComponent(chId) + '/uploads', body);
    const videoId = await sendFile(file, up, show);
    step.textContent = 'Checking it on YouTube'; pct.textContent = '100%';
    const done = await api('/api/youtube/uploads/' + up.uploadId + '/done', { videoId });
    let thumbNote = '';
    if (thumb) { step.textContent = 'Setting the thumbnail'; try { await apiRaw(`/api/youtube/channels/${encodeURIComponent(chId)}/videos/${videoId}/thumbnail`, thumb, thumb.type); } catch (e) { thumbNote = e.message; } }
    if (packId) await updatePack(packId, { status: done.publishAt ? 'scheduled' : 'posted', postAt: done.publishAt ? Date.parse(done.publishAt) : Date.now(), youtube: { videoId, channelId: chId, publishAt: done.publishAt || null } });
    delete CH.ov[chId]; refreshMe();
    const c = chById(chId);
    $('#sheetBody').innerHTML = `<div class="sheet-in"><div class="sheet-hd"><h2>${done.publishAt ? 'Scheduled' : 'Uploaded'}</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
      <p>${done.publishAt ? `“${esc(body.title)}” goes live on ${esc(c ? c.title : 'your channel')} ${esc(fmtWhen(Date.parse(done.publishAt)))}.` : `“${esc(body.title)}” is on ${esc(c ? c.title : 'your channel')} as ${esc(done.privacy)}.`} YouTube may take a few minutes to finish processing it.</p>
      ${thumbNote ? `<div class="err">${esc(thumbNote)}</div>` : ''}
      <div class="row"><a class="btn pri" href="${esc(done.studioUrl)}" target="_blank" rel="noopener">${ic('ext')}Open in YouTube Studio</a><button class="btn" data-act="sheet-close">Done</button></div></div>`;
    toast(done.publishAt ? 'Scheduled on YouTube' : 'Uploaded to YouTube');
    if (location.hash.startsWith('#channels')) renderChannels();
    if (packId && location.hash.startsWith('#studio')) renderPacks();
  } catch (e) {
    fail(e.message); go.disabled = false; $$('#upForm input, #upForm select, #upForm textarea').forEach(x => x.disabled = false); $('#upProg').hidden = true;
  } finally { UPL.active--; }
}
window.addEventListener('beforeunload', e => { if (UPL.active) { e.preventDefault(); e.returnValue = ''; } });

const ALL_CATS = [['1', 'Film & Animation'], ['2', 'Autos & Vehicles'], ['10', 'Music'], ['15', 'Pets & Animals'], ['17', 'Sports'], ['19', 'Travel & Events'], ['20', 'Gaming'], ['22', 'People & Blogs'], ['23', 'Comedy'], ['24', 'Entertainment'], ['25', 'News & Politics'], ['26', 'Howto & Style'], ['27', 'Education'], ['28', 'Science & Technology'], ['29', 'Nonprofits & Activism']];
const ED = { ch: '', vid: '', d: null, ai: null };
const bytes = s => new TextEncoder().encode(s).length;
// Edit a video already on YouTube: title, description, tags, category, playlists, visibility or post time,
// thumbnail, with Gemini suggestions built from what's breaking out in its niche right now.
async function editSheet(chId, vid) {
  ED.ch = chId; ED.vid = vid; ED.d = null; ED.ai = null;
  openSheet(`<div class="sheet-in"><div class="sheet-hd"><h2>Edit video</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div><p class="status"><span class="spin"></span>Loading the video from YouTube…</p></div>`, { wide: true });
  try { ED.d = await api(`/api/youtube/channels/${encodeURIComponent(chId)}/videos/${encodeURIComponent(vid)}`); }
  catch (e) {
    // An older server without the details route: still allow the title and post time.
    const ov = CH.ov[chId] && CH.ov[chId].videos.find(x => x.id === vid);
    if (e.status === 404 && /^Not found\.?$/.test(e.message) && ov) { ED.d = { video: { ...ov, description: '' }, playlists: [], legacy: true }; if (ED.ch === chId && ED.vid === vid) editForm(); return; }
    $('#sheetBody').innerHTML = `<div class="sheet-in"><div class="sheet-hd"><h2>Edit video</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div><div class="err">${esc(e.message)}</div></div>`; return; }
  if (ED.ch !== chId || ED.vid !== vid) return;
  editForm();
}
function editForm() {
  const v = ED.d.video, pls = ED.d.playlists, now = Date.now(), sched = v.publishAt && Date.parse(v.publishAt) > now, live = v.privacy === 'public';
  const when = sched ? 'schedule' : v.privacy;
  $('#sheetBody').innerHTML = `<form class="sheet-in form ed" id="vidForm">
    <div class="sheet-hd"><h2>Edit video</h2><button type="button" class="btn sm ghost" data-act="sheet-close" aria-label="Close">${ic('x')}</button></div>
    <div class="ed-cols has-media${v.isShort ? ' is-short' : ''}"><div class="ed-media">${edPlayer(v)}
      <div class="ed-meta"><b>${esc(v.title)}</b><span class="note">${live ? esc(num(v.views)) + ' views, posted ' + esc(posted(v.publishedAt)) : sched ? 'Scheduled for ' + esc(fmtWhen(Date.parse(v.publishAt))) : v.privacy === 'unlisted' ? 'Unlisted' : 'Private'}</span></div></div>
    <div class="ed-main">
    <label><span class="lbl-row">Title<span class="cnt" id="edTitleN"></span></span><input id="edTitle" maxlength="100" value="${esc(v.title)}"></label>
    ${ED.d.legacy ? '' : `<label><span class="lbl-row">Description<span class="cnt" id="edDescN"></span></span><textarea id="edDesc" rows="9">${esc(v.description)}</textarea></label>
    <label><span class="lbl-row">Tags, separated by commas<span class="cnt" id="edTagsN"></span></span><input id="edTags" value="${esc((v.tags || []).join(', '))}"></label>`}
    </div><div class="ed-side">
    ${ED.d.legacy ? '<div class="test-note">' + ic('info') + '<p>The HookLine server needs its latest update before you can edit the description, tags, category and playlists or get AI suggestions here. You can still change the title and post time.</p></div>' : `<div class="ai-box" id="edAi">${aiBoxHTML()}</div>`}
    <div class="grid2"${ED.d.legacy ? ' data-legacy' : ''}><label${ED.d.legacy ? ' hidden' : ''}>Category<select id="edCat">${ALL_CATS.map(([id, l]) => `<option value="${id}"${id === String(v.categoryId) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label>Visibility<select id="edWhen">${live ? '' : `<option value="schedule"${when === 'schedule' ? ' selected' : ''}>Schedule</option>`}<option value="private"${when === 'private' ? ' selected' : ''}>Private</option><option value="unlisted"${when === 'unlisted' ? ' selected' : ''}>Unlisted</option><option value="public"${when === 'public' ? ' selected' : ''}>Public${live ? '' : ' now'}</option></select></label></div>
    <label id="edAtWrap">Post time (${esc(TZ)})<input type="datetime-local" id="edAt" value="${toLocalInput(sched ? Date.parse(v.publishAt) : nextHour())}"></label>
    ${ED.d.legacy ? '' : pls.length ? `<fieldset class="pl-pick"><legend class="lbl">Playlists</legend>${pls.map(l => `<label class="check"><input type="checkbox" name="edPl" value="${esc(l.id)}"${l.has ? ' checked' : ''}>${esc(l.title)} <span class="note">${esc(num(l.count))} videos</span></label>`).join('')}</fieldset>` : '<p class="note">This channel has no playlists yet. Make one in YouTube Studio and it shows here.</p>'}
    ${ED.d.legacy ? '' : '<label>New thumbnail (JPG or PNG under 2 MB, optional)<input type="file" id="edThumb" accept="image/jpeg,image/png"></label>'}
    </div></div>
    <div class="sheet-foot"><div id="vdErr"></div>
    <div class="row"><button class="btn pri" id="vdGo">Save to YouTube</button><a class="btn ghost" href="https://studio.youtube.com/video/${esc(ED.vid)}/edit" target="_blank" rel="noopener">${ic('ext')}YouTube Studio</a></div></div></form>`;
  const sync = () => {
    $('#edAtWrap').hidden = $('#edWhen').value !== 'schedule';
    $('#edTitleN').textContent = $('#edTitle').value.length + '/100';
    if (ED.d.legacy) return;
    const b = bytes($('#edDesc').value); $('#edDescN').textContent = num(b) + '/5,000'; $('#edDescN').classList.toggle('over', b > 5000);
    const tl = $('#edTags').value.split(',').map(x => x.trim()).filter(Boolean).join(',').length; $('#edTagsN').textContent = tl + '/500'; $('#edTagsN').classList.toggle('over', tl > 500);
  };
  hookPlayer();
  ['edWhen', 'edTitle', 'edDesc', 'edTags'].forEach(id => { const el = $('#' + id); if (el) el.addEventListener('input', sync); }); $('#edWhen').addEventListener('change', sync); sync();
}
// The video itself, playable in the sheet. Public videos use YouTube's privacy-enhanced player; private,
// unlisted and scheduled ones use the regular player so the owner's YouTube sign-in can play them.
function edPlayer(v) {
  const host = v.privacy === 'public' && !(v.publishAt && Date.parse(v.publishAt) > Date.now()) ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com';
  const src = `${host}/embed/${encodeURIComponent(v.id)}?rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
  return `<div class="ed-player${v.isShort ? ' short' : ''}" id="edPlayer"><iframe id="edYt" src="${esc(src)}" title="${esc('Play ' + v.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
}
// If YouTube says the video can't play in a page (private, not embeddable), show its thumbnail and a link instead.
function hookPlayer() {
  const attach = () => { const el = $('#edYt'); if (!el || !window.YT || !YT.Player) return; try { new YT.Player('edYt', { events: { onError: () => playerFallback() } }); } catch (e) { /* the plain player still works */ } };
  if (window.YT && YT.Player) return attach();
  const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { if (prev) prev(); attach(); };
  if (!document.querySelector('script[data-yt-api]')) { const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; sc.async = true; sc.dataset.ytApi = '1'; document.head.appendChild(sc); }
}
function playerFallback() {
  const box = $('#edPlayer'); if (!box || !ED.d) return; const v = ED.d.video;
  box.classList.add('off');
  box.innerHTML = `<img src="${esc(v.thumb)}" alt="" referrerpolicy="no-referrer"><div class="ed-off"><p>YouTube won't play ${v.privacy === 'public' ? 'this video' : 'a ' + esc(v.privacy) + ' video'} inside other pages.</p><a class="btn sm" href="https://studio.youtube.com/video/${esc(v.id)}/edit" target="_blank" rel="noopener">${ic('ext')}Watch in YouTube Studio</a></div>`;
}
function aiBoxHTML() {
  const a = ED.ai;
  if (!a) return `<div class="ai-head"><div><b>Better title, description and tags</b><p class="note">${esc(aiReady() ? aiName() : 'Gemini')} reads what's trending and breaking out in this video's niche, then suggests packaging. ${unlimited() ? '' : `Uses 1 AI brief (${esc(Math.max(0, left('insights')))} left).`}</p></div><button type="button" class="btn sm pri" data-act="ed-ai">${ic('studio')}Suggest</button></div>`;
  if (a.loading) return '<p class="status"><span class="spin"></span>Reading the niche and writing suggestions…</p>';
  if (a.err) return `<div class="err">${esc(a.err)}</div><button type="button" class="btn sm" data-act="ed-ai">Try again</button>`;
  const cat = ALL_CATS.find(([id]) => id === a.categoryId);
  return `<div class="ai-head"><div><b>Suggestions</b><p class="note">From what's breaking out in “${esc(a.niche)}” right now. Tap one to use it, then save.</p></div><button type="button" class="btn sm ghost" data-act="ed-ai">Again</button></div>
    <div class="sg-titles">${a.titles.map((t, i) => `<button type="button" class="sg-t" data-act="ed-use" data-k="title" data-i="${i}"><b>${esc(t.title)}</b><span>${esc(t.why)}</span></button>`).join('')}</div>
    <div class="sg-row"><span>Description written for this niche</span><button type="button" class="btn sm" data-act="ed-use" data-k="description">Use it</button></div>
    <div class="sg-row"><span>${a.tags.length} tags from the niche's keywords</span><button type="button" class="btn sm" data-act="ed-use" data-k="tags">Use them</button></div>
    ${cat && a.categoryId !== String(ED.d.video.categoryId) ? `<div class="sg-row"><span>Category: ${esc(cat[1])}${a.categoryWhy ? '. ' + esc(a.categoryWhy) : ''}</span><button type="button" class="btn sm" data-act="ed-use" data-k="category">Use it</button></div>` : ''}
    ${a.notes.length ? `<ul class="sg-notes">${a.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}`;
}
async function suggestVideo() {
  ED.ai = { loading: true }; $('#edAi').innerHTML = aiBoxHTML();
  try { ED.ai = await api(`/api/youtube/channels/${encodeURIComponent(ED.ch)}/videos/${encodeURIComponent(ED.vid)}/optimize`, {}); refreshMe().then(renderUsage); }
  catch (e) { ED.ai = e.status === 402 ? null : { err: e.message }; }
  const box = $('#edAi'); if (box) box.innerHTML = aiBoxHTML();
}
function useSuggestion(k, i) {
  const a = ED.ai; if (!a) return;
  const fire = id => $('#' + id).dispatchEvent(new Event('input'));
  if (k === 'title') { $('#edTitle').value = a.titles[+i].title; fire('edTitle'); }
  else if (k === 'description') { $('#edDesc').value = a.description; fire('edDesc'); }
  else if (k === 'tags') { $('#edTags').value = a.tags.join(', '); fire('edTags'); }
  else if (k === 'category') $('#edCat').value = a.categoryId;
  toast('Added. Press Save to YouTube when you\'re happy');
}
async function saveVideo(form) {
  const w = $('#edWhen').value, err = $('#vdErr');
  const legacy = ED.d.legacy, b = legacy ? { title: $('#edTitle').value } : { title: $('#edTitle').value, description: $('#edDesc').value, tags: $('#edTags').value.split(',').map(x => x.trim()).filter(Boolean), categoryId: $('#edCat').value };
  if (!legacy && $$('[name=edPl]').length) b.playlists = $$('[name=edPl]:checked').map(x => x.value);
  if (w === 'schedule') { const t = +new Date($('#edAt').value); if (!t) return; b.publishAt = new Date(t).toISOString(); } else { b.publishAt = null; b.privacy = w; }
  if (!legacy && bytes(b.description) > 5000) { err.innerHTML = '<div class="err">The description is over YouTube\'s 5,000 limit.</div>'; return; }
  const thumb = $('#edThumb') && $('#edThumb').files[0];
  if (thumb && thumb.size > 2 * 1024 * 1024) { err.innerHTML = '<div class="err">The thumbnail must be under 2 MB.</div>'; return; }
  const go = $('#vdGo'); go.disabled = true; go.textContent = 'Saving…'; err.innerHTML = '';
  try {
    await api(`/api/youtube/channels/${encodeURIComponent(ED.ch)}/videos/${encodeURIComponent(ED.vid)}`, b);
    let note = '';
    if (thumb) { try { await apiRaw(`/api/youtube/channels/${encodeURIComponent(ED.ch)}/videos/${ED.vid}/thumbnail`, thumb, thumb.type); } catch (e) { note = e.message; } }
    delete CH.ov[ED.ch];
    if (note) { err.innerHTML = `<div class="err">Saved, but the thumbnail didn't go through: ${esc(note)}</div>`; go.disabled = false; go.textContent = 'Save to YouTube'; }
    else { closeSheet(); toast('Saved on YouTube'); }
    if (location.hash.startsWith('#channels') && CH.open === ED.ch) renderChannel(ED.ch, true);
    if (location.hash.startsWith('#calendar')) { CAL.loaded = false; renderCalendar(); }
  } catch (e) { err.innerHTML = `<div class="err" role="alert">${esc(e.message)}</div>`; go.disabled = false; go.textContent = 'Save to YouTube'; }
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act, d = t.dataset;
  if (a === 'ch-link') linkChannel(t, d.re);
  else if (a === 'ch-open') { CH.open = d.id; pickCh(d.id); renderChannels(); window.scrollTo(0, 0); }
  else if (a === 'ch-back') { CH.open = null; renderChannels(); }
  else if (a === 'ch-refresh') renderChannel(d.id, true);
  else if (a === 'ch-unlink') unlinkChannel(d.id);
  else if (a === 'ch-upload') uploadSheet({ channelId: d.id });
  else if (a === 'vid-edit') editSheet(d.ch, d.id);
  else if (a === 'vf') { const f = vFilter(); f[d.k] = !f[d.k]; LS.set('vidFilter', f); if ($('#chVids') && CH.open) { $('#chVids').innerHTML = vidsHTML(CH.open); const b = $(`#chVids [data-act=vf][data-k="${d.k}"]`); if (b) b.focus(); } }
  else if (a === 'ed-ai') suggestVideo();
  else if (a === 'ed-use') useSuggestion(d.k, d.i);
  else if (a === 'ch-cal') go('calendar');
  else if (a === 'pack-upload') { const p = (ST.packs || []).find(x => x.id === d.id) || SAVED.find(x => x.id === d.id); loadChannels().then(() => uploadSheet({ pack: p })); }
});
document.addEventListener('submit', e => {
  if (e.target.id === 'upForm') { e.preventDefault(); runUpload(e.target); }
  else if (e.target.id === 'vidForm') { e.preventDefault(); saveVideo(e.target); }
});
