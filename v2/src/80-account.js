
/* ---------- plans and billing ---------- */
let BILL_IV = LS.get('billiv', 'month');
const priceHTML = (p, iv) => p.price.month === 0 ? `<div class="price"><b>$0</b><span>forever</span></div>`
  : iv === 'year' ? `<div class="price"><b>$${p.price.year}</b><span>a year, about $${(p.price.year / 12).toFixed(2)} a month</span></div>` : `<div class="price"><b>$${p.price.month}</b><span>a month</span></div>`;
function plansHTML(where) {
  const cur = where === 'app' && S.mode === 'server' && S.me ? S.me.plan : null;
  return HLP.ORDER.map(id => {
    const p = HLP.PLANS[id], isCur = cur === id;
    let cta;
    if (where === 'welcome') cta = `<button class="btn${p.recommended ? ' pri' : ''} wide" data-auth="signup" data-intent="${id}">${id === 'free' ? 'Start free' : 'Start with ' + p.name}</button>`;
    else if (S.mode !== 'server') cta = `<button class="btn wide" disabled>Available when billing is live</button>`;
    else if (S.me && S.me.unlimited) cta = `<button class="btn wide" disabled>Included with your admin access</button>`;
    else if (isCur) cta = id === 'free' ? `<button class="btn wide" disabled>Your plan</button>` : testPlan() ? `<button class="btn wide" data-act="sample-cancel">Cancel test plan</button>` : `<button class="btn wide" data-act="portal">Manage billing</button>`;
    else if (id === 'free') cta = testPlan() ? `<button class="btn wide" data-act="sample-cancel">Switch to Free</button>` : `<button class="btn wide" data-act="portal">Switch to Free</button>`;
    else cta = `<button class="btn${p.recommended || cur === 'creator' ? ' pri' : ''} wide" data-act="checkout" data-plan="${id}" data-iv="${BILL_IV}">${cur && cur !== 'free' ? 'Switch to ' : 'Upgrade to '}${p.name}</button>`;
    return `<article class="plan${isCur ? ' cur' : p.recommended && !cur ? ' rec' : ''}"><h3>${p.name}${isCur ? '<span class="tag cur">Your plan</span>' : p.recommended ? '<span class="tag">Recommended</span>' : ''}</h3>
      <p class="note" style="margin:-6px 0 0">${esc(p.tagline)}</p>${priceHTML(p, BILL_IV)}
      <ul>${p.features.map(f => `<li>${ic('check')}<span>${esc(f)}</span></li>`).join('')}</ul>${cta}</article>`;
  }).join('');
}
const sampleMode = () => S.mode === 'server' && S.me && S.me.server && S.me.server.sampleCheckout;
const testPlan = () => S.me && S.me.billing && S.me.billing.sample && S.me.billing.status === 'active';
function renderPlans() {
  $$('[data-bill-toggle] button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.iv === BILL_IV)));
  const w = $('#wPlans'); if (w) w.innerHTML = plansHTML('welcome');
  const a = $('#appPlans'); if (a) a.innerHTML = plansHTML('app');
  const n = $('#plansNote');
  if (n) n.textContent = S.mode !== 'server' ? 'Plans and billing switch on when the HookLine server is live. Right now HookLine runs in direct mode with the owner\'s keys.'
    : S.me && S.me.unlimited ? 'You have admin access, so every limit is off.' : `You're on ${planInfo().name}${testPlan() ? ' (test plan)' : ''}. New niche scans reset every night; everything else resets on the 1st.`;
  const t = $('#plansTest');
  if (t) t.innerHTML = sampleMode() && !(S.me && S.me.unlimited) ? `<div class="test-note">${ic('info')}<p><b>Test payments are on.</b> Upgrading opens a test checkout. Pay with the card <span class="num">4242 4242 4242 4242</span>, any future date and any 3 digits. Nothing is charged, and a test plan lasts 7 days.</p></div>` : '';
}
async function checkout(plan, iv) {
  if (S.mode !== 'server') { toast('Billing isn\'t live yet'); return; }
  toast(sampleMode() ? 'Opening test checkout…' : 'Opening secure checkout…');
  try { const r = await api('/api/billing/checkout', { plan, interval: iv }); location.href = r.url; }
  catch (e) { toast(e.message); }
}
async function portal() {
  if (S.mode !== 'server') { toast('Billing isn\'t live yet'); return; }
  toast('Opening billing…');
  try { const r = await api('/api/billing/portal', {}); location.href = r.url; } catch (e) { toast(e.message); }
}

/* ---------- AI connections ---------- */
const TOOL_HELP = [['scan_niche', 'Scan a niche: trending, breakouts, post times, keywords, title patterns'], ['get_breakouts', 'Videos beating their channel\'s size'], ['get_best_post_times', 'The heat map\'s best windows, in your time zone'],
  ['analyze_video', 'Stats, tags, description and thumbnails for any link'], ['breakdown_video', 'AI breakdown of why a video worked'], ['niche_brief', 'AI brief of a niche'], ['generate_content_pack', 'Write a pack and save it to your planner'],
  ['list_saved_packs', 'Your saved packs with status and post time'], ['get_saved_pack', 'Everything in one pack'], ['update_pack', 'Change status or post time'], ['list_channels', 'Your linked YouTube channels'], ['get_channel_stats', 'A channel\'s last 28 days and recent uploads'],
  ['get_channel_insights', 'What HookLine learned about your channel, and today\'s 3 ideas'], ['check_channel_setup', 'Your channel setup score, gaps and the fixes HookLine wrote'],
  ['suggest_video_metadata', 'AI titles, description and tags for one of your videos'], ['update_video_details', 'Edit a video\'s title, description, tags, category, playlists, visibility or post time'],
  ['upload_video', 'Upload a finished video with its title, description, tags and post time'], ['finish_video_upload', 'Finish an upload and move its pack to scheduled or posted'], ['set_video_thumbnail', 'Set a video\'s custom thumbnail'], ['get_usage', 'Your plan and what\'s left']];
let NEWTOK = null;
async function renderConnections() {
  const o = $('#connOut');
  if (S.mode !== 'server') {
    o.innerHTML = `<div class="panel" style="max-width:720px"><h3 style="font-size:17px;margin-bottom:8px">AI connections switch on with the HookLine server</h3><p class="note">Claude, ChatGPT and other AI tools connect through HookLine's server, which signs them in to your account and keeps them inside your plan. ${isAdmin() ? 'Deploy it with the steps in docs/LAUNCH.md, then paste its address into v2/config.js.' : 'It isn\'t deployed yet.'}</p></div>`;
    return;
  }
  o.innerHTML = '<p class="status"><span class="spin"></span>Loading your connections…</p>';
  let c;
  try { c = await api('/api/connections'); } catch (e) { o.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
  const url = c.mcpUrl;
  // The live server's own tool list, so this page always matches what AI tools see. Our wording where we have it.
  const help = new Map(TOOL_HELP), tools = Array.isArray(c.tools) && c.tools.length ? c.tools.map(t => [t.name, help.get(t.name) || t.title || '']) : TOOL_HELP;
  o.innerHTML = `<div class="conn-grid"><div class="stack">
    <div class="panel"><div class="panel-h"><span>Connector address</span></div>
      <div class="urlbox"><code>${esc(url)}</code><button class="btn sm" data-act="copy" data-c="${clip(url)}">${ic('copy')}Copy</button></div>
      <p class="note" style="margin:10px 0 0">Paste this into your AI tool. It opens HookLine so you can sign in and press Allow. Everything it does uses your ${esc(planInfo().name)} plan.</p>
      <div class="howto">
        <details open><summary>Claude</summary><ol><li>Add a custom connector and paste the address above.</li><li>Claude opens HookLine: sign in if asked, then press Allow.</li><li>Ask: “Use HookLine to scan stickman animation and write me a Short.”</li></ol></details>
        <details><summary>ChatGPT</summary><ol><li>Create a custom connector with the address above and choose OAuth sign-in.</li><li>Sign in to HookLine when ChatGPT opens it, then press Allow.</li></ol></details>
        <details><summary>Claude Code</summary><pre class="code">claude mcp add --transport http hookline ${esc(url)}</pre><ol><li>Then run <code>/mcp</code> in Claude Code and pick hookline to sign in.</li></ol></details>
        <details><summary>Other tools and scripts</summary><ol><li>Create a personal token on the right.</li><li>Send it as a header: <code>Authorization: Bearer hlp_…</code></li></ol><pre class="code">{
  "mcpServers": {
    "hookline": {
      "url": "${esc(url)}",
      "headers": { "Authorization": "Bearer YOUR_TOKEN" }
    }
  }
}</pre></details>
      </div></div>
    <div class="panel"><div class="panel-h"><span>What AI tools can do</span><span class="num dim">${tools.length} tools</span></div><div class="tool-list">${tools.map(([n, d]) => `<div><code>${n}</code><span>${esc(d)}</span></div>`).join('')}</div></div>
  </div><div class="stack">
    <div class="panel"><div class="panel-h"><span>Connected apps</span></div>${c.apps.length ? c.apps.map(a => `<div class="item"><div><b>${esc(a.name)}</b><span>Connected ${esc(new Date(a.createdAt).toLocaleDateString())}${a.lastUsed ? ', last used ' + esc(since((Date.now() - a.lastUsed) / 36e5)) : ''}</span></div><button class="btn sm danger" data-act="rm-app" data-id="${esc(a.id)}">Remove</button></div>`).join('') : '<p class="note" style="margin:0">No apps yet. Add the connector address to your AI tool to see it here.</p>'}</div>
    <div class="panel"><div class="panel-h"><span>Personal tokens</span></div><p class="note" style="margin-top:-6px">For tools that take a header instead of a sign-in. A token works like your password: keep it private.</p>
      ${NEWTOK ? `<div class="newtok"><b>Copy your new token now. It won't be shown again.</b><div class="urlbox"><code>${esc(NEWTOK.token)}</code><button class="btn sm" data-act="copy" data-c="${clip(NEWTOK.token)}">${ic('copy')}Copy</button></div></div>` : ''}
      <form class="keyrow" id="tokForm" autocomplete="off"><input id="tokName" maxlength="60" placeholder="Name, for example Claude Code" aria-label="Token name"><button class="btn" type="submit">${ic('key')}Create</button></form>
      <div style="margin-top:8px">${c.tokens.map(t => `<div class="item"><div><b>${esc(t.name)}</b><span><span class="num">${esc(t.prefix)}…</span>, created ${esc(new Date(t.createdAt).toLocaleDateString())}${t.lastUsed ? ', last used ' + esc(since((Date.now() - t.lastUsed) / 36e5)) : ''}</span></div><button class="btn sm danger" data-act="rm-token" data-id="${esc(t.id)}">Delete</button></div>`).join('')}</div></div>
  </div></div>`;
  NEWTOK = null;
}

/* ---------- OAuth consent (an AI tool asked to connect) ---------- */
async function renderConsent(id) {
  const o = $('#consentOut');
  if (S.mode !== 'server') { o.innerHTML = '<div class="panel"><h2>Connections aren\'t live yet</h2><p class="note">The HookLine server isn\'t deployed, so AI tools can\'t connect.</p></div>'; return; }
  o.innerHTML = '<p class="status"><span class="spin"></span>Checking the request…</p>';
  try {
    const r = await api('/api/oauth/request/' + encodeURIComponent(id));
    o.innerHTML = `<div class="panel"><div class="from"><span class="tally"></span><span>Signed in as ${esc(S.user.email)}</span></div>
      <h2>Allow ${esc(r.clientName)} to use HookLine?</h2>
      <p>${esc(r.clientName)} will be able to:</p>
      <ul><li>Scan niches and read trending videos, breakouts and post times</li><li>Analyze YouTube videos and write AI briefs and breakdowns</li><li>Write content packs and save them to your library</li><li>Change the status and post time of your saved packs</li><li>See your plan and what's left this month</li></ul>
      <p class="note">It can't see your password or payment details. Everything it does counts toward your ${esc(planInfo().name)} plan. You'll go back to <b>${esc(r.redirectHost)}</b>. Remove it anytime under AI connections.</p>
      <div class="row"><button class="btn" data-act="consent" data-id="${esc(id)}" data-allow="0">Don't allow</button><button class="btn pri" data-act="consent" data-id="${esc(id)}" data-allow="1">Allow</button></div></div>`;
  } catch (e) { o.innerHTML = `<div class="panel"><h2>This request can't be used</h2><p class="note">${esc(e.message)}</p><a class="btn" href="#home">Go to HookLine</a></div>`; }
}
async function consent(id, allow, btn) {
  btn.disabled = true;
  try { const r = await api('/api/oauth/approve', { id, allow }); $('#consentOut').innerHTML = `<div class="panel"><h2>${allow ? 'Connected' : 'Not connected'}</h2><p class="note">Taking you back…</p></div>`; location.href = r.redirect; }
  catch (e) { btn.disabled = false; toast(e.message); }
}

/* ---------- account ---------- */
async function renderAccount() {
  const o = $('#acctOut'), u = S.user, me = S.me;
  if (!u) return;
  const p = planInfo(), b = me && me.billing;
  const opt = (v, l, cur) => `<option value="${v}"${cur === v ? ' selected' : ''}>${esc(l)}</option>`;
  const regions = ['US', 'GB', 'CA', 'AU', 'IN', 'PH', 'DE', 'FR', 'BR', 'MX', 'ES', 'JP'], langs = [['en', 'English'], ['es', 'Spanish'], ['pt', 'Portuguese'], ['fr', 'French'], ['de', 'German'], ['hi', 'Hindi'], ['ja', 'Japanese']];
  o.innerHTML = `<div class="acct">
    <nav class="panel phone-only linklist" aria-label="More"><a href="#connections"><span class="t"><b>AI connections</b><span>Use HookLine from Claude, ChatGPT and other tools</span></span>${ic('chev')}</a><a href="#plans"><span class="t"><b>Plans</b><span>${S.mode === 'server' ? 'You\'re on ' + esc(p.name) : 'Compare plans'}</span></span>${ic('chev')}</a></nav>
    <div class="panel"><h3>Profile</h3><dl class="kv"><dt>Email</dt><dd>${esc(u.email)}</dd><dt>Plan</dt><dd>${S.mode === 'direct' ? 'Direct mode (owner keys)' : me && me.unlimited ? 'Admin, no limits' : esc(p.name)}</dd><dt>Time zone</dt><dd>${esc(TZ)}</dd></dl>
      <div class="row" style="margin-top:14px"><button class="btn" data-act="signout">Sign out</button><a class="btn ghost" href="privacy.html" target="_blank">Privacy</a><a class="btn ghost" href="terms.html" target="_blank">Terms</a></div></div>
    <div class="panel" id="billing"><h3>Plan and billing</h3>${S.mode === 'server' && me ? `<div class="meters" style="margin-bottom:16px">${Object.keys(HLP.METERS).map(k => meterHTML(k)).join('')}</div>
      ${b && b.sample && b.status === 'active' ? `<p class="note">Test plan from the test checkout. It ends on ${esc(new Date(b.periodEnd).toLocaleDateString())}, and nothing was charged.</p>` : b ? `<p class="note">${b.status === 'active' || b.status === 'trialing' ? `${b.cancelAtPeriodEnd ? 'Ends' : 'Renews'} on ${esc(new Date(b.periodEnd).toLocaleDateString())}, billed ${b.interval === 'year' ? 'yearly' : 'monthly'}.` : b.status === 'past_due' ? 'Your last payment didn\'t go through. Update your card to keep your plan.' : 'No active subscription.'}</p>` : ''}
      <div class="row">${me.unlimited ? '<span class="note">Admin access: no limits.</span>' : `<a class="btn${p.id === 'free' ? ' pri' : ''}" href="#plans">${p.id === 'free' ? 'Upgrade' : 'Change plan'}</a>${testPlan() ? '<button class="btn" data-act="sample-cancel">Cancel test plan</button>' : b && b.status && !b.sample ? '<button class="btn" data-act="portal">Manage billing</button>' : ''}`}</div>`
      : `<p class="note" style="margin:0">Billing switches on when the HookLine server is live. Until then there are no limits and nothing to pay.</p>`}</div>
    <div class="panel"><h3>Research settings</h3><div class="grid2"><label>Region<select id="setRegion">${regions.map(r => opt(r, r, cfg.region)).join('')}</select></label><label>Language<select id="setLang">${langs.map(([v, l]) => opt(v, l, cfg.lang)).join('')}</select></label></div>
      <p class="note" style="margin:10px 0 0">Scans search YouTube in this region and language. Times show in ${esc(TZ)}.</p></div>
    <div class="panel"><h3>Channel profiles</h3>${ST.profiles.map((x, i) => `<div class="item"><div><b>${esc(x.chan || 'Profile ' + (i + 1))}</b><span>${x.days.length ? esc([...x.days].sort().map(d => DAYS[d]).join(', ') + ' at ' + hr(x.hour, true)) : 'No schedule'}</span></div>${ST.profiles.length > 1 ? `<button class="btn sm danger" data-act="rm-profile" data-id="${esc(x.id)}">Delete</button>` : ''}</div>`).join('')}
      <p class="note" style="margin:10px 0 0">${maxProfiles() > 1 ? `Your plan keeps up to ${maxProfiles()} profiles. Add and switch them under “Your channel” in the Studio.` : 'Creator and Studio keep several channel profiles, each with its own topic and upload schedule.'}</p></div>
    ${isAdmin() ? `<div class="panel" id="adminBox"><h3>Admin</h3><p class="note" id="srvStatus">${S.mode === 'server' ? `Server ${esc(me?.server?.version || '')} is live. Payments ${me?.server?.payments ? 'on' : 'off'}.${me?.quotaToday ? ` YouTube today: <span class="num">${esc(num(me.quotaToday.used))}</span> of ${esc(num(me.quotaToday.limit))} units.` : ''}` : 'Direct mode: the server isn\'t connected, so the app uses the shared keys below.'}</p>
      ${S.mode === 'direct' ? `<div class="form" style="margin-top:10px"><label>YouTube Data API key<input id="fbYt" type="password" autocomplete="off" spellcheck="false" value="${esc(cfg.key)}" placeholder="AIza…"></label><label>Gemini API key<input id="fbGem" type="password" autocomplete="off" spellcheck="false" value="${esc(cfg.gkey)}" placeholder="AQ.… or AIza…"></label><div class="row"><button class="btn sm" data-act="keys-show">Show</button><button class="btn sm pri" data-act="keys-save">Save keys</button><span class="note" id="keysOut"></span></div></div>` : ''}
      <h3 style="margin-top:20px">People</h3><p class="note">Change access or give someone a plan without billing.</p><div id="teamList"><p class="note">Loading…</p></div></div>` : ''}
    <div class="panel"><h3>This device</h3><div class="row"><button class="btn sm" data-act="clear-cache">Clear cached scans</button></div><p class="note" style="margin:10px 0 0">On iPhone, tap Share, then Add to Home Screen so HookLine opens like an app.</p></div>
  </div>`;
  if (isAdmin()) loadTeam();
  if (location.hash.startsWith('#billing')) setTimeout(() => $('#billing')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
}
async function loadTeam() {
  const o = $('#teamList'); if (!o) return;
  try {
    const order = { pending: 0, admin: 1, member: 2, user: 3, blocked: 4 };
    const us = (await FB.api.users()).sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9));
    const roles = { user: 'User', member: 'Team (v1)', admin: 'Admin', pending: 'Pending', blocked: 'Blocked' };
    o.innerHTML = us.map(x => `<div class="member"><div><b>${esc(x.email || x.uid)}</b><span>${esc(roles[x.role] || x.role)}${x.uid === S.user.uid ? ', you' : ''}${x.billing?.sample && x.billing?.status === 'active' ? ', test plan' : x.billing?.status === 'active' ? ', paying' : ''}</span></div>${x.uid === S.user.uid ? '<span></span><span></span>' : `<select data-uid="${esc(x.uid)}" data-field="role" aria-label="Access for ${esc(x.email)}">${Object.keys(roles).map(r => `<option value="${r}"${x.role === r ? ' selected' : ''}>${roles[r]}</option>`).join('')}</select>
      <select data-uid="${esc(x.uid)}" data-field="plan" aria-label="Plan for ${esc(x.email)}">${HLP.ORDER.map(id => `<option value="${id}"${(x.plan || 'free') === id ? ' selected' : ''}>${HLP.PLANS[id].name}</option>`).join('')}</select>`}</div>`).join('') || '<p class="note">No accounts yet.</p>';
  } catch (e) { o.innerHTML = `<p class="note">${esc(e.message)}</p>`; }
}
