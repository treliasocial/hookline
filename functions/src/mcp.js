/* HookLine MCP server: stateless Streamable HTTP (JSON responses), so it runs on Cloud Functions.
   AI tools (Claude, ChatGPT, Cursor, Claude Code...) sign in with OAuth or a personal token and can
   scan niches, read breakouts and post times, analyze videos, write content packs and plan posts.
   Every tool draws on the same monthly plan limits as the app. */
'use strict';
const { ApiError, scanNiche, lookupVideo, rand, loadUser, publicUser, HLE, HLPlans } = require('./core');
const AI = require('./ai');
const YouTube = require('./youtube');
const Learn = require('./learn');
const Audit = require('./audit');

const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const STATUSES = ['idea', 'scripted', 'made', 'scheduled', 'posted'];

/* ---------- time zones ---------- */
function tzOffset(tz, at = Date.now()) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(at)).map(x => [x.type, x.value]));
    return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(at / 6e4) * 6e4) / 6e4);
  } catch (e) { return null; }
}
const validTz = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; } };
// Next time (UTC ms) that falls on weekday d (Mon=0) at hour h in a zone `off` minutes ahead of UTC.
function nextAt(d, h, off, from = Date.now()) {
  const local = new Date(from + off * 6e4);
  const t = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h, 0, 0));
  t.setUTCDate(t.getUTCDate() + (d - (t.getUTCDay() + 6) % 7 + 7) % 7);
  let ms = +t - off * 6e4; if (ms <= from) ms += 7 * 864e5;
  return ms;
}
const fmtLocal = (ms, tz) => new Date(ms).toLocaleString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/* ---------- tools ---------- */
const S = (props, required = []) => ({ type: 'object', properties: props, required, additionalProperties: false });
const niche = { type: 'string', description: 'The niche as a YouTube search phrase, e.g. "stickman animation".', minLength: 2, maxLength: 80 };
const format = { type: 'string', enum: ['all', 'short', 'long'], description: 'Shorts, longform or both. Default all.' };
const days = { type: 'integer', enum: [7, 30, 90], description: 'How far back to look. Default 30.' };
const timezone = { type: 'string', description: 'IANA time zone for post times, e.g. "America/Chicago". Default UTC.' };
const RO = { readOnlyHint: true, openWorldHint: true };

