
/* ---------- sign in ---------- */
const authMsg = e => {
  const c = (e && e.code) || '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return 'Wrong email or password.';
  if (/email-already-in-use/.test(c)) return 'That email already has an account. Sign in instead.';
  if (/weak-password/.test(c)) return 'Use at least 6 characters.';
  if (/too-many-requests/.test(c)) return 'Too many tries. Wait a minute and try again.';
  if (/popup-closed|cancelled-popup/.test(c)) return '';
  if (/popup-blocked|operation-not-supported|web-storage/.test(c)) return 'Google sign-in is blocked in this browser. Use email and password, or open HookLine in Safari or Chrome.';
  if (/unauthorized-domain/.test(c)) return 'This site isn\'t on Firebase\'s authorized domains yet.';
  return (e && e.message) || 'Something went wrong.';
};
function authSheet(state, msg = '') {
  const d = $('#authSheet'), b = $('#authBody');
  const close = `<button class="ib" type="button" data-g="close" aria-label="Close">${ic('x')}</button>`;
  const why = location.hash.startsWith('#connect/') ? '<p class="note">Sign in to connect your AI tool to HookLine.</p>' : '';
  if (state === 'login' || state === 'signup') b.innerHTML = `<div class="sheet-hd"><h2 id="authTitle">${state === 'login' ? 'Sign in' : 'Create your account'}</h2>${close}</div>${why}
    ${state === 'signup' ? '<p class="note">Free plan: 5 niche scans and 10 AI packs a month. No card needed.</p>' : ''}
    ${state === 'login' ? knownAccountsHTML() : ''}
    <button class="btn wide" type="button" data-g="google">Continue with Google</button><div class="or">or with email</div>
    <form id="authForm" class="form" data-mode="${state}">
      <label>Email<input id="authEmail" type="email" autocomplete="email" autocapitalize="off" required></label>
      <label>Password<input id="authPass" type="password" autocomplete="${state === 'login' ? 'current-password' : 'new-password'}" minlength="6" required></label>
      <p class="note" id="authErr" role="alert" style="margin:0;color:#ff8d90">${esc(msg)}</p>
      <button class="btn pri lg" id="authGo">${state === 'login' ? 'Sign in' : 'Create account'}</button>
    </form>
    <div class="row" style="justify-content:space-between">${state === 'login' ? '<button class="btn sm ghost" type="button" data-g="signup">Create an account</button><button class="btn sm ghost" type="button" data-g="reset">Forgot password?</button>' : '<button class="btn sm ghost" type="button" data-g="login">I already have an account</button>'}</div>`;
  else if (state === 'verify') b.innerHTML = `<div class="sheet-hd"><h2 id="authTitle">Check your email</h2></div><p>We sent a link to <b>${esc(S.user?.email)}</b>. Open it, then come back and press Continue.</p>
    <button class="btn pri lg" data-g="recheck">Continue</button><div class="row"><button class="btn sm ghost" data-g="resend">Send the email again</button><button class="btn sm ghost" data-g="signout">Sign out</button></div>`;
  else if (state === 'soon') b.innerHTML = `<div class="sheet-hd"><h2 id="authTitle">You're on the list</h2></div><p>You're signed in as <b>${esc(S.user?.email)}</b>. HookLine is opening to everyone soon, and your Free plan will be ready the moment it does.</p><button class="btn" data-g="recheck">Check again</button><button class="btn sm ghost" data-g="signout">Sign out</button>`;
  else if (state === 'blocked') b.innerHTML = `<div class="sheet-hd"><h2 id="authTitle">No access</h2></div><p>This account doesn't have access to HookLine.</p><button class="btn sm" data-g="signout">Sign out</button>`;
  else if (state === 'loading') b.innerHTML = `<p class="status" style="margin:0"><span class="spin"></span>${esc(msg || 'Signing you in…')}</p>`;
  else b.innerHTML = `<div class="sheet-hd"><h2 id="authTitle">Can't sign in right now</h2>${close}</div><p class="note">${esc(msg)}</p><button class="btn" data-g="retry">Try again</button>`;
  if (!d.open) d.showModal();
  const hint = state === 'login' && FB.api && FB.api.hint ? FB.api.hint() : '';
  if (hint && $('#authEmail')) $('#authEmail').value = hint;
  setTimeout(() => (hint ? $('#authPass') : $('#authEmail'))?.focus(), 60);
}
// Other accounts used on this browser: still signed in ones open with one press, signed-out ones fill in the email.
function knownAccountsHTML() {
  const list = FB.api && FB.api.accounts ? FB.api.accounts().filter(a => a.slot !== FB.api.slot) : [];
  if (!list.length) return '';
  return `<div class="acc-list"><span class="lbl">Accounts on this browser</span>${list.map(a => `<button type="button" class="acc" data-g="acc" data-uid="${esc(a.uid)}">${accAvatar(a)}<span class="t"><b>${esc(a.name || a.email.split('@')[0])}</b><span>${esc(a.email)}</span></span><span class="st">${a.out ? 'Signed out' : 'Continue'}</span></button>`).join('')}</div>`;
}
const accAvatar = a => `<span class="av sm">${esc((a.name || a.email || '?')[0].toUpperCase())}</span>`;
function switchAccount(id) {
  const a = FB.api.switchTo && FB.api.switchTo(id); if (!a) return;
  wipeAccountData();
  try { if (!a.out) localStorage.setItem('hl_uid', a.uid); else sessionStorage.setItem('hl_open_auth', 'login'); } catch {}
  location.hash = ''; location.reload();
}
function addAccount() {
  FB.api.addAccount(); wipeAccountData();
  try { sessionStorage.setItem('hl_open_auth', 'login'); } catch {}
  location.hash = ''; location.reload();
}
async function signOutHere() { try { sessionStorage.setItem('hl_open_auth', 'login'); } catch {} location.hash = ''; await FB.api.signOut(); }

