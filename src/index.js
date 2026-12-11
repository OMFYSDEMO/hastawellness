import { purgeFollowups } from './leadfu.js';
import { PAGES } from './pages.js';
import { purgeBooth } from './booth.js';
import { handleInstagram, purgeIgSeen } from './instagram.js';
import { authorised, authResponse, json, adminHeaders, sameOrigin, clean, nz, normalisePhone, h, sha256, adminShell, ist, waLink, notify, channelFromVisit, channelCookie, leadChannel } from './util.js';
import { handleEms, emsDaily } from './ems.js';
import { verifyPage } from './academy.js';
import { academyPage, academyApply, purgeAcademyDocs } from './admissions.js';
import { disciplineDaily } from './discipline.js';
import { dutyDaily } from './duty.js';
import { handleClinic } from './clinic.js';
import { shopPage, orderPage, shopImage, handleShopApi } from './shop.js';
import { policyPage, POLICY_PATHS } from './policies.js';
import { handleCareers, handleApply, handleAdminJobs, handleAdminApplications, handleAdminCv, careerSitemapPaths, purgeOldApplications } from './careers.js';
// Hasta Wellness — Cloudflare Worker
// Serves the static site (./public) and a small lead-capture API.
//
//   POST /api/lead   store a consultation lead (from the assistant or booking form)
//   GET  /admin      password-protected list of leads for the clinic team
//   POST /admin      update a lead's status / notes
//   GET  /admin.csv  export leads as CSV
//
// The admin password is the ADMIN_PASSWORD secret, set in the Cloudflare
// dashboard (Worker → Settings → Variables and Secrets). Username: hasta

