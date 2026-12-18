/* Fakes for YouTube, Gemini and Stripe used by the tests and the local dev server. */
'use strict';
let ytCalls = 0, geminiCalls = 0;
const J = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...headers } });
const vid = i => ({ id: ('vid' + i + 'xxxxxxxxxxx').slice(0, 11), snippet: { title: ['Stickman vs Giant Robot', 'I Survived 100 Days', 'POV: Your Drawing Comes Alive', 'Stickman vs Evil Clone (Rematch)'][i % 4] + ' ' + i, description: 'desc #stickman', tags: ['stickman', 'stickman animation', 'robot fight'], channelTitle: 'Chan ' + (i % 5), channelId: 'ch' + (i % 5), publishedAt: new Date(Date.now() - (i + 1) * 9 * 36e5).toISOString(), categoryId: '1', liveBroadcastContent: 'none', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/x/mq.jpg' }, high: { url: 'https://i.ytimg.com/vi/x/hq.jpg', width: 480, height: 360 } } },
  statistics: { viewCount: String(1000 * (i + 3) ** 2), likeCount: '100', commentCount: '10' }, contentDetails: { duration: i % 3 ? 'PT40S' : 'PT8M10S', caption: 'false', definition: 'hd' }, player: { embedWidth: i % 3 ? '200' : '480', embedHeight: i % 3 ? '356' : '270' }, status: { madeForKids: false } });
const PACK = f => ({ format: f, trendTag: 'TREND', trend: 'Rides "Stickman vs Giant Robot"', onNiche: true, nicheNote: 'On topic', idea: { name: 'Robot Rematch ' + f, logline: 'A rematch.', hook: 'Freeze frame.', beats: ['0-2s hook', '2-8s setup'] }, hookPlan: ['0-1s payoff'], titles: ['Stickman vs ROBOT (Rematch)', 'B', 'C'], thumbnails: [{ visual: 'pointing', text: 'WHO WINS' }], thumbText: 'WHO WINS', description: 'Desc #a #b #c', tags: ['stickman 2026'], hashtags: ['#a', '#b', '#c'], endScreen: 'Part 2', shortsCuts: [] });
async function fakeFetch(url, opts = {}) {
  const u = new URL(url);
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
    const body = JSON.parse(opts.body), schema = body.generationConfig.responseSchema || {};
    let out;
    if ((schema.required || []).includes('packs')) { const fmts = [...body.contents[0].parts.at(-1).text.matchAll(/"format":"(short|long)"/g)].map(m => m[1]); out = { packs: [...new Set(fmts)].map(PACK) }; }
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


module.exports = { fakeFetch, fakeStripe, vid, counts: () => ({ ytCalls, geminiCalls }) };
