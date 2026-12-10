// Online shop for hastawellnessclinic.com — packages, services and products paid through Razorpay.
//
// Public:
//   GET  /shop/                     catalogue + cart + checkout (Razorpay Checkout)
//   GET  /shop/order/?no=&t=        order confirmation / status
//   GET  /shop-img/<key>            product photo from R2 (key under shop/)
//   POST /api/shop/order            create an order (server prices) + Razorpay order
//   POST /api/shop/verify           verify the Checkout signature, mark paid
//   POST /api/razorpay/webhook      payment.captured / order.paid / refund.processed (signature checked)
// Clinic app (staff, mounted under /clinic/shop/...): orders, bill from order, refunds, what is sold online.
//
// Secrets (Cloudflare): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET.
// The Razorpay account may also serve another website: webhook events for orders this site didn't
// create are acknowledged and ignored. Prices always come from the database, never from the browser.
import { clean, nz, h, json, sameOrigin, normalisePhone, sha256, notify } from './util.js';
import { chrome, htmlResponse } from './careers.js';
import { itemFields } from './clinic.js';

const SITE = 'hastawellnessclinic.com';
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const CATS = ['Health checks', 'Treatment packages', 'Treatments', 'Skin care', 'Hair care', 'Oral care', 'Nutrition & supplements', 'Other'];
const MAX_TOTAL = 200000, MAX_LINES = 20, MAX_QTY = 10;
const enc = new TextEncoder();
const isPharmacy = i => /pharmacy/i.test(i.dept_name || '') || /^pharmacy/i.test(i.category || '');

export function defaultCat(i) {
  const c = `${i.category || ''} ${i.dept_name || ''}`.toLowerCase(), n = String(i.name || '').toLowerCase(), all = c + ' ' + n;
  if (i.kind === 'product') {
    if (/hair|shampoo|minoxidil|scalp|conditioner|biotin/.test(all)) return 'Hair care';
    if (/oral|dental|tooth|mouth ?wash|floss|aligner/.test(all)) return 'Oral care';
    if (/nutrition|supplement|protein|vitamin|tablet|capsule|sachet|collagen|omega/.test(all) && !/serum|cream|gel/.test(n)) return 'Nutrition & supplements';
    if (/skin|serum|cream|cleanser|face ?wash|sunscreen|spf|moisturi|toner|micellar|h2o|lotion|gel|mask|lip/.test(all)) return 'Skin care';
    if (/wellness/.test(c)) return 'Nutrition & supplements';
    return 'Other';
  }
  if (/diagnos|health check|blood|profile|lab test/.test(all)) return 'Health checks';
  if (/package|combo|sessions|\b\d+ ?x\b/.test(all)) return 'Treatment packages';
  return 'Treatments';
}
// Final price the customer pays (incl. GST).
export const listIncl = i => r2(Math.round(i.price * (1 + (i.kind === 'passthrough' ? 0 : i.gst_rate) / 100)));
export const priceOf = i => (i.web_price > 0 ? r2(i.web_price) : listIncl(i));
const ONHAND = '(SELECT COALESCE(SUM(qty),0) FROM cl_stock_moves m WHERE m.item_id=i.id)';
// Held for online orders: paid but not yet billed (billing takes it out of stock), or checkout started in the last 30 minutes.
const RESERVED = `(SELECT COALESCE(SUM(w.qty),0) FROM web_order_items w JOIN web_orders o ON o.id=w.order_id WHERE w.item_id=i.id AND o.invoice_id IS NULL
  AND (o.status IN ('paid','ready','done') OR (o.status='pending' AND o.created_at > strftime('%Y-%m-%dT%H:%M:%SZ','now','-30 minutes'))))`;
const ITEM_SQL = `SELECT i.id, i.code, i.name, i.kind, i.price, i.gst_rate, i.category, i.track_stock, i.web_sell, i.web_price, i.web_title, i.web_desc, i.web_cat, i.web_image, i.web_order, i.web_ai, i.active, i.sellable, i.dept_id,
  d.name dept_name, ${ONHAND} on_hand, ${RESERVED} reserved FROM cl_items i LEFT JOIN cl_departments d ON d.id=i.dept_id`;

async function liveItems(env) {
  const { results } = await env.DB.prepare(`${ITEM_SQL} WHERE i.web_sell=1 AND i.active=1 AND i.sellable=1 ORDER BY i.web_order, i.name`).all();
  return (results || []).filter(i => !isPharmacy(i) && i.price > 0).map(publicItem);
}
function publicItem(i) {
  const avail = (i.on_hand || 0) - (i.reserved || 0), out = i.kind === 'product' && i.track_stock && avail < 1;
  return { id: i.id, title: i.web_title || i.name, desc: i.web_desc || '', cat: CATS.includes(i.web_cat) ? i.web_cat : defaultCat(i), kind: i.kind === 'product' ? 'product' : 'service',
    price: priceOf(i), list: listIncl(i), image: i.web_image ? `/shop-img/${i.web_image}` : null, out, max: i.kind === 'product' && i.track_stock ? Math.max(0, Math.min(MAX_QTY, Math.floor(avail))) : MAX_QTY };
}

