/* HookLine plans: one catalog shared by the app (v2/shared) and the server (functions/shared).
   Change limits or prices here, then copy to functions/shared (firebase.json predeploy does it). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HLPlans = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // What each metered action is called and what it costs in YouTube quota (for the admin view).
  const METERS = {
    scans: { label: 'Niche scans', unit: 'scan', note: 'A scan reads up to 150 recent videos. Re-opening the same niche within 6 hours is free.' },
    packs: { label: 'AI content packs', unit: 'pack', note: 'Each Shorts or longform pack Gemini writes counts once.' },
    analyses: { label: 'Video analyses', unit: 'analysis', note: 'Paste any YouTube link to read its stats, tags and thumbnail.' },
    insights: { label: 'AI briefs and breakdowns', unit: 'insight', note: 'A niche brief or a video breakdown from Gemini.' }
  };

  const PLANS = {
    free: {
      id: 'free', name: 'Free', tagline: 'Try the research desk on one channel.',
      price: { month: 0, year: 0 },
      limits: { scans: 5, packs: 10, analyses: 20, insights: 5 },
      saved: 25, profiles: 1, model: 'lite', exportCsv: false,
      features: ['5 niche scans a month', '10 AI content packs', '20 video analyses', 'Heat map, breakouts and keywords', 'Planner and library (25 packs)', 'Connect Claude or ChatGPT']
    },
    creator: {
      id: 'creator', name: 'Creator', tagline: 'For one channel posting every week.', recommended: true,
      price: { month: 19, year: 190 },
      limits: { scans: 60, packs: 300, analyses: 500, insights: 150 },
      saved: null, profiles: 2, model: 'flash', exportCsv: true,
      features: ['60 niche scans a month', '300 AI content packs', '500 video analyses', '150 AI briefs and breakdowns', 'Unlimited library and planner', '2 channel profiles', 'Deeper Gemini model', 'CSV export']
    },
    studio: {
      id: 'studio', name: 'Studio', tagline: 'For several channels or a small team.',
      price: { month: 49, year: 490 },
      limits: { scans: 200, packs: 1200, analyses: 2000, insights: 600 },
      saved: null, profiles: 5, model: 'flash', exportCsv: true,
      features: ['200 niche scans a month', '1,200 AI content packs', '2,000 video analyses', '600 AI briefs and breakdowns', 'Unlimited library and planner', '5 channel profiles', 'Deeper Gemini model', 'CSV export']
    }
  };
  const ORDER = ['free', 'creator', 'studio'];

  const planOf = id => PLANS[id] || PLANS.free;
  const monthKey = (d = new Date()) => d.toISOString().slice(0, 7); // usage resets on the 1st (UTC)
  // Effective limits: admins and owners are unlimited (null = no cap).
  function limitsFor(user) {
    const p = planOf(user && user.plan);
    if (user && (user.role === 'admin' || user.unlimited)) return Object.fromEntries(Object.keys(p.limits).map(k => [k, null]));
    return { ...p.limits };
  }
  const left = (limit, used) => limit == null ? Infinity : Math.max(0, limit - (used || 0));

  return { PLANS, ORDER, METERS, planOf, limitsFor, left, monthKey };
});
