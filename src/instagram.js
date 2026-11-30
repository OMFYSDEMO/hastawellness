// Instagram enquiries → leads.
// Meta sends a webhook for every new DM (and comment) on the clinic's Instagram professional account.
// A new person becomes a lead (channel 'instagram'); later messages from the same person are added to that lead.
//
//   GET  /api/instagram/webhook   Meta's subscription check (hub.verify_token = IG_VERIFY_TOKEN)
//   POST /api/instagram/webhook   events, signed with the app secret (X-Hub-Signature-256, IG_APP_SECRET)
//
// Secrets (Cloudflare → Worker → Settings → Variables and secrets):
//   IG_VERIFY_TOKEN   any long random text, also typed into the Meta app's webhook settings
//   IG_APP_SECRET     the Instagram app secret from the Meta app (to check the signature)
//   IG_ACCESS_TOKEN   optional: long-lived Instagram token, used only to look up the sender's name and @username
import { json, clean, notify } from './util.js';

const GRAPH = 'https://graph.instagram.com/v21.0';
const REPEAT_DAYS = 60; // messages within this many days of the last one join the same lead

export async function handleInstagram(request, env, url, ctx) {
  if (request.method === 'GET') {
    const ok = url.searchParams.get('hub.mode') === 'subscribe' && env.IG_VERIFY_TOKEN && url.searchParams.get('hub.verify_token') === env.IG_VERIFY_TOKEN;
    return ok ? new Response(url.searchParams.get('hub.challenge') || '', { headers: { 'content-type': 'text/plain' } }) : new Response('Forbidden', { status: 403 });
  }
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  // Instagram-login apps sign with the Instagram app secret, Facebook-login apps with the Meta app secret — accept either.
  const secrets = [env.IG_APP_SECRET, env.META_APP_SECRET].filter(Boolean);
  if (!secrets.length) return new Response('Not configured', { status: 503 });
  const raw = await request.text(), header = request.headers.get('x-hub-signature-256');
  let good = false;
  for (const sct of secrets) if (await validSignature(sct, raw, header)) { good = true; break; }
  if (!good) {
    await env.DB.prepare("INSERT INTO cl_settings (key, value) VALUES ('ig_last_error', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(`${new Date().toISOString()} signature did not match`).run().catch(() => {});
    return new Response('Bad signature', { status: 401 });
  }
  let payload; try { payload = JSON.parse(raw); } catch { return new Response('Bad JSON', { status: 400 }); }
  ctx.waitUntil(processEvents(env, payload, url.origin).catch(e => console.error('instagram webhook', e && e.stack || e)));
  return json({ ok: true });
}

async function validSignature(secret, body, header) {
  const m = /^sha256=([a-f0-9]{64})$/.exec(header || '');
  if (!m) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))].map(b => b.toString(16).padStart(2, '0')).join('');
  if (sig.length !== m[1].length) return false;
  let d = 0; for (let i = 0; i < sig.length; i++) d |= sig.charCodeAt(i) ^ m[1].charCodeAt(i);
  return d === 0;
}

