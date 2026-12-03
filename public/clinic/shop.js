// Online shop (website orders paid through Razorpay) — clinic app screens.
import { api, esc, icon, toast, modal, formData, busy, field, inp, sel, emptyState, inr, initials, first, wa } from '../ems/core.js?v=15';

const ST = { pending: ['Awaiting payment', 'muted'], paid: ['Paid — to handle', 'gold'], ready: ['Ready / booked', 'teal'], done: ['Completed', 'good'], cancelled: ['Cancelled', 'muted'], refunded: ['Refunded', 'alert'], failed: ['Payment failed', 'muted'] };
const badge = s => { const [l, c] = ST[s] || [s, 'muted']; return `<span class="pill" style="background:var(--${c === 'muted' ? 'line' : c + '-soft'},#eee);color:var(--${c === 'muted' ? 'ink-2' : c},#333)">${esc(l)}</span>`; };
const when = utc => utc ? new Date(new Date(utc).getTime() + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ') : '';

export async function viewShop(MAIN, tab, q, ctx) {
  const tabs = [['orders', 'Orders'], ['items', 'Sold online'], ['setup', 'Payment setup']];
  MAIN.innerHTML = `<div class="head"><div><h1>Online shop</h1><p>Orders paid on hastawellnessclinic.com/shop through Razorpay, and what the website sells.</p></div>
    <div class="acts"><a class="btn ghost" href="https://hastawellnessclinic.com/shop/" target="_blank" rel="noopener">${icon('external-link', 16)}Open the shop</a></div></div>
    <div class="seg" style="margin-bottom:14px">${tabs.map(([k, l]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div><div data-body></div>`;
  MAIN.querySelectorAll('[data-t]').forEach(b => b.onclick = () => ctx.go(`#/shop?tab=${b.dataset.t}`));
  const body = MAIN.querySelector('[data-body]');
  if (tab === 'items') return viewItems(body, q, ctx);
  if (tab === 'setup') return viewSetup(body);
  return viewOrders(body, q.get('s') || 'open', ctx);
}

async function viewOrders(el, s, ctx) {
  const [{ orders, counts }, cfg] = await Promise.all([api('/clinic/shop/orders?status=' + encodeURIComponent(s)), api('/clinic/shop/config')]);
  const F = [['open', `To handle${counts.paid + counts.ready ? ` (${counts.paid + counts.ready})` : ''}`], ['done', 'Completed'], ['refunded', 'Refunded'], ['all', 'All']];
  el.innerHTML = `${cfg.paused ? `<div class="notice" style="margin-bottom:12px">${icon('alert-triangle', 16)}<span>Online checkout is <b>paused</b>. See <a href="#/shop?tab=setup">Payment setup</a>.</span></div>` : !cfg.keys ? `<div class="notice" style="margin-bottom:12px">${icon('alert-triangle', 16)}<span>Online payment is <b>not switched on</b> — the shop shows items but checkout is closed. See <a href="#/shop?tab=setup">Payment setup</a>.</span></div>` : cfg.mode === 'test' ? `<div class="notice" style="margin-bottom:12px">${icon('info', 16)}<span><b>Test mode</b>: payments are not real. Switch to live keys in Payment setup before announcing the shop.</span></div>` : ''}
    <div class="seg" style="margin-bottom:12px">${F.map(([k, l]) => `<button data-s="${k}" class="${k === s ? 'on' : ''}">${l}</button>`).join('')}</div>
    <section class="panel flush"><div class="rows">${orders.length ? orders.map(o => `<div class="row" style="flex-wrap:wrap;cursor:pointer" data-o="${o.id}"><span class="avatar">${esc(initials(o.name))}</span>
      <div class="grow" style="min-width:220px"><b>${esc(o.name)} · ${esc(o.order_no || '')}</b> ${badge(o.status)}
        <span style="display:block">${esc(o.items || '')}</span>
        <span class="small muted" style="display:block">${esc(when(o.paid_at || o.created_at))} · ${o.fulfilment === 'visit' ? `Visit${o.pref_date ? ' · prefers ' + esc(o.pref_date) : ''}` : 'Collect at clinic'}${o.method ? ' · ' + esc(o.method) : ''}${o.invoice_no ? ' · bill ' + esc(o.invoice_no) : ''}</span></div>
      <b style="font-size:17px">${inr(o.total)}</b></div>`).join('') : emptyState('inbox', s === 'open' ? 'No online orders waiting.' : 'No orders here.')}</div></section>`;
  el.querySelectorAll('[data-s]').forEach(b => b.onclick = () => ctx.go(`#/shop?tab=orders&s=${b.dataset.s}`));
  el.querySelectorAll('[data-o]').forEach(r => r.onclick = () => orderModal(+r.dataset.o, ctx));
}

async function orderModal(id, ctx) {
  const { order: o, items, patients } = await api('/clinic/shop/orders/' + id);
  const paid = ['paid', 'ready', 'done'].includes(o.status);
  const msg = o.fulfilment === 'visit' ? `Hello ${first(o.name)}, thank you for your payment for order ${o.order_no} at Hasta Wellness. When would you like to come in?` : `Hello ${first(o.name)}, your Hasta Wellness order ${o.order_no} is ready to collect at the clinic (Anjali Arcade, Technopark Phase 3 Road). Open 10 am – 8:30 pm.`;
  modal({ title: `Order ${o.order_no}`, wide: true, body: `
    <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><div>${badge(o.status)} <span class="small muted">${esc(when(o.created_at))}</span></div><b style="font-size:20px">${inr(o.total)}</b></div>
    <table style="width:100%;border-collapse:collapse;margin:12px 0">${items.map(i => `<tr><td style="padding:8px 0;border-bottom:1px solid var(--line)">${i.qty} × ${esc(i.name)}<div class="small muted">${i.kind === 'product' ? 'Product' : 'Service / package'} · ${inr(i.unit_price)} each incl. GST</div></td><td style="text-align:right;border-bottom:1px solid var(--line)">${inr(i.line_total)}</td></tr>`).join('')}</table>
    <div class="grid2"><div><div class="small muted">Customer</div><b>${esc(o.name)}</b><div>${esc(o.phone)}${o.email ? ' · ' + esc(o.email) : ''}</div></div>
      <div><div class="small muted">How</div><b>${o.fulfilment === 'visit' ? 'Visit the clinic' : 'Collect at the clinic'}</b>${o.pref_date ? `<div>Prefers ${esc(o.pref_date)}</div>` : ''}</div></div>
    ${o.notes ? `<p style="margin-top:10px"><span class="small muted">Customer note</span><br>${esc(o.notes)}</p>` : ''}
    <p class="small muted" style="margin-top:10px">Razorpay payment: ${esc(o.rp_payment_id || '—')}${o.method ? ' · ' + esc(o.method) : ''}${o.paid_at ? ' · paid ' + esc(when(o.paid_at)) : ''}${o.refund_id ? ` · refund ${esc(o.refund_id)} ₹${o.refund_amount}` : ''}</p>
    ${o.staff_note ? `<p class="small" style="margin-top:4px">Note: ${esc(o.staff_note)}</p>` : ''}${o.handled_by ? `<p class="small muted">Last handled by ${esc(o.handled_by)} · ${esc(when(o.handled_at))}</p>` : ''}
    ${paid && !o.invoice_id ? `<div class="notice" style="margin-top:12px">${icon('receipt', 16)}<span>Make the bill when the customer collects or is treated. It is created at the online price and marked paid by Razorpay.</span></div>
      ${patients.length > 1 ? field('Patient for the bill', sel('patient_id', patients.map(p => [p.id, `${p.name} · ${p.patient_no}`]), patients[0].id, 'data-pt')) : `<p class="small muted">${patients.length ? `Bill goes to ${esc(patients[0].name)} (${esc(patients[0].patient_no)}).` : 'No patient with this mobile yet — one will be created.'}</p>`}` : ''}
    ${o.invoice_id ? `<p style="margin-top:10px;display:flex;gap:6px;align-items:center">${icon('receipt', 15)} Bill <a href="#/invoice/${o.invoice_id}" data-close>${esc(o.invoice_no || 'open')}</a></p>` : ''}`,
    actions: `<a class="btn ghost sm icon" href="tel:${esc(o.phone)}" aria-label="Call">${icon('phone', 16)}</a><a class="btn ghost sm" href="${wa(o.phone, msg)}" target="_blank" rel="noopener">${icon('message-circle', 16)}WhatsApp</a>
      <span style="flex:1"></span>
      ${paid ? `<button class="btn ghost sm" data-refund>Refund</button>` : ''}
      ${o.status === 'paid' ? `<button class="btn ghost sm" data-st="ready">${o.fulfilment === 'visit' ? 'Appointment fixed' : 'Ready to collect'}</button>` : ''}
      ${['pending', 'failed'].includes(o.status) ? `<button class="btn ghost sm" data-st="cancelled">Cancel</button>` : ''}
      ${paid && !o.invoice_id ? `<button class="btn sm" data-bill>${icon('receipt', 16)}Make bill</button>` : ''}
      ${['paid', 'ready'].includes(o.status) ? `<button class="btn sm gold" data-st="done">${icon('check', 16)}Completed</button>` : ''}`,
    onMount(el, close) {
      const after = () => { close(); ctx.route(); ctx.badge && ctx.badge(); };
      el.querySelectorAll('[data-st]').forEach(b => b.onclick = () => busy(b, () => api(`/clinic/shop/orders/${id}/status`, { method: 'POST', body: { status: b.dataset.st } }), true).then(() => { toast('Order updated'); after(); }).catch(e => toast(e.message, true)));
      const bill = el.querySelector('[data-bill]');
      if (bill) bill.onclick = () => busy(bill, () => api(`/clinic/shop/orders/${id}/bill`, { method: 'POST', body: { patient_id: el.querySelector('[data-pt]')?.value || null } }), true)
        .then(x => { toast('Bill made and marked paid'); close(); ctx.go(`#/invoice/${x.invoice_id}`); }).catch(e => toast(e.message, true));
      const rf = el.querySelector('[data-refund]');
      if (rf) rf.onclick = () => refundModal(o, after);
    } });
}

function refundModal(o, after) {
  modal({ title: `Refund ${o.order_no}`, body: `<p>The money goes back to the customer's original payment method through Razorpay, usually within 5–7 working days. This cannot be undone.</p>
    <form data-f class="stack">${field('Amount (₹)', inp('amount', Math.round((o.total - (o.refund_amount || 0)) * 100) / 100, `type="number" step="0.01" min="1" max="${o.total - (o.refund_amount || 0)}"`), `paid ${inr(o.total)}${o.refund_amount ? ` · already refunded ${inr(o.refund_amount)}` : ''}`)}${field('Reason', inp('reason', '', 'maxlength="120" placeholder="e.g. treatment not suitable after consultation"'))}</form>`,
    actions: `<button class="btn ghost" data-close>Back</button><button class="btn" data-go style="background:var(--alert);border-color:var(--alert)">Refund now</button>`,
    onMount(el, close) {
      const g = el.querySelector('[data-go]');
      g.onclick = () => busy(g, () => api(`/clinic/shop/orders/${o.id}/refund`, { method: 'POST', body: formData(el.querySelector('[data-f]')) }), true).then(x => { toast(`Refund of ${inr(x.amount)} started`); close(); after(); }).catch(e => toast(e.message, true));
    } });
}

async function viewItems(el, q, ctx) {
  const { items, cats } = await api('/clinic/shop/items');
  let only = q.get('only') !== '0', term = '';
  const draw = () => {
    const t = term.toLowerCase();
    const list = items.filter(i => (!only || i.web_sell) && (!t || `${i.name} ${i.web_title || ''} ${i.dept || ''} ${i.category || ''}`.toLowerCase().includes(t))).slice(0, 300);
    el.querySelector('[data-list]').innerHTML = list.length ? list.map(i => `<div class="row" style="flex-wrap:wrap"><div class="grow" style="min-width:220px"><b>${esc(i.web_title || i.name)}</b> ${i.web_sell ? '<span class="pill" style="background:var(--good-soft,#e5f3ea);color:var(--good,#287a47)">Online</span>' : ''}${i.ems ? ' <span class="pill" style="background:#fdeaea;color:#a33">EMS — keep off the website</span>' : ''}
        <span class="small muted" style="display:block">${esc(i.dept || '')}${i.category ? ' · ' + esc(i.category) : ''} · ${esc(i.web_cat)}${i.kind === 'product' && i.track_stock ? ` · ${i.on_hand} in stock` : ''}${i.web_image ? ' · photo ✓' : ''}</span></div>
      <div style="text-align:right"><b>${inr(i.price)}</b>${i.price < i.list ? `<div class="small muted"><s>${inr(i.list)}</s></div>` : '<div class="small muted">incl. GST</div>'}</div>
      <button class="btn sm ${i.web_sell ? 'ghost' : ''}" data-e="${i.id}">${icon('pencil', 15)}${i.web_sell ? 'Edit' : 'Sell online'}</button></div>`).join('') : emptyState('package', only ? 'Nothing is sold online yet. Untick "Online only" and choose items to add.' : 'No items match.');
    el.querySelectorAll('[data-e]').forEach(b => b.onclick = () => itemModal(items.find(i => i.id === +b.dataset.e), cats, () => ctx.route()));
  };
  el.innerHTML = `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px"><input class="in" data-q placeholder="Search the price list" style="max-width:320px">
    <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-only ${only ? 'checked' : ''}> Online only</label>
    <span class="small muted">Medicines, EMS packages and items without a price can't be sold online.</span></div>
    <section class="panel flush"><div class="rows" data-list></div></section>`;
  el.querySelector('[data-q]').oninput = e => { term = e.target.value; draw(); };
  el.querySelector('[data-only]').onchange = e => { only = e.target.checked; draw(); };
  draw();
}

function itemModal(i, cats, reload) {
  modal({ title: i.name, wide: true, body: `<form data-f class="stack">
    <label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" name="web_sell" ${i.web_sell ? 'checked' : ''}> Show in the online shop</label>
    <div class="grid2">${field('Name on the website', inp('web_title', i.web_title || '', `maxlength="90" placeholder="${esc(i.name)}"`))}${field('Shop section', sel('web_cat', cats, i.web_cat))}</div>
    ${field('Short description', `<textarea class="in" name="web_desc" rows="3" maxlength="300" placeholder="What it is, who it's for, what's included">${esc(i.web_desc || '')}</textarea>`)}
    <div class="grid2">${field('Online price incl. GST (₹)', inp('web_price', i.web_price ?? '', `type="number" step="1" min="1" max="${i.list}" placeholder="${i.list}"`), `list price ${inr(i.list)} incl. GST · leave blank to use it`)}${field('Order in the shop', inp('web_order', i.web_order || 0, 'type="number" step="1"'), 'lower shows first')}</div>
    ${field('Photo', `<input type="file" accept="image/jpeg,image/png,image/webp" data-img class="in">`, i.web_image ? 'a photo is uploaded; choose a new one to replace it' : 'square or 4:3 works best')}
    ${i.ems ? `<div class="notice">${icon('alert-triangle', 16)}<span>EMS prices are kept off the website. Sell EMS packages from the EMS app.</span></div>` : ''}</form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>${icon('check', 18)}Save</button>`,
    onMount(el, close) {
      const f = el.querySelector('[data-f]'), sv = el.querySelector('[data-save]');
      sv.onclick = () => busy(sv, async () => {
        const d = formData(f); d.web_sell = f.web_sell.checked;
        const r = await api(`/clinic/shop/items/${i.id}`, { method: 'PUT', body: d });
        const file = el.querySelector('[data-img]').files[0];
        if (file) await api(`/clinic/shop/items/${i.id}/image`, { method: 'POST', body: { data: await shrink(file) } });
        return r;
      }, true).then(() => { toast('Saved'); close(); reload(); }).catch(e => toast(e.message, true));
    } });
}
// Resize to max 1200 px and re-encode as JPEG so uploads stay small.
function shrink(file) {
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const s = Math.min(1, 1200 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.85)); };
    img.onerror = () => no(new Error('That file is not a photo we can read.'));
    img.src = url;
  });
}

