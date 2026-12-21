
/* ---------- analyzer ---------- */
let AV = LS.get('anLast', null);
async function analyzeVideo(input) {
  const id = HLE.vidId(input), o = $('#anOut');
  if (!id) { o.innerHTML = '<div class="err">That doesn\'t look like a YouTube link. Paste a video or Shorts URL.</div>'; return; }
  $('#anUrl').value = 'https://youtu.be/' + id;
  o.innerHTML = '<p class="status"><span class="spin"></span>Loading the video…</p>';
  try {
    const v = await getVideo(id);
    AV = v; LS.set('anLast', v);
    LS.set('anRecent', [{ id: v.id, title: v.title }, ...LS.get('anRecent', []).filter(x => x.id !== v.id)].slice(0, 8));
    renderAnRecent(); renderAnalyzer(); ping();
  } catch (e) { o.innerHTML = e.status === 402 ? `<div class="aihint"><span>${esc(e.message)}</span><a class="btn sm pri" href="#plans">See plans</a></div>` : `<div class="err">${esc(e.message)}</div>`; }
}
function renderAnRecent() {
  $('#anRecent').innerHTML = LS.get('anRecent', []).map(x => `<button class="chip" data-act="an-recent" data-id="${esc(x.id)}">${esc(x.title.length > 34 ? x.title.slice(0, 33) + '…' : x.title)}</button>`).join('');
}
// Only a channel's owner can download its videos, through YouTube Studio (YouTube's terms don't allow apps to
// download videos), so the button shows for videos on a channel linked to this HookLine account.
const ownVideo = v => S.mode === 'server' && v && v.chId && (CH.list || []).some(c => c.id === v.chId);
function renderAnalyzer() {
  const v = AV, o = $('#anOut');
  if (v && S.mode === 'server' && !CH.list) loadChannels().then(() => { if (location.hash.startsWith('#analyzer') && CH.list && CH.list.some(c => c.id === v.chId)) renderAnalyzer(); });
  if (!v) { o.innerHTML = '<div class="empty"><h3>Read any video in seconds</h3><p>See its stats, copy its title, description and tags, save the thumbnail, and get an AI breakdown of why it worked. One tap turns it into a new idea.</p></div>'; return; }
  const hashes = [...new Set((v.desc.match(/#[\p{L}\p{N}_]+/gu) || []))];
  const pats = PATS.filter(([, re]) => re.test(v.title)).map(p => p[2]);
  const best = v.thumbs?.[0]?.url || v.thumb;
  const m = (val, lab) => `<div class="m"><b>${esc(val)}</b><span>${lab}</span></div>`;
  o.innerHTML = `<div class="an2"><div>
    <div class="player${v.isShort ? ' v' : ''}"><iframe src="https://www.youtube-nocookie.com/embed/${esc(v.id)}?playsinline=1&rel=0" title="${esc(v.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
    <h2>${esc(v.title)}</h2><p class="note">${esc(v.ch)}, ${esc(num(v.subs))} subscribers, ${esc(num(v.chVids))} videos</p>
    ${ownVideo(v) ? `<div class="test-note own-dl">${ic('play')}<p>This video is on your channel <b>${esc(v.ch)}</b>. YouTube lets owners download their own videos from YouTube Studio: open it, then choose Download in the ⋮ menu.</p><a class="btn sm pri" href="https://studio.youtube.com/video/${esc(v.id)}/edit" target="_blank" rel="noopener">${ic('ext')}Download from YouTube Studio</a></div>` : ''}
    <div class="row" style="margin:12px 0"><button class="btn pri" data-act="an-gen">${ic('studio')}Generate idea from this video</button><button class="btn" data-act="an-pack" title="Copies everything about this video as text you can paste into any AI tool">${ic('copy')}Copy pack</button><button class="btn" data-act="an-scan">Scan this niche</button><a class="btn" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">${ic('ext')}Open on YouTube</a></div>
    <div class="mgrid">${m(num(v.views), 'views')}${m(num(v.likes), 'likes')}${m(num(v.comments), 'comments')}${m(pct(v.eng), 'engagement')}${m(num(v.vph), 'views per hour')}${m(v.ratio != null ? fx(v.ratio) : '–', 'views ÷ subscribers')}${m(clock(v.dur), v.isShort ? 'Short' : 'longform')}${m(ago(v.ageH), 'old')}${m(new Date(v.pub).toLocaleDateString([], { month: 'short', day: 'numeric' }), 'posted ' + new Date(v.pub).getFullYear() + ', ' + fmtTime(v.pub))}${m(HLE.CATS[v.cat] || '–', 'category')}${m((v.def || '–') + (v.caption ? ', CC' : ''), 'quality')}${m(v.kids ? 'Yes' : 'No', 'made for kids')}</div>
    ${(v.topics || []).length ? `<p class="note">Topics: ${esc(v.topics.join(', '))}</p>` : ''}
  </div><div class="pack">
    <div id="aiBreak" class="pack"></div>
    <section class="blk"><header><h3>Title, ${[...v.title].length} characters</h3><button class="btn sm" data-act="copy" data-c="${clip(v.title)}">${ic('copy')}Copy</button></header><b style="font-weight:500">${esc(v.title)}</b>${pats.length ? `<div class="tags" style="margin-top:8px">${pats.map(p => `<span class="tag">${esc(p)}</span>`).join('')}</div>` : ''}</section>
    <section class="blk"><header><h3>Description, ${v.desc.length} characters</h3><button class="btn sm" data-act="copy" data-c="${clip(v.desc)}">${ic('copy')}Copy</button></header><pre class="txt">${esc(v.desc) || '<span class="note">No description.</span>'}</pre></section>
    <section class="blk"><header><h3>${v.tags.length} tags, ${v.tags.join(', ').length} of 500 characters</h3>${v.tags.length ? `<button class="btn sm" data-act="copy" data-c="${clip(v.tags.join(', '))}">${ic('copy')}Copy</button>` : ''}</header>${v.tags.length ? `<div class="tags">${v.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : '<p class="note" style="margin:0">This video has no public tags.</p>'}</section>
    ${hashes.length ? `<section class="blk"><header><h3>Hashtags</h3><button class="btn sm" data-act="copy" data-c="${clip(hashes.join(' '))}">${ic('copy')}Copy</button></header><div class="tags">${hashes.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div></section>` : ''}
    <section class="blk thumbbox"><header><h3>Thumbnail</h3></header><img src="${esc(best)}" alt="Thumbnail of ${esc(v.title)}"><div class="row">${(v.thumbs || []).map((t, i) => `<button class="btn sm${i === 0 ? ' pri' : ''}" data-act="thumb" data-u="${esc(t.url)}">${ic('download')}Save ${t.w}×${t.h}</button>`).join('')}</div></section>
  </div></div>`;
  fillBreakdown();
}
// Everything about the analyzed video as one plain-text block (Markdown) that any AI tool can read.
// Exact numbers rather than 6.5K, plus the AI breakdown when one has been made for this video.
function anPack(v) {
  const n = x => Number(x || 0).toLocaleString('en-US'), L = [], line = (k, val) => { if (val !== '' && val != null) L.push(`- ${k}: ${val}`); };
  const hashes = [...new Set((v.desc.match(/#[\p{L}\p{N}_]+/gu) || []))], pats = PATS.filter(([, re]) => re.test(v.title)).map(p => p[2]);
  const pub = new Date(v.pub), days = (v.ageH / 24);
  L.push(`# YouTube video: ${v.title}`, '', `Data pulled from YouTube by HookLine on ${new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}.`, '', '## Video');
  line('Link', `https://www.youtube.com/watch?v=${v.id}`); line('Format', v.isShort ? 'Short' : 'Longform'); line('Length', clock(v.dur) + ` (${Math.round(v.dur)} seconds)`);
  line('Posted', `${pub.toLocaleDateString('en-US', { dateStyle: 'medium' })}, ${fmtTime(v.pub)} (${days < 1 ? Math.round(v.ageH) + ' hours' : days.toFixed(days < 10 ? 1 : 0) + ' days'} ago)`);
  line('Category', HLE.CATS[v.cat] || ''); line('Language', v.lang || ''); line('Quality', (v.def || '').toUpperCase()); line('Captions', v.caption ? 'Yes' : 'No'); line('Made for kids', v.kids ? 'Yes' : 'No');
  if ((v.topics || []).length) line('Topics', v.topics.join(', '));
  L.push('', '## Channel'); line('Name', v.ch); if (v.chId) line('Link', `https://www.youtube.com/channel/${v.chId}`); line('Subscribers', n(v.subs)); line('Videos', n(v.chVids));
  L.push('', '## Performance'); line('Views', n(v.views)); line('Likes', n(v.likes)); line('Comments', n(v.comments)); line('Engagement (likes + comments ÷ views)', pct(v.eng));
  line('Views per hour since posting', n(Math.round(v.vph))); if (v.ratio != null) line('Views ÷ channel subscribers', fx(v.ratio));
  L.push('', `## Title (${[...v.title].length} characters)`, v.title); if (pats.length) L.push('', 'Title patterns: ' + pats.join(', '));
  L.push('', `## Description (${v.desc.length} characters)`, v.desc || '(no description)');
  L.push('', `## Tags (${v.tags.length})`, v.tags.length ? v.tags.join(', ') : '(no public tags)');
  if (hashes.length) L.push('', '## Hashtags', hashes.join(' '));
  L.push('', '## Thumbnail', (v.thumbs?.[0]?.url || v.thumb || ''));
  const b = LS.get('break:' + v.id, null);
  if (b) {
    L.push('', '## AI breakdown', aS(b.verdict)); if (b.trendTag) line('Type', /evergreen/i.test(aS(b.trendTag)) ? 'Evergreen' : 'Trend'); if (b.trendNote) L.push(aS(b.trendNote));
    const list = (h, a) => { a = aA(a); if (a.length) L.push('', `### ${h}`, ...a.map(x => '- ' + aS(x))); };
    list('Why it worked', b.whyItWorked); if (b.stallCheck) L.push('', '48-hour check: ' + aS(b.stallCheck)); list('Lessons', b.lessons);
    if (b.thumbnail) L.push('', `### Thumbnail, ${+b.thumbnail.score || 0}/10`, aS(b.thumbnail.notes));
    if (b.title) { L.push('', `### Title, ${+b.title.score || 0}/10`, aS(b.title.notes)); list('Other titles', b.title.alternatives); }
    list('SEO fixes', b.seo); const r = aA(b.remixIdeas); if (r.length) L.push('', '### Remix ideas', ...r.map(i => `- ${aS(i.title)}: ${aS(i.angle)}`));
  }
  return L.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
async function saveThumb(url) {
  const name = (AV ? AV.id : 'thumbnail') + '-thumbnail.jpg';
  try {
    const r = await fetch(url); if (!r.ok) throw new Error();
    const b = await r.blob(); const f = new File([b], name, { type: b.type || 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [f] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) { await navigator.share({ files: [f] }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Thumbnail saved');
  } catch (e) { if (e && e.name === 'AbortError') return; window.open(url, '_blank', 'noopener'); toast('Opened the image: press and hold to save'); }
}
const score10 = n => { n = Math.max(0, Math.min(10, +n || 0)); return `<span class="score">${Number.isInteger(n) ? n : n.toFixed(1)}/10</span>`; };
function breakHTML(b, v) {
  return `<section class="blk idea"><header><h3>AI breakdown by ${esc(aiName())}</h3><button class="btn sm" data-act="break-retry">${ic('refresh')}Redo</button></header>
  ${b.trendTag ? `<div class="badges"><span class="badge ${/evergreen/i.test(aS(b.trendTag)) ? '' : 'trend'}">${/evergreen/i.test(aS(b.trendTag)) ? 'Evergreen' : 'Trend'}</span></div>` : ''}
  <h2 style="font-size:24px">${esc(aS(b.verdict))}</h2>${b.trendNote ? `<p class="trendline">${esc(aS(b.trendNote))}</p>` : ''}<ul class="beats" style="margin-top:10px">${aA(b.whyItWorked).map(x => `<li>${esc(aS(x))}</li>`).join('')}</ul>
  ${b.stallCheck ? `<p class="trendline"><b>48-hour check:</b> ${esc(aS(b.stallCheck))}</p>` : ''}</section>
  ${aA(b.lessons).length ? `<section class="blk"><header><h3>Lessons for your channel</h3></header><ul class="beats">${aA(b.lessons).map(x => `<li>${esc(aS(x))}</li>`).join('')}</ul></section>` : ''}
  <section class="blk"><header><h3>Thumbnail ${score10(b.thumbnail?.score)}</h3></header><p style="margin:0">${esc(aS(b.thumbnail?.notes))}</p></section>
  <section class="blk"><header><h3>Title ${score10(b.title?.score)}</h3></header><p style="margin:0 0 8px">${esc(aS(b.title?.notes))}</p><div class="titles">${aA(b.title?.alternatives).map(t => `<div class="trow"><span>${esc(aS(t))}</span><button class="btn sm" data-act="copy" data-c="${clip(aS(t))}">Copy</button></div>`).join('')}</div></section>
  <section class="blk"><header><h3>SEO fixes</h3></header><ul class="beats">${aA(b.seo).map(x => `<li>${esc(aS(x))}</li>`).join('')}</ul></section>
  <section class="blk"><header><h3>Remix ideas</h3></header><div class="titles">${aA(b.remixIdeas).map(i => `<div class="trow"><span>${esc(aS(i.title))}<small>${esc(aS(i.angle))}</small></span><button class="btn sm pri" data-act="idea-studio" data-k="${ideaRef({ fromVideo: true, fmt: v.isShort ? 'short' : 'long', title: aS(i.title), hook: aS(i.angle) })}">Build</button></div>`).join('')}</div></section>`;
}
async function fillBreakdown(force) {
  const o = $('#aiBreak'), v = AV; if (!o || !v) return;
  if (!aiReady()) { o.innerHTML = noAiHint('an AI breakdown of why this video works'); return; }
  const k = 'break:' + v.id, c = !force && LS.get(k, null);
  if (c) { o.innerHTML = breakHTML(c, v); return; }
  if (!force && !unlimited()) {
    o.innerHTML = `<section class="blk"><header><h3>AI breakdown</h3></header><p style="margin:0 0 10px">${esc(aiName())} reads the numbers and the thumbnail, explains why it worked, scores the title and suggests remixes.</p><div class="row"><button class="btn pri sm" data-act="break-retry">Break it down</button><span class="note">Uses 1 of your ${left('insights')} AI insights left this month.</span></div></section>`;
    return;
  }
  o.innerHTML = `<section class="blk"><p class="status" style="margin:0"><span class="spin"></span>${esc(aiName())} is breaking this video down…</p></section>`;
  try { const b = await aiBreakdown(v); lsKeep('break', k, b, 25); if (AV && AV.id === v.id && $('#aiBreak')) $('#aiBreak').innerHTML = breakHTML(b, v); }
  catch (e) { if ($('#aiBreak')) $('#aiBreak').innerHTML = `<div class="err">${esc(e.message)}</div><button class="btn sm" data-act="break-retry">Try again</button>`; }
}
