/* Fakes for YouTube, Gemini and Stripe used by the tests and the local dev server. */
'use strict';
let ytCalls = 0, geminiCalls = 0;
const J = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...headers } });
const vid = i => ({ id: ('vid' + i + 'xxxxxxxxxxx').slice(0, 11), snippet: { title: ['Stickman vs Giant Robot', 'I Survived 100 Days', 'POV: Your Drawing Comes Alive', 'Stickman vs Evil Clone (Rematch)'][i % 4] + ' ' + i, description: 'desc #stickman', tags: ['stickman', 'stickman animation', 'robot fight'], channelTitle: 'Chan ' + (i % 5), channelId: 'ch' + (i % 5), publishedAt: new Date(Date.now() - (i + 1) * 9 * 36e5).toISOString(), categoryId: '1', liveBroadcastContent: 'none', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/x/mq.jpg' }, high: { url: 'https://i.ytimg.com/vi/x/hq.jpg', width: 480, height: 360 } } },
  statistics: { viewCount: String(1000 * (i + 3) ** 2), likeCount: '100', commentCount: '10' }, contentDetails: { duration: i % 3 ? 'PT40S' : 'PT8M10S', caption: 'false', definition: 'hd' }, player: { embedWidth: i % 3 ? '200' : '480', embedHeight: i % 3 ? '356' : '270' }, status: { madeForKids: false } });
const PACK = f => ({ format: f, trendTag: 'TREND', trend: 'Rides "Stickman vs Giant Robot"', onNiche: true, nicheNote: 'On topic', idea: { name: 'Robot Rematch ' + f, logline: 'A rematch.', hook: 'Freeze frame.', beats: ['0-2s hook', '2-8s setup'] }, hookPlan: ['0-1s payoff'], titles: ['Stickman vs ROBOT (Rematch)', 'Get ready for the 10 round stickman robot fight of the century that nobody saw coming', 'C 3 rounds', 'D', 'E 5 rounds', 'F'], thumbnails: [{ visual: 'pointing', text: 'WHO WINS' }], thumbText: 'WHO WINS', description: 'Get ready to dive into an epic journey — the rematch!! #a #b #c', tags: ['stickman 2026'], hashtags: ['#a', '#b', '#c'], endScreen: 'Part 2', shortsCuts: [] });
// Google sign-in and a channel owner's YouTube, for the channel-linking tests.
const G = { scope: 'https://www.googleapis.com/auth/youtube https://www.googleapis.com/auth/yt-analytics.readonly', dead: new Set(), revoked: [], channel: 'UCredlion0000000000000a', uploads: {}, thumbs: 0, updates: 0, origin: null, nochannel: false, pl: new Set(['PLseries|own1vvvvvvv']), chPut: null, plPut: [], extra: [], prompts: [],
  lists: [{ id: 'PLseries', title: 'Robot Uprising', description: '', privacy: 'public', count: 3 }, { id: 'PLshorts', title: 'Shorts', description: '', privacy: 'private', count: 9 }] };
const ownChannel = id => ({ id, snippet: { title: id.endsWith('b') ? 'Second Channel' : 'RedLion Animations', customUrl: '@redlion', thumbnails: { medium: { url: 'https://yt3.ggpht.com/x' } } }, statistics: { subscriberCount: '1240', viewCount: '98000', videoCount: '41', hiddenSubscriberCount: false }, contentDetails: { relatedPlaylists: { uploads: 'UU' + id.slice(2) } }, brandingSettings: { channel: { title: 'RedLion Animations', description: 'Stickman fights.', keywords: 'stickman', defaultLanguage: 'en' }, image: {} }, status: { madeForKids: false } });
const OWN_N = 24;
// Two topics (stickman robot fights, minecraft house builds); titles with a number do about 3x better.
const ownNum = i => Math.floor(i / 2) % 2 === 0; // independent of topic (i % 2) and format (i % 3)
const ownTitle = i => i === 0 ? 'Stickman vs Robot (Part 3)' : i === 1 ? 'Robot Uprising 1' : (i % 2 ? 'Stickman robot fight' : 'Minecraft house build') + (ownNum(i) ? ` ${i} rounds` : ' tour');
const ownViews = i => i === 0 ? 0 : 1500 + (/\d/.test(ownTitle(i)) ? 5000 : 0) + i * 40;
const ownVideo = (i, ch) => ({ id: ('own' + i + 'vvvvvvvvvvv').slice(0, 11), snippet: { channelId: ch, title: ownTitle(i), description: 'Part ' + i + ' of the robot war.\n0:00 Intro', publishedAt: new Date(Date.now() - i * 2 * 864e5 - (i % 3) * 5 * 36e5).toISOString(), categoryId: i % 7 === 3 ? '20' : i % 5 === 4 ? '24' : '1', tags: i % 2 ? ['stickman', 'robot', 'fight'] : ['minecraft', 'house', 'build'], thumbnails: { medium: { url: 'https://i.ytimg.com/vi/o/mq.jpg' } } },
  status: i === 0 ? { privacyStatus: 'private', publishAt: new Date(Date.now() + 2 * 864e5).toISOString(), uploadStatus: 'processed' } : { privacyStatus: 'public', uploadStatus: 'processed' }, statistics: { viewCount: String(ownViews(i)), likeCount: '30', commentCount: '4' }, contentDetails: { duration: i % 3 ? 'PT45S' : 'PT9M2S' } });
function googleOwner(u, opts) {
  const auth = (opts.headers && (opts.headers.authorization || opts.headers.Authorization)) || '';
  if (!/^Bearer ya29\./.test(auth)) return J({ error: { code: 401, message: 'Invalid Credentials', errors: [{ reason: 'authError' }] } }, 401);
  const ch = auth.split('.').pop();
  if (u.hostname === 'youtubeanalytics.googleapis.com' && u.searchParams.get('dimensions') === 'video') return J({ rows: [...Array(OWN_N)].map((_, i) => [ownVideo(i, ch).id, ownViews(i), ownViews(i) / 2, 40 + (i % 5) * 5, 3]) });
  if (u.hostname === 'youtubeanalytics.googleapis.com') return J({ rows: [...Array(28)].map((_, i) => [new Date(Date.now() - (28 - i) * 864e5).toISOString().slice(0, 10), 100 + i * 10, 300 + i, 2, i % 5 === 0 ? 1 : 0, 61]) });
  const p = u.pathname;
  if (p.endsWith('/youtube/v3/channels') && opts.method === 'PUT') { G.chPut = JSON.parse(opts.body); return J({ id: G.chPut.id, brandingSettings: G.chPut.brandingSettings }); }
  if (p.endsWith('/youtube/v3/playlists') && opts.method === 'POST') { const b = JSON.parse(opts.body), l = { id: 'PLnew' + G.lists.length, title: b.snippet.title, description: b.snippet.description, privacy: b.status.privacyStatus, count: 0 }; G.lists.push(l); return J({ id: l.id, snippet: b.snippet }); }
  if (p.endsWith('/youtube/v3/playlists') && opts.method === 'PUT') { const b = JSON.parse(opts.body); G.plPut.push(b); const l = G.lists.find(x => x.id === b.id); if (l) { l.description = b.snippet.description; l.privacy = b.status.privacyStatus; } return J(b); }
  if (p.endsWith('/youtube/v3/playlists')) { const id = u.searchParams.get('id'); return J({ items: G.lists.filter(l => !id || l.id === id).map(l => ({ id: l.id, snippet: { title: l.title, description: l.description }, contentDetails: { itemCount: l.count }, status: { privacyStatus: l.privacy } })) }); }
  if (p.endsWith('/youtube/v3/channels')) return G.nochannel ? J({ items: [] }) : J({ items: [ownChannel(ch)] });
  if (p.endsWith('/youtube/v3/playlistItems') && (opts.method || 'GET') === 'GET' && u.searchParams.get('videoId')) { const k = u.searchParams.get('playlistId') + '|' + u.searchParams.get('videoId'); return J({ items: G.pl.has(k) ? [{ id: 'item|' + k }] : [] }); }
  if (p.endsWith('/youtube/v3/playlistItems') && opts.method === 'POST') { const b = JSON.parse(opts.body).snippet; G.pl.add(b.playlistId + '|' + b.resourceId.videoId); return J({ id: 'item|' + b.playlistId }); }
  if (p.endsWith('/youtube/v3/playlistItems') && opts.method === 'DELETE') { G.pl.delete(u.searchParams.get('id').slice(5)); return new Response(null, { status: 204 }); }
  if (p.endsWith('/youtube/v3/playlistItems') && /^PL/.test(u.searchParams.get('playlistId') || '')) { const pid = u.searchParams.get('playlistId'); return J({ items: [...G.pl].filter(k => k.startsWith(pid + '|')).map(k => ({ contentDetails: { videoId: k.split('|')[1] } })) }); }
  if (p.endsWith('/youtube/v3/playlistItems')) return J({ items: [...[...Array(Math.min(OWN_N, +u.searchParams.get('maxResults') || 5))].map((_, i) => ({ contentDetails: { videoId: ownVideo(i, ch).id } })), ...G.extra.map(v => ({ contentDetails: { videoId: v.id } }))] });
  if (p.endsWith('/youtube/v3/videos') && (opts.method || 'GET') === 'GET') { const ids = u.searchParams.get('id').split(','); const all = [...Array(OWN_N)].map((_, i) => ownVideo(i, ch)).concat(G.extra, Object.values(G.uploads).filter(x => x.id).map(x => ({ id: x.id, snippet: { channelId: ch, title: x.meta.snippet.title, categoryId: '1' }, status: x.meta.status }))); return J({ items: all.filter(v => ids.includes(v.id)) }); }
  if (p.endsWith('/youtube/v3/videos') && opts.method === 'PUT') { G.updates++; const b = JSON.parse(opts.body); return J({ ...ownVideo(1, ch), id: b.id, snippet: { ...ownVideo(1, ch).snippet, ...b.snippet }, status: b.status }); }
  if (p.endsWith('/upload/youtube/v3/videos')) { const id = 'up' + Object.keys(G.uploads).length; G.origin = opts.headers.origin || null; G.uploads[id] = { size: +opts.headers['x-upload-content-length'], got: 0, meta: JSON.parse(opts.body) }; return new Response('', { status: 200, headers: { location: 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=' + id } }); }
  if (p.endsWith('/upload/youtube/v3/thumbnails/set') && u.searchParams.get('uploadType') === 'resumable') { G.thumbOpen = { videoId: u.searchParams.get('videoId'), size: +opts.headers['x-upload-content-length'], type: opts.headers['x-upload-content-type'] }; return new Response('', { status: 200, headers: { location: 'https://www.googleapis.com/upload/youtube/v3/thumbnails/set?uploadType=resumable&upload_id=thumb1' } }); }
  if (p.endsWith('/upload/youtube/v3/thumbnails/set')) { G.thumbs++; return J({ items: [{ default: { url: 'x' } }] }); }
  return J({ error: { code: 404, message: 'fake: no route ' + p } }, 404);
}
function uploadSession(u, opts) {
  const x = G.uploads[u.searchParams.get('upload_id')]; if (!x) return J({ error: { code: 404 } }, 404);
  const m = /bytes (?:(\d+)-(\d+)|\*)\/(\d+)/.exec(opts.headers['content-range'] || '');
  if (m && m[2] != null) x.got = +m[2] + 1;
  if (x.got >= x.size) { x.id = x.id || ('newVid' + Object.keys(G.uploads).length + 'xxxxxx').slice(0, 11); return J({ id: x.id, snippet: x.meta.snippet, status: x.meta.status }); }
  return new Response('', { status: 308, headers: x.got ? { range: 'bytes=0-' + (x.got - 1) } : {} });
}
async function fakeFetch(url, opts = {}) {
  const u = new URL(url);
  if (u.hostname === 'oauth2.googleapis.com') {
    const b = Object.fromEntries(new URLSearchParams(opts.body || ''));
    if (u.pathname === '/revoke') { G.revoked.push(b.token); return J({}); }
    if (b.grant_type === 'authorization_code') {
      if (!b.code_verifier || !b.client_secret) return J({ error: 'invalid_request' }, 400);
      const ch = b.code.startsWith('ch:') ? b.code.slice(3) : G.channel;
      return J({ access_token: 'ya29.a.' + ch, refresh_token: '1//r.' + ch, expires_in: 3599, scope: G.scope, token_type: 'Bearer' });
    }
    if (b.grant_type === 'refresh_token') { const ch = b.refresh_token.split('.').pop(); return G.dead.has(ch) ? J({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, 400) : J({ access_token: 'ya29.b.' + ch, expires_in: 3599 }); }
  }
  if (u.hostname === 'youtubeanalytics.googleapis.com') return googleOwner(u, opts);
  if (u.hostname === 'www.googleapis.com' && u.searchParams.get('upload_id')) return uploadSession(u, opts);
  if (u.hostname === 'www.googleapis.com' && !u.searchParams.get('key')) return googleOwner(u, opts);
  if (u.hostname === 'www.googleapis.com') {
    ytCalls++;
    const ep = u.pathname.split('/').pop();
    if (ep === 'search') return J({ items: [...Array(12)].map((_, i) => ({ id: { videoId: vid(i).id } })) });
    if (ep === 'videos') { const ids = u.searchParams.get('id').split(','); return J({ items: [...Array(12)].map((_, i) => vid(i)).filter(v => ids.includes(v.id)) }); }
    if (ep === 'channels') return J({ items: u.searchParams.get('id').split(',').map((id, i) => ({ id, snippet: { title: 'C' }, statistics: { subscriberCount: String(500 * (i + 1)), videoCount: '40' } })) });
  }
  if (u.hostname === 'generativelanguage.googleapis.com') {
    if (u.pathname.endsWith('/models')) return J({ models: [{ name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] }] });
    geminiCalls++;
    const body = JSON.parse(opts.body), schema = body.generationConfig.responseSchema || {}, prompt = (body.contents[0].parts.at(-1) || {}).text || '';
    let out;
    G.prompts.push(prompt); if (G.prompts.length > 40) G.prompts.shift();
    if ((schema.required || []).includes('lines')) { const m = /Lines: (\[[\s\S]*\])\nReturn every line/.exec(prompt), arr = m ? JSON.parse(m[1]) : []; out = { lines: arr.map(l => ({ id: l.id, text: l.text.replace(/get ready (to|for) (the )?/gi, '').replace(/dive into /gi, 'watch ').replace(/an epic journey/gi, 'a big fight').replace(/^\w/, c => c.toUpperCase()).slice(0, l.kind === 'title' ? 58 : 5000) })) }; }
    else if ((schema.required || []).includes('packs')) { const fmts = [...body.contents[0].parts.at(-1).text.matchAll(/"format":"(short|long)"/g)].map(m => m[1]); out = { packs: [...new Set(fmts)].map(PACK) }; }
    else if ((schema.required || []).includes('ideas') && (schema.required || []).includes('focus')) out = { focus: 'Post a Short tonight: your last upload was 2 days ago and evenings do best.', ideas: [{ title: 'Stickman vs 10 Robots', format: 'short', pillar: 'Robot fights', why: 'Number titles do +200% on your channel', hook: 'Ten robots. One stickman.', rides: 'Stickman vs Giant Robot 4' }, { title: 'I Built a Robot-Proof Minecraft House', format: 'long', pillar: 'Minecraft builds', why: 'Breakout in the niche', hook: 'They said it would last 5 minutes.' }, { title: 'Robot Uprising: The Last Round', format: 'short', pillar: 'New angle', why: 'Series titles trend', hook: 'This is the final round.' }] };
    else if ((schema.required || []).includes('sections')) out = { length: '40 seconds', sections: [{ part: 'Hook', time: '0-2s', say: 'Ten robots walked in. One stickman walked out.', show: 'Wide shot of the arena', text: '10 vs 1' }, { part: 'Setup', time: '2-10s', say: 'Here is how he did it.', show: 'Close-up', text: '' }], cta: 'Watch the rematch next.', shots: ['Arena wide', 'Close-up'], tips: ['Speak fast', 'Cut on action', 'Loop the ending'] };
    else if (schema.properties && schema.properties.verdict && (schema.required || []).includes('ideas')) out = /wants to make this video/.test(prompt) ? { verdict: 'promising', summary: 'Good core, sharper hook needed.', evidence: ['"Stickman vs Giant Robot" has 2.1M views'], risks: ['Crowded topic'], ideas: [{ title: 'My Stickman vs 100 Robots (Sharpened)', format: 'short', angle: 'a', hook: 'h', why: 'w', trendTag: 'TREND' }, { title: 'Alt 1', format: 'long', angle: 'a', hook: 'h', why: 'w', trendTag: 'TREND' }, { title: 'Alt 2', format: 'short', angle: 'a', hook: 'h', why: 'w', trendTag: 'EVERGREEN' }] }
      : { verdict: 'none', summary: '', evidence: [], risks: [], ideas: [1, 2, 3, 4, 5].map(i => ({ title: 'Trend idea ' + i, format: i % 2 ? 'short' : 'long', angle: 'angle ' + i, hook: 'hook ' + i, why: 'Rides "Stickman vs Giant Robot"', trendTag: 'TREND' })) };
    else if ((schema.required || []).includes('videos') && schema.properties.videos.items.properties.tags) out = { videos: [...prompt.matchAll(/"id":"(own\d+v+)"/g)].map(m => ({ id: m[1], tags: ['stickman animation', 'stickman fight', 'robot battle', 'animation 2026', 'funny stickman', 'stickman'] })) };
    else if ((schema.required || []).includes('videos') && schema.properties.videos.items.properties.description) out = { videos: [...prompt.matchAll(/"id":"(own\d+v+)"/g)].map(m => ({ id: m[1], description: 'Ten robots, one stickman. Who wins?\n\n#stickman #animation #shorts' })) };
    else if ((schema.required || []).includes('playlistDescriptions')) out = { summary: 'Setup is half done. Add playlists first.', description: 'I make stickman robot battles and Minecraft builds every week. Subscribe for a new fight every Tuesday.', keywords: ['stickman animation', 'stickman fight', 'robot', 'minecraft build'], language: 'en',
      playlists: [{ title: 'Stickman Robot Fights', description: 'Every robot fight.', videoIds: ['own3vvvvvvv', 'own5vvvvvvv', 'own7vvvvvvv', 'fakeidxxxxx'] }, { title: 'Robot Uprising', description: '', existingId: 'PLseries', videoIds: ['own9vvvvvvv'] }],
      playlistDescriptions: [{ id: 'PLseries', description: 'The Robot Uprising series, in order.' }], trailer: 'own2vvvvvvv', trailerWhy: 'Your most-watched video' };
    else if ((schema.required || []).includes('pillars')) out = { niche: 'stickman animation', focus: 'Stickman robot battles and Minecraft builds.', pillars: ['Robot fights', 'Minecraft builds', 'Extras', 'More'] };
    else if ((schema.required || []).includes('categoryId')) out = { niche: 'stickman fights', titles: [{ title: 'Stickman vs Robot: 1 Punch Changes EVERYTHING', why: 'Breakouts use a stake' }, { title: 'I Made a Stickman Fight 100 Robots', why: 'Numbers work' }, { title: 'The Robot Was FASTER (Part 3)', why: 'Series titles trend' }], description: 'Watch part 4 next.\n\nThe rematch.\n\n#stickman #robot #animation', tags: ['stickman', 'stickman vs robot', 'animation 2026'], hashtags: ['stickman', '#robot', '#animation'], categoryId: '1', categoryWhy: 'Animation', notes: ['Put the robot in the thumbnail'] };
    else if ((schema.required || []).includes('headline')) out = { headline: 'Robots win', summary: 's', themes: [], shorts: 's', longform: 'l', titleFormulas: [], gaps: [], ideas: [] };
    else if ((schema.required || []).includes('verdict')) out = { verdict: 'It beat the channel 10x', whyItWorked: ['title'], thumbnail: { score: 8, notes: 'n' }, title: { score: 7, notes: 'n', alternatives: [] }, seo: [], remixIdeas: [] };
    else out = { niche: 'stickman animation' };
    return J({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] });
  }
  if (u.hostname === 'i.ytimg.com') return new Response(Buffer.from('jpg'), { headers: { 'content-type': 'image/jpeg' } });
  throw new Error('unexpected fetch ' + url);
}
const stripeEvents = [];
const fakeStripe = {
  customers: { create: async o => ({ id: 'cus_1', ...o }) },
  checkout: { sessions: { create: async o => ({ url: 'https://checkout.stripe.test/' + o.line_items[0].price }) } },
  billingPortal: { sessions: { create: async () => ({ url: 'https://billing.stripe.test/portal' }) } },
  subscriptions: { retrieve: async id => ({ id, customer: 'cus_1', status: 'active', metadata: {}, items: { data: [{ price: { id: 'price_cm' }, current_period_end: 1900000000 }] } }) },
  webhooks: { constructEvent: (raw, sig, secret) => { if (sig !== 'good' || secret !== 'whsec') throw new Error('bad'); return JSON.parse(raw); } }
};


module.exports = { fakeFetch, fakeStripe, vid, G, counts: () => ({ ytCalls, geminiCalls }) };