const STATUSES = ['new', 'contacted', 'booked', 'not interested'];
const MAX = { name: 80, phone: 20, interest: 120, concern: 160, timing: 60, request_type: 40, page: 60, notes: 500 };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    // One canonical host: send www.* to the bare domain (permanent redirect).
    if (url.hostname.startsWith('www.')) {
      url.hostname = url.hostname.slice(4);
      return Response.redirect(url.toString(), 301);
    }
    // Public check of a Hasta EMS Academy trainer certificate (QR codes point here).
    if ((path === '/verify' || path.startsWith('/verify/')) && request.method === 'GET') {
      try { return await verifyPage(env, url); } catch (err) { console.error('verify', err && err.stack || err); return new Response('Verification is unavailable. Please call +91 97784 58883.', { status: 500 }); }
    }
    // Clinic app: clinicapp.* subdomain, or /clinicapp on any other host (local testing).
    if (url.hostname.startsWith('clinicapp.')) return handleClinic(request, env, url, ctx, '', serveAsset);
    if (path === '/clinicapp' || path.startsWith('/clinicapp/')) return noindex(await handleClinic(request, env, url, ctx, '/clinicapp', serveAsset));
    // EMS progress platform: ems.* subdomain, or /ems on any other host.
    if (url.hostname.startsWith('ems.')) return handleEms(request, env, url, ctx, '', serveAsset);
    if (path === '/ems' || path.startsWith('/ems/')) {
      if (/^\/ems\/[\w.\-/]+\.\w+$/.test(path)) return handleEms(request, env, url, ctx, '', serveAsset);
      return noindex(await handleEms(request, env, url, ctx, '/ems', serveAsset));
    }
    try {
      if (path === '/api/lead') return await handleLead(request, env, ctx);
      if (path === '/api/instagram/webhook') return await handleInstagram(request, env, url, ctx);
      if (path === '/api/shop/order' || path === '/api/shop/verify' || path === '/api/razorpay/webhook') return await handleShopApi(request, env, url, ctx, path);
      if (path === '/emsculpt-neo-trivandrum/' || path === '/emsculpt-neo-trivandrum') return new Response(null, { status: 301, headers: { location: '/body-sculpting-trivandrum/' } });
      if (path === '/shop' || path === '/terms' || path === '/refund-policy' || path === '/delivery-policy' || path === '/contact') return new Response(null, { status: 301, headers: { location: path + '/' + url.search } });
      if (path === '/shop/' && request.method === 'GET') return await shopPage(env, url);
      if (path === '/shop/order/' && request.method === 'GET') return await orderPage(env, url);
      if (path.startsWith('/shop-img/') && request.method === 'GET') return await shopImage(env, path.slice(10));
      if (POLICY_PATHS.includes(path) && request.method === 'GET') return policyPage(url, path);
      if (path === '/admin' || path === '/admin/') return await handleAdmin(request, env, url);
      if (path === '/admin.csv') return await handleCsv(request, env);
      if (path === '/admin/jobs' || path.startsWith('/admin/jobs/')) return await handleAdminJobs(request, env, url);
      if (path === '/admin/applications') return await handleAdminApplications(request, env, url);
      if (path.startsWith('/admin/cv/')) return await handleAdminCv(request, env, url);
      if (path === '/academy/apply') return await academyApply(request, env, url, ctx);
      if (path === '/academy' || path.startsWith('/academy/')) return await academyPage(env, url);
      if (path === '/careers/apply') return await handleApply(request, env, url, ctx);
      if (path === '/careers' || path.startsWith('/careers/')) return await handleCareers(request, env, url);
    } catch (err) {
      console.error('Worker error', path, err && err.stack || err);
      return json({ ok: false, error: 'Something went wrong. Please call the clinic.' }, 500);
    }
    // Short links for social bios and posts: /ig → home page with the booking form open, tagged Instagram.
    const SHORT = { '/ig': 'instagram', '/fb': 'facebook', '/wa': 'whatsapp', '/gmb': 'google' };
    if (SHORT[path]) return new Response(null, { status: 302, headers: { location: `/?src=${SHORT[path]}#book`, 'cache-control': 'no-store', 'set-cookie': channelCookie(url, SHORT[path]) } });
    if (path === '/robots.txt') return robots(url);
    if (path === '/sitemap.xml') return sitemap(url, ['/academy/', '/shop/', ...POLICY_PATHS, ...(await careerSitemapPaths(env).catch(() => []))]);
    const res = await serveAsset(request, env, url);
    // Remember where the visitor came from (Instagram, Facebook, Google…) so a later enquiry is tagged with it.
    const ch = request.method === 'GET' ? channelFromVisit(request, url) : null;
    if (ch && (res.headers.get('content-type') || '').includes('text/html')) {
      const out = new Response(res.body, res);
      out.headers.append('set-cookie', channelCookie(url, ch));
      return out;
    }
    return res;
  },

  async scheduled(event, env, ctx) {
    const days = parseInt(env.LEAD_RETENTION_DAYS || '90', 10);
    const r = await env.DB.prepare(
      "DELETE FROM leads WHERE created_at < strftime('%Y-%m-%dT%H:%M:%SZ','now', ?) AND NOT (status IN ('new','contacted') AND next_followup >= date('now','+330 minutes'))"
    ).bind(`-${days} days`).run();
    await purgeFollowups(env).catch(e => console.error('lead follow-up purge', e));
    await purgeBooth(env, days).catch(e => console.error('booth purge', e));
    await purgeIgSeen(env).catch(e => console.error('ig purge', e));
    console.log('Lead retention clean-up removed', r.meta && r.meta.changes, 'rows');
    await purgeOldApplications(env);
    await purgeAcademyDocs(env).catch(e => console.error('academy purge', e));
    await disciplineDaily(env).catch(e => console.error('discipline daily', e));
    await dutyDaily(env).catch(e => console.error('duty watch', e && e.stack || e));
    await emsDaily(env).catch(err => console.error('EMS daily job failed', err && err.stack || err));
  },
};

/* ---------------- Site + SEO ---------------- */

const SITE_LASTMOD = '2026-11-27';
const isPreviewHost = host => host.endsWith('.workers.dev') || host.startsWith('localhost') || host.startsWith('127.');