/* ---------- account menu (avatar, top right) ---------- */
function renderUserMenu() {
  const m = $('#userMenu'); if (!m || !S.user) return;
  const me = S.user, others = (FB.api.accounts ? FB.api.accounts() : []).filter(a => a.uid !== me.uid);
  const plan = S.mode === 'server' && S.me ? (S.me.unlimited ? 'Admin, no limits' : planInfo().name + ' plan') : '';
  m.innerHTML = `<div class="um-me">${accAvatar({ name: me.displayName, email: me.email })}<span class="t"><b>${esc(me.displayName || (me.email || '').split('@')[0])}</b><span>${esc(me.email || '')}</span>${plan ? `<span class="pl">${esc(plan)}</span>` : ''}</span></div>
    ${others.length ? `<div class="um-sec"><span class="lbl">Switch account</span>${others.map(a => `<button type="button" role="menuitem" class="acc" data-act="um-switch" data-uid="${esc(a.uid)}">${accAvatar(a)}<span class="t"><b>${esc(a.name || a.email.split('@')[0])}</b><span>${esc(a.email)}</span></span><span class="st">${a.out ? 'Signed out' : ''}</span></button>`).join('')}</div>` : ''}
    <div class="um-sec">
      <button type="button" role="menuitem" class="um-i" data-act="um-add">${ic('plus')}Add another account</button>
      <a role="menuitem" class="um-i" href="#account" data-act="um-close">${ic('user')}Account settings</a>
      <a role="menuitem" class="um-i" href="#plans" data-act="um-close">${ic('card')}Plans and billing</a>
    </div>
    <div class="um-sec">
      <button type="button" role="menuitem" class="um-i" data-act="um-signout">${ic('logout')}${others.length ? 'Sign out of this account' : 'Sign out'}</button>
      ${others.length ? `<button type="button" role="menuitem" class="um-i ind" data-act="um-signout-all">Sign out of all accounts</button>` : ''}
    </div>`;
}
function toggleUserMenu(open) {
  const m = $('#userMenu'), b = $('#userBtn'); if (!m) return;
  const show = open == null ? m.hidden : open;
  if (show) renderUserMenu();
  m.hidden = !show; b.setAttribute('aria-expanded', String(show));
  if (show) setTimeout(() => m.querySelector('[role=menuitem]')?.focus(), 0);
}
document.addEventListener('click', e => {
  if (e.target.closest('#userBtn')) { toggleUserMenu(); return; }
  const t = e.target.closest('[data-act^="um-"]');
  if (!t) { if (!e.target.closest('#userMenu')) toggleUserMenu(false); return; }
  const a = t.dataset.act;
  if (a === 'um-switch') switchAccount(t.dataset.uid);
  else if (a === 'um-add') addAccount();
  else if (a === 'um-signout') signOutHere();
  else if (a === 'um-signout-all') { if (confirm('Sign out of every HookLine account on this browser?')) { wipeAccountData(); FB.api.signOutAll().then(() => { location.hash = ''; location.reload(); }); } }
  toggleUserMenu(false);
});
document.addEventListener('keydown', e => {
  const m = $('#userMenu'); if (!m || m.hidden) return;
  if (e.key === 'Escape') { toggleUserMenu(false); $('#userBtn').focus(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const items = [...m.querySelectorAll('[role=menuitem]')], i = items.indexOf(document.activeElement); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); e.preventDefault(); }
});
const closeAuth = () => { const d = $('#authSheet'); if (d.open) d.close(); };

