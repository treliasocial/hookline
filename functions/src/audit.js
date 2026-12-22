/* Channel analyzer: checks a linked channel's settings, playlists and uploads for gaps, has Gemini write the
   fixes (channel description, keywords, playlists to create and which videos go in them, playlist
   descriptions, the trailer for new visitors), and applies a fix on YouTube when the creator presses Apply.

   The checks themselves are plain rules, so the findings are the same every run; Gemini only writes the
   content of the fixes. Every write is a YouTube API call the creator asked for, counted against the daily
   quota, and capped so one fix can't use more than about a tenth of the day's units. */
'use strict';
const { ApiError, geminiJSON, charge, refund, addQuota, quotaUsed, unitsDaily, scanNiche, HLE, HLPlans } = require('./core');
const YT_ = () => require('./youtube')._x;
const CATS = () => require('./youtube').CATEGORY_IDS;

const AUDIT_TTL = 6 * 36e5, MAX_ADD = 20, PL_SCAN = 50, SEV_W = { high: 12, medium: 6, low: 2 };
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
  const item = (cj.items || []).find(x => x.id === ch.id);
  if (!item) throw new ApiError(409, 'reauth', `YouTube didn't return ${ch.title || 'this channel'} for its sign-in. Reconnect it so HookLine reads the right channel.`);
  if (!item) throw new ApiError(404, 'notfound', 'YouTube didn\'t return this channel.');
  const uploadsId = item.contentDetails && item.contentDetails.relatedPlaylists && item.contentDetails.relatedPlaylists.uploads;
  // Every playlist (up to 100) and every video in each one (up to 250 per playlist). Reading only the first
  // page made videos deeper in a big playlist look like they were in no playlist at all.
  const playlists = [];
  let tok = '';
  for (let pg = 0; pg < 2; pg++) {
    const pj = await get('playlists', { part: 'snippet,contentDetails,status', mine: 'true', maxResults: 50, pageToken: tok || undefined });
    for (const p of pj.items || []) playlists.push({ id: p.id, title: (p.snippet || {}).title || '', description: (p.snippet || {}).description || '', count: (p.contentDetails || {}).itemCount || 0, privacy: (p.status || {}).privacyStatus || 'public', videos: [] });
    tok = pj.nextPageToken; if (!tok) break;
  }
  let budget = 120;
  await Promise.all(playlists.slice(0, PL_SCAN).filter(p => p.count).map(async p => {
    let t = '';
    for (let pg = 0; pg < 5 && budget > 0; pg++) {
      budget--;
      const j = await get('playlistItems', { part: 'contentDetails', playlistId: p.id, maxResults: 50, pageToken: t || undefined });
      p.videos.push(...(j.items || []).map(x => x.contentDetails && x.contentDetails.videoId).filter(Boolean));
      t = j.nextPageToken; if (!t) break;
    }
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
  const pub = videos.filter(v => v.privacy === 'public'), F = [], P = [];
  const add = (id, area, sev, title, detail, fix) => F.push({ id, area, sev, title, detail, fix: fix || null });
  const pass = (id, area, title, detail) => P.push({ id, area, title, detail });
  const desc = b.description || sn.description || '';
  if (desc.length < 150) add('description', 'settings', 'high', desc ? 'Channel description is very short' : 'No channel description',
    'YouTube and search engines read the description to understand what the channel is about. Aim for 2-4 short paragraphs with the words people search for.', 'description');
  else pass('description', 'settings', 'Channel description', `${desc.length.toLocaleString('en-US')} characters`);
  const kws = kwList(b.keywords);
  if (kws.length < 5) add('keywords', 'settings', 'medium', kws.length ? 'Only a few channel keywords' : 'No channel keywords', 'Channel keywords help YouTube connect the channel to related searches and videos.', 'keywords');
  else pass('keywords', 'settings', 'Channel keywords', `${kws.length} keywords`);
  const country = b.country || sn.country, lang = b.defaultLanguage || sn.defaultLanguage;
  if (!country) add('country', 'settings', 'low', 'Country isn\'t set', 'Setting the country helps YouTube show the channel to the right audience.', 'country');
  else pass('country', 'settings', 'Country', country);
  if (!lang) add('language', 'settings', 'low', 'Channel language isn\'t set', 'The channel\'s language helps YouTube recommend it to viewers who speak it.', 'language');
  else pass('language', 'settings', 'Channel language', lang);
  if (!b.unsubscribedTrailer && pub.length) add('trailer', 'settings', 'medium', 'No channel trailer for new visitors', 'A short, strong video plays for people who aren\'t subscribed yet. Your best-performing video is usually the right pick.', 'trailer');
  else if (b.unsubscribedTrailer) pass('trailer', 'settings', 'Trailer for new visitors', 'Set');
  if (!img.bannerExternalUrl) add('banner', 'settings', 'medium', 'No channel banner', 'A banner tells new visitors what the channel is and when you post. Upload one in YouTube Studio (2560×1440, key content in the middle 1546×423).', 'studio');
  else pass('banner', 'settings', 'Channel banner', 'Uploaded');
  if (!sn.customUrl) add('handle', 'settings', 'low', 'No handle yet', 'A handle (@name) makes the channel easier to find and mention. Choose one in YouTube Studio.', 'studio');
  else pass('handle', 'settings', 'Handle', sn.customUrl);
  if (st.madeForKids) add('kids', 'settings', 'medium', 'The channel is set as made for kids', 'Made-for-kids channels lose comments, notifications and personalised recommendations. If the channel isn\'t aimed at children, change this in YouTube Studio.', 'studio');
  else pass('kids', 'settings', 'Audience', 'Not made for kids, so comments and notifications work');
  // Playlists
  const inList = new Set(playlists.flatMap(p => p.videos)), orphans = pub.filter(v => !inList.has(v.id));
  const realLists = playlists.filter(p => p.count > 0);
  if (!realLists.length && pub.length >= 4) add('playlists', 'playlists', 'high', 'No playlists', 'Playlists keep viewers watching one video after another and give each topic its own page. Group your videos by topic or series.', 'playlists');
  else {
    if (realLists.length) pass('playlists', 'playlists', 'Playlists', `${realLists.length} playlist${realLists.length === 1 ? '' : 's'} with videos`);
    if (orphans.length >= 3 && orphans.length / Math.max(1, pub.length) >= 0.3) add('orphans', 'playlists', 'high', `${orphans.length} of your last ${pub.length} public videos aren't in any playlist`, 'Videos in a playlist get a "next video" that keeps the viewer on your channel. Put each one in the playlist that matches its topic.', 'playlists');
    else if (pub.length) pass('orphans', 'playlists', 'Videos in playlists', `${pub.length - orphans.length} of your last ${pub.length} public videos are in a playlist`);
    const gaps = (profile && profile.pillars || []).filter(pl => pl.n >= 3 && !playlists.some(p => { const w = new Set(words(p.title + ' ' + p.description)); return pl.terms.some(t => w.has(t)); }));
    if (gaps.length) add('pillars', 'playlists', 'medium', `No playlist for ${gaps.map(g => '“' + g.name + '”').join(', ')}`, 'This is one of the channel\'s main topics but it has no playlist of its own.', 'playlists');
    else if (profile && profile.pillars && profile.pillars.length > 1) pass('pillars', 'playlists', 'Main topics', 'Each main topic has a playlist');
  }
  const noDesc = realLists.filter(p => p.privacy === 'public' && p.description.trim().length < 40);
  if (noDesc.length) add('pldesc', 'playlists', 'medium', `${noDesc.length} playlist${noDesc.length > 1 ? 's have' : ' has'} no description`, 'Playlist descriptions show in search and tell viewers why to binge it. Two lines with the topic\'s keywords is enough.', 'pldesc');
  else if (realLists.length) pass('pldesc', 'playlists', 'Playlist descriptions', 'Every public playlist has one');
  const privLists = realLists.filter(p => p.privacy !== 'public');
  if (privLists.length) add('plprivate', 'playlists', 'low', `${privLists.length} playlist${privLists.length > 1 ? 's are' : ' is'} hidden`, `${privLists.map(p => '“' + p.title + '”').join(', ')} ${privLists.length > 1 ? 'are' : 'is'} private or unlisted, so viewers can't find ${privLists.length > 1 ? 'them' : 'it'}. Leave ${privLists.length > 1 ? 'them' : 'it'} hidden if that's on purpose.`, 'plpublic');
  else if (realLists.length) pass('plprivate', 'playlists', 'Playlist visibility', 'All public');
  // Uploads
  const thinDesc = pub.filter(v => v.description.trim().length < 80), fewTags = pub.filter(v => (v.tags || []).length < 5);
  if (thinDesc.length >= 2) add('vdesc', 'videos', thinDesc.length / Math.max(1, pub.length) > 0.4 ? 'high' : 'medium', `${thinDesc.length} videos have almost no description`, 'A few lines with the main keyword, a link to the next video and 3 hashtags help each video get found.', 'vdesc');
  else if (pub.length) pass('vdesc', 'videos', 'Video descriptions', thinDesc.length ? '1 video is thin, the rest are filled in' : 'Every recent video has one');
  if (fewTags.length >= 3) add('vtags', 'videos', 'low', `${fewTags.length} videos have fewer than 5 tags`, 'Tags matter less than titles, but they help with misspellings and related searches.', 'vtags');
  else if (pub.length) pass('vtags', 'videos', 'Video tags', 'Recent videos have 5 or more tags');
  const cats = new Map(); pub.forEach(v => cats.set(v.categoryId, (cats.get(v.categoryId) || 0) + 1));
  const main = [...cats.entries()].sort((a, b) => b[1] - a[1])[0];
  if (cats.size >= 3) add('vcats', 'videos', 'low', `Videos are spread over ${cats.size} categories`, 'One channel, one topic: a consistent category helps YouTube understand who the videos are for.', 'vcat');
  else if (main) pass('vcats', 'videos', 'Video category', `${cats.size === 1 ? 'All' : 'Most'} in ${CATS()[main[0]] || 'one category'}`);
  return { findings: F, passed: P, orphans, thinDesc, fewTags, kws, desc, mainCat: main ? String(main[0]) : '' };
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
- summary: 2 short sentences on the overall state of the setup and the most important fix, talking ONLY about the problems listed in problemsFound. If it is empty or only small things, say the setup is in good shape. Never mention a problem that isn't listed.
- description: a new channel description, 600-900 characters, written in the creator's voice (first person). First line says what the channel is and who it's for, with the main search phrase. Then what viewers get and how often, then a line inviting them to subscribe. Plain text, no hashtags, no emoji, no links. Keep any facts from the current description that are still true.
- keywords: 10-15 channel keywords and short phrases people actually search for in this niche, lowercase.
- language: the channel's main language as a code from this list: ${LANGS.join(', ')}.
- playlists: ONLY if problemsFound mentions playlists or videos not in a playlist. Up to 4 playlists to CREATE, one per main topic or series that has no playlist yet; never one whose topic an existing playlist already covers (check every existing title), never a catch-all like "unsorted" or "misc", and only with at least 2 videos. Each with a clear title viewers would search (under 60 characters), a 2-line description with the topic's keywords, and videoIds taken ONLY from videosNotInAnyPlaylist that belong in it. Also, for videos that belong in an EXISTING playlist, add an entry with existingId set to that playlist's id, its current title, an empty description, and those videoIds. Never invent video ids.
- playlistDescriptions: for each existing playlist with a missing or very short description, its id and a 2-line description.
- trailer: the id of the best video from topVideos to play for new visitors (prefer a strong longform under 3 minutes, else the best Short), and trailerWhy in one line. Empty if none fit.

${HLE.VOICE}`;
  const r = await geminiJSON(deps, { prompt, schema: AUDIT_SCHEMA, temp: 0.4, tier: user.role === 'admin' ? 'flash' : HLPlans.planOf(user.plan).model });
  const v = r.value || {}, ids = new Set(videos.map(x => x.id)), plIds = new Set(playlists.map(p => p.id)), orphanIds = new Set(res.orphans.map(x => x.id));
  const plans = (Array.isArray(v.playlists) ? v.playlists : []).map(p => ({
    title: clean(p.title, 150), description: clean(p.description, 1000), existingId: plIds.has(p.existingId) ? p.existingId : '',
    videoIds: [...new Set((p.videoIds || []).filter(id => ids.has(id) && orphanIds.has(id)))].slice(0, MAX_ADD)
  })).filter(p => p.title && (p.existingId ? p.videoIds.length : true)).slice(0, 6);
  // Everything a viewer will read goes through the natural-writing check.
  const pm = await require('./voice').polish(deps, [{ id: 'desc', text: clean(v.description, 1000) }, ...plans.map((p, i) => ({ id: 'p' + i, text: p.description })),
    ...(Array.isArray(v.playlistDescriptions) ? v.playlistDescriptions : []).map((p, i) => ({ id: 'q' + i, text: clean(p.description, 1000) }))]);
  plans.forEach((p, i) => { if (pm.has('p' + i)) p.description = pm.get('p' + i); });
  if (Array.isArray(v.playlistDescriptions)) v.playlistDescriptions.forEach((p, i) => { if (pm.has('q' + i)) p.description = pm.get('q' + i); });
  return {
    summary: clean(v.summary, 400),
    description: pm.get('desc') || clean(v.description, 1000),
    keywords: kwString(Array.isArray(v.keywords) ? v.keywords : []),
    language: LANGS.includes(v.language) ? v.language : '',
    playlists: plans,
    playlistDescriptions: (Array.isArray(v.playlistDescriptions) ? v.playlistDescriptions : []).filter(p => plIds.has(p.id) && clean(p.description, 1000)).map(p => ({ id: p.id, description: clean(p.description, 1000) })),
    trailer: ids.has(v.trailer) ? v.trailer : '', trailerWhy: clean(v.trailerWhy, 200), model: r.model
  };
}

// Builds the list of fixes the app shows, each with what it will change and its quota cost.
const normT = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
const slug = t => normT(t).replace(/ /g, '-').slice(0, 60);
const CATCHALL = /\b(unsorted|misc|miscellaneous|others?|random|uncategori[sz]ed|everything|all videos)\b/i;
const FILLER = new Set(['the', 'and', 'video', 'videos', 'short', 'shorts', 'playlist', 'series', 'all', 'best', 'with', 'for', 'from', 'my', 'our']);
const tw = t => new Set(normT(t).split(' ').filter(w => w.length > 2 && !FILLER.has(w)));
// An existing playlist that covers the same thing as a suggested title, if any.
function sameList(playlists, title) {
  const b = normT(title), B = tw(title);
  return playlists.find(p => {
    const a = normT(p.title); if (!a || !b) return false;
    if (a === b || a.includes(b) || b.includes(a)) return true;
    const A = tw(p.title); if (!A.size || !B.size) return false;
    let n = 0; B.forEach(w => { if (A.has(w)) n++; });
    return n / Math.min(A.size, B.size) >= 0.6;
  }) || null;
}
function fixesFor(data, res, ai) {
  const { item, playlists, videos } = data, b = (item.brandingSettings || {}).channel || {}, byId = new Map(videos.map(v => [v.id, v])), plById = new Map(playlists.map(p => [p.id, p]));
  const has = id => res.findings.some(f => f.id === id), X = [];
  if (has('description') && ai.description) X.push({ id: 'description', kind: 'channel', label: 'New channel description', field: 'description', value: ai.description, before: res.desc, units: 52 });
  if (has('keywords') && ai.keywords) X.push({ id: 'keywords', kind: 'channel', label: 'Channel keywords', field: 'keywords', value: ai.keywords, before: b.keywords || '', units: 52 });
  if (has('language')) X.push({ id: 'language', kind: 'channel', label: 'Channel language', field: 'defaultLanguage', value: ai.language || 'en', options: LANGS, units: 52 });
  if (has('country')) X.push({ id: 'country', kind: 'channel', label: 'Channel country', field: 'country', value: '', input: 'country', units: 52 });
  if (has('trailer') && ai.trailer) { const v = byId.get(ai.trailer); X.push({ id: 'trailer', kind: 'channel', label: 'Trailer for new visitors', field: 'unsubscribedTrailer', value: ai.trailer, video: v ? { id: v.id, title: v.title, thumb: v.thumb } : null, why: ai.trailerWhy, units: 52 }); }
  // Playlist fixes only when the check found a playlist problem. A suggested playlist that matches one the
  // channel already has becomes "add these videos to it", never a second copy; catch-alls and 1-video
  // playlists are dropped.
  if (has('playlists') || has('orphans') || has('pillars')) {
    const adds = new Map(), seen = new Set();
    for (const p of ai.playlists) {
      const target = p.existingId ? plById.get(p.existingId) : sameList(playlists, p.title);
      const vids = p.videoIds.filter(id => byId.has(id));
      if (target) { const have = new Set(target.videos), set = adds.get(target.id) || new Set(); vids.filter(id => !have.has(id)).forEach(id => set.add(id)); adds.set(target.id, set); continue; }
      const key = slug(p.title);
      if (!key || seen.has(key) || CATCHALL.test(p.title) || vids.length < 2) continue;
      seen.add(key);
      const list = vids.slice(0, MAX_ADD).map(id => ({ id, title: byId.get(id).title }));
      X.push({ id: 'plnew_' + key, kind: 'plnew', label: `Create the playlist “${p.title}” with ${list.length} videos`, title: p.title, description: p.description, videos: list, units: 50 + 50 * list.length });
    }
    for (const [pid, set] of adds) {
      if (!set.size) continue;
      const pl = plById.get(pid), list = [...set].slice(0, MAX_ADD).map(id => ({ id, title: byId.get(id).title }));
      X.push({ id: 'pladd_' + pid, kind: 'pladd', label: `Add ${list.length} video${list.length > 1 ? 's' : ''} to “${pl.title}”`, playlistId: pid, videos: list, units: 50 * list.length });
    }
  }
  if (has('pldesc')) ai.playlistDescriptions.forEach(p => { const pl = plById.get(p.id); if (pl && pl.privacy === 'public' && pl.description.trim().length < 40) X.push({ id: 'pldesc_' + p.id, kind: 'pldesc', label: `Description for “${pl.title}”`, playlistId: p.id, title: pl.title, privacy: pl.privacy, value: p.description, before: pl.description, units: 50 }); });
  if (has('plprivate')) playlists.filter(p => p.count > 0 && p.privacy !== 'public').forEach(p => X.push({ id: 'plpub_' + p.id, kind: 'plpublic', label: `Make “${p.title}” public`, playlistId: p.id, title: p.title, description: p.description, units: 50 }));
  if (has('vcats') && res.mainCat) {
    const off = videos.filter(v => v.privacy === 'public' && String(v.categoryId) !== res.mainCat).slice(0, MAX_ADD);
    if (off.length) X.push({ id: 'vcat', kind: 'vcat', label: `Move ${off.length} video${off.length === 1 ? '' : 's'} to one category`, value: res.mainCat, options: Object.entries(CATS()).map(([id, name]) => [id, name]), videos: off.map(v => ({ id: v.id, title: v.title, from: CATS()[v.categoryId] || '' })), units: 1 + 50 * off.length });
  }
  return X;
}

async function audit(deps, user, chId, { fresh, cachedOnly } = {}) {
  const { getCh } = YT_(), ch = await getCh(deps.store, user.uid, chId), now = deps.now || Date.now(), k = akey(user.uid, ch.id);
  const cur = await deps.store.get(k);
  if (cachedOnly) return cur ? view(cur) : { none: true };
  if (cur && !fresh && now - cur.at < AUDIT_TTL) return view(cur);
  if (fresh || !cur) await charge(deps.store, user, 'insights', 1, { now });
  try {
    const data = await gather(deps, user, ch), profile = await deps.store.get(`chprofiles/${user.uid}_${ch.id}`);
    for (const c of (cur && cur.created) || []) {
      if (now - c.at > 36e5) continue;
      const have = data.playlists.find(p => p.id === c.id);
      if (!have) data.playlists.push({ id: c.id, title: c.title, description: c.description || '', count: c.videos.length, privacy: 'public', videos: [...c.videos] });
      else c.videos.forEach(v => { if (!have.videos.includes(v)) have.videos.push(v); });
    }
    const res = check(data, profile);
    const ai = res.findings.length ? await write(deps, user, data, res, profile) : { summary: 'Everything HookLine checks is set up well.', description: '', keywords: '', language: '', playlists: [], playlistDescriptions: [], trailer: '' };
    const fixes = fixesFor(data, res, ai);
    // YouTube can take a few minutes to show a change made through its API. A fix applied in the last
    // 30 minutes that still looks open stays marked as applied instead of being offered again.
    const recent = {}; if (cur && cur.applied) for (const [id, t] of Object.entries(cur.applied)) if (now - t < 30 * 6e4) recent[id] = t;
    const order = { high: 0, medium: 1, low: 2 };
    const findings = res.findings.sort((a, b) => order[a.sev] - order[b.sev]);
    const score = Math.max(10, 100 - findings.reduce((s, f) => s + SEV_W[f.sev], 0));
    const target = v => ({ id: v.id, title: v.title, thumb: v.thumb, isShort: v.isShort, tags: (v.tags || []).slice(0, 30), description: v.description.slice(0, 1500) });
    const pending = Object.keys(recent).filter(id => fixes.some(f => f.id === id || (id === 'vtags_ai' && f.id === 'vtags_ai') || (id === 'vdesc_ai' && f.id === 'vdesc_ai')));
    const doc = { created: ((cur && cur.created) || []).filter(c => now - c.at < 36e5), at: now, scanned: { videos: data.videos.length, playlists: data.playlists.length }, pending, channel: { id: ch.id, title: (data.item.snippet || {}).title }, lang: ai.language || '', niche: (profile && profile.niche) || '', passed: res.passed,
      targets: { vtags: res.fewTags.slice(0, MAX_ADD).map(target), vdesc: res.thinDesc.slice(0, MAX_ADD).map(target) }, score, summary: ai.summary, findings, fixes, applied: Object.fromEntries(pending.map(id => [id, recent[id]])),
      videos: { thinDesc: res.thinDesc.slice(0, 6).map(v => ({ id: v.id, title: v.title, thumb: v.thumb })), fewTags: res.fewTags.length },
      counts: { playlists: data.playlists.length, videos: data.videos.length, orphans: res.orphans.length } };
    await deps.store.set(k, doc);
    return view(doc);
  } catch (e) { if (fresh || !cur) await refund(deps.store, user, 'insights', 1, now); throw e; }
}
const view = d => { const { targets, ...rest } = d; return { ...rest, passed: d.passed || [], aiReady: { vtags: !!(targets && targets.vtags && targets.vtags.length), vdesc: !!(targets && targets.vdesc && targets.vdesc.length) }, fixes: d.fixes.map(f => ({ ...f, done: !!(d.applied || {})[f.id] })) }; };

/* ---------- Fix with AI: tags or descriptions for the videos the check flagged ---------- */
const VTAGS_SCHEMA = { type: 'OBJECT', required: ['videos'], properties: { videos: { type: 'ARRAY', items: { type: 'OBJECT', required: ['id', 'tags'], properties: { id: { type: 'STRING' }, tags: { type: 'ARRAY', items: { type: 'STRING' } } } } } } };
const VDESC_SCHEMA = { type: 'OBJECT', required: ['videos'], properties: { videos: { type: 'ARRAY', items: { type: 'OBJECT', required: ['id', 'description'], properties: { id: { type: 'STRING' }, description: { type: 'STRING' } } } } } };
const tagsOk = list => { const out = [], seen = new Set(); for (const t of list) { const x = clean(t, 60).replace(/[,"<>]/g, '').toLowerCase(); if (!x || seen.has(x)) continue; if ([...out, x].join(',').length > 480) break; seen.add(x); out.push(x); } return out; };
async function nicheFor(deps, doc) {
  if (doc.niche) return doc.niche;
  const v = (doc.targets.vtags[0] || doc.targets.vdesc[0]); if (!v) return '';
  try { const r = await geminiJSON(deps, { prompt: HLE.nichePrompt({ title: v.title, tags: v.tags, desc: v.description }), schema: HLE.NICHE_SCHEMA, temp: 0.2, tier: 'lite' }); return clean(String(r.value.niche || '').toLowerCase(), 40); } catch (e) { return ''; }
}
async function aiFix(deps, user, chId, kind) {
  if (kind !== 'vtags' && kind !== 'vdesc') throw new ApiError(400, 'input', 'Pick tags or descriptions.');
  const { getCh } = YT_(), ch = await getCh(deps.store, user.uid, chId), now = deps.now || Date.now(), k = akey(user.uid, ch.id);
  const doc = await deps.store.get(k);
  if (!doc || !doc.targets) throw new ApiError(404, 'notfound', 'Run the channel check again first.');
  const vids = doc.targets[kind];
  if (!vids.length) throw new ApiError(400, 'input', 'No videos need this.');
  const L = await require('./ai').learning(deps, user, { channel: ch.id });
  const tg = L.pb && L.pb.tags ? L.pb.tags : { min: 12, max: 18 };
  await charge(deps.store, user, 'insights', 1, { now });
  try {
    const niche = await nicheFor(deps, doc);
    let research = null;
    if (niche) { try { const { scan } = await scanNiche(deps, user, { q: niche, days: 30, free: true }); const r = HLE.research(HLE.scanContext(scan, 'short', { niche })); research = { niche, hotKeywords: r.hotKeywords, winningTitlePatterns: r.winningTitlePatterns, breakouts: r.breakouts.slice(0, 5).map(b => b.title) }; } catch (e) { research = { niche }; } }
    const list = vids.map(v => ({ id: v.id, title: v.title, format: v.isShort ? 'short' : 'long', currentTags: v.tags, description: v.description.slice(0, kind === 'vtags' ? 400 : 1500) }));
    const Y = new Date(now).getUTCFullYear();
    const prompt = kind === 'vtags'
      ? `You are a YouTube SEO specialist. For each video below, choose ${tg.min}-${tg.max} tags${L.pb && L.pb.tags ? ' (this channel\'s own results favor that count)' : ''} that match what THIS video is about and what people in its niche actually search for, using the live niche research (hot keywords, breakout titles). Lowercase, no hashtags, no other creators' names, mix broad niche terms, specific topic phrases and a couple of "${Y}" variants. Keep any current tags that still fit. Under 450 characters per video.

Channel: "${doc.channel.title}". Niche research from live YouTube data: ${JSON.stringify(research)}
Videos: ${JSON.stringify(list)}
Return one entry per video id.`
      : `You are a YouTube SEO copywriter. Each video below has almost no description. Write one for each that fits THIS video: ${'Shorts: 2-3 short lines with the main keyword phrase, then 3 hashtags. Longform: a one-line hook, 2-3 short paragraphs with natural keyword phrases, a line inviting viewers to the next video or to subscribe, then 3 hashtags'}. Keep any existing text, links or timestamps from the current description at the top, unchanged. Plain text, no emoji spam, no made-up facts, no other creators' names. Under 1,200 characters each.

Channel: "${doc.channel.title}". Niche research from live YouTube data: ${JSON.stringify(research)}
${HLE.learnedBlock(L.pb)}Videos: ${JSON.stringify(list)}
Return one entry per video id.

${HLE.VOICE}`;
    const r = await geminiJSON(deps, { prompt, schema: kind === 'vtags' ? VTAGS_SCHEMA : VDESC_SCHEMA, temp: 0.5, tier: user.role === 'admin' ? 'flash' : HLPlans.planOf(user.plan).model });
    const byId = new Map(vids.map(v => [v.id, v]));
    const items = (r.value.videos || []).filter(x => byId.has(x.id)).map(x => {
      const v = byId.get(x.id);
      return kind === 'vtags' ? { id: v.id, title: v.title, thumb: v.thumb, before: v.tags, tags: tagsOk([...(x.tags || [])]).slice(0, tg.max) } : { id: v.id, title: v.title, thumb: v.thumb, before: v.description, value: clean(x.description, 4800) };
    }).filter(x => kind === 'vtags' ? x.tags.length >= 5 : x.value.length > 40);
    if (kind === 'vdesc') { const pm = await require('./voice').polish(deps, items.map(x => ({ id: x.id, text: x.value })), { channel: doc.channel.title }); items.forEach(x => { if (pm.has(x.id)) x.value = pm.get(x.id); }); }
    if (!items.length) throw new ApiError(502, 'ai', 'Gemini returned an answer HookLine couldn\'t read.');
    const fix = { id: kind === 'vtags' ? 'vtags_ai' : 'vdesc_ai', kind, label: kind === 'vtags' ? `New tags for ${items.length} video${items.length === 1 ? '' : 's'}` : `Descriptions for ${items.length} video${items.length === 1 ? '' : 's'}`, items, units: 1 + 50 * items.length, niche };
    doc.fixes = [...doc.fixes.filter(f => f.id !== fix.id), fix];
    if (doc.applied) delete doc.applied[fix.id];
    await deps.store.set(k, doc);
    return view(doc);
  } catch (e) { await refund(deps.store, user, 'insights', 1, now); throw e; }
}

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
    doc.created = [...(doc.created || []).filter(c => now - c.at < 36e5), { id: pl.id, title, description, videos: f.videos.slice(0, MAX_ADD).map(v => v.id), at: now }];
  } else if (f.kind === 'pladd') {
    for (const v of f.videos.slice(0, MAX_ADD)) { await send('playlistItems', { part: 'snippet' }, 'POST', { snippet: { playlistId: f.playlistId, resourceId: { kind: 'youtube#video', videoId: v.id } } }); units += 50; }
  } else if (f.kind === 'pldesc' || f.kind === 'plpublic') {
    const pj = await callJSON(deps, user.uid, ch, qs(YT + 'playlists', { part: 'snippet,status', id: f.playlistId })); units += 1;
    const p = (pj.items || [])[0]; if (!p) throw new ApiError(404, 'notfound', 'That playlist is gone.');
    const snippet = { title: p.snippet.title, description: f.kind === 'pldesc' ? clean(edits.value != null ? edits.value : f.value, 1000) : (p.snippet.description || ''), defaultLanguage: p.snippet.defaultLanguage };
    await send('playlists', { part: 'snippet,status' }, 'PUT', { id: f.playlistId, snippet, status: { privacyStatus: f.kind === 'plpublic' ? 'public' : (p.status || {}).privacyStatus || 'public' } }); units += 50;
  } else if (f.kind === 'vcat' || f.kind === 'vtags' || f.kind === 'vdesc') {
    // Only the videos the creator left ticked, with any edits they typed; each video keeps everything else.
    const pick = Array.isArray(edits.videos) ? new Set(edits.videos.map(String)) : null;
    const rows = (f.kind === 'vcat' ? f.videos : f.items).filter(x => !pick || pick.has(x.id)).slice(0, MAX_ADD);
    if (!rows.length) throw new ApiError(400, 'input', 'Tick at least one video.');
    const cat = f.kind === 'vcat' ? String(edits.value || f.value) : '';
    if (f.kind === 'vcat' && !CATS()[cat]) throw new ApiError(400, 'input', 'Pick a category.');
    const vj = await callJSON(deps, user.uid, ch, qs(YT + 'videos', { part: 'snippet', id: rows.map(x => x.id).join(','), maxResults: 50 })); units += 1;
    const cur = new Map((vj.items || []).map(v => [v.id, v.snippet || {}]));
    const per = edits.items && typeof edits.items === 'object' ? edits.items : {};
    let done = 0;
    for (const x of rows) {
      const sn = cur.get(x.id); if (!sn) continue;
      const next = { title: sn.title, description: sn.description || '', tags: sn.tags || [], categoryId: sn.categoryId, defaultLanguage: sn.defaultLanguage, defaultAudioLanguage: sn.defaultAudioLanguage };
      if (f.kind === 'vcat') next.categoryId = cat;
      if (f.kind === 'vtags') next.tags = tagsOk(per[x.id] != null ? String(per[x.id]).split(',') : x.tags);
      if (f.kind === 'vdesc') next.description = clean(per[x.id] != null ? per[x.id] : x.value, 4800);
      await send('videos', { part: 'snippet' }, 'PUT', { id: x.id, snippet: next }); units += 50; done++;
    }
    if (!done) throw new ApiError(404, 'notfound', 'YouTube didn\'t return those videos.');
  } else throw new ApiError(400, 'input', 'That fix is done in YouTube Studio.');
  await addQuota(deps.store, units, now);
  doc.applied = { ...(doc.applied || {}), [fixId]: now };
  await deps.store.set(k, doc);
  await deps.store.del(`ytcache/${user.uid}_${ch.id}`);
  return { ok: true, audit: view(doc) };
}

module.exports = { audit, apply, aiFix, check, fixesFor, sameList, kwString, kwList };