/* ---------------- Razorpay ---------------- */
const keysOk = env => !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
// Managers can pause checkout from the clinic app (cl_settings.shop_paused = '1') without removing the keys.
async function paused(env) { const r = await env.DB.prepare("SELECT value FROM cl_settings WHERE key='shop_paused'").first().catch(() => null); return !!(r && r.value === '1'); }
async function shopOpen(env) { return keysOk(env) && !(await paused(env)); }
async function rzp(env, method, path, body) {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, { method, headers: { authorization: 'Basic ' + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  if (!res.ok) { const e = new Error((data && data.error && data.error.description) || `Razorpay error ${res.status}`); e.status = res.status; throw e; }
  return data;
}
async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
function sameStr(a, b) { a = String(a || ''); b = String(b || ''); let d = a.length ^ b.length; for (let i = 0; i < Math.min(a.length, b.length); i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
const randHex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

/* ---------------- Public API ---------------- */
export async function handleShopApi(request, env, url, ctx, path) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  if (path === '/api/razorpay/webhook') return webhook(request, env, url, ctx);
  if (!sameOrigin(request)) return json({ ok: false, error: 'Forbidden' }, 403);
  let b; try { b = await request.json(); } catch { return json({ ok: false, error: 'Invalid request' }, 400); }
  if (path === '/api/shop/order') return createOrder(request, env, url, b);
  if (path === '/api/shop/verify') return verify(env, url, ctx, b);
  return json({ ok: false, error: 'Not found' }, 404);
}

async function createOrder(request, env, url, b) {
  if (!(await shopOpen(env))) return json({ ok: false, error: 'Online payment is not switched on yet. Please call or WhatsApp the clinic to book.' }, 503);
  if (b.company) return json({ ok: false, error: 'Invalid request' }, 400);
  if (b.consent !== true) return json({ ok: false, error: 'Please accept the terms and refund policy.' }, 400);
  const name = clean(b.name, 80), phone = normalisePhone(b.phone), email = clean(b.email, 120);
  if (name.length < 2) return json({ ok: false, error: 'Please enter your name.' }, 400);
  if (!phone || phone.replace(/\D/g, '').length < 10) return json({ ok: false, error: 'Please enter a valid mobile number.' }, 400);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ ok: false, error: 'That email address does not look right.' }, 400);
  const lines = (Array.isArray(b.items) ? b.items : []).slice(0, MAX_LINES).map(x => ({ id: parseInt(x.id, 10), qty: Math.max(1, Math.min(MAX_QTY, parseInt(x.qty, 10) || 1)) })).filter(x => x.id > 0);
  if (!lines.length) return json({ ok: false, error: 'Your cart is empty.' }, 400);
  const ids = [...new Set(lines.map(l => l.id))];
  const { results } = await env.DB.prepare(`${ITEM_SQL} WHERE i.id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
  const byId = new Map((results || []).map(i => [i.id, i]));
  const rows = []; let total = 0, hasService = false, hasProduct = false;
  for (const l of lines) {
    const i = byId.get(l.id);
    if (!i || !i.web_sell || !i.active || !i.sellable || isPharmacy(i) || !(i.price > 0)) return json({ ok: false, error: 'One item in your cart is no longer available. Please refresh the page.' }, 400);
    const pi = publicItem(i);
    if (pi.out) return json({ ok: false, error: `${pi.title} is out of stock.` }, 400);
    if (l.qty > pi.max) return json({ ok: false, error: `Only ${pi.max} of ${pi.title} available.` }, 400);
    const line = r2(pi.price * l.qty); total = r2(total + line);
    rows.push({ item_id: i.id, name: pi.title, kind: pi.kind, qty: l.qty, unit_price: pi.price, gst_rate: i.kind === 'passthrough' ? 0 : i.gst_rate, line_total: line });
    if (pi.kind === 'product') hasProduct = true; else hasService = true;
  }
  if (!(total >= 1) || total > MAX_TOTAL) return json({ ok: false, error: 'Please call the clinic for orders of this size.' }, 400);
  const fulfilment = hasService ? 'visit' : 'collect';
  const pref = /^\d{4}-\d{2}-\d{2}$/.test(b.pref_date || '') ? b.pref_date : null;
  const notes = clean(b.notes, 300);
  const ip = request.headers.get('cf-connecting-ip') || '';
  const ipHash = ip ? (await sha256(`shop:${new Date().toISOString().slice(0, 10)}:${ip}`)).slice(0, 24) : null;
  if (ipHash) {
    const n = await env.DB.prepare("SELECT COUNT(*) n FROM web_orders WHERE ip_hash=? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hour')").bind(ipHash).first();
    if (n && n.n >= 10) return json({ ok: false, error: 'Too many attempts. Please call the clinic.' }, 429);
  }
  const token = randHex(16);
  const id = (await env.DB.prepare('INSERT INTO web_orders (name, phone, email, fulfilment, pref_date, notes, total, token, ip_hash) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(name, phone, nz(email), fulfilment, pref, nz(notes), total, token, ipHash).run()).meta.last_row_id;
  const d = new Date(Date.now() + 330 * 60000).toISOString();
  const orderNo = `HWO-${d.slice(2, 4)}${d.slice(5, 7)}${d.slice(8, 10)}-${String(id).padStart(4, '0')}`;
  await env.DB.batch([env.DB.prepare('UPDATE web_orders SET order_no=? WHERE id=?').bind(orderNo, id),
    ...rows.map(r => env.DB.prepare('INSERT INTO web_order_items (order_id, item_id, name, kind, qty, unit_price, gst_rate, line_total) VALUES (?,?,?,?,?,?,?,?)').bind(id, r.item_id, r.name, r.kind, r.qty, r.unit_price, r.gst_rate, r.line_total))]);
  let ro;
  try {
    ro = await rzp(env, 'POST', '/orders', { amount: Math.round(total * 100), currency: 'INR', receipt: orderNo, notes: { site: SITE, order_no: orderNo } });
  } catch (e) {
    console.error('Razorpay order failed', e.message);
    await env.DB.prepare("UPDATE web_orders SET status='failed', staff_note=? WHERE id=?").bind(`Could not start payment: ${e.message}`.slice(0, 200), id).run();
    return json({ ok: false, error: 'We could not start the payment. Please try again in a minute, or call the clinic.' }, 502);
  }
  await env.DB.prepare('UPDATE web_orders SET rp_order_id=? WHERE id=?').bind(ro.id, id).run();
  return json({ ok: true, key: env.RAZORPAY_KEY_ID, rp_order_id: ro.id, amount: Math.round(total * 100), order_no: orderNo, token, fulfilment,
    prefill: { name, contact: phone, email: email || undefined } });
}

async function verify(env, url, ctx, b) {
  const o = await env.DB.prepare('SELECT * FROM web_orders WHERE order_no=?').bind(clean(b.order_no, 30)).first();
  if (!o || !sameStr(o.token, b.token)) return json({ ok: false, error: 'Order not found.' }, 404);
  if (!o.rp_order_id || o.rp_order_id !== b.razorpay_order_id) return json({ ok: false, error: 'Payment does not match this order.' }, 400);
  const sig = await hmacHex(env.RAZORPAY_KEY_SECRET || '', `${b.razorpay_order_id}|${b.razorpay_payment_id}`);
  if (!sameStr(sig, b.razorpay_signature)) return json({ ok: false, error: 'We could not confirm the payment. If money was taken, it will be refunded automatically, or call the clinic.' }, 400);
  const paid = await markPaid(env, url, ctx, o, String(b.razorpay_payment_id).slice(0, 40));
  return json({ ok: true, order_no: o.order_no, status: paid.status });
}

// Confirm with Razorpay (amount, status), capture if only authorised, then mark the order paid once.
async function markPaid(env, url, ctx, o, paymentId, payEntity) {
  let p = payEntity;
  try { if (!p) p = await rzp(env, 'GET', `/payments/${encodeURIComponent(paymentId)}`); } catch (e) { console.error('payment fetch', e.message); }
  const amount = Math.round(o.total * 100);
  if (p) {
    if (p.order_id && p.order_id !== o.rp_order_id) return { status: o.status };
    if (p.amount !== amount) { await env.DB.prepare('UPDATE web_orders SET staff_note=? WHERE id=?').bind(`Amount mismatch: paid ${p.amount / 100}`, o.id).run(); return { status: o.status }; }
    if (p.status === 'authorized') { try { p = await rzp(env, 'POST', `/payments/${paymentId}/capture`, { amount, currency: 'INR' }); } catch (e) { console.error('capture', e.message); } }
    if (!['captured', 'authorized'].includes(p.status)) return { status: o.status };
  }
  const r = await env.DB.prepare("UPDATE web_orders SET status='paid', rp_payment_id=?, method=?, staff_note=NULL, paid_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id=? AND status IN ('pending','failed')")
    .bind(paymentId, p ? clean(p.method, 20) : null, o.id).run();
  if (r.meta.changes) {
    const { results: items } = await env.DB.prepare('SELECT name, qty FROM web_order_items WHERE order_id=?').bind(o.id).all();
    const alert = notify(env, `New online order ${o.order_no} — ₹${o.total} paid`, [['Order', o.order_no], ['Customer', o.name], ['Mobile', o.phone], ['Items', (items || []).map(i => `${i.qty} × ${i.name}`).join(', ')], ['Paid', `₹${o.total} (${p ? p.method : 'online'})`], ['Preferred date', o.pref_date], ['Notes', o.notes]],
      '/clinicapp/#/shop', url.origin);
    ctx && ctx.waitUntil ? ctx.waitUntil(alert) : await alert;
  }
  return { status: 'paid' };
}

async function webhook(request, env, url, ctx) {
  const raw = await request.text();
  if (!env.RAZORPAY_WEBHOOK_SECRET) return json({ ok: false, error: 'Not configured' }, 503);
  const sig = await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, raw);
  if (!sameStr(sig, request.headers.get('x-razorpay-signature'))) return json({ ok: false, error: 'Bad signature' }, 401);
  let ev; try { ev = JSON.parse(raw); } catch { return json({ ok: false }, 400); }
  const pay = ev.payload && ev.payload.payment && ev.payload.payment.entity;
  const ref = ev.payload && ev.payload.refund && ev.payload.refund.entity;
  const orderId = (pay && pay.order_id) || (ev.payload && ev.payload.order && ev.payload.order.entity && ev.payload.order.entity.id);
  if (['payment.captured', 'order.paid', 'payment.authorized'].includes(ev.event) && orderId) {
    const o = await env.DB.prepare('SELECT * FROM web_orders WHERE rp_order_id=?').bind(orderId).first();
    if (!o) return json({ ok: true, ignored: true });           // another website on the same Razorpay account
    if (pay) await markPaid(env, url, ctx, o, pay.id, pay);
  } else if (ev.event === 'payment.failed' && orderId) {
    const o = await env.DB.prepare('SELECT id FROM web_orders WHERE rp_order_id=?').bind(orderId).first();
    if (!o) return json({ ok: true, ignored: true });
    await env.DB.prepare("UPDATE web_orders SET staff_note=? WHERE id=? AND status='pending'").bind(`Payment attempt failed: ${clean(pay && pay.error_description, 120)}`, o.id).run();
  } else if (ev.event === 'refund.processed' && ref) {
    const total = pay && pay.amount_refunded != null ? pay.amount_refunded / 100 : null;     // all refunds on the payment so far
    await env.DB.prepare("UPDATE web_orders SET refund_id=?, refunded_at=COALESCE(refunded_at, strftime('%Y-%m-%dT%H:%M:%SZ','now')), refund_amount=MAX(COALESCE(refund_amount,0), ?), status=CASE WHEN MAX(COALESCE(refund_amount,0), ?) >= total THEN 'refunded' ELSE status END WHERE rp_payment_id=?")
      .bind(ref.id, total ?? ref.amount / 100, total ?? ref.amount / 100, ref.payment_id).run();
  }
  // Last webhook received, shown in the clinic app (Online shop → Payment setup) to confirm delivery.
  await env.DB.prepare("INSERT INTO cl_settings (key, value) VALUES ('rzp_last_webhook', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind(JSON.stringify({ event: ev.event, at: new Date().toISOString(), ref: (pay && pay.id) || (ref && ref.id) || orderId || null })).run().catch(() => {});
  return json({ ok: true });
}

/* ---------------- Photos ---------------- */
export async function shopImage(env, key) {
  // Photos prepared outside the app (e.g. cleaned-up pack shots) live with the site's static files under /img/shop/.
  const st = /^static\/([a-z0-9\-]+\.(jpg|png|webp))$/.exec(key);
  if (st && env.ASSETS) {
    const r = await env.ASSETS.fetch(new Request(`https://assets.local/img/shop/${st[1]}`));
    if (!r.ok) return new Response('Not found', { status: 404 });
    return new Response(r.body, { headers: { 'content-type': r.headers.get('content-type') || 'image/webp', 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } });
  }
  if (!/^shop\/[a-z0-9\-]+\.(jpg|png|webp)$/.test(key) || !env.CVS) return new Response('Not found', { status: 404 });
  const obj = await env.CVS.get(key);
  if (!obj) return new Response('Not found', { status: 404 });
  const type = key.endsWith('.png') ? 'image/png' : key.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
  return new Response(obj.body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
}

/* ---------------- Public pages ---------------- */
const inr = n => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const CAT_ICON = { 'Health checks': '🩺', 'Treatment packages': '✦', Treatments: '✦', 'Skin care': '✿', 'Hair care': '❋', 'Oral care': '◡', 'Nutrition & supplements': '❀', Other: '✦' };
const SHOP_CSS = `.shopbar{display:flex;flex-wrap:wrap;gap:8px;margin:22px 0 8px}.shopbar button{border:1px solid var(--line);background:#fff;border-radius:30px;padding:8px 16px;font:inherit;font-size:14px;color:var(--green);cursor:pointer}.shopbar button.on{background:var(--green);color:#fff;border-color:var(--green)}
.pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:18px;margin-top:18px}.pc{border:1px solid var(--line);border-radius:12px;overflow:hidden;display:flex;flex-direction:column;background:#fff}
.pc .im{aspect-ratio:4/3;background:linear-gradient(160deg,#eef4f3,#f8f3ea);display:grid;place-items:center;font-size:44px;color:var(--gold)}.pc .im img{width:100%;height:100%;object-fit:cover}
.pc .bd{padding:16px 18px 18px;display:flex;flex-direction:column;gap:8px;flex:1}.pc small{font-size:11px;letter-spacing:.14em;color:var(--gold);font-weight:700;text-transform:uppercase}.pc h3{font-size:19px;margin:0;line-height:1.25}.pc p{margin:0;font-size:14px;color:var(--muted)}
.pc .pr{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:8px}.pc .pr b{font-size:20px;color:var(--green)}.pc .pr s{font-size:13px;color:var(--muted);margin-left:6px}.pc .btn{padding:10px 16px;font-size:13px}.pc .btn[disabled]{opacity:.5;cursor:not-allowed}
.cartbtn{position:fixed;right:22px;bottom:86px;z-index:40;background:var(--green);color:#fff;border:0;border-radius:40px;padding:14px 20px;font:600 15px 'DM Sans';box-shadow:0 10px 30px rgba(0,0,0,.2);cursor:pointer}.cartbtn b{background:var(--gold);color:var(--green);border-radius:20px;padding:2px 9px;margin-left:8px}
.drawer{position:fixed;inset:0;z-index:60;display:none}.drawer.on{display:block}.drawer .sc{position:absolute;inset:0;background:rgba(20,40,42,.45)}.drawer .pn{position:absolute;right:0;top:0;bottom:0;width:min(460px,100%);background:#fff;overflow:auto;padding:26px 24px 40px;box-shadow:-10px 0 40px rgba(0,0,0,.2)}
.ci{display:grid;grid-template-columns:1fr auto;gap:6px 12px;padding:12px 0;border-bottom:1px solid var(--line)}.ci .q{display:flex;align-items:center;gap:6px}.ci .q button{width:30px;height:30px;border:1px solid var(--line);background:#fff;border-radius:8px;cursor:pointer;font-size:16px}
.tot{display:flex;justify-content:space-between;font-size:20px;font-weight:700;color:var(--green);margin:16px 0}.drawer form.lead{padding:0;border:0;box-shadow:none}.drawer label{display:block;margin:10px 0 0}
.paynote{font-size:12px;color:var(--muted);margin-top:10px}.pill{display:inline-block;padding:3px 10px;border-radius:20px;font-size:12px;font-weight:700}`;

export async function shopPage(env, url) {
  const items = await liveItems(env), live = await shopOpen(env);
  const cats = CATS.filter(c => items.some(i => i.cat === c));
  const card = i => `<article class="pc" id="item-${i.id}" data-cat="${h(i.cat)}"><div class="im">${i.image ? `<img src="${h(i.image)}" alt="${h(i.title)}" loading="lazy">` : CAT_ICON[i.cat] || '✦'}</div><div class="bd"><small>${h(i.cat)}</small><h3>${h(i.title)}</h3>${i.desc ? `<p>${h(i.desc)}</p>` : ''}
    <div class="pr"><span><b>${inr(i.price)}</b>${i.list > i.price ? `<s>${inr(i.list)}</s>` : ''}</span>${i.out ? '<button class="btn light" disabled>Out of stock</button>' : live ? `<button class="btn" data-add="${i.id}">Add <span>+</span></button>` : '<a class="btn light" href="tel:+919778458883">Call to book</a>'}</div></div></article>`;
  const body = `<div class="wrap"><p class="crumbs"><a href="/">Home</a> / Shop</p>
<div class="eyebrow">HASTA WELLNESS · SHOP &amp; BOOK ONLINE</div><h1>Pay online for packages, treatments <em>and products.</em></h1>
<p style="max-width:720px;color:var(--muted)">Choose what you need, pay securely by UPI, card or net banking, and our team will call you to confirm your visit or tell you when your products are ready to collect at the clinic in Kazhakkoottam. Prices include GST.</p>
${items.length && !live ? '<div class="okmsg" style="margin-top:20px">Online payment opens very soon. Until then, call or WhatsApp <a href="tel:+919778458883">+91 97784 58883</a> to book or reserve any item below.</div>' : ''}${items.length ? `<div class="shopbar"><button class="on" data-f="">All</button>${cats.map(c => `<button data-f="${h(c)}">${h(c)}</button>`).join('')}</div><div class="pgrid">${items.map(card).join('')}</div>`
    : '<div class="okmsg" style="margin-top:24px">Online orders open soon. Meanwhile, call or WhatsApp <a href="tel:+919778458883">+91 97784 58883</a> to book.</div>'}
<p class="disclaimer" style="margin-top:28px">Treatments and packages are subject to a consultation; if our doctor finds a treatment isn't suitable for you, we refund it in full. Products are collected from the clinic. See our <a href="/terms/">terms</a>, <a href="/refund-policy/">cancellation &amp; refund policy</a> and <a href="/delivery-policy/">delivery policy</a>.</p></div>
<button class="cartbtn" data-cart hidden>Cart <b data-n>0</b></button>
<div class="drawer" data-dr><div class="sc" data-close></div><div class="pn" role="dialog" aria-label="Your cart">
<div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0;font-size:26px">Your cart</h2><button class="btn light" data-close style="padding:8px 14px">Close</button></div>
<div data-lines></div><div class="tot"><span>Total</span><span data-total>₹0</span></div>
<form class="lead" data-co novalidate>
<label>Your name<input type="text" name="name" autocomplete="name" required maxlength="80"></label>
<label>Mobile number<input type="tel" name="phone" autocomplete="tel" inputmode="tel" required placeholder="e.g. 98765 43210"></label>
<label>Email (for the receipt, optional)<input type="email" name="email" autocomplete="email" maxlength="120"></label>
<label data-visit hidden>Preferred date for your visit<input type="date" name="pref_date" min="${new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10)}"></label>
<label>Anything we should know? (optional)<input type="text" name="notes" maxlength="300" placeholder="e.g. best time to call"></label>
<label class="hp" aria-hidden="true">Company<input type="text" name="company" tabindex="-1" autocomplete="off"></label>
<label class="consent"><input type="checkbox" name="consent" required><span>I agree to the <a href="/terms/" target="_blank">terms</a> and <a href="/refund-policy/" target="_blank">refund policy</a>, and that Hasta Wellness may contact me about this order. <a href="/privacy/" target="_blank">Privacy notice</a></span></label>
<div class="errmsg" data-err hidden></div>
<button class="btn" type="submit" style="width:100%;justify-content:center;margin-top:14px">Pay securely <span data-pay></span></button>
<p class="paynote">Payments are processed securely by Razorpay. Your UPI app or bank statement will show <b>HASWEL CARE Private Limited</b>, the company that runs Hasta Wellness. UPI, cards, net banking and wallets accepted. Please don't share medical details here.</p></form></div></div>
<script type="application/json" id="shopdata">${JSON.stringify(items.map(i => ({ id: i.id, t: i.title, p: i.price, k: i.kind, m: i.max, o: i.out }))).replace(/</g, '\\u003c')}</script><script src="/assets/shop.js?v=2" defer></script>`;
  // Structured data. No ratings or reviews are added: Google only allows genuine customer reviews.
  const O = url.origin, until = new Date(Date.now() + 180 * 864e5).toISOString().slice(0, 10);
  const seller = { '@type': 'Organization', name: 'Hasta Wellness (HASWEL CARE Private Limited)', url: O + '/' };
  const returns = { '@type': 'MerchantReturnPolicy', applicableCountry: 'IN', returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: 7, returnMethod: 'https://schema.org/ReturnInStore', returnFees: 'https://schema.org/FreeReturn', merchantReturnLink: O + '/refund-policy/' };
  const ld = [{ '@context': 'https://schema.org', '@type': 'ItemList', name: 'Hasta Wellness online shop', itemListElement: items.slice(0, 50).map((i, n) => {
    const link = `${O}/shop/#item-${i.id}`;
    const offer = { '@type': 'Offer', url: link, price: String(i.price), priceCurrency: 'INR', priceValidUntil: until, seller };
    const base = { name: i.title, url: link, ...(i.desc ? { description: i.desc } : {}), ...(i.image ? { image: O + i.image } : {}) };
    return { '@type': 'ListItem', position: n + 1, item: i.kind === 'product'
      ? { '@type': 'Product', ...base, sku: `HW-${i.id}`, category: i.cat, offers: { ...offer, itemCondition: 'https://schema.org/NewCondition', availability: i.out ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock', hasMerchantReturnPolicy: returns } }
      : { '@type': 'Service', ...base, provider: seller, offers: offer } };
  }) }];
  return htmlResponse(url, chrome(url.origin, 'Shop & book online | Hasta Wellness, Kazhakkoottam', 'Pay online for health checks, treatment packages and skin, hair and oral care products at Hasta Wellness, Kazhakkoottam. UPI, cards and net banking via Razorpay.', '/shop/', body, ld,
    { css: SHOP_CSS, fine: 'Payments by Razorpay', bar: '<a class="primary" href="#" data-cartbar>View cart ↗</a>' }));
}

export async function orderPage(env, url) {
  const o = await env.DB.prepare('SELECT * FROM web_orders WHERE order_no=?').bind(clean(url.searchParams.get('no'), 30)).first();
  if (!o || !sameStr(o.token, url.searchParams.get('t'))) return htmlResponse(url, chrome(url.origin, 'Order | Hasta Wellness', '', '/shop/order/', '<div class="wrap"><h1>Order not found.</h1><p><a href="/shop/">Back to the shop</a></p></div>', [], { fine: 'Payments by Razorpay' }), 404);
  const { results: items } = await env.DB.prepare('SELECT name, qty, unit_price, line_total, kind FROM web_order_items WHERE order_id=?').bind(o.id).all();
  const paid = ['paid', 'ready', 'done'].includes(o.status);
  const msg = paid ? (o.fulfilment === 'visit' ? 'Thank you — your payment is confirmed. Our team will call you within working hours to fix your appointment.' : 'Thank you — your payment is confirmed. We will message you when your order is ready to collect at the clinic.')
    : o.status === 'refunded' ? 'This order has been refunded.' : o.status === 'cancelled' ? 'This order was cancelled.' : 'We are waiting for the payment confirmation. If money has left your account, refresh this page in a minute — or call the clinic.';
  const body = `<div class="wrap" style="max-width:760px"><p class="crumbs"><a href="/">Home</a> / <a href="/shop/">Shop</a> / Order</p>
<div class="eyebrow">ORDER ${h(o.order_no)}</div><h1>${paid ? 'Payment received.' : o.status === 'refunded' ? 'Refunded.' : 'Payment pending.'}</h1>
<div class="okmsg">${h(msg)}</div>
<table style="width:100%;border-collapse:collapse;font-size:15px">${(items || []).map(i => `<tr><td style="padding:10px 0;border-bottom:1px solid var(--line)">${i.qty} × ${h(i.name)}</td><td style="text-align:right;border-bottom:1px solid var(--line)">${inr(i.line_total)}</td></tr>`).join('')}
<tr><td style="padding:12px 0;font-weight:700">Total ${paid ? 'paid' : ''}</td><td style="text-align:right;font-weight:700">${inr(o.total)}</td></tr></table>
<p style="color:var(--muted);font-size:14px;margin-top:18px">Name: ${h(o.name)} · ${o.fulfilment === 'visit' ? `Visit${o.pref_date ? ' · preferred ' + h(o.pref_date) : ''}` : 'Collect at the clinic'}<br>Questions? Call or WhatsApp <a href="tel:+919778458883">+91 97784 58883</a> and quote ${h(o.order_no)}.</p>
<p><a class="btn" href="/shop/">Back to the shop <span>↗</span></a></p></div>
${paid ? `<script>try{localStorage.removeItem('hw_cart')}catch(e){};if(window.gtag)gtag('event','purchase',{transaction_id:${JSON.stringify(o.order_no)},value:${o.total},currency:'INR'})</script>` : `<script>setTimeout(function(){location.reload()},15000)</script>`}`;
  const res = htmlResponse(url, chrome(url.origin, `Order ${o.order_no} | Hasta Wellness`, 'Your Hasta Wellness order.', '/shop/order/', body, [], { fine: 'Payments by Razorpay' }));
  res.headers.set('x-robots-tag', 'noindex, nofollow');
  return res;
}

/* ---------------- Clinic app (staff) ---------------- */
// helpers: { canManage, audit, createInvoiceWithLines, finalise, recordPayment, savePatient, api, done }
export async function shopAdminRoute(request, env, me, p, m, b, q, H) {
  if (!p.startsWith('/shop')) return null;
  const { api, done, canManage } = H;
  const deny = () => api({ ok: false, error: 'Managers or admins only.' }, 403);
  let r;
  if (p === '/shop/check' && m === 'GET') {
    if (!keysOk(env)) return api({ ok: false, error: 'No Razorpay keys are saved in Cloudflare.' });
    const key = String(env.RAZORPAY_KEY_ID);
    try { await rzp(env, 'GET', '/orders?count=1'); return api({ ok: true, key: key.slice(0, 12) + '…' + key.slice(-4), mode: key.startsWith('rzp_live_') ? 'live' : 'test', webhook: !!env.RAZORPAY_WEBHOOK_SECRET }); }
    catch (e) { return api({ ok: false, key: key.slice(0, 12) + '…' + key.slice(-4), error: `Razorpay said: ${e.message}${e.status === 401 ? ' — the Key ID and Key Secret in Cloudflare are not a matching pair, or the key has an IP whitelist.' : ''}` }); }
  }
  if (p === '/shop/pause' && m === 'POST') { if (!canManage(me)) return deny(); const v = b.paused ? '1' : '0';
    await env.DB.prepare("INSERT INTO cl_settings (key, value) VALUES ('shop_paused', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(v).run();
    await H.audit(env, me, 'shop.pause', 'settings', null, v === '1' ? 'checkout paused' : 'checkout opened'); return api({ ok: true, paused: v === '1' }); }
  if (p === '/shop/config' && m === 'GET') return api({ ok: true, last_webhook: await env.DB.prepare("SELECT value FROM cl_settings WHERE key='rzp_last_webhook'").first().then(r => r ? JSON.parse(r.value) : null).catch(() => null), paused: await paused(env), keys: keysOk(env), mode: keysOk(env) ? (String(env.RAZORPAY_KEY_ID).startsWith('rzp_live_') ? 'live' : 'test') : null, webhook: !!env.RAZORPAY_WEBHOOK_SECRET, webhook_url: 'https://hastawellnessclinic.com/api/razorpay/webhook' });
  if (p === '/shop/orders' && m === 'GET') return api({ ok: true, ...(await listOrders(env, q('status') || 'open')) });
  if ((r = p.match(/^\/shop\/orders\/(\d+)$/)) && m === 'GET') { const d = await orderDetail(env, +r[1]); return d ? api({ ok: true, ...d }) : api({ ok: false, error: 'Not found' }, 404); }
  if ((r = p.match(/^\/shop\/orders\/(\d+)\/status$/)) && m === 'POST') return done(await setStatus(env, me, +r[1], b, H));
  if ((r = p.match(/^\/shop\/orders\/(\d+)\/bill$/)) && m === 'POST') return done(await billOrder(env, me, +r[1], b, H));
  if ((r = p.match(/^\/shop\/orders\/(\d+)\/refund$/)) && m === 'POST') { if (!canManage(me)) return deny(); return done(await refundOrder(env, me, +r[1], b, H)); }
  if (p === '/shop/items' && m === 'GET') return api({ ok: true, items: await adminItems(env), cats: CATS, ai: !!env.AI, admin: !!me.admin, depts: ((await env.DB.prepare('SELECT id, name FROM cl_departments ORDER BY id').all()).results || []).filter(d => !/pharmacy/i.test(d.name)) });
  if ((r = p.match(/^\/shop\/items\/(\d+)$/)) && m === 'PUT') { if (!canManage(me)) return deny(); return done(await saveWebItem(env, me, +r[1], b, H)); }
  if (p === '/shop/photo/link' && m === 'POST') { if (!canManage(me)) return deny(); return done(await photosFromLink(b.url)); }
  if (p === '/shop/photo/search' && m === 'POST') { if (!canManage(me)) return deny(); return done(await photoSearch(env, b)); }
  if (p === '/shop/photo/generate' && m === 'POST') { if (!canManage(me)) return deny(); return done(await photoGenerate(env, b)); }
  if (p === '/shop/photo/proxy' && m === 'GET') { if (!canManage(me)) return deny(); return photoProxy(q('u')); }
  if (p === '/shop/ai-fill' && m === 'POST') { if (!canManage(me)) return deny(); return done(await aiFillRoute(env, b)); }
  if (p === '/shop/items/bulk' && m === 'POST') { if (!canManage(me)) return deny(); return done(await bulkItems(env, me, b, H)); }
  if (p === '/shop/new' && m === 'POST') { if (!me.admin) return api({ ok: false, error: 'Only admins can add new items to the price list. Ask Clinic admin or Dr Sooraj.' }, 403); return done(await newWebItem(env, me, b, H)); }
  if ((r = p.match(/^\/shop\/items\/(\d+)\/image$/)) && m === 'POST') { if (!canManage(me)) return deny(); return done(await saveImage(env, me, +r[1], b, H)); }
  return null;
}

async function listOrders(env, status) {
  const where = status === 'all' ? "status != 'pending' OR created_at > strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 days')" : status === 'open' ? "status IN ('paid','ready')" : 'status=?';
  const { results } = await env.DB.prepare(`SELECT o.*, (SELECT GROUP_CONCAT(qty || ' × ' || name, ', ') FROM web_order_items WHERE order_id=o.id) items,
    (SELECT invoice_no FROM cl_invoices WHERE id=o.invoice_id) invoice_no FROM web_orders o WHERE ${where} ORDER BY o.id DESC LIMIT 200`).bind(...(['all', 'open'].includes(status) ? [] : [status])).all();
  const c = await env.DB.prepare("SELECT SUM(status='paid') paid, SUM(status='ready') ready FROM web_orders").first();
  return { orders: (results || []).map(o => ({ ...o, token: undefined, ip_hash: undefined })), counts: { paid: (c && c.paid) || 0, ready: (c && c.ready) || 0 } };
}
async function orderDetail(env, id) {
  const o = await env.DB.prepare('SELECT o.*, (SELECT invoice_no FROM cl_invoices WHERE id=o.invoice_id) invoice_no FROM web_orders o WHERE id=?').bind(id).first();
  if (!o) return null;
  const { results: items } = await env.DB.prepare('SELECT * FROM web_order_items WHERE order_id=?').bind(id).all();
  const { results: patients } = await env.DB.prepare("SELECT id, patient_no, name FROM cl_patients WHERE phone=? AND status='active'").bind(o.phone.replace(/\D/g, '').slice(-10)).all();
  delete o.token; delete o.ip_hash;
  return { order: o, items: items || [], patients: patients || [] };
}
async function setStatus(env, me, id, b, H) {
  const o = await env.DB.prepare('SELECT * FROM web_orders WHERE id=?').bind(id).first();
  if (!o) return [404, 'Not found.'];
  const to = b.status;
  const allowed = { paid: ['ready', 'done', 'cancelled'], ready: ['done', 'paid', 'cancelled'], done: ['ready'], pending: ['cancelled'], failed: ['cancelled'] };
  if (!(allowed[o.status] || []).includes(to)) return [400, 'That change is not allowed for this order.'];
  if (to === 'cancelled' && o.rp_payment_id && o.status !== 'pending' && o.status !== 'failed') return [400, 'This order was paid. Refund it instead of cancelling.'];
  await env.DB.prepare("UPDATE web_orders SET status=?, handled_by=?, handled_at=strftime('%Y-%m-%dT%H:%M:%SZ','now'), staff_note=COALESCE(?, staff_note) WHERE id=?").bind(to, me.name, nz(clean(b.note, 200)), id).run();
  await H.audit(env, me, 'shop.status', 'web_order', id, `${o.order_no} → ${to}`);
  return [200, null, { status: to }];
}
// Make the clinic bill for a paid order: patient (found by mobile or created), invoice at the online price, Razorpay payment recorded.
async function billOrder(env, me, id, b, H) {
  const o = await env.DB.prepare('SELECT * FROM web_orders WHERE id=?').bind(id).first();
  if (!o) return [404, 'Not found.'];
  if (!['paid', 'ready', 'done'].includes(o.status) || !o.rp_payment_id) return [400, 'Only paid orders can be billed.'];
  if (o.invoice_id) return [200, null, { invoice_id: o.invoice_id, existing: true }];
  const phone = o.phone.replace(/\D/g, '').slice(-10);
  let pid = parseInt(b.patient_id, 10) || null;
  if (pid) { if (!(await env.DB.prepare("SELECT 1 FROM cl_patients WHERE id=? AND status='active' AND (phone=? OR alt_phone=?)").bind(pid, phone, phone).first())) return [400, 'That patient does not have this mobile number.']; }
  else {
    const { results: same } = await env.DB.prepare("SELECT id FROM cl_patients WHERE phone=? AND status='active'").bind(phone).all();
    if (same && same.length > 1) return [409, 'More than one patient uses this number. Choose the patient.'];
    if (same && same.length === 1) pid = same[0].id;
    else {
      const [s, e, x] = await H.savePatient(env, me, null, { name: o.name, phone, email: o.email, source: 'website shop', notes: `Online order ${o.order_no}` });
      if (s !== 200) return [s, e];
      pid = x.id;
    }
  }
  const { results: items } = await env.DB.prepare('SELECT w.*, i.price list_price FROM web_order_items w JOIN cl_items i ON i.id=w.item_id WHERE w.order_id=?').bind(id).all();
  const lines = (items || []).map(w => {
    // Discount so the line total (net + CGST + SGST, each rounded) equals exactly what was paid for it.
    const rate = w.gst_rate || 0, gross = r2(w.list_price * w.qty), target = r2(w.line_total);
    const tot = d => { const net = r2(gross - d); return r2(net + 2 * r2(net * rate / 200)); };
    let disc = r2(Math.max(0, gross - target / (1 + rate / 100)));
    for (let k = 0; k < 6 && tot(disc) !== target; k++) disc = r2(Math.max(0, disc + (tot(disc) > target ? 0.01 : -0.01)));
    return { item_id: w.item_id, qty: w.qty, discount: disc, discount_reason: disc > 0 ? `Online price (order ${o.order_no})` : null };
  });
  const cr = await H.createInvoiceWithLines(env, me, pid, lines, null, { id: me.id, name: `${me.name} (online price)` });
  if (cr[0] !== 200) return cr;
  const invId = cr[2].id;
  await env.DB.prepare('UPDATE cl_invoices SET notes=? WHERE id=?').bind(`Online order ${o.order_no} · Razorpay ${o.rp_payment_id}`, invId).run();
  // GST rounding can leave the bill a paisa or two away from what Razorpay collected: add a round-off line so they match.
  const tv = await env.DB.prepare('SELECT total FROM cl_invoices WHERE id=?').bind(invId).first();
  const diff = r2(o.total - tv.total);
  if (diff !== 0 && Math.abs(diff) <= 0.1) await env.DB.batch([
    env.DB.prepare("INSERT INTO cl_invoice_lines (invoice_id, kind, name, qty, unit_price, discount, gst_rate, taxable, exempt, cgst, sgst, total) VALUES (?, 'adjustment', 'Round-off', 1, ?, 0, 0, 0, ?, 0, 0, ?)").bind(invId, diff, diff, diff),
    env.DB.prepare('UPDATE cl_invoices SET exempt=ROUND(exempt + ?, 2), total=ROUND(total + ?, 2) WHERE id=?').bind(diff, diff, invId)]);
  const fr = await H.finalise(env, me, invId);
  if (fr[0] !== 200) return [fr[0], `Bill created as a draft but not finalised: ${fr[1]}`, { invoice_id: invId }];
  const paidOn = o.paid_at ? new Date(new Date(o.paid_at).getTime() + 330 * 60000).toISOString().slice(0, 10) : undefined;
  const pr = await H.recordPayment(env, me, { patient_id: pid, invoice_id: invId, amount: o.total, mode: 'online', reference: o.rp_payment_id, paid_on: paidOn, notes: `Razorpay · order ${o.order_no}` });
  if (pr[0] !== 200) return [pr[0], `Bill finalised, but the payment could not be recorded: ${pr[1]}`, { invoice_id: invId }];
  await env.DB.prepare('UPDATE web_orders SET patient_id=?, invoice_id=?, handled_by=?, handled_at=strftime(\'%Y-%m-%dT%H:%M:%SZ\',\'now\') WHERE id=?').bind(pid, invId, me.name, id).run();
  await H.audit(env, me, 'shop.bill', 'web_order', id, `${o.order_no} → invoice ${invId}`);
  return [200, null, { invoice_id: invId, patient_id: pid }];
}
async function refundOrder(env, me, id, b, H) {
  const o = await env.DB.prepare('SELECT * FROM web_orders WHERE id=?').bind(id).first();
  if (!o || !o.rp_payment_id || !['paid', 'ready', 'done'].includes(o.status)) return [400, 'Only paid orders can be refunded.'];
  if (o.invoice_id) {
    const inv = await env.DB.prepare('SELECT status, invoice_no FROM cl_invoices WHERE id=?').bind(o.invoice_id).first();
    if (inv && inv.status !== 'cancelled') return [400, `Cancel bill ${inv.invoice_no || ''} first (Billing → the bill → Cancel), then refund here.`];
  }
  const already = r2(o.refund_amount || 0), left = r2(o.total - already);
  if (!(left > 0)) return [400, 'This order is already fully refunded.'];
  const amount = b.amount ? r2(b.amount) : left;
  if (!(amount > 0 && amount <= left)) return [400, `Enter an amount up to ₹${left}${already ? ` (₹${already} already refunded)` : ''}.`];
  const reason = clean(b.reason, 120);
  if (reason.length < 3) return [400, 'Give a reason for the refund.'];
  let rf;
  try { rf = await rzp(env, 'POST', `/payments/${o.rp_payment_id}/refund`, { amount: Math.round(amount * 100), notes: { order_no: o.order_no, reason, by: me.name } }); }
  catch (e) { return [400, `Razorpay refused the refund: ${e.message}`]; }
  await env.DB.prepare("UPDATE web_orders SET refund_id=?, refund_amount=?, refunded_at=strftime('%Y-%m-%dT%H:%M:%SZ','now'), status=?, staff_note=?, handled_by=? WHERE id=?")
    .bind(rf.id, r2(already + amount), already + amount >= o.total ? 'refunded' : o.status, `Refund ₹${r2(already + amount)}${already ? ` (₹${already} + ₹${amount})` : ''}: ${reason}`, me.name, id).run();
  await H.audit(env, me, 'shop.refund', 'web_order', id, `${o.order_no} ₹${amount} ${reason}`);
  return [200, null, { refund_id: rf.id, amount, refunded: r2(already + amount) }];
}
async function adminItems(env) {
  const [{ results }, { results: sales }] = await Promise.all([
    env.DB.prepare(`${ITEM_SQL} WHERE i.active=1 AND i.sellable=1 AND i.price > 0 ORDER BY i.web_sell DESC, d.name, i.name`).all(),
    env.DB.prepare(`SELECT l.item_id, SUM(l.qty) q, COUNT(DISTINCT v.patient_id) pts FROM cl_invoice_lines l JOIN cl_invoices v ON v.id=l.invoice_id
      WHERE v.status='final' AND v.invoice_date >= date('now','-90 days') AND l.item_id IS NOT NULL GROUP BY l.item_id`).all().catch(() => ({ results: [] }))]);
  const sold = new Map((sales || []).map(x => [x.item_id, x]));
  return (results || []).filter(i => !isPharmacy(i) && !['EMS-PKG', 'EMS-ACADEMY'].includes(i.code)).map(i => ({ id: i.id, code: i.code, name: i.name, kind: i.kind, dept: i.dept_name, category: i.category,
    web_sell: i.web_sell, web_price: i.web_price, web_title: i.web_title, web_desc: i.web_desc, web_cat: i.web_cat || defaultCat(i), web_image: i.web_image, web_order: i.web_order, web_ai: i.web_ai,
    list: listIncl(i), price: priceOf(i), track_stock: i.track_stock, on_hand: Math.round((i.on_hand || 0) * 100) / 100, reserved: i.reserved || 0, ems: isEms(i),
    sold90: sold.has(i.id) ? Math.round(sold.get(i.id).q) : 0, buyers90: sold.has(i.id) ? sold.get(i.id).pts : 0 }));
}
const isEms = i => /\bems\b/i.test(`${i.name} ${i.category || ''}`) || ['EMS-PKG', 'EMS-ACADEMY'].includes(i.code);

/* ---------------- automatic website text (Workers AI, with a template fallback) ---------------- */
// Words that break Google Ads / health-advertising rules or promise outcomes: never published.
const BANNED = /\b(glutathione|cures?|cured|guarantee[sd]?|permanent(ly)?|100\s?%|miracle|magic|no side[ -]?effects?|risk[ -]?free|painless|instant(ly)?|steroids?|botox|best in (town|kerala|india|trivandrum)|number one|no\.? ?1|doctor recommended|clinically proven|fda)\b/i;
const tidy = t => String(t || '').replace(/\s+/g, ' ').trim();
function safeText(t, max) {
  const parts = tidy(t).split(/(?<=[.!?])\s+/).filter(x => x && !BANNED.test(x) && !/₹|rs\.?\s?\d|\d+\s?(rupees|inr)/i.test(x));
  let out = '';
  for (const x of parts) { if ((out + ' ' + x).trim().length > max) break; out = (out + ' ' + x).trim(); }
  return out;
}
function titleCase(n) {
  const small = new Set(['and', 'or', 'of', 'for', 'with', 'in', 'on', 'the', 'a', 'to', 'ml', 'g', 'mg', 'kg']);
  return tidy(String(n || '').replace(/\((?:[A-Z]{2,}-)[^)]*\)/g, '').replace(/[_|]+/g, ' ')).split(' ').map((w, k) => {
    if (/^[A-Z0-9]{2,}$/.test(w) && w.length <= 5) return w;            // keep PRP, IV, LHR, SPF50
    if (/^\d/.test(w)) return w.toLowerCase();
    if (/[a-z][A-Z]/.test(w)) return w;                                   // brand capitals: HydraFacial, iPhone
    const l = w.toLowerCase(); return k && small.has(l) ? l : l.charAt(0).toUpperCase() + l.slice(1);
  }).join(' ').slice(0, 90);
}
export function templateText(i, hint) {
  const name = titleCase(i.web_title || i.name), cat = CATS.includes(i.web_cat) && i.web_cat !== 'Other' ? i.web_cat : defaultCat(i), h = safeText(hint, 140);
  const extra = h ? ` ${h.replace(/\.?$/, '.')}` : '';
  const D = {
    'Health checks': `${name} at Hasta Wellness Clinic, Kazhakkoottam.${extra} Pay online, then visit at a time that suits you. Our team explains the preparation and goes through your report with you.`,
    'Treatment packages': `${name}, planned and delivered by our clinical team at Hasta Wellness Clinic, Kazhakkoottam.${extra} Pay online and we will call you to schedule your sessions, starting with a consultation.`,
    'Treatments': `${name} at Hasta Wellness Clinic, Kazhakkoottam, carried out by our qualified team.${extra} Pay online and we will call you to fix a convenient time. A short consultation comes first to make sure it suits you.`,
  };
  const desc = D[cat] || `${name}, chosen by our clinicians at Hasta Wellness Clinic.${extra} Pay online and collect it from the clinic in Kazhakkoottam, or ask us for advice on how to use it.`;
  return { title: name, desc: safeText(desc, 300), section: cat, by: 'template' };
}
const SYS = `You write short, honest product and service listings for the online shop of Hasta Wellness Clinic (HASWEL CARE Pvt Ltd), a dental, skin, hair and wellness clinic in Kazhakkoottam, Trivandrum, Kerala, near Technopark.
Rules:
- Plain, warm, professional Indian English. No emojis, no hashtags, no exclamation marks, no ALL CAPS.
- Never promise results. Never use: cure, guaranteed, permanent, 100%, miracle, instant, painless, no side effects, risk-free, best in, clinically proven.
- Never mention prices, discounts, offers, drug names or brand names of injectables. Never mention EMS.
- For services: say it is done by the clinic's qualified team, that a consultation comes first, and that the clinic will call to fix a time after online payment.
- For products: say what it is and who it suits, and that it is collected from the clinic.
- title: a clear customer-facing name, max 70 characters, Title Case, no codes.
- desc: 2 or 3 sentences, 180-290 characters.
- section: exactly one of: ${CATS.join(', ')}.
Return only JSON: {"title": "...", "desc": "...", "section": "..."}`;
async function aiText(env, i, hint) {
  if (!env.AI) return null;
  const facts = { item_name: i.name, type: i.kind === 'product' ? 'product (physical item)' : 'service / treatment', department: i.dept_name || '', category: i.category || '', staff_notes: tidy(hint).slice(0, 300) };
  try {
    const run = env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', { messages: [{ role: 'system', content: SYS }, { role: 'user', content: JSON.stringify(facts) }], max_tokens: 350, temperature: 0.4 });
    const r = await Promise.race([run, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 20000))]);
    const raw = r && r.response;
    const o = typeof raw === 'object' && raw ? raw : JSON.parse(String(raw || '').match(/\{[\s\S]*\}/)[0]);
    const title = safeText(String(o.title || '').replace(/["“”]/g, ''), 90).replace(/\.$/, ''), desc = safeText(o.desc, 300);
    if (!title || desc.length < 60) return null;
    return { title, desc, section: CATS.includes(o.section) ? o.section : defaultCat(i), by: 'ai' };
  } catch (e) { return null; }
}
const writeText = async (env, i, hint) => (await aiText(env, i, hint)) || templateText(i, hint);
async function aiFillRoute(env, b) {
  let i;
  if (b.item_id) { i = await env.DB.prepare(`${ITEM_SQL} WHERE i.id=?`).bind(parseInt(b.item_id, 10)).first(); if (!i) return [404, 'Item not found.']; }
  else { const name = clean(b.name, 160); if (!name) return [400, 'Enter the item name first.'];
    const d = b.dept_id ? await env.DB.prepare('SELECT name FROM cl_departments WHERE id=?').bind(parseInt(b.dept_id, 10)).first() : null;
    i = { name, kind: b.kind === 'product' ? 'product' : 'service', category: clean(b.category, 80), dept_name: d ? d.name : '' }; }
  if (isEms(i)) return [400, 'EMS is kept off the website.'];
  return [200, null, await writeText(env, i, b.hint)];
}
// Put many items online (writing missing text automatically) or take them offline.
async function bulkItems(env, me, b, H) {
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(x => parseInt(x, 10)).filter(Boolean))].slice(0, 30);
  if (!ids.length) return [400, 'Choose at least one item.'];
  const on = !!b.online, rewrite = !!b.rewrite;
  const { results } = await env.DB.prepare(`${ITEM_SQL} WHERE i.id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
  const done = [], skipped = [];
  const todo = (results || []).filter(i => { const why = !i.active || !i.sellable ? 'not billable' : isPharmacy(i) ? 'medicine' : isEms(i) ? 'EMS' : !(i.price > 0) ? 'no price' : null; if (why && on) skipped.push(`${i.name} (${why})`); return !why || !on; });
  for (let k = 0; k < todo.length; k += 5) {
    await Promise.all(todo.slice(k, k + 5).map(async i => {
      if (!on) { await env.DB.prepare('UPDATE cl_items SET web_sell=0 WHERE id=?').bind(i.id).run(); done.push({ id: i.id }); return; }
      const need = rewrite || !i.web_desc || !i.web_title;
      const t = need ? await writeText(env, i, '') : null;
      await env.DB.prepare('UPDATE cl_items SET web_sell=1, web_title=?, web_desc=?, web_cat=?, web_ai=? WHERE id=?')
        .bind(t ? t.title : i.web_title, t ? t.desc : i.web_desc, t ? t.section : (i.web_cat || defaultCat(i)), t ? 1 : i.web_ai || 0, i.id).run();
      done.push({ id: i.id, by: t ? t.by : 'kept' });
    }));
  }
  await H.audit(env, me, on ? 'shop.bulk_on' : 'shop.bulk_off', 'item', null, `${done.length} items${skipped.length ? `, skipped ${skipped.length}` : ''}`);
  return [200, null, { done: done.length, ai: done.filter(x => x.by === 'ai').length, template: done.filter(x => x.by === 'template').length, skipped }];
}
// Add a brand-new item to the price list and the shop in one step. Price is entered incl. GST, as customers see it.
async function newWebItem(env, me, b, H) {
  const gst = Number(b.gst_rate), incl = Number(b.price_incl);
  if (!(incl > 0 && incl <= MAX_TOTAL)) return [400, 'Enter the price the customer pays (incl. GST).'];
  const [f, err] = itemFields({ name: b.name, dept_id: b.dept_id, category: b.category, kind: b.kind === 'product' ? 'product' : 'service', price: r2(incl / (1 + (gst || 0) / 100)), gst_rate: gst, hsn_sac: b.hsn_sac, unit: b.kind === 'product' ? 'pcs' : null, notes: 'Added from Online shop' });
  if (err) return [400, err];
  if (isEms(f)) return [400, 'EMS is kept off the website. Add EMS packages from the EMS app.'];
  const dupe = await env.DB.prepare('SELECT id FROM cl_items WHERE lower(name)=lower(?) AND active=1').bind(f.name).first();
  if (dupe) return [409, 'An item with this name is already in the price list. Find it in the list and click "Sell online".', { id: dupe.id }];
  const ins = await env.DB.prepare(`INSERT INTO cl_items (name, dept_id, category, kind, price, gst_rate, hsn_sac, active, notes, sellable, unit, track_stock, web_sell, web_title, web_desc, web_cat, web_ai)
    VALUES (?,?,?,?,?,?,?,1,?,1,?,?,?,?,?,?,?)`).bind(f.name, f.dept_id, f.category, f.kind, f.price, f.gst_rate, f.hsn_sac, f.notes, f.unit, f.kind === 'product' && b.track_stock ? 1 : 0,
      b.web_sell === false ? 0 : 1, nz(clean(b.web_title, 90)), nz(clean(b.web_desc, 300)), CATS.includes(b.web_cat) ? b.web_cat : defaultCat({ ...f, dept_name: '' }), b.web_ai ? 1 : 0).run();
  const id = ins.meta.last_row_id;
  await H.audit(env, me, 'item.add', 'item', id, `${f.name} ₹${incl} incl. GST ${f.gst_rate}% (online shop)`);
  return [200, null, { id, list: listIncl(f) }];
}
async function saveWebItem(env, me, id, b, H) {
  const i = await env.DB.prepare(`${ITEM_SQL} WHERE i.id=?`).bind(id).first();
  if (!i || !i.active || !i.sellable) return [400, 'Choose an active, billable item.'];
  if (isPharmacy(i)) return [400, 'Medicines cannot be sold online.'];
  if (b.web_sell && isEms(i)) return [400, 'EMS is kept off the website.'];
  const list = listIncl(i);
  let wp = b.web_price === '' || b.web_price == null ? null : r2(b.web_price);
  if (wp != null && !(wp > 0)) return [400, 'Enter a valid online price.'];
  if (wp != null && wp > list) return [400, `The online price can't be above the list price (₹${list} incl. GST).`];
  if (wp === list) wp = null;
  const cat = CATS.includes(b.web_cat) ? b.web_cat : defaultCat(i);
  await env.DB.prepare('UPDATE cl_items SET web_sell=?, web_price=?, web_title=?, web_desc=?, web_cat=?, web_order=?, web_ai=? WHERE id=?')
    .bind(b.web_sell ? 1 : 0, wp, nz(clean(b.web_title, 90)), nz(clean(b.web_desc, 300)), cat, parseInt(b.web_order, 10) || 0, 0, id).run();
  await H.audit(env, me, 'shop.item', 'item', id, `${i.name}: ${b.web_sell ? 'online' : 'off'} ₹${wp ?? list}`);
  return [200, null, { price: wp ?? list }];
}
async function saveImage(env, me, id, b, H) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || ''));
  if (!m) return [400, 'Choose a JPG, PNG or WebP photo.'];
  const bytes = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
  if (bytes.length > 1500000) return [400, 'The photo is too large (max 1.5 MB).'];
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const key = `shop/item-${id}-${Date.now().toString(36)}.${ext}`;
  await env.CVS.put(key, bytes, { httpMetadata: { contentType: `image/${m[1]}` } });
  const old = await env.DB.prepare('SELECT web_image FROM cl_items WHERE id=?').bind(id).first();
  await env.DB.prepare('UPDATE cl_items SET web_image=? WHERE id=?').bind(key, id).run();
  if (old && old.web_image && old.web_image.startsWith('shop/')) await env.CVS.delete(old.web_image).catch(() => {});
  await H.audit(env, me, 'shop.image', 'item', id, key);
  return [200, null, { web_image: key }];
}

/* ---------------- product photos: from a web link, web image search, or AI-created (services only) ---------------- */
const UA = 'Mozilla/5.0 (compatible; HastaWellnessShop/1.0; +https://hastawellnessclinic.com)';
// Public http(s) addresses only: no local, private or bare-IP hosts.
function safeUrl(u) {
  let x; try { x = new URL(String(u || '').trim()); } catch { return null; }
  if (!/^https?:$/.test(x.protocol) || x.username || x.password) return null;
  const host = x.hostname.toLowerCase();
  if (!host.includes('.') || /^(localhost|.*\.local|.*\.internal)$/.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) return null;
  return x;
}
async function fetchCapped(url, max, accept) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept }, redirect: 'follow', signal: ctl.signal, cf: { cacheTtl: 3600 } });
    if (!r.ok || !safeUrl(r.url)) return null;
    const len = +(r.headers.get('content-length') || 0); if (len > max) return null;
    const buf = await r.arrayBuffer(); if (buf.byteLength > max) return null;
    return { type: (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), buf, url: r.url };
  } catch { return null; } finally { clearTimeout(t); }
}
export function imagesFromHtml(html, base) {
  const out = [], add = u => { try { const x = new URL(String(u).replace(/&amp;/g, '&').trim(), base); if (/^https?:$/.test(x.protocol) && !/\.(svg|gif|ico)(\?|$)/i.test(x.pathname) && !out.includes(x.href)) out.push(x.href); } catch {} };
  const meta = /<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*>/gi;
  for (const t of html.match(meta) || []) { const c = /content=["']([^"']+)["']/i.exec(t); if (c) add(c[1]); }
  for (const blk of html.match(/<script[^>]+application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) || []) {
    const walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk);
      if (o.image) [].concat(o.image).forEach(im => add(typeof im === 'string' ? im : im && (im.url || im.contentUrl)));
      Object.values(o).forEach(v => typeof v === 'object' && walk(v)); };
    try { walk(JSON.parse(blk.replace(/^<script[^>]*>|<\/script>$/gi, ''))); } catch {}
  }
  for (const t of html.match(/<img[^>]+>/gi) || []) {
    if (/(logo|icon|sprite|avatar|badge|payment|flag|banner)/i.test(t)) continue;
    const src = /(?:data-zoom-image|data-large|data-src|src)=["']([^"']+)["']/i.exec(t); if (src && !src[1].startsWith('data:')) add(src[1]);
    if (out.length >= 24) break;
  }
  return out.slice(0, 16);
}
async function photosFromLink(u) {
  const x = safeUrl(u); if (!x) return [400, 'Paste a full web address starting with https://'];
  const r = await fetchCapped(x.href, 4000000, 'text/html,image/*;q=0.9,*/*;q=0.5');
  if (!r) return [400, 'That page could not be opened. Some shops block automatic visits: open the page, right-click the product photo, choose "Copy image address" and paste that instead.'];
  if (r.type.startsWith('image/')) return [200, null, { images: [{ img: r.url, page: x.href, site: x.hostname }] }];
  const imgs = imagesFromHtml(new TextDecoder().decode(r.buf), r.url);
  if (!imgs.length) return [400, 'No product photos were found on that page. Try "Copy image address" on the photo itself.'];
  return [200, null, { images: imgs.map(img => ({ img, page: x.href, site: x.hostname })) }];
}
async function photoProxy(u) {
  const x = safeUrl(u); if (!x) return new Response('Bad address', { status: 400 });
  const r = await fetchCapped(x.href, 6000000, 'image/*');
  if (!r || !/^image\/(jpeg|jpg|png|webp|avif)$/.test(r.type)) return new Response('Not an image', { status: 415 });
  return new Response(r.buf, { headers: { 'content-type': r.type, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' } });
}
// Web image search (Brave Search API). Needs the Cloudflare secret BRAVE_SEARCH_KEY; free monthly credits cover normal use.
async function photoSearch(env, b) {
  const q = clean(b.q, 120); if (q.length < 3) return [400, 'Type what to search for.'];
  if (!env.BRAVE_SEARCH_KEY) return [400, 'Web image search is not switched on yet. Use "From a web link", or ask the admin to add the Brave Search key in Cloudflare.', { setup: true }];
  try {
    const r = await fetch(`https://api.search.brave.com/res/v1/images/search?q=${encodeURIComponent(q)}&count=20&safesearch=strict&country=IN`, { headers: { accept: 'application/json', 'X-Subscription-Token': env.BRAVE_SEARCH_KEY } });
    if (!r.ok) return [400, r.status === 401 || r.status === 403 ? 'The Brave Search key in Cloudflare was refused.' : r.status === 429 ? 'Image search limit reached for now. Try again later.' : 'Image search is not available right now.'];
    const d = await r.json();
    const images = (d.results || []).map(x => ({ img: x.properties && x.properties.url, thumb: x.thumbnail && x.thumbnail.src, page: x.url, site: x.meta_url && x.meta_url.hostname || (safeUrl(x.url) || {}).hostname || '', title: x.title || '' }))
      .filter(x => x.img && safeUrl(x.img)).slice(0, 16);
    return images.length ? [200, null, { images }] : [400, 'No pictures found. Try the brand and product name, e.g. "Bioderma Sensibio H2O 250 ml".'];
  } catch { return [400, 'Image search is not available right now.']; }
}
// AI-created picture for services and packages only: a product photo must show the real product.
async function photoGenerate(env, b) {
  if (!env.AI) return [400, 'AI pictures are not available.'];
  let i = null;
  if (b.item_id) i = await env.DB.prepare(`${ITEM_SQL} WHERE i.id=?`).bind(parseInt(b.item_id, 10)).first();
  const name = clean(i ? i.web_title || i.name : b.name, 120), kind = i ? i.kind : b.kind;
  if (!name) return [400, 'Enter the item name first.'];
  if (kind === 'product') return [400, 'For products use a real photo of the actual product, so customers get what they see.'];
  if (isEms({ name })) return [400, 'EMS is kept off the website.'];
  const style = clean(b.style, 200);
  const prompt = `Professional, calm editorial photograph for a premium wellness and aesthetics clinic website, representing: ${name}. ${style ? style + '. ' : ''}`
    + 'Clean modern treatment room or tasteful close-up of tools and textures, soft natural light, teal and warm white colour palette, shallow depth of field, square composition. '
    + 'No text, no letters, no logos, no watermarks, no faces, no before-and-after, no needles in skin, no blood, nothing medical-looking or alarming.';
  try {
    const r = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', { prompt, steps: 8, seed: Math.floor(Math.random() * 1e9) });
    if (!r || !r.image) return [400, 'The AI could not make a picture. Try again.'];
    return [200, null, { data: `data:image/jpeg;base64,${r.image}` }];
  } catch (e) { return [400, 'The AI could not make a picture right now. Try again in a minute.']; }
}
