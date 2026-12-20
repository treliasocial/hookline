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
    description: 'Write a ready-to-post YouTube pack from live niche data: idea, hook, first 3 or 60 seconds, beats, 3 titles, description, tags, hashtags, thumbnail text, post time and a build prompt for an AI video tool. Uses one AI content pack per format. Saved to the HookLine library unless save is false.',
    inputSchema: S({ niche, format: { type: 'string', enum: ['short', 'long', 'both'], description: 'Default short.' },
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
    description: 'For a linked channel: its niche and content focus, content pillars with how each performs, what drives views on this channel (learned from its own videos), best posting windows, Shorts vs longform, upload rhythm, breakout videos, and today\'s 3 video ideas with the evidence behind each.',
    inputSchema: S({ channel_id: { type: 'string', description: 'From list_channels. Leave out to use the first linked channel.' } }), annotations: RO },
  { name: 'check_channel_setup', title: 'Check a channel\'s settings and playlists for gaps',
    description: 'Runs (or returns today\'s) HookLine channel setup check for a linked channel: a score, what is missing in the channel settings, playlists and uploads, and the fixes HookLine wrote. Fixes are applied from the HookLine app. A new check uses one AI brief.',
    inputSchema: S({ channel_id: { type: 'string', description: 'From list_channels. Leave out to use the first linked channel.' } }), annotations: RO },
  { name: 'suggest_video_metadata', title: 'AI title, description and tag suggestions',
    description: 'For a video on a linked channel: scans what is trending and breaking out in its niche right now and returns 3 better titles (with the research reason for each), a description, tags, hashtags, a category and packaging tips. Uses one AI brief; the niche scan is free if that niche was already scanned today. Changes nothing on YouTube.',
    inputSchema: S({ channel_id: { type: 'string', description: 'From list_channels.' }, video_id: { type: 'string', description: 'The 11-character YouTube video id (get_channel_stats lists recent ones).' }, niche: { type: 'string', description: 'Optional. Leave out and HookLine works it out from the video.' } }, ['channel_id', 'video_id']), annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'update_video_details', title: 'Edit a video on YouTube',
    description: 'Changes a video on a linked channel: title, description, tags, category, playlists, or its post time. Only the fields you send change. Ask the user before calling this; it edits the live video.',
    inputSchema: S({ channel_id: { type: 'string' }, video_id: { type: 'string' }, title: { type: 'string', description: 'Up to 100 characters.' }, description: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } },
      category_id: { type: 'string', description: 'YouTube category id, e.g. "1" Film & Animation, "20" Gaming, "24" Entertainment.' }, playlists: { type: 'array', items: { type: 'string' }, description: 'Playlist ids the video should be in (replaces the current set).' },
      publish_at: { type: 'string', description: 'ISO time to schedule a private video.' } }, ['channel_id', 'video_id']), annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true } },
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
    const r = await AI.packs(deps, user, { ctxs, past });
    const at = deps.now || Date.now(), out = [];
    for (const c of ctxs) {
      const g = r.packs.find(p => p.format === c.fmt) || r.packs[ctxs.indexOf(c)] || r.packs[0];
      const best = c.slots.map(s => ({ label: `${HLE.DAYS[s.d]} ${HLE.blk(s.b, true)}`, next: fmtLocal(nextAt(s.d, s.b * 3, off, at), tz), avg: s.avg, n: s.n }));
      const first = c.slots[0];
      const p = { id: at + '-' + c.fmt + '-' + rand(3), at, niche: scan.q, fmt: c.fmt, style: c.style, tool: 'claude', mode: 'gemini', model: r.model,
        seed: seed ? { id: seed.id, title: seed.title, ch: seed.ch, thumb: seed.thumb } : null, chan: c.chan, n: c.n, tz,
        idea: g.idea, titles: g.titles, description: g.description, tags: g.tags, hashtags: g.hashtags, thumbText: g.thumbText, trendTag: g.trendTag, trend: g.trend,
        onNiche: g.onNiche, nicheNote: g.nicheNote, hookPlan: g.hookPlan, thumbs: g.thumbs, endScreen: g.endScreen, shortsCuts: c.fmt === 'long' ? g.shortsCuts : [],
        times: best, slot: first ? { when: fmtLocal(nextAt(first.d, first.b * 3, off, at), tz), label: `${HLE.DAYS[first.d]} ${HLE.blk(first.b, true)}`, avg: first.avg, n: first.n } : null,
        postAt: first ? nextAt(first.d, first.b * 3, off, at) : null, status: 'idea', source: 'connector' };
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
    const { profile, daily } = await Learn.insights(deps, user, id);
    return { ...profile, history: undefined, today: { focus: daily.focus, ideas: daily.ideas } };
  },
  async check_channel_setup(deps, user, a) {
    let id = a.channel_id;
    if (!id) { const r = await YouTube.list(deps, user); if (!r.channels.length) throw new ApiError(404, 'notfound', `No YouTube channel is linked yet. Link one at ${deps.env.APP_URL}#channels`); id = r.channels[0].id; }
    const d = await Audit.audit(deps, user, id);
    return { score: d.score, summary: d.summary, findings: d.findings.map(f => ({ area: f.area, priority: f.sev, problem: f.title, why: f.detail })), fixes: d.fixes.map(f => ({ fix: f.label, applied: f.done, value: f.value || undefined })), applyIn: `${deps.env.APP_URL}#channels` };
  },
  async suggest_video_metadata(deps, user, a) { return YouTube.optimize(deps, user, a.channel_id, a.video_id, { niche: a.niche }); },
  async update_video_details(deps, user, a) {
    const b = {}; for (const [k, f] of [['title', 'title'], ['description', 'description'], ['tags', 'tags'], ['category_id', 'categoryId'], ['playlists', 'playlists'], ['publish_at', 'publishAt']]) if (a[k] != null) b[f] = a[k];
    const r = await YouTube.updateVideo(deps, user, a.channel_id, a.video_id, b);
    return { ok: true, video: { id: r.video.id, title: r.video.title, privacy: r.video.privacy, scheduledFor: r.video.publishAt, categoryId: r.video.categoryId, tags: r.video.tags, url: 'https://youtu.be/' + r.video.id } };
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
        instructions: 'HookLine is a YouTube research desk. Start with scan_niche or get_breakouts for live niche data, use get_best_post_times for when to post, and generate_content_pack to write a ready-to-post pack (saved to the creator\'s HookLine library and planner). Calls draw on the creator\'s monthly HookLine plan; get_usage shows what is left.' });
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
