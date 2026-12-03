// Online shop (website orders paid through Razorpay) — clinic app screens.
import { BASE, api, esc, icon, toast, modal, formData, busy, field, inp, sel, emptyState, inr, initials, first, wa } from '../ems/core.js?v=15';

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

/* ---------------- What the website sells: smart listing ---------------- */
const CSS = `<style>
.sh-sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px}
.sh-sum .k{background:var(--card,#fff);border:1px solid var(--line,#e5e5e5);border-radius:12px;padding:12px 14px;cursor:pointer}
.sh-sum .k b{display:block;font-size:22px}.sh-sum .k.on{outline:2px solid var(--teal,#34595e)}
.sh-sug{display:flex;gap:10px;overflow-x:auto;padding-bottom:6px;margin-bottom:14px}
.sh-sug .c{flex:0 0 220px;border:1px dashed var(--teal,#34595e);border-radius:12px;padding:12px;background:var(--teal-soft,#eef4f4)}
.sh-row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.sh-th{width:52px;height:52px;border-radius:10px;background:#eef1f1 center/cover no-repeat;flex:0 0 52px;display:grid;place-items:center;color:#9aa}
.sh-miss{display:inline-block;font-size:11.5px;padding:1px 7px;border-radius:99px;background:#fff4e0;color:#8a5a00;margin:3px 4px 0 0}
.sh-miss.ok{background:#e5f3ea;color:#287a47}.sh-miss.ai{background:#efeafd;color:#5b3fb5}
.sh-bar{position:sticky;bottom:10px;z-index:5;display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#1f3a3d;color:#fff;border-radius:14px;padding:10px 14px;margin-top:12px;box-shadow:0 8px 24px rgba(0,0,0,.2)}
.sh-ed{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:18px}@media(max-width:820px){.sh-ed{grid-template-columns:1fr}}
.sh-pv{position:sticky;top:0;border:1px solid var(--line,#e5e5e5);border-radius:14px;overflow:hidden;background:#fff;align-self:start}
.sh-pv .im{aspect-ratio:1;background:#eef1f1 center/cover no-repeat;display:grid;place-items:center;color:#9aa;font-size:13px}
.sh-pv .bd{padding:12px}.sh-pv .sec{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#6b8b8e}
.sh-pv h4{margin:4px 0 6px;font-size:16px}.sh-pv p{font-size:13px;color:#555;margin:0 0 10px;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.sh-drop{border:2px dashed var(--line,#cfd8d8);border-radius:12px;padding:14px;text-align:center;cursor:pointer;font-size:13px;color:#567}
.sh-drop.over{border-color:var(--teal,#34595e);background:var(--teal-soft,#eef4f4)}
.sh-ai{display:flex;gap:8px;align-items:flex-end;background:#f6f3ff;border:1px solid #e3dcfb;border-radius:12px;padding:10px}
.sh-chips button{margin:4px 4px 0 0}
.sh-src{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.sh-pick{margin-top:10px;border:1px solid var(--line,#e5e5e5);border-radius:12px;padding:10px;background:#fafbfb}
.sh-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;margin-top:10px}
.sh-tiles button{padding:0;border:2px solid transparent;border-radius:10px;overflow:hidden;background:#fff;cursor:pointer;aspect-ratio:1}
.sh-tiles button:hover,.sh-tiles button:focus{border-color:var(--teal,#34595e)}
.sh-tiles img{width:100%;height:100%;object-fit:contain;display:block}
</style>`;
// What a listing still needs before it looks right on the website.
function checks(i) {
  return [
    ['Photo', !!i.web_image],
    ['Description', (i.web_desc || '').length >= 60],
    ['Checked by staff', !i.web_ai],
    ...(i.kind === 'product' && i.track_stock ? [['In stock', i.on_hand - (i.reserved || 0) >= 1]] : []),
  ];
}
const needsWork = i => i.web_sell && checks(i).some(c => !c[1]);
const missChips = i => i.web_sell ? checks(i).filter(c => !c[1]).map(([l]) => l === 'Checked by staff' ? '<span class="sh-miss ai">✦ auto-written — check</span>' : `<span class="sh-miss">${l === 'In stock' ? 'out of stock' : 'no ' + l.toLowerCase()}</span>`).join('') || '<span class="sh-miss ok">ready</span>' : '';
const thumb = i => `<span class="sh-th" style="${i.web_image ? `background-image:url('${BASE}/shop-img/${esc(i.web_image)}')` : ''}">${i.web_image ? '' : icon('camera', 18)}</span>`;