const TOOLS = [
  { name: 'scan_niche', title: 'Scan a niche',
    description: 'Scan a YouTube niche with live data: up to 150 recent videos, the fastest-growing (views per hour), breakouts (views compared with the channel\'s subscribers), best days and times to post, hot keywords and winning title patterns. Uses one niche scan from the plan; the same niche again within 6 hours is free.',
    inputSchema: S({ niche, days, format, timezone, refresh: { type: 'boolean', description: 'Ignore the 6-hour cache and pull fresh data (uses a scan).' } }, ['niche']), annotations: RO },
  { name: 'get_breakouts', title: 'Breakout videos',
    description: 'Videos in a niche that beat their channel\'s size, ranked by views, views ÷ subscribers and speed. Good for finding ideas that work for small channels.',
    inputSchema: S({ niche, format, days, limit: { type: 'integer', minimum: 1, maximum: 15 } }, ['niche']), annotations: RO },
  { name: 'get_best_post_times', title: 'Best times to post',
    description: 'The posting heat map for a niche: the 3 best day and time windows, how much faster videos posted then grew than the niche median, and the next date for each window.',
    inputSchema: S({ niche, format, days, timezone }, ['niche']), annotations: RO },
  { name: 'analyze_video', title: 'Analyze a video',
    description: 'Stats, title, full description, tags, hashtags, thumbnails and category for any YouTube video or Short link. Uses one video analysis.',
    inputSchema: S({ url: { type: 'string', description: 'A YouTube or Shorts URL, or an 11-character video ID.' } }, ['url']), annotations: RO },
  { name: 'breakdown_video', title: 'AI video breakdown',
    description: 'Gemini reads a video\'s numbers and thumbnail and explains why it worked, scores the title and thumbnail, suggests SEO fixes and remix ideas. Uses one AI insight.',
    inputSchema: S({ url: { type: 'string', description: 'A YouTube or Shorts URL.' } }, ['url']), annotations: RO },
  { name: 'niche_brief', title: 'AI niche brief',
    description: 'Gemini briefs a niche from a live scan: the biggest finding, what\'s trending now with evidence, the themes driving views, title formulas, gaps nobody owns, and 4 ideas. Uses one AI insight (plus a scan if this niche wasn\'t scanned in the last 6 hours).',
    inputSchema: S({ niche, days }, ['niche']), annotations: RO },
  { name: 'generate_content_pack', title: 'Write a content pack',
    description: 'Write a ready-to-post YouTube pack from live niche data: idea, hook, first 3 or 60 seconds, beats, 3 titles, description, tags, hashtags, thumbnail text, post time and a build prompt for an AI video tool. It follows what HookLine learned: the linked channel\'s own results (pillars, title length, tag count, posting windows; pass channel_id, or it matches the niche to a linked channel) and what works across the niche from public data. Titles come ranked by the channel model\'s view forecast, and post times use the channel\'s own best windows when it has them. Writing is checked for AI-sounding phrases. Uses one AI content pack per format. Saved to the HookLine library unless save is false.',
    inputSchema: S({ niche, format: { type: 'string', enum: ['short', 'long', 'both'], description: 'Default short.' },
      channel_id: { type: 'string', description: 'The linked channel this video is for (from list_channels), so its own learning is applied. Optional.' },
      channel_topic: { type: 'string', maxLength: 120, description: 'The channel\'s one topic, so the idea stays on it.' },
      angle: { type: 'string', maxLength: 1500, description: 'The creator\'s angle or notes: characters, a twist, things to avoid, or "this video is already made, write metadata for it: ...".' },
      style: { type: 'string', enum: ['match', 'stickman', '3d', 'aivideo', 'voxel', 'asmr', 'faceless'], description: 'Visual style. Default match the niche.' },
      source_video: { type: 'string', description: 'Optional YouTube URL to build on (same theme, original characters).' },
      timezone, save: { type: 'boolean', description: 'Save to the library. Default true.' } }, ['niche']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true } },
  { name: 'list_saved_packs', title: 'List saved packs',
    description: 'The creator\'s saved content packs, newest first, with status (idea, scripted, made, scheduled, posted) and planned post time.',
    inputSchema: S({ status: { type: 'string', enum: STATUSES }, limit: { type: 'integer', minimum: 1, maximum: 50 } }), annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'get_saved_pack', title: 'Open a saved pack',
    description: 'Everything in one saved pack: idea, hook, beats, titles, description, tags, hashtags, thumbnail, post time and build prompt.',
    inputSchema: S({ id: { type: 'string' } }, ['id']), annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'update_pack', title: 'Update a pack in the planner',
    description: 'Move a saved pack through the planner: change its status (idea, scripted, made, scheduled = uploaded and scheduled on YouTube, posted), set or clear its planned post time, or add a note.',
    inputSchema: S({ id: { type: 'string' }, status: { type: 'string', enum: STATUSES }, post_at: { type: ['string', 'null'], description: 'ISO 8601 date and time, or null to clear.' }, note: { type: 'string', maxLength: 500 } }, ['id']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: 'list_channels', title: 'Linked YouTube channels',
    description: 'The YouTube channels linked to this HookLine account, with subscribers, views and video counts.',
    inputSchema: S({}), annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'get_channel_stats', title: 'Channel stats and uploads',
    description: 'For one linked channel: the last 28 days (views, watch time, subscribers gained and lost, average view length, views per day) and the 20 most recent uploads, including scheduled ones with their post time.',
    inputSchema: S({ channel_id: { type: 'string', description: 'From list_channels. Leave out to use the first linked channel.' }, refresh: { type: 'boolean', description: 'Skip the 3-hour cache.' } }), annotations: RO },
  { name: 'get_channel_insights', title: 'What HookLine learned about a channel, and today\'s ideas',
    description: 'Start here before planning, writing or scheduling for a linked channel. Returns the playbook HookLine learned from the channel\'s own results: rules to follow (which pillars to lean into, title length, tag count, posting windows learned separately for Shorts and longform (each window has a format), a mix for the next 5 uploads with one test slot), how its recent uploads did on real metrics (worked or not, why, against the model\'s forecast), the model\'s accuracy, and what works across the niche from public data. Also the raw profile (pillars with rising or cooling trends, drivers, best windows, formats, rhythm, breakouts) and today\'s 3 ideas with view forecasts. The channel\'s learning is private to this account.',
    inputSchema: S({ channel_id: { type: 'string', description: 'From list_channels. Leave out to use the first linked channel.' }, relearn: { type: 'boolean', description: 'Re-read the channel now (latest uploads and analytics) and retrain before answering. HookLine also relearns every channel daily.' } }), annotations: RO },
  { name: 'check_channel_setup', title: 'Check a channel\'s settings and playlists for gaps',
    description: 'Runs (or returns today\'s) HookLine channel setup check for a linked channel: a score, what is missing in the channel settings, playlists and uploads, and the fixes HookLine wrote. Fixes are applied from the HookLine app. A new check uses one AI brief.',
    inputSchema: S({ channel_id: { type: 'string', description: 'From list_channels. Leave out to use the first linked channel.' } }), annotations: RO },
  { name: 'suggest_video_metadata', title: 'AI title, description and tag suggestions',
    description: 'For a video on a linked channel: scans what is trending and breaking out in its niche right now and returns 3 better titles (with the research reason for each), a description, tags, hashtags, a category and packaging tips. Uses one AI brief; the niche scan is free if that niche was already scanned today. Changes nothing on YouTube.',
    inputSchema: S({ channel_id: { type: 'string', description: 'From list_channels.' }, video_id: { type: 'string', description: 'The 11-character YouTube video id (get_channel_stats lists recent ones).' }, niche: { type: 'string', description: 'Optional. Leave out and HookLine works it out from the video.' } }, ['channel_id', 'video_id']), annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'update_video_details', title: 'Edit a video on YouTube',
    description: 'Changes a video on a linked channel: title, description, tags, category, playlists, visibility, or its post time. Only the fields you send change, and a scheduled time stays unless you send publish_at. Send publish_at null to take the scheduled time off (the video stays private); to publish now, send privacy "public" with publish_at null. Ask the user before calling this; it edits the live video.',
    inputSchema: S({ channel_id: { type: 'string' }, video_id: { type: 'string' }, title: { type: 'string', description: 'Up to 100 characters.' }, description: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } },
      category_id: { type: 'string', description: 'YouTube category id, e.g. "1" Film & Animation, "20" Gaming, "24" Entertainment.' }, playlists: { type: 'array', items: { type: 'string' }, description: 'Playlist ids the video should be in (replaces the current set).' },
      privacy: { type: 'string', enum: ['private', 'unlisted', 'public'], description: 'Visibility. A video with a scheduled time stays private until then.' },
      publish_at: { type: ['string', 'null'], description: 'ISO time to schedule a private video (at least 10 minutes ahead), or null to remove the scheduled time.' } }, ['channel_id', 'video_id']), annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true } },
  { name: 'upload_video', title: 'Upload a video to YouTube',
    description: 'Uploads a finished video to a linked channel through HookLine\'s uploader, with its title, description, tags, category and post time. This call opens the upload and returns upload_url: send the file bytes there yourself with HTTP PUT (see how_to_send), then call finish_video_upload. The video goes up private unless you set privacy or publish_at; with publish_at it goes public at that time, so confirm the time with the user. Uses one YouTube upload from the plan. Needs a client that can send a file over HTTPS, such as a code sandbox with curl.',
    inputSchema: S({ channel_id: { type: 'string', description: 'From list_channels. Leave out to use the first linked channel.' },
      file_size: { type: 'integer', minimum: 1, description: 'The video file\'s size in bytes.' }, mime_type: { type: 'string', description: 'The file\'s type. Default video/mp4.' },
      title: { type: 'string', maxLength: 100 }, description: { type: 'string', description: 'Up to 5,000 bytes. No < or >.' }, tags: { type: 'array', items: { type: 'string' }, description: 'Up to 500 characters in total.' },
      category_id: { type: 'string', description: 'YouTube category id. Default "1" Film & Animation.' },
      privacy: { type: 'string', enum: ['private', 'unlisted', 'public'], description: 'Default private.' },
      publish_at: { type: 'string', description: 'ISO time to go public, at least 10 minutes ahead and within a year. The video stays private until then.' },
      made_for_kids: { type: 'boolean', description: 'Default false.' },
      synthetic_media: { type: 'boolean', description: 'True for realistic altered or AI-made footage that viewers could take for a real event (YouTube\'s altered-content label). False for obvious animation.' },
      pack_id: { type: 'string', description: 'The saved pack this video was made from. finish_video_upload moves it to scheduled or posted.' } }, ['file_size', 'title']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true } },
  { name: 'finish_video_upload', title: 'Finish a YouTube upload',
    description: 'Finishes an upload started with upload_video: checks that the video landed on the channel, returns its links, visibility and post time, and moves its saved pack (if any) to scheduled or posted. Leave out video_id and HookLine asks YouTube how much of the file it has; if it isn\'t all there yet, you get the bytes received and the upload_url again so you can resume.',
    inputSchema: S({ upload_id: { type: 'string', description: 'From upload_video.' }, video_id: { type: 'string', description: 'Optional: the id in YouTube\'s answer to the last PUT.' } }, ['upload_id']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true } },
  { name: 'set_video_thumbnail', title: 'Set a video\'s thumbnail',
    description: 'Sets a custom thumbnail (JPG or PNG under 2 MB) on a video of a linked channel, replacing the current one. Returns upload_url: send the image bytes there yourself with HTTP PUT (see how_to_send) and YouTube applies it. Custom thumbnails need a verified channel. For Shorts, the Shorts feed may still show the frame picked in the YouTube app.',
    inputSchema: S({ channel_id: { type: 'string', description: 'From list_channels. Leave out to use the first linked channel.' }, video_id: { type: 'string' },
      file_size: { type: 'integer', minimum: 1, maximum: 2097152, description: 'The image file\'s size in bytes.' }, mime_type: { type: 'string', enum: ['image/jpeg', 'image/png'], description: 'Default image/jpeg.' } }, ['video_id', 'file_size']),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true } },
  { name: 'get_usage', title: 'Plan and usage',
    description: 'The HookLine plan, this month\'s limits and how much is left.',
    inputSchema: S({}), annotations: { readOnlyHint: true, openWorldHint: false } }
];

