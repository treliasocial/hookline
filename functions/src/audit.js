/* Channel analyzer: checks a linked channel's settings, playlists and uploads for gaps, has Gemini write the
   fixes (channel description, keywords, playlists to create and which videos go in them, playlist
   descriptions, the trailer for new visitors), and applies a fix on YouTube when the creator presses Apply.

   The checks themselves are plain rules, so the findings are the same every run; Gemini only writes the
   content of the fixes. Every write is a YouTube API call the creator asked for, counted against the daily
   quota, and capped so one fix can't use more than about a tenth of the day's units. */
'use strict';
const { ApiError, geminiJSON, charge, refund, addQuota, quotaUsed, unitsDaily, HLPlans } = require('./core');
const YT_ = () => require('./youtube')._x;

const AUDIT_TTL = 6 * 36e5, MAX_ADD = 20, PL_SCAN = 25, SEV_W = { high: 12, medium: 6, low: 2 };
const akey = (uid, ch) => `chaudits/${uid}_${String(ch).replace(/[^\w-]/g, '')}`;
const clean = (x, n) => String(x == null ? '' : x).replace(/[<>]/g, '').trim().slice(0, n);
const words = s => String(s || '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it', 'ja', 'ko', 'hi', 'id', 'ar', 'ru', 'tr', 'vi', 'th', 'pl', 'nl', 'tl', 'zh-Hans', 'zh-Hant'];
const COUNTRY = /^[A-Z]{2}$/;
// Keywords are one string: words separated by spaces, phrases in quotes, 500 characters at most.
const kwString = list => { let out = ''; for (const k of list) { const t = clean(k, 40).replace(/"/g, ''); if (!t) continue; const w = /\s/.test(t) ? `"${t}"` : t; if ((out + ' ' + w).trim().length > 500) break; out = (out + ' ' + w).trim(); } return out; };
const kwList = s => (String(s || '').match(/"[^"]+"|\S+/g) || []).map(x => x.replace(/"/g, ''));

async function gather(deps, user, ch) {
  const { callJSON, qs, vidOut, YT } = YT_();
  let units = 0;
  const get = async (path, p) => { units += 1; return callJSON(deps, user.uid, ch, qs(YT + path, p)); };
  const cj = await get('channels', { part: 'snippet,brandingSettings,status,statistics,contentDetails', mine: 'true' });
  const item = (cj.items || []).find(x => x.id === ch.id) || (cj.items || [])[0];
  if (!item) throw new ApiError(404, 'notfound', 'YouTube didn\'t return this channel.');
  const uploadsId = item.contentDetails && item.contentDetails.relatedPlaylists && item.contentDetails.relatedPlaylists.uploads;
  const pj = await get('playlists', { part: 'snippet,contentDetails,status', mine: 'true', maxResults: 50 });
  const playlists = (pj.items || []).map(p => ({ id: p.id, title: (p.snippet || {}).title || '', description: (p.snippet || {}).description || '', count: (p.contentDetails || {}).itemCount || 0, privacy: (p.status || {}).privacyStatus || 'public', videos: [] }));
  await Promise.all(playlists.slice(0, PL_SCAN).filter(p => p.count).map(async p => {
    const j = await get('playlistItems', { part: 'contentDetails', playlistId: p.id, maxResults: 50 });
    p.videos = (j.items || []).map(x => x.contentDetails && x.contentDetails.videoId).filter(Boolean);
  }));
  let videos = [];
  if (uploadsId) {
    const pl = await get('playlistItems', { part: 'contentDetails', playlistId: uploadsId, maxResults: 50 });
    const ids = (pl.items || []).map(x => x.contentDetails && x.contentDetails.videoId).filter(Boolean);
    if (ids.length) {
      const vj = await get('videos', { part: 'snippet,statistics,status,contentDetails', id: ids.join(','), maxResults: 50 });
      videos = (vj.items || []).map(v => ({ ...vidOut(v), description: (v.snippet || {}).description || '', lang: (v.snippet || {}).defaultAudioLanguage || (v.snippet || {}).defaultLanguage || '' }));
    }
  }
  await addQuota(deps.store, units, deps.now);
  return { item, playlists, videos };
}

// Plain-rule checks. Each finding has a stable id so the app can match it to its fix.
function check({ item, playlists, videos }, profile) {
  const b = (item.brandingSettings || {}).channel || {}, sn = item.snippet || {}, st = item.status || {}, img = (item.brandingSettings || {}).image || {};
  const pub = videos.filter(v => v.privacy === 'public'), F = [];
  const add = (id, area, sev, title, detail, fix) => F.push({ id, area, sev, title, detail, fix: fix || null });
  const desc = b.description || sn.description || '';
  if (desc.length < 150) add('description', 'settings', 'high', desc ? 'Channel description is very short' : 'No channel description',
    'YouTube and search engines read the description to understand what the channel is about. Aim for 2-4 short paragraphs with the words people search for.', 'description');
  const kws = kwList(b.keywords);
  if (kws.length < 5) add('keywords', 'settings', 'medium', kws.length ? 'Only a few channel keywords' : 'No channel keywords', 'Channel keywords help YouTube connect the channel to related searches and videos.', 'keywords');
  if (!(b.country || sn.country)) add('country', 'settings', 'low', 'Country isn\'t set', 'Setting the country helps YouTube show the channel to the right audience.', 'country');
  if (!(b.defaultLanguage || sn.defaultLanguage)) add('language', 'settings', 'low', 'Channel language isn\'t set', 'The channel\'s language helps YouTube recommend it to viewers who speak it.', 'language');
  if (!b.unsubscribedTrailer && pub.length) add('trailer', 'settings', 'medium', 'No channel trailer for new visitors', 'A short, strong video plays for people who aren\'t subscribed yet. Your best-performing video is usually the right pick.', 'trailer');
  if (!img.bannerExternalUrl) add('banner', 'settings', 'medium', 'No channel banner', 'A banner tells new visitors what the channel is and when you post. Upload one in YouTube Studio (2560×1440, key content in the middle 1546×423).', 'studio');
  if (!sn.customUrl) add('handle', 'settings', 'low', 'No handle yet', 'A handle (@name) makes the channel easier to find and mention. Choose one in YouTube Studio.', 'studio');
  if (st.madeForKids) add('kids', 'settings', 'medium', 'The channel is set as made for kids', 'Made-for-kids channels lose comments, notifications and personalised recommendations. If the channel isn\'t aimed at children, change this in YouTube Studio.', 'studio');
  // Playlists
  const inList = new Set(playlists.flatMap(p => p.videos)), orphans = pub.filter(v => !inList.has(v.id));
  const realLists = playlists.filter(p => p.count > 0);
  if (!realLists.length && pub.length >= 4) add('playlists', 'playlists', 'high', 'No playlists', 'Playlists keep viewers watching one video after another and give each topic its own page. Group your videos by topic or series.', 'playlists');
  else {
    if (orphans.length >= 3 && orphans.length / Math.max(1, pub.length) >= 0.3) add('orphans', 'playlists', 'high', `${orphans.length} of your last ${pub.length} public videos aren't in any playlist`, 'Videos in a playlist get a "next video" that keeps the viewer on your channel. Put each one in the playlist that matches its topic.', 'playlists');
    const gaps = (profile && profile.pillars || []).filter(pl => pl.n >= 3 && !playlists.some(p => { const w = new Set(words(p.title + ' ' + p.description)); return pl.terms.some(t => w.has(t)); }));
    if (gaps.length) add('pillars', 'playlists', 'medium', `No playlist for ${gaps.map(g => '“' + g.name + '”').join(', ')}`, 'This is one of the channel\'s main topics but it has no playlist of its own.', 'playlists');
  }
  const noDesc = realLists.filter(p => p.description.trim().length < 40);
  if (noDesc.length) add('pldesc', 'playlists', 'medium', `${noDesc.length} playlist${noDesc.length > 1 ? 's have' : ' has'} no description`, 'Playlist descriptions show in search and tell viewers why to binge it. Two lines with the topic\'s keywords is enough.', 'pldesc');
  const privLists = realLists.filter(p => p.privacy !== 'public');
  if (privLists.length) add('plprivate', 'playlists', 'low', `${privLists.length} playlist${privLists.length > 1 ? 's are' : ' is'} hidden`, `${privLists.map(p => '“' + p.title + '”').join(', ')} ${privLists.length > 1 ? 'are' : 'is'} private or unlisted, so viewers can't find ${privLists.length > 1 ? 'them' : 'it'}.`, 'plpublic');
  // Uploads
  const thinDesc = pub.filter(v => v.description.trim().length < 80), fewTags = pub.filter(v => (v.tags || []).length < 5);
  if (thinDesc.length >= 2) add('vdesc', 'videos', thinDesc.length / Math.max(1, pub.length) > 0.4 ? 'high' : 'medium', `${thinDesc.length} videos have almost no description`, 'A few lines with the main keyword, a link to the next video and 3 hashtags help each video get found. Open one to fix it with AI suggestions.', 'videos');
  if (fewTags.length >= 3) add('vtags', 'videos', 'low', `${fewTags.length} videos have fewer than 5 tags`, 'Tags matter less than titles, but they help with misspellings and related searches.', 'videos');
  const cats = new Map(); pub.forEach(v => cats.set(v.categoryId, (cats.get(v.categoryId) || 0) + 1));
  if (cats.size >= 3) add('vcats', 'videos', 'low', `Videos are spread over ${cats.size} categories`, 'One channel, one topic: a consistent category helps YouTube understand who the videos are for.', 'videos');
  return { findings: F, orphans, thinDesc, fewTags, kws, desc };
}

const AUDIT_SCHEMA = { type: 'OBJECT', required: ['summary', 'description', 'keywords', 'playlists', 'playlistDescriptions', 'trailer'], properties: {
  summary: { type: 'STRING' }, description: { type: 'STRING' }, keywords: { type: 'ARRAY', items: { type: 'STRING' } }, language: { type: 'STRING' },
  playlists: { type: 'ARRAY', items: { type: 'OBJECT', required: ['title', 'description', 'videoIds'], properties: { title: { type: 'STRING' }, description: { type: 'STRING' }, existingId: { type: 'STRING' }, videoIds: { type: 'ARRAY', items: { type: 'STRING' } } } } },
  playlistDescriptions: { type: 'ARRAY', items: { type: 'OBJECT', required: ['id', 'description'], properties: { id: { type: 'STRING' }, description: { type: 'STRING' } } } },
  trailer: { type: 'STRING' }, trailerWhy: { type: 'STRING' } } };

async function write(deps, user, data, res, profile) {
  const { item, playlists, videos } = data, sn = item.snippet || {};
  const pub = videos.filter(v => v.privacy === 'public');
  const top = [...pub].sort((a, b) => b.views - a.views).slice(0, 8);
  const brief = {
    channel: { title: sn.title, description: res.desc.slice(0, 1500), keywords: res.kws, subscribers: +((item.statistics || {}).subscriberCount) || null },
    niche: profile && profile.niche, focus: profile && profile.focus, pillars: profile ? profile.pillars.map(p => ({ name: p.name, terms: p.terms })) : [],
    playlists: playlists.slice(0, PL_SCAN).map(p => ({ id: p.id, title: p.title, description: p.description.slice(0, 200), videos: p.count, privacy: p.privacy })),
    videosNotInAnyPlaylist: res.orphans.slice(0, 40).map(v => ({ id: v.id, title: v.title, format: v.isShort ? 'short' : 'long' })),
    topVideos: top.map(v => ({ id: v.id, title: v.title, views: v.views, format: v.isShort ? 'short' : 'long' })),
    audioLanguages: [...new Set(videos.map(v => v.lang).filter(Boolean))].slice(0, 5),
    problemsFound: res.findings.map(f => f.title)
  };
  const prompt = `You are a YouTube channel consultant. HookLine checked this channel and found the problems listed. Write the fixes.

Channel data:
${JSON.stringify(brief)}

Return:
- summary: 2 short sentences: the overall state of the channel setup and the single most important fix.
- description: a new channel description, 600-900 characters, written in the creator's voice (first person). First line says what the channel is and who it's for, with the main search phrase. Then what viewers get and how often, then a line inviting them to subscribe. Plain text, no hashtags, no emoji, no links. Keep any facts from the current description that are still true.
- keywords: 10-15 channel keywords and short phrases people actually search for in this niche, lowercase.
- language: the channel's main language as a code from this list: ${LANGS.join(', ')}.
- playlists: up to 4 playlists to CREATE, one per main topic or series that has no playlist yet. Each with a clear title viewers would search (under 60 characters), a 2-line description with the topic's keywords, and videoIds taken ONLY from videosNotInAnyPlaylist that belong in it. Also, for videos that belong in an EXISTING playlist, add an entry with existingId set to that playlist's id, its current title, an empty description, and those videoIds. Never invent video ids.
- playlistDescriptions: for each existing playlist with a missing or very short description, its id and a 2-line description.
- trailer: the id of the best video from topVideos to play for new visitors (prefer a strong longform under 3 minutes, else the best Short), and trailerWhy in one line. Empty if none fit.`;
  const r = await geminiJSON(deps, { prompt, schema: AUDIT_SCHEMA, temp: 0.4, tier: user.role === 'admin' ? 'flash' : HLPlans.planOf(user.plan).model });
  const v = r.value || {}, ids = new Set(videos.map(x => x.id)), plIds = new Set(playlists.map(p => p.id)), orphanIds = new Set(res.orphans.map(x => x.id));
  const plans = (Array.isArray(v.playlists) ? v.playlists : []).map(p => ({
    title: clean(p.title, 150), description: clean(p.description, 1000), existingId: plIds.has(p.existingId) ? p.existingId : '',
    videoIds: [...new Set((p.videoIds || []).filter(id => ids.has(id) && orphanIds.has(id)))].slice(0, MAX_ADD)
  })).filter(p => p.title && (p.existingId ? p.videoIds.length : true)).slice(0, 6);
  return {
    summary: clean(v.summary, 400),
    description: clean(v.description, 1000),
    keywords: kwString(Array.isArray(v.keywords) ? v.keywords : []),
    language: LANGS.includes(v.language) ? v.language : '',
    playlists: plans,
    playlistDescriptions: (Array.isArray(v.playlistDescriptions) ? v.playlistDescriptions : []).filter(p => plIds.has(p.id) && clean(p.description, 1000)).map(p => ({ id: p.id, description: clean(p.description, 1000) })),
    trailer: ids.has(v.trailer) ? v.trailer : '', trailerWhy: clean(v.trailerWhy, 200), model: r.model
  };
}

// Builds the list of fixes the app shows, each with what it will change and its quota cost.
function fixesFor(data, res, ai) {
  const { item, playlists, videos } = data, b = (item.brandingSettings || {}).channel || {}, byId = new Map(videos.map(v => [v.id, v])), plById = new Map(playlists.map(p => [p.id, p]));
  const has = id => res.findings.some(f => f.id === id), X = [];
  if (has('description') && ai.description) X.push({ id: 'description', kind: 'channel', label: 'New channel description', field: 'description', value: ai.description, before: res.desc, units: 52 });
  if (has('keywords') && ai.keywords) X.push({ id: 'keywords', kind: 'channel', label: 'Channel keywords', field: 'keywords', value: ai.keywords, before: b.keywords || '', units: 52 });
  if (has('language')) X.push({ id: 'language', kind: 'channel', label: 'Channel language', field: 'defaultLanguage', value: ai.language || 'en', options: LANGS, units: 52 });
  if (has('country')) X.push({ id: 'country', kind: 'channel', label: 'Channel country', field: 'country', value: '', input: 'country', units: 52 });
  if (has('trailer') && ai.trailer) { const v = byId.get(ai.trailer); X.push({ id: 'trailer', kind: 'channel', label: 'Trailer for new visitors', field: 'unsubscribedTrailer', value: ai.trailer, video: v ? { id: v.id, title: v.title, thumb: v.thumb } : null, why: ai.trailerWhy, units: 52 }); }
  ai.playlists.forEach((p, i) => {
    const vids = p.videoIds.map(id => byId.get(id)).filter(Boolean).map(v => ({ id: v.id, title: v.title }));
    if (p.existingId) { if (vids.length) X.push({ id: 'pladd' + i, kind: 'pladd', label: `Add ${vids.length} video${vids.length > 1 ? 's' : ''} to “${(plById.get(p.existingId) || {}).title || p.title}”`, playlistId: p.existingId, videos: vids, units: 50 * vids.length }); }
    else X.push({ id: 'plnew' + i, kind: 'plnew', label: `Create the playlist “${p.title}”${vids.length ? ` with ${vids.length} video${vids.length > 1 ? 's' : ''}` : ''}`, title: p.title, description: p.description, videos: vids, units: 50 + 50 * vids.length });
  });
  ai.playlistDescriptions.forEach(p => { const pl = plById.get(p.id); if (pl) X.push({ id: 'pldesc_' + p.id, kind: 'pldesc', label: `Description for “${pl.title}”`, playlistId: p.id, title: pl.title, privacy: pl.privacy, value: p.description, before: pl.description, units: 50 }); });
  playlists.filter(p => p.count > 0 && p.privacy !== 'public').forEach(p => X.push({ id: 'plpub_' + p.id, kind: 'plpublic', label: `Make “${p.title}” public`, playlistId: p.id, title: p.title, description: p.description, units: 50 }));
  return X;
}

async function audit(deps, user, chId, { fresh } = {}) {
  const { getCh } = YT_(), ch = await getCh(deps.store, user.uid, chId), now = deps.now || Date.now(), k = akey(user.uid, ch.id);
  const cur = await deps.store.get(k);
  if (cur && !fresh && now - cur.at < AUDIT_TTL) return view(cur);
  if (fresh || !cur) await charge(deps.store, user, 'insights', 1, { now });
  try {
    const data = await gather(deps, user, ch), profile = await deps.store.get(`chprofiles/${user.uid}_${ch.id}`);
    const res = check(data, profile);
    const ai = res.findings.length ? await write(deps, user, data, res, profile) : { summary: 'Everything HookLine checks is set up well.', description: '', keywords: '', language: '', playlists: [], playlistDescriptions: [], trailer: '' };
    const fixes = fixesFor(data, res, ai);
    const order = { high: 0, medium: 1, low: 2 };
    const findings = res.findings.sort((a, b) => order[a.sev] - order[b.sev]);
    const score = Math.max(10, 100 - findings.reduce((s, f) => s + SEV_W[f.sev], 0));
    const doc = { at: now, channel: { id: ch.id, title: (data.item.snippet || {}).title }, lang: ai.language || '', score, summary: ai.summary, findings, fixes, applied: {},
      videos: { thinDesc: res.thinDesc.slice(0, 6).map(v => ({ id: v.id, title: v.title, thumb: v.thumb })), fewTags: res.fewTags.length },
      counts: { playlists: data.playlists.length, videos: data.videos.length, orphans: res.orphans.length } };
    await deps.store.set(k, doc);
    return view(doc);
  } catch (e) { if (fresh || !cur) await refund(deps.store, user, 'insights', 1, now); throw e; }
}
const view = d => ({ ...d, fixes: d.fixes.map(f => ({ ...f, done: !!(d.applied || {})[f.id] })) });

async function apply(deps, user, chId, fixId, edits = {}) {
  const { getCh, callJSON, qs, YT } = YT_(), ch = await getCh(deps.store, user.uid, chId), now = deps.now || Date.now(), k = akey(user.uid, ch.id);
  const doc = await deps.store.get(k);
  if (!doc) throw new ApiError(404, 'notfound', 'Run the channel check first.');
  const f = doc.fixes.find(x => x.id === fixId);
  if (!f) throw new ApiError(404, 'notfound', 'That fix isn\'t in the latest check. Run the check again.');
  if ((doc.applied || {})[fixId]) return { ok: true, already: true, audit: view(doc) };
  if ((await quotaUsed(deps.store, now)) + f.units > unitsDaily(deps.env) - 500) throw new ApiError(429, 'quota', 'HookLine has used most of today\'s YouTube allowance. Try this fix again tomorrow.');
  const send = (path, p, method, body) => callJSON(deps, user.uid, ch, qs(YT + path, p), { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let units = 0;
  if (f.kind === 'channel') {
    let value = edits.value != null ? String(edits.value) : f.value;
    if (f.field === 'description') value = clean(value, 1000);
    else if (f.field === 'keywords') value = kwString(kwList(value));
    else if (f.field === 'country') { value = value.toUpperCase(); if (!COUNTRY.test(value)) throw new ApiError(400, 'input', 'Pick a country.'); }
    else if (f.field === 'defaultLanguage') { if (!LANGS.includes(value)) throw new ApiError(400, 'input', 'Pick a language.'); }
    else if (f.field === 'unsubscribedTrailer') { if (!/^[\w-]{11}$/.test(value)) throw new ApiError(400, 'input', 'Bad video id.'); }
    // channels.update overwrites every writable brandingSettings.channel field, so send them all back.
    const cj = await callJSON(deps, user.uid, ch, qs(YT + 'channels', { part: 'brandingSettings', id: ch.id })); units += 1;
    const bc = ((cj.items || [])[0] || {}).brandingSettings || {}, c0 = bc.channel || {};
    const channel = { description: c0.description || '', keywords: c0.keywords || '', country: c0.country || undefined, defaultLanguage: c0.defaultLanguage || doc.lang || undefined, unsubscribedTrailer: c0.unsubscribedTrailer || undefined, trackingAnalyticsAccountId: c0.trackingAnalyticsAccountId || undefined, [f.field]: value };
    await send('channels', { part: 'brandingSettings' }, 'PUT', { id: ch.id, brandingSettings: { channel } }); units += 50;
  } else if (f.kind === 'plnew') {
    const title = clean(edits.title || f.title, 150), description = clean(edits.description != null ? edits.description : f.description, 1000);
    if (!title) throw new ApiError(400, 'input', 'The playlist needs a title.');
    const pl = await send('playlists', { part: 'snippet,status' }, 'POST', { snippet: { title, description }, status: { privacyStatus: 'public' } }); units += 50;
    for (const v of f.videos.slice(0, MAX_ADD)) { await send('playlistItems', { part: 'snippet' }, 'POST', { snippet: { playlistId: pl.id, resourceId: { kind: 'youtube#video', videoId: v.id } } }); units += 50; }
  } else if (f.kind === 'pladd') {
    for (const v of f.videos.slice(0, MAX_ADD)) { await send('playlistItems', { part: 'snippet' }, 'POST', { snippet: { playlistId: f.playlistId, resourceId: { kind: 'youtube#video', videoId: v.id } } }); units += 50; }
  } else if (f.kind === 'pldesc' || f.kind === 'plpublic') {
    const pj = await callJSON(deps, user.uid, ch, qs(YT + 'playlists', { part: 'snippet,status', id: f.playlistId })); units += 1;
    const p = (pj.items || [])[0]; if (!p) throw new ApiError(404, 'notfound', 'That playlist is gone.');
    const snippet = { title: p.snippet.title, description: f.kind === 'pldesc' ? clean(edits.value != null ? edits.value : f.value, 1000) : (p.snippet.description || ''), defaultLanguage: p.snippet.defaultLanguage };
    await send('playlists', { part: 'snippet,status' }, 'PUT', { id: f.playlistId, snippet, status: { privacyStatus: f.kind === 'plpublic' ? 'public' : (p.status || {}).privacyStatus || 'public' } }); units += 50;
  } else throw new ApiError(400, 'input', 'That fix is done in YouTube Studio.');
  await addQuota(deps.store, units, now);
  doc.applied = { ...(doc.applied || {}), [fixId]: now };
  await deps.store.set(k, doc);
  await deps.store.del(`ytcache/${user.uid}_${ch.id}`);
  return { ok: true, audit: view(doc) };
}

module.exports = { audit, apply, check, kwString, kwList };