async function viewSetup(el) {
  const c = await api('/clinic/shop/config');
  const row = (ok, t, d) => `<div class="row"><span style="color:var(--${ok ? 'good' : 'alert'})">${icon(ok ? 'check-circle' : 'alert-triangle', 20)}</span><div class="grow"><b>${t}</b><span class="small muted" style="display:block">${d}</span></div></div>`;
  el.innerHTML = `<section class="panel flush"><div class="rows">
    ${row(c.keys, c.keys ? `Razorpay keys added · ${c.mode === 'live' ? 'LIVE' : 'TEST'} mode` : 'Razorpay keys not added', c.keys ? (c.mode === 'live' ? 'Real payments are being accepted.' : 'Test payments only. Add the live keys when Razorpay approves hastawellnessclinic.com.') : 'Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET as secrets in Cloudflare (Workers → hasta-wellness-clinic → Settings → Variables and Secrets).')}
    ${row(!!c.last_webhook, c.last_webhook ? `Last Razorpay webhook received ${esc(when(c.last_webhook.at))} (${esc(c.last_webhook.event)})` : 'No Razorpay webhook received yet', c.last_webhook ? 'Razorpay is reaching the website. Payments are confirmed even if the customer closes the page.' : 'After the next payment or refund this should show the time. If it stays empty, check the webhook URL and secret in Razorpay → Webhooks.')}
    ${row(c.webhook, c.webhook ? 'Webhook secret added' : 'Webhook not set up', `In Razorpay: Account & Settings → Webhooks → Add. URL <code>${esc(c.webhook_url)}</code>, events payment.captured, payment.failed, order.paid, refund.processed. Put the same secret in Cloudflare as RAZORPAY_WEBHOOK_SECRET.`)}
    ${row(!c.paused, c.paused ? 'Online checkout is PAUSED' : 'Online checkout is open', c.paused ? 'The shop shows items with “Call to book”; nobody can pay online. Open it again once the Hasta Wellness Razorpay account keys are in.' : 'Customers can pay online.')}
    ${row(true, 'Policy pages are live', 'Terms, refund policy, delivery policy and contact pages are on the website, as Razorpay requires.')}
  </div></section><p style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" data-check>${icon('refresh-cw', 16)}Test connection</button><button class="btn ${c.paused ? '' : 'ghost'}" data-pause>${c.paused ? 'Open online checkout' : 'Pause online checkout'}</button></p><div data-res style="margin-top:10px"></div><p class="small muted" style="margin-top:10px">The full step-by-step guide is in the Razorpay setup PDF.</p>`;
  const ck = el.querySelector('[data-check]');
  ck.onclick = () => busy(ck, () => api('/clinic/shop/check'), true).then(r => { el.querySelector('[data-res]').innerHTML = r.ok ? `<div class="notice" style="background:var(--good-soft,#e5f3ea)">${icon('check-circle', 16)}<span><b>Connected.</b> Razorpay accepted key ${esc(r.key)} (${r.mode === 'live' ? 'LIVE' : 'TEST'} mode).${r.webhook ? '' : ' Webhook secret missing.'}</span></div>` : `<div class="notice">${icon('alert-triangle', 16)}<span><b>Not working.</b> ${esc(r.error)}${r.key ? ` (key ${esc(r.key)})` : ''}</span></div>`; }).catch(e => toast(e.message, true));
  const pb = el.querySelector('[data-pause]');
  pb.onclick = () => busy(pb, () => api('/clinic/shop/pause', { method: 'POST', body: { paused: !c.paused } }), true).then(() => { toast(c.paused ? 'Checkout opened' : 'Checkout paused'); viewSetup(el); }).catch(e => toast(e.message, true));
}