function packSummary(p) {
  return { id: p.id, idea: p.idea && p.idea.name, format: p.fmt, niche: p.niche, status: p.status || 'idea', postAt: p.postAt ? new Date(p.postAt).toISOString() : null, title: (p.titles || [])[0] || '', savedAt: new Date(p.at).toISOString() };
}
function packFull(p) {
  const { seed, ...rest } = p;
  return { ...rest, postAt: p.postAt ? new Date(p.postAt).toISOString() : null, savedAt: new Date(p.at).toISOString(), source: seed ? { title: seed.title, channel: seed.ch, url: 'https://www.youtube.com/watch?v=' + seed.id } : null };
}

async function channelOf(deps, user, id) {
  if (id) return id;
  const r = await YouTube.list(deps, user);
  if (!r.channels.length) throw new ApiError(404, 'notfound', `No YouTube channel is linked yet. Link one at ${deps.env.APP_URL}#channels`);
  return r.channels[0].id;
}

async function getScan(deps, user, a) {
  return (await scanNiche(deps, user, { q: a.niche, days: a.days || 30, region: user.region || 'US', lang: user.lang || 'en', force: !!a.refresh })).scan;
}

const HANDLERS = {
  async scan_niche(deps, user, a) {
    const tz = a.timezone && validTz(a.timezone) ? a.timezone : 'UTC', scan = await getScan(deps, user, a);
    return HLE.summarize(scan, a.format || 'all', tzOffset(tz));
  },
  async get_breakouts(deps, user, a) {
    const scan = await getScan(deps, user, a), A = HLE.analyze(scan), f = a.format || 'all', n = a.limit || 10;
    const pick = k => A.F[k].bo.slice(0, n).map(HLE.vidBrief);
    return { niche: scan.q, windowDays: scan.days, note: 'viewsPerSubscriber = views ÷ channel subscribers. Above 1.5 means the video beat the channel\'s size.', ...(f === 'all' ? { shorts: pick('short'), longform: pick('long') } : { [f === 'short' ? 'shorts' : 'longform']: pick(f) }) };
  },
  async get_best_post_times(deps, user, a) {
    const tz = a.timezone && validTz(a.timezone) ? a.timezone : 'UTC', off = tzOffset(tz) || 0;
    const scan = await getScan(deps, user, a), F = HLE.analyze(scan, off).F[a.format || 'all'];
    return { niche: scan.q, timeZone: tz, videosAnalyzed: F.heat.n,
      best: F.heat.best.map(c => ({ day: HLE.DAYS_LONG[c.d], window: HLE.blk(c.b, true), speedVsMedian: +c.avg.toFixed(2), videos: c.n, next: fmtLocal(nextAt(c.d, c.b * 3, off), tz) })),
      byDay: HLE.DAYS_LONG.map((d, i) => { const x = F.heat.days[i]; return { day: d, videos: x ? x.n : 0, speedVsMedian: x ? +(x.s / x.n).toFixed(2) : null }; }) };
  },
  async analyze_video(deps, user, a) {
    const v = await lookupVideo(deps, user, a.url);
    return { ...HLE.vidBrief(v), likes: v.likes, comments: v.comments, engagementRate: HLE.pct(v.eng), category: HLE.CATS[v.cat] || null, description: v.desc, tags: v.tags,
      hashtags: [...new Set((v.desc.match(/#[\p{L}\p{N}_]+/gu) || []))], thumbnails: v.thumbs, captions: v.caption, definition: v.def, madeForKids: v.kids, topics: v.topics,
      titlePatterns: HLE.PATS.filter(([, re]) => re.test(v.title)).map(p => p[2]) };
  },
  async breakdown_video(deps, user, a) {
    const v = await lookupVideo(deps, user, a.url, { chargeMeter: null });
    const r = await AI.breakdown(deps, user, v);
    return { video: HLE.vidBrief(v), ...r.breakdown };
  },
  async niche_brief(deps, user, a) {
    const scan = await getScan(deps, user, a);
    const r = await AI.brief(deps, user, HLE.briefData(scan));
    return { niche: scan.q, scannedAt: new Date(scan.at).toISOString(), ...r.brief };
  },
  async generate_content_pack(deps, user, a) {
    const tz = a.timezone && validTz(a.timezone) ? a.timezone : (user.tz && validTz(user.tz) ? user.tz : 'UTC'), off = tzOffset(tz) || 0;
    const scan = await getScan(deps, user, a);
    let seed = null;
    if (a.source_video) {
      const v = await lookupVideo(deps, user, a.source_video, { chargeMeter: null });
      seed = { id: v.id, title: v.title, ch: v.ch, thumb: v.thumb, tags: (v.tags || []).slice(0, 80), hashtags: [...new Set(((v.title || '') + ' ' + (v.desc || '')).match(/#[\p{L}\p{N}_]+/gu) || [])].slice(0, 15), views: v.views, ratio: v.ratio, isShort: v.isShort, desc: (v.desc || '').slice(0, 1500) };
    }
    const fmts = a.format === 'both' ? ['short', 'long'] : [a.format === 'long' ? 'long' : 'short'];
    const opts = { niche: scan.q, chan: a.channel_topic || scan.q, notes: a.angle || '', style: a.style || 'match', seed, tool: 'claude' };
    const ctxs = fmts.map(f => HLE.scanContext(scan, f, opts));
    const pastDocs = deps.store.list('userdata/' + user.uid + '/packs', { limit: 15, orderBy: ['at', 'desc'] });
    const past = (await pastDocs).filter(p => (p.niche || '').toLowerCase() === scan.q.toLowerCase()).map(p => p.idea && p.idea.name).filter(Boolean);
    const r = await AI.packs(deps, user, { ctxs, past, channel: a.channel_id });
    const at = deps.now || Date.now(), out = [];
    // The channel's own best windows (learned from its uploads, in its time zone) come before the niche's.
    let pr = null;
    if (r.learned && r.learned.channelId) { try { pr = await deps.store.get(Learn.pkey(user.uid, r.learned.channelId)); } catch (e) { pr = null; } }
    for (const c of ctxs) {
      const g = r.packs.find(p => p.format === c.fmt) || r.packs[ctxs.indexOf(c)] || r.packs[0];
      // The channel's own windows for THIS format come first (older profiles without the split only add niche windows).
      const ooff = tzOffset((pr && pr.tz) || user.tz || tz) || 0;
      const own = ((pr && pr.bestBy && pr.bestBy[c.fmt]) || []).filter(b => b.mult >= 1.1).map(b => ({ d: b.d, b: b.b, avg: b.mult, n: b.n, mine: true, at: nextAt(b.d, b.b * 3, ooff, at) }));
      const slots = [...own, ...c.slots.map(s => ({ ...s, at: nextAt(s.d, s.b * 3, off, at) }))].slice(0, 5);
      const best = slots.map(s => ({ label: `${HLE.DAYS[s.d]} ${HLE.blk(s.b, true)}${s.mine ? ' (your channel)' : ''}`, next: fmtLocal(s.at, tz), avg: s.avg, n: s.n, source: s.mine ? 'channel' : 'niche' }));
      const first = slots[0];
      const p = { id: at + '-' + c.fmt + '-' + rand(3), at, niche: scan.q, fmt: c.fmt, style: c.style, tool: 'claude', mode: 'gemini', model: r.model,
        seed: seed ? { id: seed.id, title: seed.title, ch: seed.ch, thumb: seed.thumb } : null, chan: c.chan, n: c.n, tz,
        idea: g.idea, titles: g.titles, description: g.description, tags: g.tags, hashtags: g.hashtags, thumbText: g.thumbText, trendTag: g.trendTag, trend: g.trend,
        onNiche: g.onNiche, nicheNote: g.nicheNote, hookPlan: g.hookPlan, thumbs: g.thumbs, endScreen: g.endScreen, shortsCuts: c.fmt === 'long' ? g.shortsCuts : [],
        times: best, slot: first ? { when: fmtLocal(first.at, tz), label: `${HLE.DAYS[first.d]} ${HLE.blk(first.b, true)}`, avg: first.avg, n: first.n, source: first.mine ? 'channel' : 'niche' } : null,
        postAt: first ? first.at : null, status: 'idea', source: 'connector', forecast: g.forecast || null, learned: g.learned || null, nicheLearning: g.nicheLearning || null };
      p.ch = (g.learned && g.learned.channelId) || null; // the channel it was written for
      p.prompt = HLE.buildPrompt(p, c);
      if (a.save !== false) await deps.store.set(`userdata/${user.uid}/packs/${p.id}`, p);
      out.push(packFull(p));
    }
    return { saved: a.save !== false, timeZone: tz, packs: out };
  },
  async list_saved_packs(deps, user, a) {
    const all = await deps.store.list('userdata/' + user.uid + '/packs', { limit: a.status ? 200 : (a.limit || 20), orderBy: ['at', 'desc'] });
    return { packs: all.filter(p => !a.status || (p.status || 'idea') === a.status).slice(0, a.limit || 20).map(packSummary) };
  },
  async get_saved_pack(deps, user, a) {
    const p = await deps.store.get(`userdata/${user.uid}/packs/${String(a.id).replace(/\//g, '')}`);
    if (!p) throw new ApiError(404, 'notfound', 'No saved pack with that id. Use list_saved_packs to see ids.');
    return packFull(p);
  },
  async update_pack(deps, user, a) {
    const path = `userdata/${user.uid}/packs/${String(a.id).replace(/\//g, '')}`, p = await deps.store.get(path);
    if (!p) throw new ApiError(404, 'notfound', 'No saved pack with that id.');
    const patch = {};
    if (a.status) patch.status = a.status;
    if (a.post_at === null) patch.postAt = null;
    else if (a.post_at) { const t = Date.parse(a.post_at); if (isNaN(t)) throw new ApiError(400, 'input', 'post_at must be an ISO 8601 date and time.'); patch.postAt = t; }
    if (a.note) patch.notes = [...(p.notes || []), { at: deps.now || Date.now(), text: a.note }].slice(-20);
    await deps.store.set(path, patch, { merge: true });
    return packSummary({ ...p, ...patch });
  },
  async list_channels(deps, user) {
    const r = await YouTube.list(deps, user);
    return { channels: r.channels, limit: r.max, link_more: r.channels.length < r.max ? `Link channels at ${deps.env.APP_URL}#channels` : undefined };
  },
  async get_channel_stats(deps, user, a) {
    let id = a.channel_id;
    if (!id) { const r = await YouTube.list(deps, user); if (!r.channels.length) throw new ApiError(404, 'notfound', `No YouTube channel is linked yet. Link one at ${deps.env.APP_URL}#channels`); id = r.channels[0].id; }
    const o = await YouTube.overview(deps, user, id, { fresh: !!a.refresh });
    return { channel: o.channel, last28Days: o.analytics, uploads: o.videos.map(v => ({ id: v.id, title: v.title, privacy: v.privacy, scheduledFor: v.publishAt, publishedAt: v.privacy === 'public' ? v.publishedAt : null, views: v.views, likes: v.likes, comments: v.comments, short: v.isShort, url: 'https://youtu.be/' + v.id })) };
  },
  async get_channel_insights(deps, user, a) {
    let id = a.channel_id;
    if (!id) { const r = await YouTube.list(deps, user); if (!r.channels.length) throw new ApiError(404, 'notfound', `No YouTube channel is linked yet. Link one at ${deps.env.APP_URL}#channels`); id = r.channels[0].id; }
    const { profile, daily, playbook } = await Learn.insights(deps, user, id, { refresh: !!a.relearn });
    const g = await require('./globalml').forNiche(deps, { niche: profile.niche, cat: profile.cat });
    const { history, model, trends, accHist, recent, track, ...rest } = profile;
    return { playbook, nicheLearning: { niche: g.niche, category: g.cat, note: 'Learned from public YouTube videos by all creators in the last 30 days. No channel data from any account goes into it.' },
      ...rest, learnedAt: new Date(profile.at).toISOString(), timeZone: profile.tz || user.tz || null, today: { focus: daily.focus, ideas: daily.ideas } };
  },
  async check_channel_setup(deps, user, a) {
    let id = a.channel_id;
    if (!id) { const r = await YouTube.list(deps, user); if (!r.channels.length) throw new ApiError(404, 'notfound', `No YouTube channel is linked yet. Link one at ${deps.env.APP_URL}#channels`); id = r.channels[0].id; }
    const d = await Audit.audit(deps, user, id);
    return { score: d.score, summary: d.summary, findings: d.findings.map(f => ({ area: f.area, priority: f.sev, problem: f.title, why: f.detail })), fixes: d.fixes.map(f => ({ fix: f.label, applied: f.done, value: f.value || undefined })), applyIn: `${deps.env.APP_URL}#channels` };
  },
  async suggest_video_metadata(deps, user, a) { return YouTube.optimize(deps, user, a.channel_id, a.video_id, { niche: a.niche }); },
  async update_video_details(deps, user, a) {
    const b = {}; for (const [k, f] of [['title', 'title'], ['description', 'description'], ['tags', 'tags'], ['category_id', 'categoryId'], ['playlists', 'playlists'], ['privacy', 'privacy'], ['publish_at', 'publishAt']]) if (a[k] != null) b[f] = a[k];
    if (a.publish_at === null) b.publishAt = null; // takes the scheduled time off
    const r = await YouTube.updateVideo(deps, user, a.channel_id, a.video_id, b);
    return { ok: true, video: { id: r.video.id, title: r.video.title, privacy: r.video.privacy, scheduledFor: r.video.publishAt, categoryId: r.video.categoryId, tags: r.video.tags, url: 'https://youtu.be/' + r.video.id } };
  },
  // Uploads: HookLine opens a YouTube resumable session (one upload from the plan) and the AI tool sends the
  // bytes straight to YouTube, the same way the app's uploader does from the browser.
  async upload_video(deps, user, a) {
    const id = await channelOf(deps, user, a.channel_id);
    const r = await YouTube.startUpload(deps, user, id, { title: a.title, description: a.description, tags: a.tags, categoryId: a.category_id, privacy: a.privacy, publishAt: a.publish_at,
      madeForKids: a.made_for_kids, synthetic: a.synthetic_media, size: a.file_size, mime: a.mime_type || 'video/mp4', packId: a.pack_id }, null);
    return { upload_id: r.uploadId, upload_url: r.uploadUrl, channel_id: id, privacy: r.privacy, publishAt: r.publishAt, totalBytes: Math.floor(+a.file_size), chunkSize: r.chunk,
      how_to_send: [
        `PUT the whole file to upload_url in one request: curl -X PUT -H "Content-Type: ${a.mime_type || 'video/mp4'}" -T VIDEO_FILE "UPLOAD_URL". Or send parts of chunkSize bytes with Content-Range: bytes START-END/${Math.floor(+a.file_size)}; YouTube answers 308 until the last part.`,
        'The last answer is JSON with the new video\'s id. Then call finish_video_upload with upload_id (and video_id).',
        'If the connection drops, call finish_video_upload without video_id to see how many bytes YouTube has, and resume from there. The upload link stays open for about a week.'] };
  },
  async finish_video_upload(deps, user, a) {
    const u = await YouTube.getUpload(deps.store, user.uid, a.upload_id);
    let videoId = a.video_id || u.videoId;
    if (!videoId) {
      const s = await YouTube.relayChunk(deps, user, a.upload_id, null, `bytes */${u.size}`);
      if (!s.done) {
        const m = /bytes=0-(\d+)/.exec(s.range || ''), got = m ? +m[1] + 1 : 0;
        return { done: false, upload_id: a.upload_id, upload_url: u.session, bytesReceived: got, totalBytes: u.size,
          next: got ? `PUT the rest (bytes ${got} to ${u.size - 1}) to upload_url with Content-Range: bytes ${got}-${u.size - 1}/${u.size}, then call finish_video_upload again.` : 'YouTube has none of the file yet. PUT it to upload_url, then call finish_video_upload again.' };
      }
      videoId = s.videoId;
    }
    const r = await YouTube.finishUpload(deps, user, a.upload_id, { videoId });
    let pack = null;
    if (u.packId) {
      const path = `userdata/${user.uid}/packs/${String(u.packId).replace(/\//g, '')}`, p = await deps.store.get(path);
      if (p) {
        const status = r.publishAt ? 'scheduled' : r.privacy === 'public' ? 'posted' : 'made';
        const patch = { status, postAt: r.publishAt ? Date.parse(r.publishAt) : status === 'posted' ? (deps.now || Date.now()) : (p.postAt || null), youtube: { videoId, channelId: r.channelId, publishAt: r.publishAt || null } };
        await deps.store.set(path, patch, { merge: true });
        pack = packSummary({ ...p, ...patch });
      }
    }
    return { done: true, videoId: r.videoId, channel_id: r.channelId, url: r.url, studioUrl: r.studioUrl, privacy: r.privacy, publishAt: r.publishAt || null, pack };
  },
  async set_video_thumbnail(deps, user, a) {
    const id = await channelOf(deps, user, a.channel_id), mime = a.mime_type || 'image/jpeg';
    const r = await YouTube.startThumbnail(deps, user, id, a.video_id, { size: a.file_size, mime });
    return { video_id: r.videoId, upload_url: r.uploadUrl, maxBytes: r.maxBytes,
      how_to_send: [`PUT the image to upload_url: curl -X PUT -H "Content-Type: ${mime}" -T IMAGE_FILE "UPLOAD_URL". A 200 answer listing the thumbnail sizes means it is set.`,
        'A 403 answer means the channel needs verification for custom thumbnails (youtube.com/verify).'] };
  },
  async get_usage(deps, user) {
    const usage = await deps.store.get('usage/' + user.uid);
    const me = publicUser(user, usage, deps.now || Date.now());
    return { plan: me.planName, month: me.month, today: me.day, meters: Object.fromEntries(Object.keys(HLPlans.METERS).map(k => [k, { label: HLPlans.METERS[k].label, per: me.periods[k], used: me.used[k], limit: me.limits[k], left: me.limits[k] == null ? 'unlimited' : Math.max(0, me.limits[k] - me.used[k]) }])), upgrade: deps.env.APP_URL + '#plans' };
  }
};

/* ---------- JSON-RPC ---------- */
const rpcErr = (id, code, message, data) => ({ jsonrpc: '2.0', id: id == null ? null : id, error: { code, message, ...(data ? { data } : {}) } });
async function handleOne(deps, ident, msg) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcErr(msg && msg.id, -32600, 'Invalid request');
  const isNote = !('id' in msg);
  const ok = result => isNote ? null : { jsonrpc: '2.0', id: msg.id, result };
  switch (msg.method) {
    case 'initialize': {
      const want = msg.params && msg.params.protocolVersion;
      return ok({ protocolVersion: PROTOCOLS.includes(want) ? want : PROTOCOLS[0], capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'hookline', title: 'HookLine', version: '2.0.0', websiteUrl: deps.env.APP_URL },
        instructions: 'HookLine is a YouTube research desk. Start with scan_niche or get_breakouts for live niche data, use get_best_post_times for when to post, and generate_content_pack to write a ready-to-post pack (saved to the creator\'s HookLine library and planner). To post a finished video, call upload_video, PUT the file to the upload_url it returns, then finish_video_upload; set_video_thumbnail sets its cover and update_video_details edits or reschedules it. Calls draw on the creator\'s monthly HookLine plan; get_usage shows what is left.' });
    }
    case 'notifications/initialized': case 'notifications/cancelled': return null;
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'tools/call': {
      const name = msg.params && msg.params.name, args = (msg.params && msg.params.arguments) || {};
      const h = HANDLERS[name];
      if (!h) return rpcErr(msg.id, -32602, 'Unknown tool: ' + name);
      try {
        const user = await loadUser(deps.store, ident.uid, {}, { sampleOn: require('./billing').sampleOn(deps) });
        const result = await h(deps, user, args);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result });
      } catch (e) {
        const text = e instanceof ApiError
          ? (e.code === 'limit' ? `${e.message} Upgrade at ${deps.env.APP_URL}#plans to keep going.` : e.message)
          : 'HookLine hit an error: ' + (e.message || e);
        if (!(e instanceof ApiError)) console.error('mcp tool error', name, e);
        return ok({ content: [{ type: 'text', text }], isError: true });
      }
    }
    default:
      return isNote ? null : rpcErr(msg.id, -32601, 'Method not found: ' + msg.method);
  }
}
async function handle(deps, ident, body) {
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(m => handleOne(deps, ident, m)))).filter(Boolean);
    return out.length ? out : null;
  }
  return handleOne(deps, ident, body);
}

module.exports = { handle, TOOLS, HANDLERS, tzOffset, nextAt, PROTOCOLS };