// Staff and client apps on the main site stay out of search results without a robots.txt rule
// (a rule like "/ems" would also match /ems-weight-management-kazhakkoottam/ in many crawlers).
function noindex(res) { const r = new Response(res.body, res); r.headers.set('x-robots-tag', 'noindex, nofollow'); return r; }
function robots(url) {
  const body = isPreviewHost(url.hostname)
    ? 'User-agent: *\nDisallow: /\n'
    : `User-agent: *\nAllow: /\nAllow: /ems-weight-management-kazhakkoottam/\nDisallow: /admin\nDisallow: /api/\nDisallow: /ems/\nDisallow: /clinicapp/\n\nSitemap: ${url.origin}/sitemap.xml\n`;
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

function sitemap(url, extra = []) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${PAGES.concat(extra).map(p => `  <url>
    <loc>${url.origin}${p}</loc>
    <lastmod>${SITE_LASTMOD}</lastmod>${p === '/' ? `
    <image:image><image:loc>${url.origin}/img/og-hasta-wellness.jpg</image:loc></image:image>` : ''}
  </url>`).join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'SAMEORIGIN',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

// "Our doctors" on the home page — from the clinic app's team list. A doctor appears only when switched on for the
// website AND the name, qualification and registration number are all filled in. Nothing shows until then.
const hx = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function doctorsSection(env) {
  const { results } = await env.DB.prepare(`SELECT name, qualification, reg_no, reg_council, web_title, web_bio, external FROM ems_staff
    WHERE active=1 AND web_show=1 AND TRIM(IFNULL(qualification,'')) <> '' AND TRIM(IFNULL(reg_no,'')) <> '' ORDER BY web_order, external, name`).all();
  if (!results || !results.length) return '';
  return `<section class="doctors" id="doctors"><div class="wrap"><div class="sectionhead"><div><div class="eyebrow">YOUR CARE TEAM</div><h2>Our doctors</h2></div><p>Every treatment plan at Hasta is made by a registered clinician after an individual assessment.</p></div>
<div class="doc-grid">${results.map(d => `<article class="doc"><h3>${hx(d.name)}${d.web_title ? `<span class="t">${hx(d.web_title)}</span>` : ''}</h3><div class="q">${hx(d.qualification)}</div><div class="r">Reg. no. ${hx(d.reg_no)}${d.reg_council ? ' · ' + hx(d.reg_council) : ''}${d.external ? ' · Visiting consultant' : ''}</div>${d.web_bio ? `<p>${hx(d.web_bio)}</p>` : ''}</article>`).join('')}</div></div></section>`;
}

async function serveAsset(request, env, url) {
  // Built website pages are kept in the edge cache for 5 minutes, keyed by path (query strings like ?src= share one copy).
  const pageLike = request.method === 'GET' && (url.pathname.endsWith('/') || !/\.\w+$/.test(url.pathname)) && !isPreviewHost(url.hostname);
  const cacheKey = pageLike ? new Request(url.origin + url.pathname, { method: 'GET' }) : null;
  if (cacheKey) { try { const hit = await caches.default.match(cacheKey); if (hit) return hit; } catch { /* cache unavailable */ } }
  const res = await env.ASSETS.fetch(request);
  const type = res.headers.get('content-type') || '';
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  if (isPreviewHost(url.hostname)) headers.set('x-robots-tag', 'noindex, nofollow');

  if (res.status === 200 && type.includes('text/html')) {
    // Make canonical / social / schema URLs absolute for whichever domain serves the site.
    const o = url.origin;
    let html = await res.text();
    html = html
      .replace(/(<link rel="canonical" href=")(\/[^"]*")/g, `$1${o}$2`)
      .replace(/(<meta property="og:(?:url|image)" content=")(\/[^"]*")/g, `$1${o}$2`)
      .replace(/"(url|item|image|logo)": ?"(\/[^"]*)"/g, `"$1":"${o}$2"`);
    if (html.includes('<!--DOCTORS-->')) html = html.replace('<!--DOCTORS-->', await doctorsSection(env).catch(() => ''));
    headers.set('cache-control', 'public, max-age=300, must-revalidate');
    headers.delete('content-length');
    headers.delete('etag');
    const out = new Response(html, { status: 200, headers });
    if (cacheKey) { try { await caches.default.put(cacheKey, out.clone()); } catch { /* cache unavailable */ } }
    return out;
  }
  if (res.status === 200 && url.pathname.startsWith('/fonts/')) {
    headers.set('cache-control', 'public, max-age=31536000, immutable');
    headers.set('access-control-allow-origin', '*');
  } else if (res.status === 200 && /^\/(img\/|assets\/|favicon\.ico$|apple-touch-icon\.png$|site\.webmanifest$)/.test(url.pathname)) {
    headers.set('cache-control', 'public, max-age=604800, stale-while-revalidate=86400');
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/* ---------------- Lead capture ---------------- */

async function handleLead(request, env, ctx) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405, { Allow: 'POST' });
  if (!sameOrigin(request)) return json({ ok: false, error: 'Forbidden' }, 403);
  if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ ok: false, error: 'Unsupported' }, 415);
  const len = parseInt(request.headers.get('content-length') || '0', 10);
  if (len > 4000) return json({ ok: false, error: 'Too large' }, 413);

  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid request' }, 400); }
  if (!body || typeof body !== 'object') return json({ ok: false, error: 'Invalid request' }, 400);

  // Honeypot: real visitors never fill this hidden field.
  if (body.company) return json({ ok: true });

  if (body.consent !== true) return json({ ok: false, error: 'Consent is required.' }, 400);

  const name = clean(body.name, MAX.name);
  const phone = normalisePhone(body.phone);
  if (name.length < 2) return json({ ok: false, error: 'Please enter your name.' }, 400);
  if (!phone) return json({ ok: false, error: 'Please enter a valid mobile number.' }, 400);

  const source = ['assistant', 'service page'].includes(body.source) ? body.source : 'booking form';
  const channel = leadChannel(request);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(body.preferred_date || '') ? body.preferred_date : null;

  const ip = request.headers.get('cf-connecting-ip') || '';
  const day = new Date().toISOString().slice(0, 10);
  const ipHash = ip ? (await sha256(`hasta:${day}:${ip}`)).slice(0, 24) : null;

  if (ipHash) {
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM leads WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hour')"
    ).bind(ipHash).first();
    if (row && row.n >= 8) return json({ ok: false, error: 'Too many requests. Please call the clinic.' }, 429);
  }

  // Same number, same interest within 30 minutes → update rather than duplicate.
  const dup = await env.DB.prepare(
    "SELECT id FROM leads WHERE phone = ? AND IFNULL(interest,'') = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ','now','-30 minutes') ORDER BY id DESC LIMIT 1"
  ).bind(phone, clean(body.interest, MAX.interest)).first();

  if (dup) {
    await env.DB.prepare(
      "UPDATE leads SET name=?, request_type=COALESCE(?,request_type), concern=COALESCE(?,concern), timing=COALESCE(?,timing), preferred_date=COALESCE(?,preferred_date), updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id=?"
    ).bind(name, nz(clean(body.request_type, MAX.request_type)), nz(clean(body.concern, MAX.concern)), nz(clean(body.timing, MAX.timing)), date, dup.id).run();
    return json({ ok: true });
  }

  await env.DB.prepare(
    'INSERT INTO leads (source, request_type, name, phone, interest, concern, timing, preferred_date, page, ip_hash, channel) VALUES (?,?,?,?,?,?,?,?,?,?,?)'
  ).bind(
    source,
    nz(clean(body.request_type, MAX.request_type)),
    name,
    phone,
    nz(clean(body.interest, MAX.interest)),
    nz(clean(body.concern, MAX.concern)),
    nz(clean(body.timing, MAX.timing)),
    date,
    nz(clean(body.page, MAX.page)),
    ipHash,
    channel
  ).run();

  const origin = new URL(request.url).origin;
  const alert = notify(env, `New consultation lead: ${clean(body.interest, MAX.interest) || 'Not specified'}`, [
    ['Name', name], ['Mobile', phone], ['Interested in', clean(body.interest, MAX.interest)], ['Concern', clean(body.concern, MAX.concern)],
    ['Timing', clean(body.timing, MAX.timing)], ['Preferred date', date], ['Request', clean(body.request_type, MAX.request_type)], ['Source', `${source} · ${channel}`],
  ], '/admin', origin);
  if (ctx && ctx.waitUntil) ctx.waitUntil(alert); else await alert;

  return json({ ok: true });
}