/* ---------- welcome ---------- */
function renderWelcome() {
  const pattern = [.1, .25, .15, .55, .8, .45, .3, .1, .2, .35, .2, .5, .7, .9, .4, .15, .1, .15, .3, .45, .6, .5, .25, .1, .15, .3, .25, .6, .85, .7, .35, .2, .2, .4, .3, .65, 1, .8, .5, .25, .3, .45, .4, .7, .95, .85, .6, .3, .25, .35, .3, .5, .75, .6, .4, .2];
  let h = '<span></span>' + [...Array(8)].map((_, b) => `<span>${hr(b * 3)}</span>`).join('');
  DAYS.forEach((d, i) => { h += `<span>${d}</span>` + [...Array(8)].map((_, b) => `<i style="background:${heatColor(pattern[i * 8 + b])}"></i>`).join(''); });
  $('#wHeat').innerHTML = h;
  renderPlans();
  const tc = $('#wTc'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tick = () => { const n = new Date(); tc.textContent = [n.getHours(), n.getMinutes(), n.getSeconds()].map(x => String(x).padStart(2, '0')).join(':') + ':' + String(Math.floor(n.getMilliseconds() / 40)).padStart(2, '0'); };
  tick(); clearInterval(renderWelcome.t); if (!still) renderWelcome.t = setInterval(tick, 1000);
}
function showWelcome() { $('#boot').hidden = true; $('#app').hidden = true; $('#welcome').hidden = false; renderWelcome(); }
function showApp() { $('#boot').hidden = true; $('#welcome').hidden = true; $('#app').hidden = false; clearInterval(renderWelcome.t); }

/* ---------- session ---------- */
// Everything HookLine keeps in this browser (channels, ideas, saved packs, studio state) belongs to one
// account. When a different account signs in, or anyone signs out, it is all wiped and the page reloads,
// so nothing from one person's session can show up in another's.
function wipeAccountData() {
  let had = false;
  try {
    const keys = Object.keys(localStorage).filter(k => k.startsWith('hl2_'));
    had = keys.length > 0; keys.forEach(k => localStorage.removeItem(k));
    localStorage.removeItem('hl_uid');
    localStorage.setItem('hl_v1done', '1'); // the old app's packs on this device are never copied into another account
  } catch {}
  return had;
}
async function onAuth(u) {
  let last = null; try { last = localStorage.getItem('hl_uid'); } catch {}
  if (u ? last !== u.uid : !!last) {
    const loaded = !!(last || S.user), had = wipeAccountData();
    try { if (u) localStorage.setItem('hl_uid', u.uid); } catch {}
    if (loaded || had) { location.reload(); return; }
  }
  if (S.user && u && S.user.uid !== u.uid) { location.reload(); return; }
  S.user = u; S.prof = null; S.me = null; S.mode = null;
  if (u && FB.api.remember) FB.api.remember(u);
  if (!u) {
    cfg.key = cfg.gkey = cfg.akey = ''; closeSheet(); showWelcome();
    let again = ''; try { again = sessionStorage.getItem('hl_open_auth') || ''; sessionStorage.removeItem('hl_open_auth'); } catch {}
    if (location.hash.startsWith('#connect/') || again) authSheet(again === 'signup' ? 'signup' : 'login'); else closeAuth();
    return;
  }
  const pw = (u.providerData || []).some(p => p.providerId === 'password');
  if (pw && !u.emailVerified) { showWelcome(); authSheet('verify'); return; }
  authSheet('loading');
  try {
    S.prof = await FB.api.profile(u);
    if (S.prof.role === 'blocked') { authSheet('blocked'); return; }
    if (API) {
      try { S.me = await api('/api/me'); S.mode = 'server'; }
      catch (e) { if (e.status === 403) { authSheet(e.code === 'verify' ? 'verify' : 'blocked'); return; } console.warn('server unavailable, trying direct mode', e.message); }
    }
    if (!S.mode) {
      if (S.prof.role !== 'admin' && S.prof.role !== 'member') { showWelcome(); authSheet('soon'); return; }
      const k = await FB.api.keys(); cfg.key = k.youtubeKey || ''; cfg.gkey = k.geminiKey || ''; cfg.akey = k.anthropicKey || '';
      S.mode = 'direct';
    }
    closeAuth(); showApp();
    $('#avatar').textContent = (u.displayName || u.email || '?')[0].toUpperCase();
    $('#userName').textContent = u.displayName || (u.email || '').split('@')[0];
    try { const m = await FB.api.meta(); if (m.profiles && m.profiles.length) { ST.profiles = m.profiles; ST.prof = m.prof || m.profiles[0].id; saveST(false); syncStudioForm(); } } catch {}
    renderUsage(); syncAiToggle(); renderPlans(); route();
    loadSaved(); loadChannels(); // the header's channel picker needs the channels on every page
    const intent = LS.get('intent', null); LS.del('intent');
    if (intent && intent !== 'free' && S.mode === 'server' && S.me && S.me.plan === 'free' && !S.me.unlimited) checkout(intent, BILL_IV);
    if (S.mode === 'direct' && isAdmin() && (!cfg.key || !cfg.gkey)) toast('Add the shared YouTube and Gemini keys under Account');
  } catch (e) { authSheet('error', e.message || String(e)); }
}
function startFB() {
  const t = setTimeout(() => { if (!FB.api) { showWelcome(); authSheet('error', 'The sign-in service didn\'t load. Check your connection.'); } }, 15000);
  const begin = () => {
    clearTimeout(t); FB.api = window.HL_FB;
    if (!FB.api || FB.api.error || !FB.api.enabled) { showWelcome(); authSheet('error', (FB.api && FB.api.error) || 'Sign-in isn\'t set up.'); return; }
    FB.api.onUser(onAuth);
  };
  if (window.HL_FB) begin(); else window.addEventListener('hl-fb', begin, { once: true });
}

/* ---------- routing ---------- */
const VIEWS = { home: 'Home', channels: 'Channels', calendar: 'Calendar', checkout: 'Checkout', niche: 'Niche', studio: 'Studio', analyzer: 'Analyzer', saved: 'Saved', plans: 'Plans', connections: 'AI connections', connect: 'Connect an AI tool', account: 'Account' };
function route() {
  if ($('#app').hidden) return;
  const raw = location.hash.slice(1);
  let v = raw.split(/[/?]/)[0];
  if (v === 'billing') v = 'account';
  if (!VIEWS[v]) v = 'home';
  document.body.classList.remove('nav-open');
  $$('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  $$('.nav a').forEach(a => { const on = a.dataset.v === v; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.title = VIEWS[v] + ' · HookLine';
  if (v === 'home') renderHome();
  else if (v === 'channels') { channelReturn(raw); renderChannels(); }
  else if (v === 'calendar') renderCalendar();
  else if (v === 'checkout') renderCheckout(raw.split('/')[1] || '');
  else if (v === 'niche') renderNiche();
  else if (v === 'studio') { if (!$('#studioOut').innerHTML) renderPacks(); syncCost(); }
  else if (v === 'analyzer') renderAnalyzer();
  else if (v === 'saved') renderSaved();
  else if (v === 'plans') { renderPlans(); refreshMe().then(renderPlans); }
  else if (v === 'connections') renderConnections();
  else if (v === 'connect') renderConsent(raw.split('/')[1] || '');
  else if (v === 'account') renderAccount();
  if (/[?]upgraded=1/.test(raw)) { toast('Thanks! Your plan updates in a few seconds'); setTimeout(() => refreshMe().then(() => { renderAccount(); renderUsage(); }), 2500); history.replaceState(null, '', '#billing'); }
}
const go = v => { if (location.hash !== '#' + v) location.hash = v; else route(); window.scrollTo(0, 0); };
const findVid = id => (SCAN && SCAN.videos.find(v => v.id === id)) || (AV && AV.id === id ? AV : null);
function openPack(p) {
  // The Studio form follows the opened pack, so New idea or Regenerate stay in the pack's own niche.
  if (p.niche) { $('#stNiche').value = p.niche; ST.fmt = p.fmt === 'long' ? 'long' : 'short'; ST.make = p.make === 'film' ? 'film' : 'ai'; if (p.style) ST.style = p.style; syncMake(); syncFmt(); saveST(false); renderSeed(); }
  ST.packs = [p]; ST.view = 0; ST.savedView = true; go('studio'); renderPacks(); if (innerWidth < 1100) setTimeout(() => $('#studioOut').scrollIntoView({ block: 'start' }), 30); }

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const g = e.target.closest('[data-auth]');
  if (g) { e.preventDefault(); if (g.dataset.intent) LS.set('intent', g.dataset.intent); authSheet(g.dataset.auth); return; }
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act, d = t.dataset;
  if (a === 'copy') copy(CLIP.get(d.c) || '');
  else if (a === 'sheet-close') closeSheet();
  else if (a === 'nav-open') document.body.classList.add('nav-open');
  else if (a === 'nav-close') document.body.classList.remove('nav-open');
  else if (a === 'q') { go('niche'); runScan(d.q).catch(() => {}); }
  else if (a === 'refresh') runScan(SCAN.q, { force: true }).catch(() => {});
  else if (a === 'sub') { NS.sub = d.k; renderNiche(); }
  else if (a === 'fmt') { NS.f = d.f; renderNiche(); }
  else if (a === 'kw') { $('#nicheQ').value = (SCAN.q + ' ' + d.k).trim(); $('#nicheQ').focus(); window.scrollTo(0, 0); toast('Press Scan to search this'); }
  else if (a === 'cell') { $$('.cell.sel').forEach(c => c.classList.remove('sel')); t.classList.add('sel'); $('#cellinfo').innerHTML = `${DAYS_LONG[d.d]}, ${blk(+d.b, true)}: ${d.n} video${d.n > 1 ? 's' : ''} posted, growing ${d.a}× the niche's median speed. <button class="btn sm" style="margin-left:6px" data-act="cell-show" data-d="${esc(d.d)}" data-b="${esc(d.b)}">Show ${+d.n > 1 ? 'these ' + esc(d.n) + ' videos' : 'this video'}</button>`; }
  else if (a === 'cell-show') { NS.pf.day = String(d.d); NS.pf.time = 'b' + d.b; NS.sub = 'trend'; NS.pfOpen = true; renderNiche(); }
  else if (a === 'pf-clear') { NS.pf = { ...PF0, sort: NS.pf.sort }; renderNiche(); }
  else if (a === 'analyze') { go('analyzer'); analyzeVideo(d.id); }
  else if (a === 'an-recent') analyzeVideo(d.id);
  else if (a === 'seed') {
    const v = findVid(d.id); if (!v || $('#stGo').disabled) return;
    t.disabled = true;
    let full = v; if (S.mode !== 'server' || left('analyses') > 0) { try { full = await getVideo(d.id); } catch {} }
    t.disabled = false;
    setSeed(full); if (SCAN) $('#stNiche').value = SCAN.q;
    ST.fmt = full.isShort ? 'short' : 'long'; ST.style = 'match'; $('#stStyle').value = 'match'; $('#stCustomWrap').hidden = true; syncFmt(); saveST();
    go('studio'); generate();
  }
  else if (a === 'clear-seed') setSeed(null);
  else if (a === 'to-studio') { $('#stNiche').value = SCAN.q; setSeed(null); saveST(); go('studio'); }
  else if (a === 'brief-retry') fillBrief(true);
  else if (a === 'break-retry') fillBreakdown(true);
  else if (a === 'idea-studio') {
    const i = IDEAS.get(d.k); if (!i || $('#stGo').disabled) return;
    if (i.fromVideo && AV) { t.disabled = true; setSeed(AV); $('#stNiche').value = await nicheFor(AV); ST.style = 'match'; $('#stStyle').value = 'match'; t.disabled = false; }
    else { $('#stNiche').value = i.niche; setSeed(null); }
    $('#stNotes').value = `Build this idea: "${i.title}". ${i.hook}`;
    ST.fmt = i.fmt; syncFmt(); saveST(); go('studio'); generate();
  }
  else if (a === 'an-gen') { if ($('#stGo').disabled) return; t.disabled = true; const nn = await nicheFor(AV); t.disabled = false; setSeed(AV); $('#stNiche').value = nn; ST.fmt = AV.isShort ? 'short' : 'long'; ST.style = 'match'; $('#stStyle').value = 'match'; $('#stCustomWrap').hidden = true; syncFmt(); saveST(); go('studio'); generate(); }
  else if (a === 'an-pack') { if (AV) copy(anPack(AV), 'Pack copied. Paste it into any AI tool'); }
  else if (a === 'an-scan') { const nn = await nicheFor(AV); go('niche'); runScan(nn).catch(() => {}); }
  else if (a === 'thumb') saveThumb(d.u);
  else if (a === 'pack-tab') { ST.view = +d.i; renderPacks(); }
  else if (a === 'save-pack') {
    const p = ST.packs.find(x => x.id === d.id); if (!p) return;
    if (await savePack(p)) { t.textContent = 'Saved'; t.disabled = true; toast(p.postAt ? 'Saved. Post it ' + fmtWhen(p.postAt) : 'Saved'); }
  }
  else if (a === 'del-saved') {
    const p = SAVED.find(x => x.id === d.id); if (!p) return;
    if (!confirm(`Delete “${p.idea?.name || 'this pack'}”? This can't be undone.`)) return;
    await deletePack(d.id); toast('Deleted');
    if (location.hash.startsWith('#studio')) { ST.packs = []; ST.savedView = false; go('saved'); } else renderSaved();
  }
  else if (a === 'open-saved') { const p = SAVED.find(x => x.id === d.id); if (p) openPack(p); }
  else if (a === 'mark') { await updatePack(d.id, { status: d.s }); toast('Marked as ' + statusLabel(d.s).toLowerCase()); renderHome(); }
  else if (a === 'sv-f') { SV.f = d.k; renderSaved(); }
  else if (a === 'export-csv') exportCsv();
  else if (a === 'regen') { if (!t.disabled) generate(); }
  else if (a === 'checkout') { closeSheet(); checkout(d.plan, d.iv || BILL_IV); }
  else if (a === 'portal') portal();
  else if (a === 'rm-app') { if (!confirm('Remove this app? It loses access to HookLine right away.')) return; try { await api('/api/connections/apps/' + encodeURIComponent(d.id), undefined, 'DELETE'); toast('Removed'); renderConnections(); } catch (x) { toast(x.message); } }
  else if (a === 'rm-token') { if (!confirm('Delete this token? Anything using it stops working.')) return; try { await api('/api/connections/tokens/' + encodeURIComponent(d.id), undefined, 'DELETE'); toast('Deleted'); renderConnections(); } catch (x) { toast(x.message); } }
  else if (a === 'consent') consent(d.id, d.allow === '1', t);
  else if (a === 'signout') signOutHere();
  else if (a === 'rm-profile') { if (ST.profiles.length < 2) return; ST.profiles = ST.profiles.filter(x => x.id !== d.id); if (ST.prof === d.id) ST.prof = ST.profiles[0].id; saveST(); syncStudioForm(); renderAccount(); }
  else if (a === 'keys-show') { const show = $('#fbYt').type === 'password'; ['#fbYt', '#fbGem'].forEach(x => $(x).type = show ? 'text' : 'password'); t.textContent = show ? 'Hide' : 'Show'; }
  else if (a === 'keys-save') {
    const o = $('#keysOut'); o.textContent = 'Saving…';
    try { const k = { youtubeKey: $('#fbYt').value.trim(), geminiKey: $('#fbGem').value.trim() }; await FB.api.saveKeys(k); cfg.key = k.youtubeKey; cfg.gkey = k.geminiKey; LS.del('gmodels'); syncAiToggle(); o.textContent = 'Saved for the team'; }
    catch (x) { o.textContent = x.message; }
  }
  else if (a === 'clear-cache') { LS.get('scanidx', []).forEach(k => LS.del('scan:' + k)); LS.set('scanidx', []); toast('Cached scans cleared'); }
});
$('#authSheet').addEventListener('submit', async e => {
  const f = e.target.closest('#authForm'); if (!f) return; e.preventDefault();
  const btn = $('#authGo'), err = $('#authErr'), em = $('#authEmail').value.trim(), pw = $('#authPass').value;
  btn.disabled = true; err.textContent = '';
  try { if (f.dataset.mode === 'signup') { await FB.api.signUp(em, pw); toast('Account created. Check your email for the link.'); } else await FB.api.signIn(em, pw); }
  catch (x) { err.textContent = authMsg(x); btn.disabled = false; }
});
$('#authSheet').addEventListener('click', async e => {
  const b = e.target.closest('[data-g]'); if (!b) return; const g = b.dataset.g;
  if (g === 'login' || g === 'signup') authSheet(g);
  else if (g === 'close') closeAuth();
  else if (g === 'google') { try { await FB.api.google(); } catch (x) { const m = authMsg(x); if (m) { const er = $('#authErr'); if (er) er.textContent = m; else toast(m); } } }
  else if (g === 'reset') { const em = ($('#authEmail')?.value || '').trim(); if (!em) { $('#authErr').textContent = 'Type your email above first.'; return; } try { await FB.api.reset(em); $('#authErr').style.color = 'var(--pos)'; $('#authErr').textContent = 'Reset link sent. Check your email.'; } catch (x) { $('#authErr').textContent = authMsg(x); } }
  else if (g === 'signout') { closeAuth(); signOutHere(); }
  else if (g === 'acc') switchAccount(b.dataset.uid);
  else if (g === 'resend') { try { await FB.api.resendVerify(); toast('Email sent'); } catch (x) { toast(authMsg(x)); } }
  else if (g === 'recheck') { authSheet('loading', 'Checking…'); try { onAuth(await FB.api.reload()); } catch (x) { authSheet('error', x.message); } }
  else if (g === 'retry') location.reload();
});
document.addEventListener('click', e => { const b = e.target.closest('[data-bill-toggle] button'); if (!b) return; BILL_IV = b.dataset.iv; LS.set('billiv', BILL_IV); renderPlans(); });
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.closest('[data-pf]') && SCAN) {
    const k = t.dataset.pf; NS.pf[k] = t.value; NS.pfOpen = true;
    if (k === 'when' && t.value === 'custom' && !NS.pf.from && !NS.pf.to) { NS.pf.from = toLocalInput(Math.max(SCAN.at - SCAN.days * 864e5, Date.now() - 7 * 864e5)); NS.pf.to = toLocalInput(Date.now()); }
    if (k === 'when' && t.value !== 'custom') { NS.pf.from = ''; NS.pf.to = ''; }
    renderNiche();
  } else if (t.dataset.planStatus) { await updatePack(t.dataset.planStatus, { status: t.value }); ST.packs[0] && (ST.packs[0].status = t.value); toast('Moved to ' + statusLabel(t.value).toLowerCase()); }
  else if (t.dataset.planAt) { const ms = t.value ? +new Date(t.value) : null; await updatePack(t.dataset.planAt, { postAt: ms }); renderPacks(); toast(ms ? 'Post time set' : 'Post time cleared'); }
  else if (t.id === 'setRegion' || t.id === 'setLang') { cfg.region = $('#setRegion').value; cfg.lang = $('#setLang').value; saveCfg(); toast('Saved. New scans use this setting'); }
  else if (t.id === 'stProfile') {
    if (t.value === 'new') { const id = 'p' + Date.now().toString(36); ST.profiles.push({ id, chan: '', days: [], hour: 18 }); ST.prof = id; }
    else ST.prof = t.value;
    saveST(); syncStudioForm(); $('#stChanBox').open = true; $('#stChan').focus();
  } else if (t.dataset.uid) {
    try { await FB.api.setUser(t.dataset.uid, { [t.dataset.field]: t.value }); toast(t.dataset.field === 'plan' ? 'Plan updated' : 'Access updated'); loadTeam(); } catch (x) { toast(x.message); }
  }
});
document.addEventListener('toggle', e => { if (e.target.id === 'pfBox') NS.pfOpen = e.target.open; }, true);
$('#stFmt').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ST.fmt = b.dataset.f; syncFmt(); saveST(); });
$('#stStyle').addEventListener('change', e => { ST.style = e.target.value; $('#stCustomWrap').hidden = ST.style !== 'custom'; saveST(); });
$('#stTool').addEventListener('change', e => { ST.tool = e.target.value; saveST(); });
$('#stDays').addEventListener('click', e => { const b = e.target.closest('button[data-d]'); if (!b) return; const p = prof(), d = +b.dataset.d; p.days = p.days.includes(d) ? p.days.filter(x => x !== d) : [...p.days, d]; saveST(); });
$('#stHour').addEventListener('change', () => saveST());
$('#stChan').addEventListener('change', () => { saveST(); renderChanSum(); });
$('#stAi').addEventListener('change', syncCost);
$('#nicheForm').addEventListener('submit', e => { e.preventDefault(); runScan($('#nicheQ').value).catch(() => {}); });
$('#days').addEventListener('change', () => { if (SCAN) runScan(SCAN.q).catch(() => {}); });
$('#studioForm').addEventListener('submit', e => { e.preventDefault(); generate(); });
$('#anForm').addEventListener('submit', e => { e.preventDefault(); analyzeVideo($('#anUrl').value); });
$('#cmdForm').addEventListener('submit', e => {
  e.preventDefault(); const q = $('#cmdQ').value.trim(); if (!q) return;
  if (HLE.vidId(q) && /youtu|^[\w-]{11}$/.test(q)) { go('analyzer'); analyzeVideo(q); } else { go('niche'); runScan(q).catch(() => {}); }
  $('#cmdQ').value = '';
});
$('#anPaste').addEventListener('click', async () => {
  try { const t = await navigator.clipboard.readText(); $('#anUrl').value = t; if (HLE.vidId(t)) analyzeVideo(t); }
  catch { $('#anUrl').focus(); toast('Press and hold the box, then tap Paste'); }
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'tokForm') return; e.preventDefault();
  try { NEWTOK = await api('/api/connections/tokens', { name: $('#tokName').value.trim() || 'Personal token' }); renderConnections(); } catch (x) { toast(x.message); }
});
$('#sheet').addEventListener('click', e => { if (e.target === $('#sheet')) closeSheet(); });
document.addEventListener('input', e => { if (e.target.id === 'savedQ') { SV.q = e.target.value; renderSavedList(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.body.classList.remove('nav-open'); });
$('#authSheet').addEventListener('click', e => { if (e.target === $('#authSheet') && !$('#authSheet [data-g=recheck]') && !$('#authSheet .spin')) closeAuth(); });
window.addEventListener('hashchange', () => { route(); if (!$('#welcome').hidden && location.hash.startsWith('#connect/')) authSheet('login'); });

/* ---------- init ---------- */
renderRecent(); renderAnRecent(); syncStudioForm(); renderSavedCount();
const lastKey = LS.get('scanidx', [])[0];
if (lastKey) { SCAN = LS.get('scan:' + lastKey, null); if (SCAN) { $('#nicheQ').value = SCAN.q; $('#days').value = String(SCAN.days); } }
startFB();
})();
