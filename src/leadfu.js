// Lead follow-ups — shared by the clinic app and the EMS app (both read the same leads table).
// Each contact is logged (how, outcome, note) and the lead carries the next follow-up date.
import { clean, nz } from './util.js';

export const FU_METHODS = ['call', 'whatsapp', 'instagram', 'visit', 'note'];
export const FU_OUTCOMES = ['no_answer', 'interested', 'call_back', 'info', 'booked', 'not_interested'];
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
// Today in India (the clinic's day), as SQL.
export const TODAY_IST = "date('now','+330 minutes')";

export async function listFollowups(env, leadId) {
  const lead = await env.DB.prepare('SELECT id, name, phone, status, next_followup, followup_note, last_contact_at, followups FROM leads WHERE id=?').bind(leadId).first();
  if (!lead) return null;
  const { results } = await env.DB.prepare('SELECT id, created_at, staff_name, method, outcome, note, next_date FROM lead_followups WHERE lead_id=? ORDER BY id DESC LIMIT 100').bind(leadId).all();
  return { lead, followups: results || [] };
}

// Returns { error } or { ok, lead }.
export async function addFollowup(env, me, leadId, b) {
  const lead = await env.DB.prepare('SELECT id, status FROM leads WHERE id=?').bind(leadId).first();
  if (!lead) return { error: 'Lead not found.', status: 404 };
  const method = FU_METHODS.includes(b.method) ? b.method : 'note';
  const outcome = FU_OUTCOMES.includes(b.outcome) ? b.outcome : null;
  const note = clean(b.note, 600);
  if (!note && !outcome) return { error: 'Write a note or choose what happened.' };
  let next = isDate(b.next_date) ? b.next_date : null;
  if (next) {
    const t = await env.DB.prepare(`SELECT ${TODAY_IST} d`).first();
    if (next < t.d) return { error: 'The next follow-up date is in the past.' };
  }
  if (outcome === 'call_back' && !next) return { error: 'Choose when to call back.' };
  let status = lead.status;
  if (outcome === 'not_interested') { status = 'not interested'; next = null; }
  else if (outcome === 'booked') status = 'booked';
  else if (status === 'new' && method !== 'note') status = 'contacted';
  else if (status === 'not interested' && next) status = 'contacted';     // re-opened with a new date
  const nextNote = next ? nz(clean(b.next_note, 160)) : null;
  const contact = method !== 'note' || (outcome && outcome !== 'info');
  await env.DB.batch([
    env.DB.prepare('INSERT INTO lead_followups (lead_id, staff_id, staff_name, method, outcome, note, next_date) VALUES (?,?,?,?,?,?,?)')
      .bind(leadId, me.id || null, me.name || null, method, outcome, nz(note), next),
    env.DB.prepare(`UPDATE leads SET status=?, next_followup=?, followup_note=?, followups=followups+1,
      last_contact_at=CASE WHEN ? THEN strftime('%Y-%m-%dT%H:%M:%SZ','now') ELSE last_contact_at END,
      updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id=?`).bind(status, next, nextNote, contact ? 1 : 0, leadId),
  ]);
  return { ok: true, status, next_followup: next };
}

// Change only the next follow-up date (or clear it) without logging a contact.
export async function setNext(env, leadId, b) {
  const next = isDate(b.next_date) ? b.next_date : null;
  await env.DB.prepare("UPDATE leads SET next_followup=?, followup_note=?, updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id=?")
    .bind(next, next ? nz(clean(b.next_note, 160)) : null, leadId).run();
  return { ok: true };
}

// SQL condition for open leads whose follow-up is due today or overdue (alias l).
export const DUE_SQL = `l.status IN ('new','contacted') AND l.next_followup IS NOT NULL AND l.next_followup <= ${TODAY_IST}`;

export async function purgeFollowups(env) {
  await env.DB.prepare('DELETE FROM lead_followups WHERE lead_id NOT IN (SELECT id FROM leads)').run();
}