/* ---------------- Admin ---------------- */

async function handleAdmin(request, env, url) {
  const auth = await authorised(request, env);
  if (auth !== true) return authResponse(auth);

  if (request.method === 'POST') {
    if (!sameOrigin(request)) return new Response('Forbidden', { status: 403, headers: adminHeaders() });
    const form = await request.formData();
    const id = parseInt(form.get('id'), 10);
    const status = String(form.get('status') || '');
    const notes = clean(form.get('notes'), MAX.notes);
    if (id && STATUSES.includes(status)) {
      await env.DB.prepare("UPDATE leads SET status=?, notes=?, updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id=?")
        .bind(status, notes || null, id).run();
    }
    const back = new URL('/admin', url);
    const f = form.get('filter');
    if (f && STATUSES.concat('all').includes(String(f))) back.searchParams.set('status', String(f));
    return Response.redirect(back.toString(), 303);
  }

  const filter = url.searchParams.get('status') || 'open';
  let where = '';
  const binds = [];
  if (filter === 'open') where = "WHERE status IN ('new','contacted')";
  else if (STATUSES.includes(filter)) { where = 'WHERE status = ?'; binds.push(filter); }

  const { results } = await env.DB.prepare(`SELECT * FROM leads ${where} ORDER BY id DESC LIMIT 300`).bind(...binds).all();
  const counts = await env.DB.prepare('SELECT status, COUNT(*) AS n FROM leads GROUP BY status').all();
  const c = Object.fromEntries((counts.results || []).map(r => [r.status, r.n]));

  return new Response(adminPage(results || [], filter, c), { headers: adminHeaders({ 'content-type': 'text/html; charset=utf-8' }) });
}