async function viewItems(el, q, ctx) {
  const D = await api('/clinic/shop/items');
  const { items, cats } = D;
  let view = q.get('v') || (items.some(i => i.web_sell) ? 'online' : 'all'), term = '';
  const picked = new Set();
  const online = items.filter(i => i.web_sell), work = online.filter(needsWork);
  const sugg = items.filter(i => !i.web_sell && !i.ems && i.sold90 > 0).sort((a, b) => b.sold90 - a.sold90).slice(0, 8);
  const reload = v => ctx.go(`#/shop?tab=items&v=${v || view}&r=${Date.now()}`);
  const draw = () => {
    const t = term.toLowerCase();
    const pool = view === 'online' ? online : view === 'work' ? work : view === 'off' ? items.filter(i => !i.web_sell) : items;
    const list = pool.filter(i => !t || `${i.name} ${i.web_title || ''} ${i.dept || ''} ${i.category || ''}`.toLowerCase().includes(t)).slice(0, 300);
    el.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === view));
    el.querySelector('[data-list]').innerHTML = list.length ? list.map(i => `<div class="row sh-row">
      <input type="checkbox" data-p="${i.id}" ${picked.has(i.id) ? 'checked' : ''} ${i.ems ? 'disabled' : ''} aria-label="Select ${esc(i.name)}">${thumb(i)}
      <div class="grow" style="min-width:200px"><b>${esc(i.web_title || i.name)}</b> ${i.web_sell ? '<span class="pill" style="background:var(--good-soft,#e5f3ea);color:var(--good,#287a47)">Online</span>' : ''}${i.ems ? ' <span class="pill" style="background:#fdeaea;color:#a33">EMS — keep off the website</span>' : ''}
        <span class="small muted" style="display:block">${esc(i.dept || '')}${i.category ? ' · ' + esc(i.category) : ''} · ${esc(i.web_cat)}${i.kind === 'product' && i.track_stock ? ` · ${i.on_hand} in stock${i.reserved ? ` (${i.reserved} held for online orders)` : ''}` : ''}${i.sold90 ? ` · ${i.sold90} sold in 90 days` : ''}</span>${missChips(i)}</div>
      <div style="text-align:right"><b>${inr(i.price)}</b>${i.price < i.list ? `<div class="small muted"><s>${inr(i.list)}</s></div>` : '<div class="small muted">incl. GST</div>'}</div>
      <button class="btn sm ${i.web_sell ? 'ghost' : ''}" data-e="${i.id}" ${i.ems ? 'disabled' : ''}>${icon(i.web_sell ? 'pencil' : 'sparkles', 15)}${i.web_sell ? 'Edit' : 'Sell online'}</button></div>`).join('')
      : emptyState('package', view === 'work' ? 'Every online listing is complete.' : view === 'online' ? 'Nothing is sold online yet. Pick items from "Not online" or use the suggestions above.' : 'No items match.');
    el.querySelectorAll('[data-e]').forEach(b => b.onclick = () => itemModal(items.find(i => i.id === +b.dataset.e), D, () => reload()));
    el.querySelectorAll('[data-p]').forEach(c => c.onchange = () => { c.checked ? picked.add(+c.dataset.p) : picked.delete(+c.dataset.p); bar(); });
    bar();
  };
  const bar = () => {
    const b = el.querySelector('[data-bar]');
    if (!picked.size) { b.hidden = true; return; }
    const sel = items.filter(i => picked.has(i.id)), anyOff = sel.some(i => !i.web_sell), anyOn = sel.some(i => i.web_sell);
    b.hidden = false;
    b.innerHTML = `<b>${picked.size} selected</b><span style="flex:1"></span>
      ${anyOff ? `<button class="btn sm gold" data-b="on">${icon('sparkles', 15)}Put online — write text automatically</button>` : ''}
      ${anyOn ? `<button class="btn sm" data-b="rewrite" style="background:#fff;color:#1f3a3d">${icon('refresh-cw', 15)}Rewrite text</button><button class="btn sm" data-b="off" style="background:#fff;color:#1f3a3d">${icon('eye-off', 15)}Take offline</button>` : ''}
      <button class="btn sm quiet" data-b="clear" style="color:#fff">Clear</button>`;
    b.querySelectorAll('[data-b]').forEach(x => x.onclick = () => {
      const a = x.dataset.b;
      if (a === 'clear') { picked.clear(); draw(); return; }
      if (a === 'rewrite' && !confirmRewrite(sel)) return;
      const ids = [...picked].filter(id => { const i = items.find(z => z.id === id); return a === 'on' ? !i.web_sell : a === 'rewrite' || a === 'off' ? i.web_sell : true; });
      busy(x, () => api('/clinic/shop/items/bulk', { method: 'POST', body: { ids, online: a !== 'off', rewrite: a === 'rewrite' } }), true)
        .then(r => { toast(a === 'off' ? `${r.done} taken offline` : `${r.done} online${r.ai ? ` · ${r.ai} written by AI` : ''}${r.template ? ` · ${r.template} from template` : ''}${r.skipped.length ? ` · skipped ${r.skipped.length}` : ''}`); if (r.skipped.length) setTimeout(() => toast('Skipped: ' + r.skipped.join(', '), true), 300); reload(a === 'off' ? 'off' : 'work'); })
        .catch(e => toast(e.message, true));
    });
  };
  const confirmRewrite = sel => window.confirm(`Replace the website name and description of ${sel.filter(i => i.web_sell).length} online item(s) with new automatic text? You can edit each one afterwards.`);
  const photos = online.filter(i => !i.web_image).length, autoText = online.filter(i => i.web_ai).length;
  el.innerHTML = `${CSS}
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
      ${D.admin ? `<button class="btn gold" data-new>${icon('plus', 18)}New product or service</button>` : ''}
      ${work.length ? `<button class="btn ghost" data-fix>${icon('sparkles', 16)}Fill missing text</button>` : ''}
      <span class="small muted">${D.ai ? `${icon('sparkles', 13)} AI writing is on` : 'Automatic text uses templates'} · medicines and EMS are never sold online</span></div>
    <div class="sh-sum">
      <div class="k" data-v="online"><b>${online.length}</b><span class="small muted">online now</span></div>
      <div class="k" data-v="work"><b style="color:${work.length ? '#b06d00' : 'inherit'}">${work.length}</b><span class="small muted">need attention${photos ? ` · ${photos} no photo` : ''}${autoText ? ` · ${autoText} to check` : ''}</span></div>
      <div class="k" data-v="off"><b>${items.length - online.length}</b><span class="small muted">in price list, not online</span></div>
      <div class="k" data-v="all"><b>${items.length}</b><span class="small muted">all sellable items</span></div></div>
    ${sugg.length ? `<h4 style="margin:0 0 8px">${icon('trending-up', 16)} Popular at the clinic, not online yet</h4><div class="sh-sug">${sugg.map(i => `<div class="c"><b>${esc(i.name)}</b><div class="small muted">${i.sold90} sold to ${i.buyers90} client${i.buyers90 === 1 ? '' : 's'} in 90 days · ${inr(i.list)}</div>
      <button class="btn sm" style="margin-top:8px" data-quick="${i.id}">${icon('sparkles', 14)}Add to shop</button></div>`).join('')}</div>` : ''}
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px"><input class="in" data-q placeholder="Search the price list" style="max-width:320px">
      <label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-all> Select all shown</label></div>
    <section class="panel flush"><div class="rows" data-list></div></section><div class="sh-bar" data-bar hidden></div>`;
  el.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { view = b.dataset.v; picked.clear(); draw(); });
  el.querySelector('[data-q]').oninput = e => { term = e.target.value; draw(); };
  el.querySelector('[data-all]').onchange = e => { el.querySelectorAll('[data-p]:not([disabled])').forEach(c => { c.checked = e.target.checked; e.target.checked ? picked.add(+c.dataset.p) : picked.delete(+c.dataset.p); }); bar(); };
  const nb = el.querySelector('[data-new]'); if (nb) nb.onclick = () => newModal(D, id => reload('work'));
  const fx = el.querySelector('[data-fix]'); if (fx) fx.onclick = () => busy(fx, () => api('/clinic/shop/items/bulk', { method: 'POST', body: { ids: work.filter(i => (i.web_desc || '').length < 60 || !i.web_title).map(i => i.id), online: true } }), true)
    .then(r => { toast(r.done ? `Text written for ${r.done} item(s). Check them, then add photos.` : 'All descriptions are already filled. Add the missing photos.'); reload('work'); }).catch(e => toast(e.message, true));
  el.querySelectorAll('[data-quick]').forEach(b => b.onclick = () => busy(b, () => api('/clinic/shop/items/bulk', { method: 'POST', body: { ids: [+b.dataset.quick], online: true } }), true)
    .then(async () => { const fresh = await api('/clinic/shop/items'); const it = fresh.items.find(i => i.id === +b.dataset.quick); toast('Added. Check the text and add a photo.'); itemModal(it, fresh, () => reload('work')); })
    .catch(e => toast(e.message, true)));
  draw();
}

