// Lead follow-ups — shared by the clinic app and the EMS app.
// leadFollowModal(lead, base, after): history of contacts + form to log a new one and set the next follow-up date.
// fuSummary(lead): two short lines for a lead row (next follow-up, last contact).
import { api, esc, icon, toast, modal, formData, busy, field, inp, sel, today, addDays, fDay, fWhen } from './core.js?v=15';

const METHODS = [['call', 'Phone call'], ['whatsapp', 'WhatsApp'], ['instagram', 'Instagram'], ['visit', 'Visit / walk-in'], ['note', 'Note only']];
const OUTCOMES = [['', 'Choose…'], ['no_answer', 'No answer / not reachable'], ['interested', 'Spoke — interested'], ['call_back', 'Asked to call back later'],
  ['info', 'Sent details / price'], ['booked', 'Booked an appointment'], ['not_interested', 'Not interested']];
const M = Object.fromEntries(METHODS), O = Object.fromEntries(OUTCOMES);
const MIC = { call: 'phone', whatsapp: 'message-circle', instagram: 'instagram', visit: 'user', note: 'pencil' };
const local = utc => utc ? new Date(new Date(utc).getTime() + 330 * 60000).toISOString().slice(0, 16) : '';

export function dueLabel(d) {
  if (!d) return '';
  const t = today();
  if (d < t) return `overdue since ${fDay(d)}`;
  if (d === t) return 'today';
  if (d === addDays(t, 1)) return 'tomorrow';
  return fDay(d);
}

export function fuSummary(l) {
  const open = l.status === 'new' || l.status === 'contacted';
  const out = [];
  if (l.next_followup && open) {
    const late = l.next_followup <= today();
    out.push(`<span class="small" style="display:flex;gap:5px;align-items:center;margin-top:3px;color:${late ? 'var(--alert)' : 'var(--teal)'};font-weight:${late ? 700 : 600}">${icon('bell', 13)}Follow up ${esc(dueLabel(l.next_followup))}${l.followup_note ? ' — ' + esc(l.followup_note) : ''}</span>`);
  } else if (open && l.status === 'contacted' && l.followups) out.push(`<span class="small muted" style="display:block;margin-top:3px">No follow-up date set</span>`);
  if (l.last_fu) {
    const [who, method, outcome, ...rest] = String(l.last_fu).split('|');
    const note = rest.join('|');
    out.push(`<span class="small muted" style="display:block;margin-top:2px">Last: ${esc([M[method], O[outcome]].filter(Boolean).join(', '))}${note ? ` — “${esc(note.length > 90 ? note.slice(0, 88) + '…' : note)}”` : ''}${who ? ' · ' + esc(who) : ''}${l.followups > 1 ? ` · ${l.followups} notes` : ''}</span>`);
  }
  return out.join('');
}

const quick = () => [['', 'No follow-up'], [addDays(today(), 1), 'Tomorrow'], [addDays(today(), 3), 'In 3 days'], [addDays(today(), 7), 'In a week'], [addDays(today(), 14), 'In 2 weeks']];

export async function leadFollowModal(lead, base, after) {
  const r = await api(`${base}/${lead.id}/followups`).catch(e => { toast(e.message, true); return null; });
  if (!r) return;
  const L = r.lead, hist = r.followups;
  const histHtml = hist.length ? hist.map(f => `<div style="display:flex;gap:10px;padding:10px 0;border-top:1px solid var(--line)">
      <span style="flex:none;width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--teal-mist);color:var(--teal)">${icon(MIC[f.method] || 'pencil', 15)}</span>
      <div style="flex:1;min-width:0"><div class="small"><b>${esc(M[f.method] || 'Note')}</b>${f.outcome ? ' · ' + esc(O[f.outcome] || f.outcome) : ''}</div>
        ${f.note ? `<div style="white-space:pre-wrap;margin-top:2px">${esc(f.note)}</div>` : ''}
        <div class="small muted" style="margin-top:2px">${esc(fWhen(local(f.created_at)))}${f.staff_name ? ' · ' + esc(f.staff_name) : ''}${f.next_date ? ' · next follow-up ' + esc(fDay(f.next_date)) : ''}</div></div></div>`).join('')
    : '<p class="small muted" style="padding:8px 0">No follow-up notes yet.</p>';
  const nextInit = L.next_followup && L.next_followup > today() ? L.next_followup : '';   // due today: logging it now, so pick a new date
  modal({ title: `Follow-up · ${L.name}`, wide: true, body: `
    ${L.next_followup && (L.status === 'new' || L.status === 'contacted') ? `<div style="display:flex;gap:10px;align-items:center;background:var(--gold-soft);color:var(--gold-ink);border-radius:12px;padding:10px 14px;font-size:13.5px;margin-bottom:12px">${icon('bell', 16)}<span>Planned follow-up: <b>${esc(dueLabel(L.next_followup))}</b>${L.followup_note ? ' — ' + esc(L.followup_note) : ''}</span></div>` : ''}
    <form data-f class="stack" style="gap:12px">
      <div class="grid2">${field('How', sel('method', METHODS, 'call'))}${field('What happened', sel('outcome', OUTCOMES, ''))}</div>
      ${field('Note', `<textarea class="in" name="note" maxlength="600" rows="3" placeholder="e.g. Wants laser for underarms, asked price for 6 sessions. Will decide after salary on 5th."></textarea>`)}
      <div class="grid2">${field('Next follow-up', `<input class="in" type="date" name="next_date" min="${today()}" value="${esc(nextInit)}">`)}${field('What to do then', inp('next_note', nextInit ? L.followup_note || '' : '', 'maxlength="160" placeholder="e.g. Call after 6 pm, send offer"'))}</div>
      <div class="chips" data-q>${quick().map(([v, l]) => `<button type="button" class="chip" data-d="${v}">${l}</button>`).join('')}</div>
    </form>
    <h4 style="margin:18px 0 4px">History</h4><div>${histHtml}</div>`,
    actions: `<button class="btn ghost" data-close>Close</button><button class="btn" data-save>${icon('check', 18)}Save follow-up</button>`,
    onMount(el, close) {
      const f = el.querySelector('[data-f]'), oc = f.outcome, nd = f.next_date;
      el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { nd.value = b.dataset.d; });
      oc.onchange = () => {
        if (oc.value === 'not_interested' || oc.value === 'booked') nd.value = '';
        else if (oc.value === 'no_answer' && !nd.value) nd.value = addDays(today(), 1);
        else if (oc.value === 'interested' && !nd.value) nd.value = addDays(today(), 3);
        else if (oc.value === 'call_back' && !nd.value) nd.focus();
      };
      const sv = el.querySelector('[data-save]');
      sv.onclick = () => busy(sv, () => api(`${base}/${L.id}/followups`, { method: 'POST', body: formData(f) }), true)
        .then(x => { close(); toast(x.next_followup ? `Saved · follow up ${dueLabel(x.next_followup)}` : 'Follow-up saved'); after && after(x); })
        .catch(e => toast(e.message, true));
    } });
}