async function handleCsv(request, env) {
  const auth = await authorised(request, env);
  if (auth !== true) return authResponse(auth);
  const { results } = await env.DB.prepare('SELECT * FROM leads ORDER BY id DESC').all();
  const cols = ['id', 'created_at', 'source', 'channel', 'request_type', 'name', 'phone', 'interest', 'concern', 'timing', 'preferred_date', 'status', 'notes'];
  const esc = v => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // spreadsheet formula guard
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const csv = [cols.join(',')].concat((results || []).map(r => cols.map(k => k === 'phone' ? '"' + String(r[k]).replace(/"/g, '') + '"' : esc(r[k])).join(','))).join('\r\n');
  return new Response('﻿' + csv, {
    headers: adminHeaders({
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="hasta-leads-${new Date().toISOString().slice(0, 10)}.csv"`,
    }),
  });
}

function adminPage(rows, filter, counts) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const tab = (key, label, n) =>
    `<a href="/admin?status=${encodeURIComponent(key)}" class="${filter === key ? 'on' : ''}">${h(label)}${n != null ? ` <b>${n}</b>` : ''}</a>`;
  const items = rows.map(r => `
    <article class="lead ${h(r.status.replace(' ', '-'))}">
      <header>
        <div><strong>${h(r.name)}</strong> <span class="muted">· ${h(ist(r.created_at))} IST · ${h(r.source)}${r.channel ? ' · ' + h(r.channel) : ''}</span></div>
        <span class="pill">${h(r.status)}</span>
      </header>
      <p class="interest">${h(r.interest || 'Not specified')}${r.concern ? ` — <span class="muted">${h(r.concern)}</span>` : ''}</p>
      <p class="muted">${h(r.request_type || '')}${r.timing ? ` · ${h(r.timing)}` : ''}${r.preferred_date ? ` · preferred ${h(r.preferred_date)}` : ''}</p>
      <div class="actions">
        <a class="btn" href="tel:${h(r.phone)}">Call ${h(r.phone)}</a>
        <a class="btn ghost" href="${h(waLink(r.phone))}" target="_blank" rel="noopener">WhatsApp</a>
      </div>
      <form class="inline" method="post" action="/admin">
        <input type="hidden" name="id" value="${r.id}"><input type="hidden" name="filter" value="${h(filter)}">
        <select name="status" aria-label="Status">${STATUSES.map(s => `<option${s === r.status ? ' selected' : ''}>${s}</option>`).join('')}</select>
        <input name="notes" maxlength="500" placeholder="Notes (no medical details)" value="${h(r.notes || '')}" aria-label="Notes">
        <button>Save</button>
      </form>
    </article>`).join('');
  return adminShell('Leads', 'leads', `
<div class="bar"><h2 style="margin:0;font-size:20px">Consultation leads</h2><a class="btn ghost" href="/admin.csv">Download CSV ↓</a></div>
<nav class="tabs">${tab('open', 'To follow up', (counts.new || 0) + (counts.contacted || 0))}${tab('new', 'New', counts.new || 0)}${tab('contacted', 'Contacted', counts.contacted || 0)}${tab('booked', 'Booked', counts.booked || 0)}${tab('not interested', 'Not interested', counts['not interested'] || 0)}${tab('all', 'All', total)}</nav>
${items || '<p class="empty">No leads here yet.</p>'}
<p class="muted">Leads are deleted automatically after 90 days. Please don't record medical details in notes.</p>`);
}

