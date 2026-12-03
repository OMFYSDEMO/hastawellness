// Hasta Wellness online shop: cart, checkout and Razorpay payment.
(function () {
  var D = JSON.parse((document.getElementById('shopdata') || {}).textContent || '[]');
  var BY = {}; D.forEach(function (i) { BY[i.id] = i; });
  var KEY = 'hw_cart', cart = {};
  try { cart = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { cart = {}; }
  Object.keys(cart).forEach(function (id) { if (!BY[id] || BY[id].o) delete cart[id]; });
  var $ = function (s, el) { return (el || document).querySelector(s); }, $$ = function (s, el) { return [].slice.call((el || document).querySelectorAll(s)); };
  var inr = function (n) { return '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }); };
  var dr = $('[data-dr]'), form = $('[data-co]'), err = $('[data-err]');
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {} }
  function count() { return Object.keys(cart).reduce(function (a, k) { return a + cart[k]; }, 0); }
  function total() { return Object.keys(cart).reduce(function (a, k) { return a + BY[k].p * cart[k]; }, 0); }
  function render() {
    var n = count(), b = $('[data-cart]');
    if (b) { b.hidden = !n; $('[data-n]').textContent = n; }
    var lines = $('[data-lines]'); if (!lines) return;
    lines.innerHTML = Object.keys(cart).map(function (k) { var i = BY[k];
      return '<div class="ci"><div><b>' + esc(i.t) + '</b><div style="font-size:13px;color:var(--muted)">' + inr(i.p) + (i.k === 'product' ? ' · collect at clinic' : ' · at the clinic, by appointment') + '</div></div><b>' + inr(i.p * cart[k]) + '</b>' +
        '<div class="q"><button type="button" data-dec="' + k + '" aria-label="One less">−</button><span>' + cart[k] + '</span><button type="button" data-inc="' + k + '" aria-label="One more">+</button></div><button type="button" data-rm="' + k + '" style="border:0;background:none;color:var(--muted);font-size:13px;cursor:pointer;text-align:right">Remove</button></div>'; }).join('') || '<p style="color:var(--muted)">Your cart is empty.</p>';
    $('[data-total]').textContent = inr(total());
    $('[data-pay]').textContent = n ? inr(total()) : '';
    var visit = Object.keys(cart).some(function (k) { return BY[k].k !== 'product'; });
    $('[data-visit]').hidden = !visit;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function open() { render(); dr.classList.add('on'); document.body.style.overflow = 'hidden'; }
  function close() { dr.classList.remove('on'); document.body.style.overflow = ''; }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-add],[data-inc],[data-dec],[data-rm],[data-cart],[data-cartbar],[data-close],[data-f]'); if (!t) return;
    if (t.dataset.f !== undefined) { $$('[data-f]').forEach(function (x) { x.classList.toggle('on', x === t); }); $$('.pc').forEach(function (c) { c.style.display = !t.dataset.f || c.dataset.cat === t.dataset.f ? '' : 'none'; }); return; }
    if (t.hasAttribute('data-cartbar')) { e.preventDefault(); open(); return; }
    if (t.hasAttribute('data-cart')) return open();
    if (t.hasAttribute('data-close')) return close();
    var id = t.dataset.add || t.dataset.inc || t.dataset.dec || t.dataset.rm, i = BY[id]; if (!i) return;
    if (t.dataset.add || t.dataset.inc) { if ((cart[id] || 0) >= i.m) { alertMsg('Maximum quantity reached for ' + i.t + '.'); } else cart[id] = (cart[id] || 0) + 1; if (t.dataset.add) { t.innerHTML = 'Added ✓'; setTimeout(function () { t.innerHTML = 'Add <span>+</span>'; }, 1200); if (window.gtag) gtag('event', 'add_to_cart', { currency: 'INR', value: i.p, items: [{ item_id: String(i.id), item_name: i.t, price: i.p }] }); } }
    if (t.dataset.dec) { cart[id] = (cart[id] || 0) - 1; if (cart[id] <= 0) delete cart[id]; }
    if (t.dataset.rm) delete cart[id];
    save(); render();
  });
  function alertMsg(m) { if (err) { err.textContent = m; err.hidden = false; } }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  function loadRzp() { return new Promise(function (ok, no) { if (window.Razorpay) return ok(); var s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = ok; s.onerror = function () { no(new Error('Could not load the payment window. Check your connection and try again.')); }; document.head.appendChild(s); }); }
  if (form) form.addEventListener('submit', function (e) {
    e.preventDefault(); err.hidden = true;
    if (!count()) return alertMsg('Your cart is empty.');
    if (!form.reportValidity()) return;
    var fd = new FormData(form), btn = form.querySelector('button[type=submit]');
    var body = { name: fd.get('name'), phone: fd.get('phone'), email: fd.get('email'), pref_date: fd.get('pref_date'), notes: fd.get('notes'), company: fd.get('company'), consent: !!fd.get('consent'),
      items: Object.keys(cart).map(function (k) { return { id: +k, qty: cart[k] }; }) };
    btn.disabled = true; btn.style.opacity = .6;
    if (window.gtag) gtag('event', 'begin_checkout', { currency: 'INR', value: total() });
    fetch('/api/shop/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }).then(function (o) {
      if (!o.ok) throw new Error(o.error || 'Something went wrong.');
      return loadRzp().then(function () {
        var done = function (url) { location.href = url; };
        var back = '/shop/order/?no=' + encodeURIComponent(o.order_no) + '&t=' + o.token;
        var rz = new Razorpay({ key: o.key, amount: o.amount, currency: 'INR', name: 'Hasta Wellness', description: 'Order ' + o.order_no + ' · HASWEL CARE Pvt Ltd', order_id: o.rp_order_id, prefill: o.prefill,
          notes: { order_no: o.order_no }, theme: { color: '#34595e' },
          handler: function (resp) {
            fetch('/api/shop/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ order_no: o.order_no, token: o.token, razorpay_order_id: resp.razorpay_order_id, razorpay_payment_id: resp.razorpay_payment_id, razorpay_signature: resp.razorpay_signature }) })
              .then(function () { done(back); }, function () { done(back); });
          },
          modal: { ondismiss: function () { btn.disabled = false; btn.style.opacity = 1; alertMsg('Payment was not completed. You can try again — nothing has been charged unless you saw a success message.'); } } });
        rz.on('payment.failed', function (r) { alertMsg('Payment failed: ' + ((r.error && r.error.description) || 'please try another method.')); });
        rz.open();
      });
    }).catch(function (x) { btn.disabled = false; btn.style.opacity = 1; alertMsg(x.message); });
  });
  render();
})();
