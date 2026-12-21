/* HookLine engine: the research and writing logic shared by the web app and the server
   (Cloud Functions and the MCP connector). No DOM, no storage: pure functions plus a YouTube caller
   that is passed in. Canonical copy lives in v2/shared; functions/shared is a copy. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HLE = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- small helpers ---------- */
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const DAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const hr = (h, long) => { const a = ((h % 24) + 24) % 24; return (a % 12 || 12) + (long ? (a < 12 ? ' AM' : ' PM') : (a < 12 ? 'a' : 'p')); };
  const blk = (b, long) => hr(b * 3, long) + '–' + hr(b * 3 + 3, long);
  const med = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const tcase = s => s.split(' ').map(w => w ? w[0].toUpperCase() + w.slice(1) : w).join(' ');
  const isoDur = s => { const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(s || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };
  const iso = t => new Date(t).toISOString();
  const YEAR = () => new Date().getFullYear();

  /* ---------- YouTube ---------- */
  // yt(endpoint, params) -> parsed JSON. The caller owns the key, quota counting and errors.
  const COST = { search: 100, videos: 1, channels: 1 };
  function norm(v, ch, full) {
    const s = v.snippet || {}, st = v.statistics || {}, d = isoDur(v.contentDetails && v.contentDetails.duration);
    const w = +(v.player && v.player.embedWidth) || 0, h = +(v.player && v.player.embedHeight) || 0;
    const isShort = d > 0 && d <= 180 && (w > 0 ? h > w : d <= 60);
    const ageH = Math.max(3, (Date.now() - new Date(s.publishedAt)) / 36e5);
    const views = +st.viewCount || 0, likes = +st.likeCount || 0, comments = +st.commentCount || 0;
    const t = s.thumbnails || {};
    const subs = ch ? ch.subs : null;
    return {
      id: v.id, title: s.title || '', desc: full ? (s.description || '') : (s.description || '').slice(0, 400),
      tags: (s.tags || []).slice(0, full ? 500 : 25), ch: s.channelTitle || '', chId: s.channelId || '', pub: s.publishedAt,
      cat: s.categoryId, lang: s.defaultAudioLanguage || s.defaultLanguage || '',
      thumb: (t.medium || t.high || t.default || {}).url || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
      dur: d, isShort, views, likes, comments, ageH, vph: views / ageH, subs,
      ratio: subs ? views / Math.max(subs, 100) : null, eng: views ? (likes + comments) / views : 0,
      live: s.liveBroadcastContent || 'none'
    };
  }
  async function details(yt, ids) {
    const out = [];
    for (let i = 0; i < ids.length; i += 50) {
      const j = await yt('videos', { part: 'snippet,statistics,contentDetails,player', id: ids.slice(i, i + 50).join(','), maxHeight: 400 });
      out.push(...(j.items || []));
    }
    return out;
  }
  async function channelsInfo(yt, ids) {
    const map = {};
    for (let i = 0; i < ids.length; i += 50) {
      const j = await yt('channels', { part: 'snippet,statistics', id: ids.slice(i, i + 50).join(',') });
      for (const c of j.items || []) map[c.id] = {
        subs: c.statistics && c.statistics.hiddenSubscriberCount ? null : +(c.statistics && c.statistics.subscriberCount) || 0,
        vids: +(c.statistics && c.statistics.videoCount) || 0, title: (c.snippet && c.snippet.title) || ''
      };
    }
    return map;
  }
  const scanKey = (q, days, region, lang) => q.toLowerCase().replace(/\s+/g, ' ').trim() + '|' + days + '|' + region + '|' + lang;
  async function fetchScan(yt, q, days, region = 'US', lang = 'en') {
    const now = Date.now();
    const base = { part: 'id', type: 'video', q, maxResults: 50, regionCode: region, relevanceLanguage: lang };
    const res = await Promise.all([
      yt('search', { ...base, order: 'viewCount', publishedAfter: iso(now - days * 864e5) }),
      yt('search', { ...base, order: 'viewCount', publishedAfter: iso(now - days * 864e5), videoDuration: 'short' }),
      yt('search', { ...base, order: 'relevance', publishedAfter: iso(now - 7 * 864e5) })
    ]);
    const ids = [...new Set(res.flatMap(r => (r.items || []).map(i => i.id && i.id.videoId)).filter(Boolean))];
    if (!ids.length) { const e = new Error('No videos found for “' + q + '” in that window. Try a broader niche or a longer window.'); e.code = 'empty'; throw e; }
    const raw = (await details(yt, ids)).filter(v => ((v.snippet && v.snippet.liveBroadcastContent) || 'none') === 'none');
    const chs = await channelsInfo(yt, [...new Set(raw.map(v => v.snippet.channelId))]);
    return { q, days, region, lang, at: Date.now(), videos: raw.map(v => norm(v, chs[v.snippet.channelId])) };
  }
  function vidId(s) {
    s = (s || '').trim(); if (/^[\w-]{11}$/.test(s)) return s;
    try {
      const u = new URL(/^https?:/i.test(s) ? s : 'https://' + s);
      if (/youtu\.be$/i.test(u.hostname)) return u.pathname.slice(1, 12) || null;
      const v = u.searchParams.get('v'); if (v) return v.slice(0, 11);
      const m = u.pathname.match(/\/(shorts|embed|live|v)\/([\w-]{11})/); if (m) return m[2];
    } catch (e) { /* not a URL */ }
    return null;
  }
  async function fetchVideoFull(yt, id) {
    const j = await yt('videos', { part: 'snippet,statistics,contentDetails,player,status,topicDetails', id, maxHeight: 400 });
    const raw = (j.items || [])[0]; if (!raw) { const e = new Error('Video not found. It may be private or deleted.'); e.code = 'notfound'; throw e; }
    const ch = (await channelsInfo(yt, [raw.snippet.channelId]))[raw.snippet.channelId];
    const v = norm(raw, ch, true), th = raw.snippet.thumbnails || {};
    v.thumbs = ['maxres', 'standard', 'high', 'medium'].filter(k => th[k]).map(k => ({ k, url: th[k].url, w: th[k].width, h: th[k].height }));
    v.caption = raw.contentDetails && raw.contentDetails.caption === 'true';
    v.def = ((raw.contentDetails && raw.contentDetails.definition) || '').toUpperCase();
    v.kids = !!(raw.status && raw.status.madeForKids); v.chVids = (ch && ch.vids) || 0;
    v.topics = ((raw.topicDetails && raw.topicDetails.topicCategories) || []).map(u => decodeURIComponent(u.split('/').pop()).replace(/_/g, ' '));
    return v;
  }
  const CATS = { 1: 'Film & Animation', 2: 'Autos & Vehicles', 10: 'Music', 15: 'Pets & Animals', 17: 'Sports', 19: 'Travel & Events', 20: 'Gaming', 22: 'People & Blogs', 23: 'Comedy', 24: 'Entertainment', 25: 'News & Politics', 26: 'Howto & Style', 27: 'Education', 28: 'Science & Tech', 29: 'Nonprofits' };

  /* ---------- analysis ---------- */
  const STOP = new Set(('the a an and or of to in on for with is are was be this that it its you your me my we our at by from as how what why when who vs but not no so if all just get got can will do did does has have had he she they them his her their im dont ' +
    'new video videos shorts short official full part ep episode 2023 2024 2025 2026 2027 amp de la el y que en es un una los las more most best top one out up into about after before day days time like subscribe channel watch viral trending ' +
    'fyp foryou foryoupage shortsfeed ytshorts youtubeshorts shortvideo reels shortsvideo trend tiktok using use used make made making gets free still even ever never always really much very first last every two three way thing things here there now then than been being would could should only').split(' '));
  const GENERIC = new Set(('animation animations animated animator video videos shorts short asmr gameplay gaming game games tutorial tutorials compilation edit edits story stories challenge content cartoon cartoons funny memes meme vlog vlogs ideas tips ' +
    'kids kid children child toddler toddlers baby babies family friendly comedy fun satisfying cute epic hd 4k 3d 2d movie film music song songs learning educational nursery rhymes rhyme storytime moments clip clips scene scenes').split(' '));
  const tok = s => String(s || '').toLowerCase().replace(/'s\b/g, '').replace(/[#@]/g, ' ').replace(/[^\p{L}\p{N}' ]+/gu, ' ').split(/\s+/).filter(w => w.length > 1);
  const PATS = [
    ['vs', /\bvs\.?\b|\bversus\b/i, '“X vs Y” matchup'],
    ['q', /\?/, 'Question'],
    ['first', /^(i|we)\b|\b(i|we) (made|built|tried|survived|became|spent|tested|turned|put|gave)\b/i, 'First person (I / We)'],
    ['num', /\b\d+\b/, 'Number in title'],
    ['ell', /\.\.\.|…/, 'Cliffhanger “…”'],
    ['caps', /\b[A-Z]{3,}\b/, 'ALL-CAPS power word'],
    ['pov', /\bpov\b/i, 'POV framing'],
    ['emoji', /\p{Extended_Pictographic}/u, 'Emoji'],
    ['ex', /!/, 'Exclamation'],
    ['hash', /#\w/, 'Hashtag in title'],
    ['paren', /[([]/, 'Brackets / parentheses']
  ];
  function patterns(list) {
    if (!list.length) return [];
    const top = [...list].sort((a, b) => b.vph - a.vph).slice(0, Math.max(5, Math.ceil(list.length / 4)));
    const share = (arr, re) => arr.filter(v => re.test(v.title)).length / arr.length;
    return PATS.map(([k, re, label]) => { const t = share(top, re), a = share(list, re); return { k, label, top: t, lift: t / Math.max(a, 0.02) }; })
      .filter(p => p.top >= 0.15).sort((a, b) => b.top * Math.min(b.lift, 2) - a.top * Math.min(a.lift, 2));
  }
  function keywords(list, q) {
    const qw = new Set(tok(q)), score = new Map(), cnt = new Map();
    for (const v of list) {
      const w = Math.log10(10 + v.vph), seen = new Map();
      const t = tok(v.title);
      t.forEach((x, i) => {
        if (!STOP.has(x) && !qw.has(x) && x.length > 2 && !/^\d+$/.test(x)) seen.set(x, 1);
        const y = t[i + 1];
        if (y && !STOP.has(x) && !STOP.has(y) && !(qw.has(x) && qw.has(y)) && !/^\d+$/.test(x) && !/^\d+$/.test(y)) seen.set(x + ' ' + y, 1.2);
      });
      for (const tg of (v.tags || []).slice(0, 15)) {
        const s = tg.toLowerCase().trim();
        if (s && s.length < 32 && s.split(' ').length <= 3 && !STOP.has(s) && !qw.has(s) && s !== q.toLowerCase() && !seen.has(s)) seen.set(s, 0.5);
      }
      for (const [k, m] of seen) { score.set(k, (score.get(k) || 0) + w * m); cnt.set(k, (cnt.get(k) || 0) + 1); }
    }
    const sq = x => x.replace(/[^\p{L}\p{N}]/gu, ''), qs = sq(q.toLowerCase());
    const sorted = [...score].filter(([k]) => cnt.get(k) >= 2 && sq(k) !== qs).sort((a, b) => b[1] - a[1]);
    const out = [];
    for (const [t, s] of sorted) {
      if (out.some(r => (' ' + r.t + ' ').includes(' ' + t + ' '))) continue;
      const sub = out.findIndex(r => (' ' + t + ' ').includes(' ' + r.t + ' '));
      if (sub >= 0) { if (s >= out[sub].s * 0.6) out[sub] = { t, s, n: cnt.get(t) }; continue; }
      out.push({ t, s, n: cnt.get(t) });
      if (out.length >= 24) break;
    }
    return out;
  }
  // tzOffsetMin: minutes to add to UTC to get the viewer's local time (server passes the user's zone).
  function localParts(iso, tzOffsetMin) {
    const d = new Date(iso);
    if (tzOffsetMin == null) return { wd: (d.getDay() + 6) % 7, h: d.getHours() };
    const x = new Date(+d + tzOffsetMin * 6e4);
    return { wd: (x.getUTCDay() + 6) % 7, h: x.getUTCHours() };
  }
  function heat(list, tzOffsetMin) {
    const base = med(list.map(v => v.vph)) || 1;
    const g = [...Array(7)].map(() => [...Array(8)].map(() => ({ n: 0, s: 0 })));
    for (const v of list) { const p = localParts(v.pub, tzOffsetMin); const c = g[p.wd][Math.floor(p.h / 3)]; c.n++; c.s += Math.min(v.vph / base, 8); }
    const cells = [];
    g.forEach((row, d) => row.forEach((c, b) => { if (c.n) { c.avg = c.s / c.n; c.conf = c.avg * c.n / (c.n + 1); cells.push({ d, b, ...c }); } }));
    const max = Math.max(0.01, ...cells.map(c => c.conf));
    let pool = cells.filter(c => c.n >= 2); if (pool.length < 3) pool = cells;
    const best = [...pool].sort((a, b) => b.conf - a.conf).slice(0, 3);
    const agg = key => { const r = []; for (const c of cells) { const i = key(c); r[i] = r[i] || { n: 0, s: 0 }; r[i].n += c.n; r[i].s += c.s; } return r; };
    return { g, max, best, n: list.length, days: agg(c => c.d), blocks: agg(c => c.b) };
  }
  function analyze(scan, tzOffsetMin) {
    const V = scan.videos, F = {};
    for (const f of ['all', 'short', 'long']) {
      const list = f === 'all' ? V : V.filter(v => f === 'short' ? v.isShort : !v.isShort);
      const mv = med(list.map(v => v.views)) || 1, mvph = med(list.map(v => v.vph)) || 1;
      const recent = scan.filtered ? list : list.filter(v => v.ageH <= 168);
      const trend = [...(recent.length >= 6 ? recent : list)].sort((a, b) => b.vph - a.vph).slice(0, scan.filtered ? 50 : 20);
      const scored = list.map(v => ({ v, out: v.views / mv, score: Math.log10(v.views + 10) * Math.sqrt(Math.min(v.ratio != null ? v.ratio : v.views / mv, 200)) * Math.pow(v.vph / mvph, 0.35) }));
      let bo = scored.filter(x => x.v.views >= mv * 0.8 && ((x.v.ratio != null && x.v.ratio >= 1.5) || x.out >= 3));
      if (bo.length < 4) bo = scored;
      bo = bo.sort((a, b) => b.score - a.score).slice(0, 15).map(x => x.v);
      F[f] = { list, mv, mvph, trend, bo, heat: heat(list, tzOffsetMin), pats: patterns(list) };
    }
    return { F, kw: keywords(V, scan.q) };
  }

  /* ---------- writing (Gemini prompts and schemas) ---------- */
  const STYLE = {
    match: 'Match the source video exactly: same visual style, same kind of characters, same world and tone.',
    stickman: '2D stick-figure animation in the classic flash stick-fight tradition: bold, color-coded stick figures, snappy anticipation and overshoot, impact and smear frames, camera shake, punchy on-screen text.',
    '3d': 'Stylized 3D animation: appealing chunky characters, soft cinematic lighting, expressive squash and stretch, dynamic camera moves.',
    aivideo: 'Cinematic AI-generated video: consistent characters across every shot, dramatic lighting, natural camera motion.',
    voxel: 'Blocky voxel-world animation with original block characters and textures (no Minecraft assets), chunky physics and satisfying block breaks.',
    asmr: 'Satisfying ASMR visuals: macro close-ups, slow deliberate motion, crisp layered foley, no talking, one clear reveal moment.',
    faceless: 'Faceless narrated video: confident voiceover, motion graphics, kinetic text and B-roll, a cut every 2–4 seconds.',
    // Channels that film, voice or record their own videos (no AI-generated footage)
    talking: 'Talking to camera: the creator on screen, good light and clear audio, punchy jump cuts every few seconds, on-screen text for key points.',
    voiceover: 'The creator\'s own voiceover over their own footage, B-roll and screen captures, a new shot every 2–4 seconds.',
    tutorial: 'Tutorial or screen recording: show every step on screen while explaining it, zoom in on clicks, one chapter per step.',
    vlog: 'Vlog: handheld footage of real moments, the creator talking to camera between scenes, natural sound, quick cuts.',
    gaming: 'Gameplay with live commentary: facecam optional, cut the dead time, zoom and freeze-frame on the big moments.',
    review: 'Review or unboxing: the product in hand, close-ups of details, real tests on camera, an honest verdict.',
    podcast: 'Podcast or interview clip: two-camera cuts between speakers, burned-in captions, start on the strongest line.',
    cooking: 'Cooking, crafts or DIY: overhead and close-up shots of each step, the finished result shown first.'
  };
  const FILM_STYLES = ['talking', 'voiceover', 'tutorial', 'vlog', 'gaming', 'review', 'podcast', 'cooking'];
  const isFilm = c => c && (c.make === 'film' || FILM_STYLES.includes(c.style));
  const FMT_SPEC = { short: 'YouTube Short, vertical 9:16 (1080×1920), 30–45 seconds, loops cleanly back to the first frame', long: 'long-form YouTube video, 16:9 (1920×1080), 8–10 minutes' };
  const STR = { type: 'STRING' }, STRS = { type: 'ARRAY', items: STR };
  const PACK_SCHEMA = { type: 'OBJECT', required: ['packs'], properties: { packs: { type: 'ARRAY', items: { type: 'OBJECT',
    required: ['format', 'trendTag', 'trend', 'onNiche', 'nicheNote', 'idea', 'hookPlan', 'titles', 'thumbnails', 'thumbText', 'description', 'tags', 'hashtags', 'endScreen', 'shortsCuts'],
    properties: { format: STR, trendTag: STR, trend: STR, onNiche: { type: 'BOOLEAN' }, nicheNote: STR,
      idea: { type: 'OBJECT', required: ['name', 'logline', 'hook', 'beats'], properties: { name: STR, logline: STR, hook: STR, beats: STRS } },
      hookPlan: STRS, titles: STRS, thumbnails: { type: 'ARRAY', items: { type: 'OBJECT', required: ['visual', 'text'], properties: { visual: STR, text: STR } } },
      thumbText: STR, description: STR, tags: STRS, hashtags: STRS, endScreen: STR, shortsCuts: STRS } } } } };
  const BRIEF_SCHEMA = { type: 'OBJECT', required: ['headline', 'summary', 'themes', 'shorts', 'longform', 'titleFormulas', 'gaps', 'ideas'], properties: {
    headline: STR, summary: STR, trendsNow: { type: 'ARRAY', items: { type: 'OBJECT', required: ['trend', 'evidence'], properties: { trend: STR, evidence: STR } } }, themes: { type: 'ARRAY', items: { type: 'OBJECT', required: ['name', 'why'], properties: { name: STR, why: STR, examples: STRS } } },
    shorts: STR, longform: STR, titleFormulas: STRS, gaps: STRS,
    ideas: { type: 'ARRAY', items: { type: 'OBJECT', required: ['title', 'format', 'hook', 'trendTag'], properties: { title: STR, format: STR, hook: STR, trendTag: STR } } } } };
  const BREAK_SCHEMA = { type: 'OBJECT', required: ['verdict', 'whyItWorked', 'thumbnail', 'title', 'seo', 'remixIdeas'], properties: {
    verdict: STR, whyItWorked: STRS, trendTag: STR, trendNote: STR, stallCheck: STR, lessons: STRS,
    thumbnail: { type: 'OBJECT', required: ['score', 'notes'], properties: { score: { type: 'NUMBER' }, notes: STR } },
    title: { type: 'OBJECT', required: ['score', 'notes', 'alternatives'], properties: { score: { type: 'NUMBER' }, notes: STR, alternatives: STRS } },
    seo: STRS, remixIdeas: { type: 'ARRAY', items: { type: 'OBJECT', required: ['title', 'angle'], properties: { title: STR, angle: STR } } } } };
  const NICHE_SCHEMA = { type: 'OBJECT', required: ['niche'], properties: { niche: STR } };
  const ANGLES = ['[hero] vs [rival]', 'Can [hero] Beat [rival]?', 'I Made [hero] Fight [rival]', '[hero]: 100 Levels', 'POV: You Are [rival]', '[hero] Becomes [rival]', '[hero] and [rival] Team Up', 'The Secret of [rival]', '60 Seconds to Stop [rival]', 'Every [rival] Ranked'];

  // Research payload for one format (what the pack writer reads). `c` is a context built by the caller.
  function research(c) {
    return {
      format: c.fmt, niche: c.niche, videosAnalyzed: c.n,
      breakouts: (c.bo || []).map(v => ({ title: v.title, views: v.views, timesChannelSubs: v.ratio ? +v.ratio.toFixed(1) : null, ageDays: +(v.ageH / 24).toFixed(1) })),
      winningTitlePatterns: (c.pats || []).slice(0, 5).map(p => `${p.label}: ${Math.round(p.top * 100)}% of top videos`),
      hotKeywords: (c.kws || []).slice(0, 15),
      trendingNow: (c.trend || []).map(v => ({ title: v.title, viewsPerHour: Math.round(v.vph), ageDays: +(v.ageH / 24).toFixed(1), format: v.isShort ? 'short' : 'long' })),
      sourceVideo: c.seed ? { title: c.seed.title, channel: c.seed.ch, views: c.seed.views, format: c.seed.isShort ? 'Short' : 'longform', description: (c.seed.desc || '').slice(0, 700), tags: (c.seed.tags || []).slice(0, 30), hashtags: (c.seed.hashtags || []).slice(0, 10) } : null
    };
  }
  // Minimal context from a scan, for the server and MCP (the app builds a richer one).
  function scanContext(scan, fmt, opts = {}) {
    const A = scan ? analyze(scan) : null, FA = A ? A.F[fmt] : null;
    return {
      niche: opts.niche || (scan && scan.q) || '', fmt, seed: opts.seed || null,
      kws: A ? A.kw.map(k => k.t) : [], pats: FA ? FA.pats : [], bo: FA ? FA.bo.slice(0, 5) : [], n: FA ? FA.list.length : 0,
      trend: FA ? FA.trend.filter(v => v.ageH <= 24 * 28).slice(0, 8) : [], slots: FA && FA.heat.best.length ? FA.heat.best : A ? A.F.all.heat.best : [],
      style: opts.style || 'match', custom: opts.custom || '', notes: opts.notes || '', chan: (opts.chan || opts.niche || (scan && scan.q) || '').trim(),
      days: opts.days || [], hour: opts.hour == null ? 18 : opts.hour, tool: opts.tool || 'claude', scanAt: scan ? scan.at : null
    };
  }

  /* ---------- natural writing ----------
     Words and shapes that make YouTube text read as AI-written. Every prompt carries VOICE, the server
     rewrites any line that still has one (functions/src/voice.js), and deslop() fixes the mechanical
     ones (dashes, emoji strings, stacked !!) everywhere, including packs written with the creator's own key. */
  const AI_TELLS = ['dive into', 'dive in', 'deep dive', 'delve', 'embark', 'journey', 'unleash', 'unlock the', 'elevate', 'game-changer', 'game changer',
    'mind-blowing', 'mind blowing', 'jaw-dropping', 'jaw dropping', 'buckle up', 'get ready', "you won't believe", 'look no further', "in today's video",
    'in this video, we', 'in this video we', "whether you're", 'testament to', 'tapestry', 'realm', 'ever-evolving', 'cutting-edge', 'seamless', 'next level',
    'like never before', 'rollercoaster', 'roller coaster', 'thrilling', 'captivating', 'masterpiece', 'spine-chilling', 'heart-pounding', 'edge of your seat',
    'stay tuned', 'smash that', 'hit that subscribe', "don't forget to like", 'showcase', 'showcasing', 'witness', 'behold', 'prepare to be', 'unforgettable',
    'must-watch', 'explore the world of', 'fascinating', 'intricate', 'vibrant', 'bustling', 'navigate the', 'foster', 'leverage', 'harness', 'meticulous',
    'embrace', 'symphony', 'whimsical', 'enchanting', 'breathtaking', 'awe-inspiring', 'nail-biting', 'action-packed', 'laugh-out-loud', 'join us as',
    'ever wondered', 'are you ready', "let's dive", 'epic adventure', 'thrill ride', 'wild ride', 'hilarious adventure', 'level up your', "we've got you covered",
    'sit back and', 'grab your popcorn', 'like and subscribe for more', 'unravel', 'uncover the secrets', 'the stakes have never been higher', 'chaos ensues'];
  const esc_ = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['’]");
  const TELL_RE = AI_TELLS.map(w => [w, new RegExp('(^|[^\\p{L}])' + esc_(w) + '(?![\\p{L}])', 'iu')]);
  const SHAPES = [
    ['"not just X, it\'s Y"', /\bnot (just|only) [^.!?\n]{1,60}?,? (it['’]s|but|it is)\b/i],
    ['"it\'s not about X, it\'s about Y"', /\bit['’]?s not (just |really )?about\b[^.!?\n]{1,60}\bit['’]?s about\b/i],
    ['a rhetorical opener', /(^|\n)\s*(ever wondered|have you ever wondered|what if i told you|are you ready|imagine a world)/i],
    ['"In this video"', /(^|\n)\s*in (this|today['’]s) (video|short|episode)\b/i]
  ];
  const EMOJI_RUN = /(?:\p{Extended_Pictographic}\uFE0F?\s*){3,}/gu;
  // What still reads as AI-written in a piece of text: phrase names, for the rewrite step and the tests.
  function voiceCheck(text) {
    const t = String(text || ''), out = [];
    for (const [w, re] of TELL_RE) if (re.test(t)) out.push(w);
    for (const [name, re] of SHAPES) if (re.test(t)) out.push(name);
    if (/[—–]/.test(t)) out.push('dashes');
    if (/!{2,}/.test(t) || (t.match(/!/g) || []).length > 2) out.push('too many !');
    if ((t.match(/\p{Extended_Pictographic}/gu) || []).length > 3 || EMOJI_RUN.test(t)) out.push('emoji strings');
    EMOJI_RUN.lastIndex = 0;
    return out;
  }
  // Mechanical fixes that never change meaning: dashes, stacked !!, emoji strings, doubled spaces.
  function deslop(text) {
    if (typeof text !== 'string') return text;
    return text
      .replace(/\s*[—–]\s*(?=\d)/g, '-')
      .replace(/(\p{L})\s*[—–]\s*(\p{L})/gu, '$1, $2').replace(/\s*[—–]\s*/g, ', ')
      .replace(/!{2,}/g, '!').replace(/\?{2,}/g, '?')
      .replace(EMOJI_RUN, m => (m.match(/\p{Extended_Pictographic}\uFE0F?/u) || [''])[0] + ' ')
      .replace(/, ,/g, ',').replace(/[ \t]{2,}/g, ' ').replace(/ +\n/g, '\n').trim();
  }
  const VOICE = `HOW TO WRITE (titles, descriptions, loglines, hooks, captions, anything a viewer reads or hears): write like the creator talking to a friend, not like an ad or an AI. Plain everyday words, contractions, short sentences. Say what actually happens with concrete details (who, what, the number, the twist) instead of hype adjectives. First person ("I made...", "my stickman...") where the creator would say it. At most one exclamation mark, no strings of emoji, no em dashes. Never use these words or phrases: ${AI_TELLS.slice(0, 64).map(w => '"' + w + '"').join(', ')}. Never write "not just X, it's Y", "it's not about X, it's about Y", rhetorical openers like "Ever wondered" or "Are you ready", "In this video we", or three adjectives in a row. Read each line out loud in your head: if a real person wouldn't say it, rewrite it.`;
  /* What HookLine learned from the creator's own channel, as prompt rules. `pb` is the playbook the server
     builds from the learned profile (functions/src/learn.js playbook()); without it the prompts stay generic. */
  function learnedBlock(pb) {
    if (!pb || !(pb.rules || []).length) return '';
    return `
WHAT WORKS ON THIS CHANNEL ("${pb.channel}", learned by HookLine from its own ${pb.videos} videos, confidence ${pb.confidence}). This comes from the creator's real results, so it beats general niche advice whenever they disagree:
${pb.rules.map(r => '- ' + r).join('\n')}
${(pb.pillars || []).length ? `Content pillars, best first: ${pb.pillars.map(p => `${p.name} (${p.score}x typical views${p.trend !== 'steady' ? ', ' + p.trend : ''})`).join('; ')}. Put the idea inside one of the stronger pillars unless the creator's notes or a source video say otherwise.\n` : ''}`;
  }
  function packPrompt(ctxs, { past = [], angle, learned, extra = '', titleCount = 3 } = {}) {
    const c0 = ctxs[0], Y = YEAR();
    angle = angle || ANGLES[Math.floor(Math.random() * ANGLES.length)];
    const style = c0.style === 'custom' ? (c0.custom || 'custom') : c0.style === 'match' && !c0.seed ? 'Match the look of the top videos in this niche.' : STYLE[c0.style] || STYLE.match;
    const hasSeed = !!c0.seed;
    const film = isFilm(c0);
    return `You are a YouTube strategist for ${film ? 'a creator who films, voices or records their own videos (no AI-generated footage). Every idea must be practical to shoot with a phone or camera, a microphone and simple editing' : 'a creator who makes videos with AI and animation tools'}. Using the live research below, write one ORIGINAL video idea per format that rides what is working in the niche without copying any video${film ? ' or anyone\'s script' : '. Use original characters only: no copyrighted characters or brands as the main characters'}.
${hasSeed ? `
MOST IMPORTANT: the creator picked a source video (sourceVideo in the research). The new idea MUST stay on the same theme as that video: same topic, same kind of characters, same tone and format. Use the creator's OWN original characters: never the source channel's named characters, channel name or branding. Make it feel like the next episode or a fresh twist on it, not a copy and not a different subject. Its title, description, tags and hashtags must fit that same theme.
` : ''}
Visual style: ${style}${hasSeed && c0.style !== 'match' ? ' (apply this style to the source video\'s theme; the theme comes first)' : ''}
Creator notes: ${c0.notes || 'none'}
Fresh angle to consider this time (use it or beat it): "${angle}"
${past.length ? `Do NOT repeat or lightly reword these earlier ideas: ${JSON.stringify(past.slice(0, 15))}
` : ''}
Research (live YouTube data):
${JSON.stringify(ctxs.map(research))}
${learnedBlock(learned)}${extra || ''}
The creator's channel topic (one channel, one topic): "${c0.chan}". Upload schedule: ${c0.days.length ? c0.days.map(d => DAYS[d]).join(', ') + ' at ' + hr(c0.hour, true) : 'not set yet'}.

Follow this growth method exactly. It decides whether views stall after 48 hours:
1. TREND INSIDE THE NICHE: tie the idea to something people in this niche care about RIGHT NOW. Use trendingNow (fastest-growing videos from the last few weeks) and breakouts as evidence. Set trendTag to "TREND" and in "trend" say which current thing it rides, quoting a title or number from the data. Use "EVERGREEN" only if nothing current fits, and say why.
2. ONE CHANNEL, ONE TOPIC: the idea must sit inside "${c0.chan}" in every signal: what's on screen, what's said, the title, the thumbnail text and the description. Set onNiche (true/false) and nicheNote (one line). Never drift to another topic to chase a trend.
3. PACKAGING: exactly ${titleCount} titles${titleCount > 3 ? ' (all different angles; HookLine scores them against this channel\'s results and keeps the best 3)' : ''}, each under ${(learned && learned.titleMax) || 70} characters: the pain point or curiosity, a concrete number or timeframe, and a promise; one word in CAPS; the promise can go in parentheses. 1-2 thumbnail concepts: a proof visual of the key moment, ${film ? 'the creator\'s face reacting to it or pointing at it' : 'the channel\'s own character pointing at it'}, 2-3 big words, one bold icon such as a red arrow, a hand-drawn arrow to the exact spot, plain dark background. The thumbnail SHOWS and the title EXPLAINS: thumbText (2-3 words) must not repeat words from the titles.
4. HOOK: hookPlan is the opening, step by step. Longform (first 60 seconds): show the payoff first, the relatable struggle, a mirror for the viewer, a reframe ("it was never about A, it's B"), the promise of what they'll see by the end, and a tease of one moment held back. Shorts (first 3 seconds): payoff-first visual in the first second, on-screen text that teases, the struggle.
5. STRUCTURE: beats with timings (seconds for Shorts, minutes for longform), one idea per chapter, fast pace, short lines. Every beat except the last ends with an open loop into the next ("but that wasn't the worst part…").
6. END: endScreen names one related follow-up video to send viewers to. No long outro.
7. DESCRIPTION: Longform: one CTA line first (watch the follow-up / subscribe), then 4-5 short paragraphs restating the hook and promise with natural keyword phrases that include ${Y}, then chapters every 60-90 seconds with plain labels, then the hashtags. Shorts: 2-3 short lines with one natural ${Y} keyword phrase, then the hashtags.
8. TAGS: ${learned && learned.tags ? `${learned.tags.min}-${learned.tags.max} lowercase tags (this channel's own results favor that count)` : '15-25 lowercase tags'}, year-stamped keyword variants such as "${c0.niche} ${Y}", under 480 characters total. Never other creators' names unless genuinely relevant.${hasSeed ? ' Start from the source video\'s tags.' : ''}
9. HASHTAGS: exactly 3.${hasSeed ? ' Use the source video\'s hashtags.' : ''}
10. CONSISTENCY: for longform, shortsCuts lists 3 Shorts to cut from it (the moment and why it works alone). For Shorts, shortsCuts is an empty list.

${VOICE}

Return ONLY JSON matching the schema, one pack per format in the research.`;
  }
  /* ---------- idea research: trend ideas for a niche, or the creator's own idea checked against live data ---------- */
  const IDEA_ITEM = { type: 'OBJECT', required: ['title', 'format', 'angle', 'hook', 'why', 'trendTag'], properties: { title: STR, format: { type: 'STRING', enum: ['short', 'long'] }, angle: STR, hook: STR, why: STR, trendTag: { type: 'STRING', enum: ['TREND', 'EVERGREEN'] } } };
  const IDEAS_SCHEMA = { type: 'OBJECT', required: ['ideas'], properties: { verdict: { type: 'STRING', enum: ['strong', 'promising', 'weak', 'none'] }, summary: STR, evidence: STRS, risks: STRS, ideas: { type: 'ARRAY', items: IDEA_ITEM } } };
  function ideasPrompt(ctxs, { idea = '', past = [], learned, extra = '' } = {}) {
    const c0 = ctxs[0], film = isFilm(c0), Y = YEAR(), mine = String(idea || '').trim().slice(0, 600);
    const style = c0.style === 'custom' ? (c0.custom || 'custom') : STYLE[c0.style] && c0.style !== 'match' ? STYLE[c0.style] : 'Match what works in this niche.';
    return `You are a YouTube strategist. The creator ${film ? 'films, voices or records their own videos (no AI-generated footage), so every idea must be practical to shoot with a phone or camera and simple editing' : 'makes videos with AI and animation tools'}. Channel topic (one channel, one topic): "${c0.chan || c0.niche}". Style: ${style}. Today is ${new Date().toDateString()}.

Live YouTube research for the "${c0.niche}" niche (breakouts are videos far above their channel's size; trendingNow are the fastest-growing recent videos):
${JSON.stringify(ctxs.map(research))}
${learnedBlock(learned)}${extra || ''}${past.length ? `\nDo NOT repeat these earlier ideas: ${JSON.stringify(past.slice(0, 15))}\n` : ''}
${mine ? `The creator wants to make this video: "${mine}"

Judge it against the research honestly:
- verdict: "strong" (already rides something working now), "promising" (good core, needs a sharper angle or packaging) or "weak" (nothing in the data supports it, or it drifts off the channel topic).
- summary: one or two plain sentences on why.
- evidence: 2-4 points, each quoting a real title, view count, speed or keyword from the research that supports or undercuts it.
- risks: 1-3 short points (saturation, off-topic drift, too slow a payoff, hard to film, etc).
- ideas: exactly 3. The FIRST is the creator's own idea, sharpened: keep what they asked for, make the title, angle and hook ride what the data shows. The other two are alternative angles on the same idea.` : `Suggest exactly 5 ORIGINAL video ideas that ride what is working in this niche right now, without copying any video. Mix formats where the data supports it. Set verdict to "none" and leave summary, evidence and risks empty.`}

For every idea: title under ${(learned && learned.titleMax) || 70} characters in the style ${learned ? 'that works on this channel' : 'the top videos use'} (a concrete number or stake, one word in CAPS when it fits); format "short" or "long"; angle: one sentence on what happens in the video; hook: the first line or the first 2 seconds; why: one sentence of evidence quoting a title, number or keyword from the research; trendTag "TREND" if it rides something current, else "EVERGREEN". Year-stamp nothing except where ${Y} is natural. No other creators' names or copyrighted characters.

${VOICE}`;
  }
  function readIdeas(v) {
    const s = x => typeof x === 'string' ? x.replace(/[<>]/g, '').trim() : '', a = x => Array.isArray(x) ? x.map(s).filter(Boolean) : [];
    v = v || {};
    return {
      verdict: ['strong', 'promising', 'weak'].includes(v.verdict) ? v.verdict : '', summary: s(v.summary).slice(0, 400),
      evidence: a(v.evidence).slice(0, 4), risks: a(v.risks).slice(0, 3),
      ideas: (Array.isArray(v.ideas) ? v.ideas : []).filter(x => x && s(x.title)).slice(0, 5).map(x => ({ title: s(x.title).slice(0, 100), format: x.format === 'long' ? 'long' : 'short', angle: s(x.angle).slice(0, 300), hook: s(x.hook).slice(0, 200), why: s(x.why).slice(0, 300), trendTag: x.trendTag === 'EVERGREEN' ? 'EVERGREEN' : 'TREND' }))
    };
  }

  /* ---------- scripts: words to read, what to show, and a shot list ---------- */
  const SCRIPT_SCHEMA = { type: 'OBJECT', required: ['length', 'sections', 'shots', 'tips'], properties: {
    length: STR, sections: { type: 'ARRAY', items: { type: 'OBJECT', required: ['part', 'time', 'say', 'show'], properties: { part: STR, time: STR, say: STR, show: STR, text: STR } } },
    cta: STR, shots: STRS, tips: STRS } };
  function scriptPrompt(p) {
    const film = isFilm(p), long = p.fmt === 'long';
    const style = STYLE[p.style] && p.style !== 'match' ? STYLE[p.style] : 'Match what works in the niche.';
    return `Write the full script for this YouTube ${long ? 'longform video (8-10 minutes)' : 'Short (30-45 seconds, vertical)'} in the "${String(p.niche).slice(0, 80)}" niche. The creator ${film ? 'films, voices or records it themselves' : 'makes it with AI and animation tools and needs narration or dialogue to voice'}. Style: ${style}

Video plan:
${JSON.stringify({ idea: p.idea, firstSeconds: p.hookPlan, titles: (p.titles || []).slice(0, 3), endScreen: p.endScreen, channelTopic: p.chan })}

Rules:
- "say" is exactly what the creator reads out loud: natural spoken English, short sentences, contractions, no stage directions inside it.
- ${long ? 'The first 60 seconds: show the payoff first, the relatable struggle, a reframe, the promise of what they will see by the end, and a tease of one moment held back. Then one section per beat with plain chapter labels. Total 1,100-1,500 spoken words.' : 'The first 2 seconds must stop the scroll with the payoff or the strongest line. Total 90-130 spoken words. The last line should loop back into the first.'}
- Every section except the last ends with an open loop into the next ("but that wasn't the worst part").
- "time" is the section's timestamp range (${long ? 'm:ss' : 'seconds'}). "show" is what is on screen: ${film ? 'the shot, camera angle, B-roll or screen capture to film' : 'the visuals or scene to generate'}. "text" is short on-screen text when it helps, otherwise empty.
- cta: one closing line that sends viewers to the end-screen video (no "smash that like button").
- shots: ${film ? 'the shot list in filming order, grouped by location or setup so it is quick to shoot' : 'the list of scenes or clips to generate, in order'}.
- tips: 3 short ${film ? 'filming and delivery' : 'voice-over and pacing'} tips specific to this video.

${VOICE}
Return ONLY JSON matching the schema.`;
  }
  function readScript(v) {
    const s = x => typeof x === 'string' ? x.replace(/[<>]/g, '').trim() : '', a = x => Array.isArray(x) ? x.map(s).filter(Boolean) : [];
    v = v || {};
    return { length: s(v.length).slice(0, 60), cta: s(v.cta).slice(0, 300), shots: a(v.shots).slice(0, 40), tips: a(v.tips).slice(0, 5),
      sections: (Array.isArray(v.sections) ? v.sections : []).filter(x => x && s(x.say)).slice(0, 40).map(x => ({ part: s(x.part).slice(0, 60), time: s(x.time).slice(0, 20), say: s(x.say).slice(0, 4000), show: s(x.show).slice(0, 600), text: s(x.text).slice(0, 120) })) };
  }
  /* A script outline from the plan alone, for when AI isn't available. */
  function outlineScript(p) {
    const long = p.fmt === 'long', beats = (p.idea && p.idea.beats) || [];
    const sections = [{ part: 'Hook', time: long ? '0:00' : '0-2s', say: p.idea.hook, show: (p.hookPlan || [])[0] || 'Open on the payoff moment.', text: p.thumbText || '' }]
      .concat(beats.map(b => { const m = /^([^·:]{1,16})[·:]\s*(.*)$/.exec(b); return { part: m ? m[2].split(/[.,]/)[0].slice(0, 40) : 'Beat', time: m ? m[1].trim() : '', say: '', show: m ? m[2] : b, text: '' }; }));
    return { length: long ? '8-10 minutes' : '30-45 seconds', sections, cta: p.endScreen ? 'Watch this next: ' + p.endScreen : '', shots: [], tips: [], outline: true };
  }

  /* Reads JSON even when a model wraps it in fences or sends more than one object. */
  function parseLoose(text) {
    const t = String(text || '').replace(/```(?:json)?/gi, '').trim();
    try { return [JSON.parse(t)]; } catch (e) { /* fall through */ }
    const vals = []; let depth = 0, start = -1, inStr = false, bs = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (inStr) { if (bs) bs = false; else if (ch === '\\') bs = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{' || ch === '[') { if (depth === 0) start = i; depth++; }
      else if ((ch === '}' || ch === ']') && depth > 0) { depth--; if (depth === 0 && start >= 0) { try { vals.push(JSON.parse(t.slice(start, i + 1))); } catch (e) { /* skip */ } start = -1; } }
    }
    return vals;
  }
  function readPacks(text) {
    const vals = parseLoose(text);
    const packs = vals.flatMap(v => Array.isArray(v) ? v : v && Array.isArray(v.packs) ? v.packs : v && (v.idea || v.titles) ? [v] : []).filter(p => p && typeof p === 'object');
    const s = x => typeof x === 'string' ? x : '', a = x => Array.isArray(x) ? x.filter(y => typeof y === 'string') : [];
    return packs.map(p => ({
      format: s(p.format), idea: { name: deslop(s(p.idea && p.idea.name)), logline: deslop(s(p.idea && p.idea.logline)), hook: deslop(s(p.idea && p.idea.hook)), beats: a(p.idea && p.idea.beats).map(deslop) },
      titles: a(p.titles).slice(0, 6).map(deslop), description: deslop(s(p.description)), tags: a(p.tags).slice(0, 30), hashtags: a(p.hashtags).slice(0, 3), thumbText: deslop(s(p.thumbText)),
      trendTag: /evergreen/i.test(s(p.trendTag)) ? 'EVERGREEN' : 'TREND', trend: s(p.trend), onNiche: p.onNiche !== false, nicheNote: s(p.nicheNote),
      hookPlan: a(p.hookPlan).slice(0, 8), thumbs: (Array.isArray(p.thumbnails) ? p.thumbnails : []).filter(t => t && typeof t === 'object').slice(0, 2).map(t => ({ visual: s(t.visual), text: s(t.text) })),
      endScreen: s(p.endScreen), shortsCuts: a(p.shortsCuts).slice(0, 3)
    }));
  }
  function briefData(scan) {
    const A = analyze(scan);
    const vid = v => ({ title: v.title, format: v.isShort ? 'short' : 'long', views: v.views, viewsPerHour: Math.round(v.vph), timesSubs: v.ratio ? +v.ratio.toFixed(1) : null, ageDays: +(v.ageH / 24).toFixed(1), channel: v.ch });
    return { niche: scan.q, windowDays: scan.days, videosAnalyzed: A.F.all.list.length, shorts: A.F.short.list.length, longform: A.F.long.list.length,
      medianViewsShorts: Math.round(A.F.short.mv), medianViewsLong: Math.round(A.F.long.mv), trending: A.F.all.trend.slice(0, 12).map(vid),
      breakoutShorts: A.F.short.bo.slice(0, 8).map(vid), breakoutLong: A.F.long.bo.slice(0, 8).map(vid), hotKeywords: A.kw.slice(0, 15).map(x => x.t),
      titlePatterns: A.F.all.pats.slice(0, 6).map(p => `${p.label}: ${Math.round(p.top * 100)}% of top videos`),
      bestPostTimes: A.F.all.heat.best.map(c => `${DAYS[c.d]} ${blk(c.b, true)} (${c.avg.toFixed(1)}x median speed)`) };
  }
  function briefPrompt(data) {
    return `You are a sharp YouTube strategist. Read this live data about the "${String(data.niche).slice(0, 80)}" niche and brief a creator who makes videos in it. Be specific to these videos: name real patterns you see in the titles and numbers, not generic advice.

Data:
${JSON.stringify(data)}

Write:
- headline: the single biggest finding, one sentence.
- summary: 2-3 sentences on what is working right now and why.
- trendsNow: 2-4 things people in this niche care about RIGHT NOW (new releases, formats or topics spiking in the last 2-4 weeks), each with evidence from the data (a title, views per hour or age).
- themes: the 3-4 content themes driving views, each with why it works and 1-2 example titles from the data.
- shorts: one sentence on what wins in Shorts here.
- longform: one sentence on what wins in longform here.
- titleFormulas: 3-4 reusable title formulas the winners use, like "Which X Is the Y? 1, 2 or 3?".
- gaps: 2-3 openings nobody is covering well yet.
- ideas: 4 original video ideas (a mix of "short" and "long") that ride a current trend INSIDE this niche (one channel, one topic: never drift to another topic), each with a title (pain point or curiosity + a number or timeframe + a promise, one word in CAPS), format, a one-line hook and trendTag ("TREND" or "EVERGREEN"). Most should be TREND. Original characters only, never another creator's characters or channel name.

Write every line in plain words a creator would say out loud, with no hype words ("epic", "unleash", "dive into", "mind-blowing") and no em dashes.`;
  }
  const clock = s => { s = Math.round(s); const h = s / 3600 | 0, m = (s % 3600) / 60 | 0, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  const pct = n => (n * 100).toFixed(n < 0.1 ? 1 : 0) + '%';
  function breakdownData(v) {
    return { title: v.title, format: v.isShort ? 'Short' : 'longform', duration: clock(v.dur), views: v.views, likes: v.likes, comments: v.comments, engagementRate: pct(v.eng),
      viewsPerHour: Math.round(v.vph), channelSubscribers: v.subs, viewsDividedBySubs: v.ratio ? +v.ratio.toFixed(1) : null, ageDays: +(v.ageH / 24).toFixed(1),
      description: (v.desc || '').slice(0, 1500), tags: (v.tags || []).slice(0, 40) };
  }
  function breakdownPrompt(data, hasImg) {
    return `You are a YouTube growth analyst. ${hasImg ? 'The image is this video\'s thumbnail. ' : ''}Analyze this video's packaging and performance for a creator who makes animated videos.

Video data:
${JSON.stringify(data)}

Write:
- verdict: one sentence on why this video performed the way it did (compare its views to the channel's subscribers).
- whyItWorked: 3-5 specific reasons (title, thumbnail, topic, format, timing).
- trendTag: "TREND" if it rode something people cared about at the time it was posted, otherwise "EVERGREEN"; trendNote says which.
- stallCheck: one sentence using the 48-hour stall test: did it keep growing after the first 2-3 days (compare views per hour with its age), and which reason fits best (current demand, audience/topic match, upload rhythm, or packaging).
- lessons: 2-3 takeaways for an animation channel that follows "ride a trend inside your one topic, post on a fixed schedule".
- thumbnail: a 1-10 score and notes on what grabs attention and what to improve${hasImg ? '' : ' (no image was given: judge from the title and say so)'}.
- title: a 1-10 score, notes, and 3 stronger alternative titles in the same style.
- seo: 2-4 specific fixes for the description, tags or hashtags.
- remixIdeas: 3 original ideas that ride the same appeal without copying, each with a title and a one-line angle. Never use the source channel's characters or name.`;
  }
  function nichePrompt(v) {
    return `Give the YouTube search phrase (2 to 4 lowercase words) that best describes the niche of this video: the phrase a creator would search to find similar videos. Do not use the channel's name.
Title: ${v.title}
Tags: ${(v.tags || []).slice(0, 20).join(', ')}
Description: ${(v.desc || '').slice(0, 300)}`;
  }

  /* ---------- build prompt (what the creator pastes into Claude, ChatGPT or a video AI) ---------- */
  const nf = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const num = n => (n == null || isNaN(n)) ? '–' : nf.format(n);
  const fx = r => r >= 100 ? Math.round(r) + '×' : r >= 10 ? r.toFixed(0) + '×' : r.toFixed(1) + '×';
  const ago = h => h < 1 ? 'just now' : h < 24 ? Math.round(h) + 'h' : h < 336 ? Math.round(h / 24) + 'd' : h < 1460 ? Math.round(h / 168) + 'w' : h < 17520 ? Math.round(h / 730) + 'mo' : Math.round(h / 8760) + 'y';
  const subjectOf = n => { const w = tok(n).filter(x => !STOP.has(x) && x !== 'vs'); const k = w.filter(x => !GENERIC.has(x)); return tcase((k.length ? k : w.slice(0, 1)).join(' ') || 'Hero'); };
  function buildPrompt(p, c) {
    const style = c.style === 'custom' ? (c.custom || 'Custom style') : c.style === 'match' && !c.seed ? 'Match the look of the top videos in this niche.' : STYLE[c.style] || STYLE.match;
    const research = [];
    if ((c.bo || []).length) research.push('Breakout videos right now:\n' + c.bo.slice(0, 3).map(v => `- “${v.title}” (${num(v.views)} views${v.ratio != null ? ', ' + fx(v.ratio) + ' the channel\'s subscribers' : ''}, ${ago(v.ageH)} old)`).join('\n'));
    if ((c.pats || []).length) research.push('Title patterns used by the top videos: ' + c.pats.slice(0, 4).map(x => `${x.label} (${Math.round(x.top * 100)}%)`).join(', ') + '.');
    if ((c.kws || []).length) research.push('Hot topics: ' + c.kws.slice(0, 10).join(', ') + '.');
    if (c.seed) research.unshift(`Based on this video (stay on its theme): “${c.seed.title}” by ${c.seed.ch}, ${num(c.seed.views)} views. Keep its topic, characters and format, but make a fresh new episode, not a copy.`);
    const head = `Make a ${FMT_SPEC[c.fmt]} in the “${c.niche}” niche.\n\nSTYLE: ${style}\n\nCONCEPT: ${p.idea.name}\n${p.idea.logline}\n\nHOOK: ${p.idea.hook}\n\nBEATS:\n${p.idea.beats.map((b, i) => `${i + 1}. ${b}`).join('\n')}${(p.hookPlan || []).length ? `\n\nOPENING (${c.fmt === 'short' ? 'first 3 seconds' : 'first 60 seconds'}):\n${p.hookPlan.map((b, i) => `${i + 1}. ${b}`).join('\n')}` : ''}\n\nPACING: short lines, fast cuts, and end every beat on an open loop into the next.${p.endScreen ? `\nEND SCREEN: point to “${p.endScreen}”. No long outro.` : ''}${(p.shortsCuts || []).length ? `\n\nALSO DELIVER 3 SHORTS (9:16) cut from it:\n${p.shortsCuts.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : ''}\n\nTITLE: ${p.titles[0] || ''}\nTHUMBNAIL: text “${p.thumbText}”${(p.thumbs || [])[0] ? ` · ${p.thumbs[0].visual}` : ''}. The thumbnail shows the moment; the title explains it.${c.notes ? `\n\nCREATOR NOTES: ${c.notes}` : ''}${research.length ? `\n\nWHAT'S WORKING IN THIS NICHE (live YouTube data, ${new Date(c.scanAt || Date.now()).toLocaleDateString('en-US')}):\n${research.join('\n')}` : ''}`;
    if (c.tool === 'video') {
      const look = `${style} ${c.fmt === 'short' ? 'Vertical 9:16.' : 'Widescreen 16:9.'}`, subj = c.subject || subjectOf(c.niche);
      const shots = p.idea.beats.map((b, i) => `SHOT ${i + 1} — ${look} ${p.idea.name}. ${b.replace(/^[^·]*·\s*/, '')} Keep ${subj}'s look identical to the other shots. Natural sound effects, no text artifacts.`.slice(0, 900));
      return `${head}\n\nSHOT PROMPTS (paste one per clip, each under 900 characters):\n\n${shots.join('\n\n')}`;
    }
    const build = c.tool === 'other'
      ? `DELIVERABLES:\n1. A shot list with timings that follows the beats.\n2. The finished ${c.fmt === 'short' ? 'vertical' : 'widescreen'} video with music and sound effects.\n3. A cover frame with the thumbnail text.`
      : `WHAT TO BUILD:\n1. If you can make the hook stronger, improve it first, then lock a shot list with timings.\n2. Build the full animation at the format above, 30 fps${c.style === 'stickman' && c.tool === 'claude' ? ' (use your stickman animation skill if you have one)' : ''}.\n3. Add sound: a music bed plus a sound effect on every hit, whoosh and reveal.\n4. Export the final MP4 and a ${c.fmt === 'short' ? '9:16 cover' : '16:9 thumbnail'} with the text “${p.thumbText}”.\nUse only original characters, music and assets you're allowed to use.`;
    return head + '\n\n' + build;
  }

  /* ---------- compact summaries (MCP tools and the server) ---------- */
  function vidBrief(v) {
    return { id: v.id, url: `https://www.youtube.com/watch?v=${v.id}`, title: v.title, channel: v.ch, format: v.isShort ? 'short' : 'long',
      views: v.views, viewsPerHour: Math.round(v.vph), channelSubscribers: v.subs, viewsPerSubscriber: v.ratio != null ? +v.ratio.toFixed(1) : null,
      postedAt: v.pub, ageDays: +(v.ageH / 24).toFixed(1), durationSec: v.dur };
  }
  function summarize(scan, fmt = 'all', tzOffsetMin) {
    const A = analyze(scan, tzOffsetMin), F = A.F[fmt];
    const slot = c => ({ day: DAYS_LONG[c.d], window: blk(c.b, true), videos: c.n, speedVsMedian: +c.avg.toFixed(2) });
    return {
      niche: scan.q, windowDays: scan.days, region: scan.region, scannedAt: new Date(scan.at).toISOString(), format: fmt,
      videosAnalyzed: F.list.length, shorts: A.F.short.list.length, longform: A.F.long.list.length, medianViews: Math.round(F.mv),
      bestPostTimes: F.heat.best.map(slot), timeZone: tzOffsetMin == null ? 'UTC' : `UTC${tzOffsetMin >= 0 ? '+' : '-'}${String(Math.floor(Math.abs(tzOffsetMin) / 60)).padStart(2, '0')}:${String(Math.abs(tzOffsetMin) % 60).padStart(2, '0')}`,
      trending: F.trend.slice(0, 10).map(vidBrief), breakouts: F.bo.slice(0, 10).map(vidBrief),
      hotKeywords: A.kw.slice(0, 15).map(k => ({ keyword: k.t, videos: k.n })),
      titlePatterns: F.pats.slice(0, 6).map(p => ({ pattern: p.label, shareOfTopVideos: Math.round(p.top * 100) + '%', lift: +p.lift.toFixed(2) }))
    };
  }

  return {
    DAYS, DAYS_LONG, hr, blk, med, tcase, isoDur, clock, pct, YEAR, COST, CATS,
    norm, details, channelsInfo, scanKey, fetchScan, vidId, fetchVideoFull,
    STOP, GENERIC, tok, PATS, patterns, keywords, heat, analyze,
    STYLE, FILM_STYLES, isFilm, FMT_SPEC, PACK_SCHEMA, BRIEF_SCHEMA, BREAK_SCHEMA, NICHE_SCHEMA, ANGLES,
    IDEAS_SCHEMA, ideasPrompt, readIdeas, SCRIPT_SCHEMA, scriptPrompt, readScript, outlineScript,
    AI_TELLS, VOICE, voiceCheck, deslop, learnedBlock,
    research, scanContext, packPrompt, parseLoose, readPacks, briefData, briefPrompt, breakdownData, breakdownPrompt, nichePrompt,
    num, fx, ago, subjectOf, buildPrompt, vidBrief, summarize
  };
});
