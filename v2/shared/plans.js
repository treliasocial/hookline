/* HookLine plans: one catalog shared by the app (v2/shared) and the server (functions/shared).
   Change limits or prices here, then copy to functions/shared (firebase.json predeploy does it). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HLPlans = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // What each metered action is called and what it costs in YouTube quota (for the admin view).
  const METERS = {
    scans: { label: 'Niche scans', unit: 'scan', period: 'day', note: 'Each new niche counts once a day. Changing the time range or region, or refreshing a niche you already scanned today, is free.' },
    packs: { label: 'AI content packs', unit: 'pack', note: 'Each Shorts or longform pack Gemini writes counts once.' },
    analyses: { label: 'Video analyses', unit: 'analysis', note: 'Paste any YouTube link to read its stats, tags and thumbnail.' },
    insights: { label: 'AI briefs and breakdowns', unit: 'insight', note: 'A niche brief or a video breakdown from Gemini.' },
    uploads: { label: 'YouTube uploads', unit: 'upload', note: 'Each video HookLine uploads or schedules to a linked channel counts once.' }
  };

  const PLANS = {
    free: {
      id: 'free', name: 'Free', tagline: 'Try the research desk on one channel.',
      price: { month: 0, year: 0 },
      limits: { scans: 5, packs: 15, analyses: 30, insights: 5, uploads: 8 },
      saved: 25, profiles: 1, channels: 1, model: 'lite', exportCsv: false,
      features: ['5 new niche scans a day', '15 AI content packs a month', '30 video analyses a month', '5 AI briefs and breakdowns a month', 'Link 1 YouTube channel', '8 uploads and schedules a month', 'Heat map, breakouts and keywords', 'Saved library (25 packs)', 'Connect Claude or ChatGPT']
    },
    creator: {
      id: 'creator', name: 'Creator', tagline: 'For one channel posting every week.', recommended: true,
      price: { month: 19, year: 190 },
      limits: { scans: 30, packs: 300, analyses: 600, insights: 150, uploads: 60 },
      saved: null, profiles: 2, channels: 2, model: 'flash', exportCsv: true,
      features: ['30 new niche scans a day', '300 AI content packs a month', '600 video analyses a month', '150 AI briefs and breakdowns a month', 'Link 2 YouTube channels', '60 uploads and schedules a month', 'Unlimited saved library', 'Deeper Gemini model', 'CSV export']
    },
    studio: {
      id: 'studio', name: 'Studio', tagline: 'For several channels or a small team.',
      price: { month: 49, year: 490 },
      limits: { scans: 100, packs: 1200, analyses: 2500, insights: 600, uploads: 250 },
      saved: null, profiles: 5, channels: 5, model: 'flash', exportCsv: true,
      features: ['100 new niche scans a day', '1,200 AI content packs a month', '2,500 video analyses a month', '600 AI briefs and breakdowns a month', 'Link 5 YouTube channels', '250 uploads and schedules a month', 'Unlimited saved library', 'Deeper Gemini model', 'CSV export']
    }
  };
  const ORDER = ['free', 'creator', 'studio'];

  const planOf = id => PLANS[id] || PLANS.free;
  const monthKey = (d = new Date()) => d.toISOString().slice(0, 7); // monthly meters reset on the 1st (UTC)
  // Daily meters reset at midnight in the person's own time zone.
  function dayKey(d = new Date(), tz) {
    try { return 'd' + d.toLocaleDateString('en-CA', { timeZone: tz || 'UTC' }); } catch (e) { return 'd' + d.toISOString().slice(0, 10); }
  }
  const periodOf = meter => (METERS[meter] && METERS[meter].period) || 'month';
  const bucketFor = (meter, d, tz) => periodOf(meter) === 'day' ? dayKey(d, tz) : monthKey(d);
  // Effective limits: admins and owners are unlimited (null = no cap).
  function limitsFor(user) {
    const p = planOf(user && user.plan);
    if (user && (user.role === 'admin' || user.unlimited)) return Object.fromEntries(Object.keys(p.limits).map(k => [k, null]));
    return { ...p.limits };
  }
  const left = (limit, used) => limit == null ? Infinity : Math.max(0, limit - (used || 0));

  return { PLANS, ORDER, METERS, planOf, limitsFor, left, monthKey, dayKey, periodOf, bucketFor };
});