// Shared editor: website text (with AI), section, price, photo, live preview.
function editorHTML(i, D, extraTop = '') {
  const disc = i.list ? [0, 5, 10].map(p => [p, Math.round(i.list * (1 - p / 100))]) : [];
  return `${CSS}<div class="sh-ed"><form data-f class="stack" onsubmit="return false">${extraTop}
    <div class="sh-ai"><label class="f" style="flex:1;margin:0">Key facts for the writer <small>optional — e.g. "30 ml, vitamin C, for dull skin, use at night"</small><input class="in" name="hint" maxlength="300"></label>
      <button type="button" class="btn" data-ai style="white-space:nowrap">${icon('sparkles', 16)}Write it for me</button></div>
    <div class="small muted" data-aimsg></div>
    <label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" name="web_sell" ${i.web_sell !== 0 ? 'checked' : ''}> Show in the online shop</label>
    <div class="grid2">${field('Name on the website', inp('web_title', i.web_title || '', `maxlength="90" placeholder="${esc(i.name || '')}"`))}${field('Shop section', sel('web_cat', D.cats, i.web_cat || D.cats[2]))}</div>
    ${field('Short description', `<textarea class="in" name="web_desc" rows="4" maxlength="300" placeholder="What it is, who it's for, what's included">${esc(i.web_desc || '')}</textarea>`)}<div class="small muted" data-cnt style="margin-top:-8px"></div>
    ${i.list ? `<div class="grid2">${field('Online price incl. GST (₹)', inp('web_price', i.web_price ?? '', `type="number" step="1" min="1" max="${i.list}" placeholder="${i.list}"`), `list price ${inr(i.list)} · blank = list price`)}${field('Order in the shop', inp('web_order', i.web_order || 0, 'type="number" step="1"'), 'lower shows first')}</div>
    <div class="sh-chips small">Quick price: ${disc.map(([p, v]) => `<button type="button" class="btn sm ghost" data-pr="${p ? v : ''}">${p ? `${p}% off · ${inr(v)}` : `List ${inr(v)}`}</button>`).join('')}<div class="muted" data-dwarn></div></div>` : ''}
    <div><b style="font-size:13px">Photo</b><div class="sh-drop" data-drop tabindex="0">${icon('camera', 18)}<br>Drop a photo here, click to choose, or paste (Ctrl+V)<br><span class="muted">Any phone photo works: it is cropped square and made small automatically</span></div>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" data-fit> Show the whole photo (no crop, white background)</label>
      <input type="file" accept="image/*" data-img hidden>
      <div class="sh-src"><button type="button" class="btn sm ghost" data-src="link">${icon('link', 14)}From a web link</button><button type="button" class="btn sm ghost" data-src="search">${icon('search', 14)}Search the web</button><button type="button" class="btn sm ghost" data-src="gen">${icon('sparkles', 14)}Create with AI</button></div>
      <div class="sh-pick" data-pick hidden></div></div>
    <div data-chk class="small"></div></form>
    <div class="sh-pv"><div class="im" data-pim style="${i.web_image ? `background-image:url('${BASE}/shop-img/${esc(i.web_image)}')` : ''}">${i.web_image ? '' : 'No photo yet'}</div>
      <div class="bd"><div class="sec" data-psec></div><h4 data-pt></h4><p data-pd></p><b data-pp></b> <span class="small muted" data-pl></span>
      <div class="small muted" style="margin-top:8px">Preview of the website card</div></div></div></div>`;
}
function wireEditor(el, i, D) {
  const f = el.querySelector('[data-f]');
  const st = { photo: null, file: null, hadPhoto: !!i.web_image, edited: false };
  const listNow = () => i.list || (f.price_incl ? Math.round(+f.price_incl.value || 0) : 0);
  const pv = () => {
    const L = listNow(), wp = f.web_price && +f.web_price.value > 0 ? +f.web_price.value : L;
    el.querySelector('[data-psec]').textContent = f.web_cat.value;
    el.querySelector('[data-pt]').textContent = f.web_title.value || (f.name ? f.name.value : i.name) || 'Item name';
    el.querySelector('[data-pd]').textContent = f.web_desc.value || 'The description appears here.';
    el.querySelector('[data-pp]').textContent = L ? inr(wp) : '';
    el.querySelector('[data-pl]').innerHTML = L && wp < L ? `<s>${inr(L)}</s>` : '';
    const n = f.web_desc.value.length; el.querySelector('[data-cnt]').textContent = `${n}/300${n && n < 60 ? ' · a little more helps customers' : ''}`;
    const dw = el.querySelector('[data-dwarn]');
    if (dw) { const pct = L ? Math.round((1 - wp / L) * 100) : 0; dw.innerHTML = pct > 10 ? `<span style="color:#a33">${pct}% below the list price: discounts above 10% need Dr Akshara's approval.</span>` : ''; }
    const c = [['Name', !!(f.web_title.value || (f.name && f.name.value))], ['Description', f.web_desc.value.length >= 60], ['Photo', !!(st.photo || st.hadPhoto)]];
    el.querySelector('[data-chk]').innerHTML = c.map(([l, ok]) => `<span class="sh-miss ${ok ? 'ok' : ''}">${ok ? '✓' : '•'} ${l}</span>`).join('');
  };
  f.addEventListener('input', e => { if (['web_title', 'web_desc'].includes(e.target.name)) st.edited = true; pv(); });
  f.addEventListener('change', pv);
  el.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => { f.web_price.value = b.dataset.pr; pv(); });
  const ai = el.querySelector('[data-ai]');
  ai.onclick = () => {
    if (st.edited && (f.web_desc.value || f.web_title.value) && !confirm('Replace the name and description you have typed?')) return;
    const body = i.id ? { item_id: i.id, hint: f.hint.value } : { name: f.name.value, kind: f.kind.value, dept_id: f.dept_id.value, category: f.category.value, hint: f.hint.value };
    busy(ai, () => api('/clinic/shop/ai-fill', { method: 'POST', body }), true).then(r => {
      f.web_title.value = r.title; f.web_desc.value = r.desc; f.web_cat.value = r.section; st.edited = false;
      el.querySelector('[data-aimsg]').innerHTML = r.by === 'ai' ? `${icon('sparkles', 13)} Written by AI. Read it once and change anything that isn't right. Click again for another version.` : 'Written from a template (AI was not available). Add key facts above to make it richer.';
      pv();
    }).catch(e => toast(e.message, true));
  };
  // Photo: click, drag-and-drop or paste; cropped square (or fitted) and compressed in the browser.
  const drop = el.querySelector('[data-drop]'), fin = el.querySelector('[data-img]'), fit = el.querySelector('[data-fit]');
  const take = async file => {
    if (!file || !/^image\//.test(file.type)) return toast('That is not a photo.', true);
    try { st.file = file; st.photo = await squareImage(file, fit.checked); const im = el.querySelector('[data-pim]'); im.style.backgroundImage = `url('${st.photo}')`; im.textContent = ''; drop.innerHTML = `${icon('check', 16)} Photo ready (${Math.round(st.photo.length * 0.75 / 1024)} KB). Click or drop to change.`; pv(); }
    catch (e) { toast(e.message, true); }
  };
  drop.onclick = () => fin.click(); drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fin.click(); } };
  fin.onchange = () => take(fin.files[0]);
  fit.onchange = () => st.file && take(st.file);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files[0]); };
  const paste = e => { if (!document.body.contains(drop)) return document.removeEventListener('paste', paste); const it = [...(e.clipboardData || {}).items || []].find(x => x.type.startsWith('image/')); if (it) { e.preventDefault(); take(it.getAsFile()); } };
  document.addEventListener('paste', paste);
  // Photo sources: a web page or image address, a web image search, or an AI picture (services only).
  const pick = el.querySelector('[data-pick]'), genBtn = el.querySelector('[data-src="gen"]');
  const kindNow = () => i.kind || (f.kind ? f.kind.value : 'service');
  const syncGen = () => { genBtn.hidden = kindNow() === 'product'; if (genBtn.hidden && pick.dataset.mode === 'gen') pick.hidden = true; };
  if (f.kind) f.kind.addEventListener('change', syncGen); syncGen();
  const nameNow = () => (f.web_title.value || (f.name ? f.name.value : '') || i.name || '').trim();
  const prox = u => `${BASE}/api/clinic/shop/photo/proxy?u=${encodeURIComponent(u)}`;
  const NOTE = '<div class="small muted" style="margin-top:6px">Use the brand\'s own product photo or your supplier\'s. Don\'t use other clinics\' or shops\' own photography or pictures of people.</div>';
  const tiles = imgs => `<div class="sh-tiles">${imgs.map((x, k) => `<button type="button" data-t="${k}" title="${esc(x.site || '')}"><img src="${prox(x.thumb || x.img)}" alt="" loading="lazy"></button>`).join('')}</div><div class="small muted" style="margin-top:6px">Click a picture to use it.</div>`;
  const useWeb = (x, b) => busy(b, async () => {
    const r = await fetch(prox(x.img), { credentials: 'same-origin' }).catch(() => null);
    let blob = r && r.ok ? await r.blob() : null;
    if ((!blob || !blob.size) && x.thumb) { const r2 = await fetch(prox(x.thumb), { credentials: 'same-origin' }).catch(() => null); blob = r2 && r2.ok ? await r2.blob() : null; }
    if (!blob || !blob.size) throw new Error('That picture could not be downloaded. Try another one.');
    st.source = x.page || x.img; await take(new File([blob], 'web.jpg', { type: blob.type || 'image/jpeg' }));
    pick.querySelector('[data-got]').innerHTML = `${icon('check', 14)} Using a picture from ${esc(x.site || 'the web')}.`;
  }, true).catch(e => toast(e.message, true));
  const show = (imgs) => { const box = pick.querySelector('[data-res]'); box.innerHTML = tiles(imgs) + '<div class="small" data-got style="margin-top:6px"></div>'; box.querySelectorAll('[data-t]').forEach(b => { b.onclick = () => useWeb(imgs[+b.dataset.t], b); const im = b.querySelector('img'); im.addEventListener('error', () => b.remove()); im.addEventListener('load', () => { if (im.naturalWidth < 120) b.remove(); }); }); };
  el.querySelectorAll('[data-src]').forEach(b => b.onclick = () => {
    const mode = b.dataset.src;
    if (!pick.hidden && pick.dataset.mode === mode) { pick.hidden = true; return; }
    pick.hidden = false; pick.dataset.mode = mode;
    if (mode === 'link') pick.innerHTML = `<div style="display:flex;gap:6px"><input class="in" data-u placeholder="Paste the product page or image address (https://…)"><button type="button" class="btn sm" data-go>Find photos</button></div>${NOTE}<div data-res></div>`;
    if (mode === 'search') pick.innerHTML = `<div style="display:flex;gap:6px"><input class="in" data-u value="${esc(nameNow())}" placeholder="Brand and product name"><button type="button" class="btn sm" data-go>Search</button></div>${NOTE}<div data-res></div>`;
    if (mode === 'gen') pick.innerHTML = `<div style="display:flex;gap:6px"><input class="in" data-u placeholder="Optional: the look you want, e.g. 'facial treatment bed, towels, plants'"><button type="button" class="btn sm" data-go>${icon('sparkles', 14)}Create</button></div><div class="small muted" style="margin-top:6px">For services only. Takes about 10 seconds; no people, text or logos are drawn. Click again for a different picture.</div><div data-res></div>`;
    const u = pick.querySelector('[data-u]'), go = pick.querySelector('[data-go]');
    u.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } };
    go.onclick = () => {
      if (mode === 'gen') return busy(go, () => api('/clinic/shop/photo/generate', { method: 'POST', body: i.id ? { item_id: i.id, style: u.value } : { name: nameNow(), kind: kindNow(), style: u.value } }), true)
        .then(async r => { const bin = atob(r.data.split(',')[1]), arr = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) arr[k] = bin.charCodeAt(k);
          st.source = 'AI picture'; await take(new File([arr], 'ai.jpg', { type: 'image/jpeg' }));
          pick.querySelector('[data-res]').innerHTML = `<div class="small" style="margin-top:8px">${icon('check', 14)} AI picture added to the preview. Click Create again for another.</div>`; })
        .catch(e => toast(e.message, true));
      const body = mode === 'link' ? { url: u.value } : { q: u.value };
      busy(go, () => api(`/clinic/shop/photo/${mode}`, { method: 'POST', body }), true).then(r => show(r.images))
        .catch(e => { pick.querySelector('[data-res]').innerHTML = `<div class="small" style="margin-top:8px;color:#8a5a00">${esc(e.message)}${e.data && e.data.setup ? '<br>Setup (admin, about 5 minutes): create a free account at api-dashboard.search.brave.com, make an API key on the Search plan, then in Cloudflare open Workers → hasta-wellness-clinic → Settings → Variables and Secrets and add a secret named <b>BRAVE_SEARCH_KEY</b> with that key.' : ''}</div>`; });
    };
    if (mode === 'search' && u.value.length > 2) go.click(); else u.focus();
  });
  pv();
  return { f, st, cleanup: () => document.removeEventListener('paste', paste) };
}