async function processEvents(env, payload, origin) {
  for (const entry of payload.entry || []) {
    const own = String(entry.id || '');
    for (const ev of entry.messaging || []) {
      const msg = ev.message;
      const from = ev.sender && String(ev.sender.id);
      if (!msg || msg.is_echo || msg.is_deleted || !from || from === own) continue;
      const text = clean(msg.text || (msg.attachments && msg.attachments.length ? `[${msg.attachments[0].type || 'attachment'}]` : ''), 1000);
      if (text) await record(env, origin, { kind: 'dm', igId: from, text, eventId: msg.mid || null });
    }
    for (const ch of entry.changes || []) {
      if (ch.field !== 'comments' || !ch.value || !ch.value.from) continue;
      const v = ch.value, from = String(v.from.id);
      if (from === own) continue;
      const text = clean(v.text, 600);
      // Only comments that look like an enquiry become leads ("price?", "details pls", "how much for…").
      if (!looksLikeEnquiry(text)) continue;
      await record(env, origin, { kind: 'comment', igId: from, username: v.from.username, text, eventId: v.id ? 'c' + v.id : null });
    }
  }
  await env.DB.prepare("INSERT INTO cl_settings (key, value) VALUES ('ig_last_event', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(new Date().toISOString()).run().catch(() => {});
}

export function looksLikeEnquiry(t) {
  const s = String(t || '').toLowerCase();
  if (s.replace(/[^a-z0-9ഀ-ൿ]/g, '').length < 2) return false;
  return /\?|price|cost|rate|fee|charge|how much|details?|info|dm|inbox|book|appointment|slot|available|location|where|address|offer|package|session|consult|contact|number|call|interested|enquir|inquir|₹|rs\.?\s*\d/.test(s);
}

const INTERESTS = [
  [/aligner|braces|teeth|tooth|dental|dentist|smile|implant|rct|root canal|scaling|cleaning|cavity|filling|crown|veneer|whiten/, 'Dental'],
  [/laser hair|lhr|hair removal|underarm|upper lip|full body laser|bikini/, 'Laser hair reduction'],
  [/ems|weight|belly|fat loss|slim|inch|tone|obes|tummy/, 'EMS & Weight Management'],
  [/hair ?fall|hair loss|bald|prp|gfc|dandruff|scalp|hair growth|exosome/, 'Hair'],
  [/iv |drip|glutathione|vitamin|detox|wellness|energy/, 'Wellness / IV therapy'],
  [/acne|pimple|pigment|melasma|tan|skin|facial|peel|glow|scar|mark|dark circle|botox|filler|hydra/, 'Skin'],
];
const guessInterest = t => { const s = ` ${String(t || '').toLowerCase()} `; const m = INTERESTS.find(([re]) => re.test(s)); return m ? m[1] : 'Not sure yet'; };
// An Indian mobile number in the message, if they sent one.
const phoneIn = t => { const m = /(?:\+?91[\s-]?|0)?([6-9]\d{4}[\s-]?\d{5})\b/.exec(String(t || '')); return m ? '+91' + m[1].replace(/\D/g, '') : ''; };

async function profile(env, igId) {
  if (!env.IG_ACCESS_TOKEN) return {};
  try {
    const r = await fetch(`${GRAPH}/${encodeURIComponent(igId)}?fields=name,username&access_token=${encodeURIComponent(env.IG_ACCESS_TOKEN)}`);
    if (!r.ok) return {};
    const d = await r.json();
    return { name: clean(d.name, 80), username: clean(d.username, 60) };
  } catch { return {}; }
}

async function record(env, origin, ev) {
  if (ev.eventId) {
    const dup = await env.DB.prepare('INSERT OR IGNORE INTO ig_seen (event_id) VALUES (?)').bind(ev.eventId).run();
    if (!dup.meta.changes) return; // Meta retried an event we already have
  }
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const stamp = new Date(Date.now() + 330 * 60000).toISOString().slice(5, 16).replace('T', ' ');
  const line = `[${stamp} ${ev.kind === 'dm' ? 'DM' : 'comment'}] ${ev.text}`;
  const phone = phoneIn(ev.text);
  const lead = await env.DB.prepare(`SELECT id, notes, phone, status FROM leads WHERE ig_id=? AND COALESCE(last_msg_at, created_at) > strftime('%Y-%m-%dT%H:%M:%SZ','now','-${REPEAT_DAYS} days') ORDER BY id DESC LIMIT 1`).bind(ev.igId).first();
  if (lead) {
    const notes = `${lead.notes ? lead.notes + '\n' : ''}${line}`.slice(-1500);
    await env.DB.prepare(`UPDATE leads SET notes=?, last_msg_at=?, updated_at=?, phone=CASE WHEN IFNULL(phone,'')='' AND ?<>'' THEN ? ELSE phone END,
        status=CASE WHEN status='not interested' THEN 'new' ELSE status END WHERE id=?`).bind(notes, now, now, phone, phone, lead.id).run();
    return;
  }
  const p = await profile(env, ev.igId);
  const username = p.username || clean(ev.username, 60) || null;
  const name = p.name || (username ? '@' + username : 'Instagram enquiry');
  const interest = guessInterest(ev.text);
  await env.DB.prepare(`INSERT INTO leads (source, request_type, name, phone, interest, concern, page, channel, status, notes, ig_id, ig_username, last_msg_at)
      VALUES (?,?,?,?,?,?,'instagram','instagram','new',?,?,?,?)`)
    .bind(ev.kind === 'dm' ? 'instagram dm' : 'instagram comment', ev.kind === 'dm' ? 'Instagram DM' : 'Instagram comment', name, phone, interest, clean(ev.text, 200), line, ev.igId, username, now).run();
  await notify(env, `New Instagram enquiry: ${interest}`, [['From', username ? `${name} (@${username})` : name], ['Message', ev.text], ['Mobile', phone || 'not given yet'], ['Reply', 'In the Instagram inbox']], '/leads', 'https://clinicapp.hastawellnessclinic.com/#').catch(() => {});
}

export async function purgeIgSeen(env) {
  await env.DB.prepare("DELETE FROM ig_seen WHERE created_at < strftime('%Y-%m-%dT%H:%M:%SZ','now','-30 days')").run();
}
