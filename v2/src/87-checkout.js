
/* ---------- test checkout (before Stripe): try a paid plan with Stripe's public test cards ---------- */
// Only these numbers are ever sent to the server; anything else is refused here so no real card leaves the page.
const TEST_CARDS = { '4242424242424242': 'Goes through', '4000000000000002': 'Declined', '4000000000009995': 'Insufficient funds' };
const CO = { id: '', order: null, done: null };
const cardFmt = v => v.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');
const money = n => '$' + Number(n).toFixed(2);

async function renderCheckout(id) {
  const o = $('#coOut'); if (!o) return;
  if (S.mode !== 'server') { o.innerHTML = '<div class="empty"><h3>Checkout needs the HookLine server</h3></div>'; return; }
  if (CO.id !== id) { CO.id = id; CO.order = null; CO.done = null; }
  if (CO.done) return checkoutDone();
  if (!CO.order) {
    o.innerHTML = '<p class="status"><span class="spin"></span>Opening checkout…</p>';
    try { CO.order = await api('/api/billing/sample/' + encodeURIComponent(id)); }
    catch (e) { o.innerHTML = `<div class="err" role="alert">${esc(e.message)}</div><a class="btn" href="#plans">Back to plans</a>`; return; }
  }
  const x = CO.order, per = x.interval === 'year' ? 'year' : 'month';
  o.innerHTML = `<div class="test-note">${ic('info')}<p><b>Test checkout.</b> No real payment is taken and no card details are stored. The plan you pick runs for ${x.days} days so you can try it.</p></div>
  <div class="co-grid">
    <section class="panel co-order" aria-labelledby="coOrderH">
      <h3 id="coOrderH">${esc(x.planName)} plan</h3>
      <div class="price"><b>${money(x.amount)}</b><span>a ${per}</span></div>
      <ul class="co-feat">${x.features.map(f => `<li>${ic('check')}<span>${esc(f)}</span></li>`).join('')}</ul>
      <dl class="co-sum"><dt>Due today</dt><dd class="num">${money(x.amount)}</dd><dt>Charged</dt><dd>Nothing, it's a test</dd></dl>
    </section>
    <form class="panel co-pay form" id="coForm" autocomplete="off" novalidate>
      <h3>Payment</h3>
      <label>Email<input value="${esc(x.email)}" readonly></label>
      <label>Card number<input id="coCard" inputmode="numeric" autocomplete="off" placeholder="4242 4242 4242 4242" maxlength="19" required></label>
      <div class="grid2"><label>Expiry<input id="coExp" inputmode="numeric" autocomplete="off" placeholder="MM/YY" maxlength="5" required></label>
        <label>Security code<input id="coCvc" inputmode="numeric" autocomplete="off" placeholder="123" maxlength="4" required></label></div>
      <label>Name on card<input id="coName" autocomplete="off" placeholder="Your name"></label>
      <div id="coErr"></div>
      <button class="btn pri lg wide" id="coGo">Pay ${money(x.amount)}</button>
      <div class="co-cards"><p class="note">Test cards:</p>
        <button type="button" class="btn sm" data-act="co-fill" data-c="4242424242424242"><span class="num">4242 4242 4242 4242</span> goes through</button>
        <button type="button" class="btn sm ghost" data-act="co-fill" data-c="4000000000000002"><span class="num">4000 0000 0000 0002</span> is declined</button></div>
    </form>
  </div>`;
  $('#coCard').addEventListener('input', e => { e.target.value = cardFmt(e.target.value); });
  $('#coExp').addEventListener('input', e => { const d = e.target.value.replace(/\D/g, '').slice(0, 4); e.target.value = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d; });
  $('#coCvc').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
}
function fillTestCard(c) {
  const d = new Date(); $('#coCard').value = cardFmt(c); $('#coExp').value = String(d.getMonth() + 1).padStart(2, '0') + '/' + String((d.getFullYear() + 3) % 100).padStart(2, '0'); $('#coCvc').value = '123';
  if (!$('#coName').value) $('#coName').value = S.user && S.user.displayName || '';
}
async function payCheckout() {
  const err = $('#coErr'), card = $('#coCard').value.replace(/\D/g, ''), fail = m => { err.innerHTML = `<div class="err" role="alert">${esc(m)}</div>`; };
  err.innerHTML = '';
  if (!TEST_CARDS[card]) return fail('This is a test checkout, so it only takes test cards. Use 4242 4242 4242 4242.');
  if (!/^\d{2}\/\d{2}$/.test($('#coExp').value)) return fail('Enter the expiry as MM/YY.');
  if (!/^\d{3,4}$/.test($('#coCvc').value)) return fail('Enter the 3 or 4 digit security code.');
  const go = $('#coGo'); go.disabled = true; go.innerHTML = '<span class="spin"></span>Processing…';
  try {
    CO.done = await api('/api/billing/sample/' + encodeURIComponent(CO.id) + '/pay', { card, exp: $('#coExp').value, cvc: $('#coCvc').value, name: $('#coName').value });
    await refreshMe(); renderUsage(); checkoutDone();
  } catch (e) { fail(e.message); go.disabled = false; go.textContent = 'Pay ' + money(CO.order.amount); }
}
function checkoutDone() {
  const x = CO.done, p = HLP.PLANS[x.plan];
  $('#coOut').innerHTML = `<div class="panel co-done">
    <span class="co-ok" aria-hidden="true">${ic('check')}</span>
    <h3>${esc(x.planName)} is on</h3>
    <p>Test payment accepted. Your test plan runs until ${esc(new Date(x.periodEnd).toLocaleDateString([], { month: 'long', day: 'numeric' }))}.</p>
    <dl class="kv co-lim">${Object.keys(HLP.METERS).map(k => `<dt>${esc(HLP.METERS[k].label)}</dt><dd class="num">${esc(p.limits[k])} ${HLP.periodOf(k) === 'day' ? 'a day' : 'a month'}</dd>`).join('')}<dt>YouTube channels</dt><dd class="num">${p.channels}</dd></dl>
    <div class="row"><a class="btn pri" href="#home">Go to Home</a><a class="btn" href="#plans">See plans</a></div></div>`;
}
async function cancelTestPlan() {
  if (!confirm('End the test plan now and go back to Free?')) return;
  try { await api('/api/billing/sample-cancel', {}); await refreshMe(); renderUsage(); renderPlans(); if (location.hash.startsWith('#account') || location.hash.startsWith('#billing')) renderAccount(); toast('Back on Free'); }
  catch (e) { toast(e.message); }
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  if (t.dataset.act === 'co-fill') fillTestCard(t.dataset.c);
  else if (t.dataset.act === 'sample-cancel') cancelTestPlan();
});
document.addEventListener('submit', e => { if (e.target.id === 'coForm') { e.preventDefault(); payCheckout(); } });