function itemModal(i, D, reload) {
  let ed;
  modal({ title: i.web_sell ? `Edit · ${i.name}` : `Sell online · ${i.name}`, wide: true, body: editorHTML({ ...i, web_sell: 1 }, D)
      + (i.web_ai ? `<div class="notice" style="margin-top:10px">${icon('sparkles', 16)}<span>This text was written automatically. Saving marks it as checked.</span></div>` : ''),
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>${icon('check', 18)}Save</button>`,
    onMount(el, close) {
      ed = wireEditor(el, i, D);
      const x = () => { ed.cleanup(); close(); };
      el.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', ed.cleanup));
      const sv = el.querySelector('[data-save]');
      sv.onclick = () => busy(sv, async () => {
        const d = formData(ed.f); d.web_sell = ed.f.web_sell.checked; delete d.hint;
        const r = await api(`/clinic/shop/items/${i.id}`, { method: 'PUT', body: d });
        if (ed.st.photo) await api(`/clinic/shop/items/${i.id}/image`, { method: 'POST', body: { data: ed.st.photo } });
        return r;
      }, true).then(() => { toast('Saved — live on the website'); x(); reload(); }).catch(e => toast(e.message, true));
    } });
}

function newModal(D, after) {
  const top = `<div class="grid2">${field('Item name (price list)', inp('name', '', 'maxlength="160" required placeholder="e.g. Vitamin C Serum 30 ml"'))}${field('Type', sel('kind', [['service', 'Service / treatment'], ['product', 'Product']], 'service'))}</div>
    <div class="grid2">${field('Department', sel('dept_id', D.depts.map(d => [d.id, d.name]), D.depts[0] && D.depts[0].id))}${field('Category', inp('category', '', 'maxlength="80" placeholder="optional, e.g. Facials"'))}</div>
    <div class="grid2">${field('Price the customer pays (₹, incl. GST)', inp('price_incl', '', 'type="number" step="1" min="1" required'))}${field('GST rate', sel('gst_rate', [[18, '18%'], [12, '12%'], [5, '5%'], [0, '0% (exempt)']], 18), 'check with your CA if unsure')}</div>
    <label class="small" data-stk hidden style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="track_stock" checked> Keep stock for this product (shop shows "out of stock" at zero)</label>
    <div class="small muted" data-ex></div><hr style="border:0;border-top:1px solid var(--line,#e5e5e5);margin:4px 0">`;
  modal({ title: 'New product or service', wide: true, body: editorHTML({ name: '', web_cat: D.cats[2], web_sell: 1 }, D, top),
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>${icon('check', 18)}Add to price list and shop</button>`,
    onMount(el, close) {
      const ed = wireEditor(el, {}, D), f = ed.f;
      el.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', ed.cleanup));
      const ex = () => { const p = +f.price_incl.value || 0, g = +f.gst_rate.value; el.querySelector('[data-ex]').textContent = p ? `Billed as ₹${(p / (1 + g / 100)).toFixed(2)} + GST ${g}%` : ''; };
      const kind = () => { el.querySelector('[data-stk]').hidden = f.kind.value !== 'product'; if (f.kind.value === 'product' && /^(Treatments|Treatment packages|Health checks)$/.test(f.web_cat.value)) f.web_cat.value = 'Skin care'; };
      f.kind.addEventListener('change', kind); f.price_incl.addEventListener('input', ex); f.gst_rate.addEventListener('change', ex);
      // Writing starts by itself once the name is typed, unless someone has already written the text.
      f.name.addEventListener('change', () => { if (!f.web_title.value && !f.web_desc.value && f.name.value.trim().length > 3) el.querySelector('[data-ai]').click(); });
      const sv = el.querySelector('[data-save]');
      sv.onclick = () => busy(sv, async () => {
        const d = formData(f); d.web_sell = f.web_sell.checked; d.track_stock = !!(f.track_stock && f.track_stock.checked);
        d.web_ai = /Written by AI|template/.test(el.querySelector('[data-aimsg]').textContent) && !ed.st.edited;
        const r = await api('/clinic/shop/new', { method: 'POST', body: d });
        if (ed.st.photo) await api(`/clinic/shop/items/${r.id}/image`, { method: 'POST', body: { data: ed.st.photo } });
        return r;
      }, true).then(r => { toast(f.web_sell.checked ? 'Added to the price list and live on the website' : 'Added to the price list'); ed.cleanup(); close(); after(r.id); }).catch(e => toast(e.message, true));
    } });
}

// Crop to a square (or fit on white), max 1000 px, WebP (JPEG fallback) — keeps uploads well under 1 MB.
function squareImage(file, fit) {
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const S = Math.min(1000, Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = c.height = S;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
      if (fit) { const k = S / Math.max(img.width, img.height), w = img.width * k, h = img.height * k; g.drawImage(img, (S - w) / 2, (S - h) / 2, w, h); }
      else { const m = Math.min(img.width, img.height); g.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S); }
      URL.revokeObjectURL(url);
      let out = c.toDataURL('image/webp', 0.84);
      if (!out.startsWith('data:image/webp')) out = c.toDataURL('image/jpeg', 0.85);
      for (let q = 0.75; out.length > 1900000 && q > 0.4; q -= 0.1) out = c.toDataURL('image/jpeg', q);
      ok(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('That file is not a photo we can read. Try a JPG or PNG.')); };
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
