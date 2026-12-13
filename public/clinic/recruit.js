// Staff → Recruitment and Staff → Induction (Recruitment & Induction Procedure v1.0).
import { api, esc, icon, toast, modal, formData, busy, field, inp, sel, emptyState, pill, today, addDays, fDate, fWhen, wa, BASE } from '../ems/core.js?v=15';

const DEPTS = ['Dental', 'Skin & Aesthetics', 'Hair', 'Wellness', 'EMS / Body sculpting', 'Front office', 'Clinical support', 'Housekeeping', 'Admin & finance'];
const VSTATE = { requested: ['draft', 'Waiting for approval'], md: ['warn', 'Waiting for the MD'], approved: ['approved', 'Approved — not advertised'], open: ['active', 'Open'], filled: ['completed', 'Filled'], rejected: ['cancelled', 'Turned down'], cancelled: ['closed', 'Cancelled'] };
const ASTATE = { new: 'new', shortlisted: 'booked', interview: 'warn', interviewed: 'arrived', offer: 'package', hired: 'completed', rejected: 'cancelled', withdrawn: 'closed' };
const OSTATE = { pending: ['draft', 'Waiting for approval'], approved: ['approved', 'Approved — waiting for the candidate'], rejected: ['cancelled', 'Turned down'], accepted: ['completed', 'Accepted'], declined: ['closed', 'Declined'] };
const money = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const area = (name, v, rows = 3, ph = '') => `<textarea class="in" name="${name}" rows="${rows}" placeholder="${esc(ph)}">${esc(v || '')}</textarea>`;
const fAt = s => s ? fWhen(new Date(Date.parse(/Z$/.test(s) ? s : s + 'Z') + 330 * 60000).toISOString().slice(0, 16)) : '';
const fDT = s => s ? `${fDate(s.slice(0, 10))}, ${s.slice(11, 16)}` : '';

export async function viewRecruit(MAIN, q, ctx) {
  const D = await api('/clinic/hr/recruit');
  if (q.get('v')) return viewVacancy(MAIN, +q.get('v'), D, ctx);
  const me = D.me;
  const waiting = D.vacancies.filter(v => (v.state === 'requested' && me.lead && (v.manager_id !== me.id || me.sup)) || (v.state === 'md' && me.sup) || (v.legacy && !v.approved && me.lead));
  const offersWaiting = D.vacancies.reduce((s, v) => s + (v.n_offer_pending || 0), 0);
  MAIN.innerHTML = ctx.head('Vacancy → advert → shortlist → panel interview → checks & offer → signed letter → induction', me.raise ? `<button class="btn gold" data-new>${icon('plus', 18)}Request a vacancy</button>` : '') + `
    <div class="notice">${icon('info', 18)}<div>Nobody is offered a job or works with patients until they have been through every step. New staff accounts are created only from an accepted offer, and new staff can't be booked with patients until their induction is signed off.</div></div>
    ${waiting.length ? `<div class="notice">${icon('bell', 18)}<div>${waiting.length} vacanc${waiting.length === 1 ? 'y needs' : 'ies need'} your decision.</div></div>` : ''}
    ${offersWaiting && me.lead ? `<div class="notice">${icon('bell', 18)}<div>${offersWaiting} offer${offersWaiting === 1 ? '' : 's'} waiting for approval — open the vacancy.</div></div>` : ''}
    ${D.panels.length ? `<section class="panel flush" style="margin-bottom:16px"><div class="panel-h" style="padding:16px 20px 0"><h3>My interview panels</h3></div><div class="rows">${D.panels.map(a => `<a class="row" href="#/staff?tab=recruit&v=${a.vacancy_id}&a=${a.id}" style="text-decoration:none"><div class="grow"><b>${esc(a.name)}</b><span>${esc(a.title)} · ${esc(a.ref)} · ${esc(fDT(a.interview_at))} · ${esc(a.interview_place || '')}</span></div>${a.scored ? pill('completed', 'Scored') : pill('warn', 'Score now')}</a>`).join('')}</div></section>` : ''}
    <section class="panel flush"><div class="table-wrap"><table class="t"><thead><tr><th>Vacancy</th><th>Hiring manager</th><th>Status</th><th class="num">Applicants</th><th>Next step</th></tr></thead><tbody>
    ${D.vacancies.map(v => { const [cls, lab] = v.legacy && !v.approved && v.state === 'open' ? ['warn', 'Advertised before approval'] : VSTATE[v.state] || ['draft', v.state];
      return `<tr class="click" data-v="${v.id}" style="cursor:pointer"><td><b>${esc(v.title)}</b><div class="small muted">${esc(v.ref)} · ${esc(v.department || '')} · ${v.reason === 'new' ? 'new post' : 'replacement'}</div></td><td>${esc(v.manager_name || '—')}</td><td>${pill(cls, lab)}</td>
        <td class="num">${v.n_apps || 0}${v.n_new ? ` <span class="small muted">(${v.n_new} new)</span>` : ''}</td><td class="small">${esc(nextStep(v))}</td></tr>`; }).join('') || `<tr><td colspan="5">${emptyState('users', 'No vacancies yet.')}</td></tr>`}
    </tbody></table></div></section>`;
  MAIN.querySelectorAll('[data-v]').forEach(r => r.onclick = () => ctx.go(`#/staff?tab=recruit&v=${r.dataset.v}`));
  const nb = MAIN.querySelector('[data-new]'); if (nb) nb.onclick = () => vacancyForm(null, D, () => ctx.route());
}

function nextStep(v) {
  if (v.legacy && !v.approved && ['open', 'requested'].includes(v.state)) return 'Operations Head: review and approve (or close the advert)';
  return { requested: 'Operations Head to decide', md: 'MD to approve (new post)', approved: 'HR to advertise on the website', open: v.n_new ? 'Shortlist the new applicants' : v.n_int ? 'Interviews in progress' : v.n_offer_pending ? 'Offer waiting for approval' : 'Waiting for applicants', filled: 'Done', rejected: '—', cancelled: '—' }[v.state] || '';
}

function vacancyForm(v, D, after) {
  const isNew = !v; v = v || { reason: 'replacement', emp_type: 'FULL_TIME', openings: 1, start_date: addDays(today(), 30) };
  const me = D.me;
  modal({ title: isNew ? 'Request a vacancy (Form R1)' : 'Edit · ' + v.ref, wide: true,
    body: `<form data-f class="stack" style="gap:12px">
      ${isNew ? field('Start from a job template', sel('template', [['', 'None — write it below']].concat(Object.entries(D.templates).map(([k, t]) => [k, t.title])), ''), 'fills in the title and description') : ''}
      <div class="grid3">${field('Job title', inp('title', v.title, 'maxlength="120"'))}${field('Department', sel('department', [['', 'Choose']].concat(DEPTS.map(d => [d, d])), v.department || ''))}${field('Type', sel('emp_type', Object.entries(D.emp), v.emp_type))}</div>
      <div class="chips"><label class="chip"><input type="radio" name="reason" value="replacement" ${v.reason !== 'new' ? 'checked' : ''}>Replacing someone</label><label class="chip"><input type="radio" name="reason" value="new" ${v.reason === 'new' ? 'checked' : ''}>New post (also needs the MD)</label></div>
      <div data-repl>${field('Replacing', inp('replacing', v.replacing || '', 'maxlength="80" placeholder="name of the person who left / is leaving"'))}</div>
      <div class="grid3">${field('Salary from (₹/month)', inp('salary_min', v.salary_min || '', 'type="number" min="1"'))}${field('Salary to (₹/month)', inp('salary_max', v.salary_max || '', 'type="number" min="1"'))}${field('Hoped-for start', inp('start_date', v.start_date || '', `type="date" min="${today()}"`))}</div>
      <div class="grid2">${field('Working hours / weekly off', inp('hours', v.hours || '', 'maxlength="120" placeholder="e.g. 10:30–7:30, 6 days, Sunday off"'))}${field('Number of posts', inp('openings', v.openings || 1, 'type="number" min="1" max="10"'))}</div>
      ${field('Essential criteria', area('essential', v.essential, 3, 'qualification, registration, experience, languages… — candidates are shortlisted only against these'), 'one per line')}
      ${field('Desirable criteria', area('desirable', v.desirable, 2), 'optional')}
      ${field('About the role (for the advert)', area('summary', v.summary, 3))}
      ${field('Responsibilities (for the advert)', area('responsibilities', v.responsibilities, 4), 'one per line')}
      ${!isNew && (me.hr || me.lead) ? field('Hiring manager', sel('manager_id', [['', 'Choose']].concat(D.staff.map(s => [s.id, s.name])), v.manager_id || '')) : ''}
      ${!isNew ? '<p class="small muted">Saving a change sends the request back for approval.</p>' : ''}</form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>${isNew ? 'Send for approval' : 'Save'}</button>`,
    onMount(el, close) {
      const f = el.querySelector('[data-f]');
      const sync = () => { el.querySelector('[data-repl]').hidden = formData(f).reason === 'new'; }; f.querySelectorAll('[name=reason]').forEach(r => r.onchange = sync); sync();
      const tp = f.querySelector('[name=template]');
      if (tp) tp.onchange = () => { const t = D.templates[tp.value]; if (!t) return; const set = (n, val) => { const x = f.querySelector(`[name=${n}]`); if (x && val && !x.value) x.value = val; };
        set('title', t.title); set('summary', t.summary); set('responsibilities', t.responsibilities); set('essential', t.qualifications); set('desirable', t.requirements);
        const dsel = f.querySelector('[name=department]'); const match = DEPTS.find(d => d.toLowerCase().startsWith(String(t.department || '').toLowerCase().slice(0, 4))); if (match && !dsel.value) dsel.value = match; };
      const s = el.querySelector('[data-save]'); s.onclick = () => busy(s, () => api('/clinic/hr/recruit/vacancies' + (isNew ? '' : '/' + v.id), { method: isNew ? 'POST' : 'PUT', body: formData(f) }))
        .then(r => { close(); toast(isNew ? `Sent for approval (${r.ref})` : 'Saved — back for approval'); after(); }).catch(() => {});
    } });
}

async function viewVacancy(MAIN, id, D, ctx) {
  const d = await api('/clinic/hr/recruit/vacancies/' + id);
  const v = d.vacancy, me = D.me, own = v.manager_id === me.id;
  const reload = () => viewVacancy(MAIN, id, D, ctx);
  const [cls, lab] = v.legacy && !v.approved && v.state === 'open' ? ['warn', 'Advertised before approval'] : VSTATE[v.state] || ['draft', v.state];
  const canDecide = me.lead && (!own || me.sup) && (v.state === 'requested' || (v.legacy && !v.approved && v.state === 'open'));
  const canMd = me.sup && v.state === 'md';
  const editable = d.full && (v.state === 'requested' || (v.legacy && !v.approved)) && (own || me.hr || me.lead);
  const acts = [
    editable ? `<button class="btn ghost" data-edit>${icon('pencil', 17)}Edit request</button>` : '',
    canDecide || canMd ? `<button class="btn ghost" data-rej>Turn down</button><button class="btn gold" data-ok>${icon('check', 17)}Approve</button>` : '',
    v.state === 'approved' && me.hr ? `<button class="btn gold" data-pub>${icon('external-link', 17)}Advertise on the website</button>` : '',
    v.state === 'open' && v.job_status === 'published' && (me.hr || me.lead) ? `<button class="btn ghost" data-closead>Close the advert</button>` : '',
    ['open', 'approved'].includes(v.state) && (me.hr || me.lead) ? `<button class="btn ghost" data-filled>Mark filled</button>` : '',
    ['requested', 'md', 'approved', 'open'].includes(v.state) && (me.hr || me.lead || (own && v.state === 'requested')) ? `<button class="btn quiet" data-cancel>Cancel vacancy</button>` : '',
  ].join('');
  const ap = d.applicants;
  const order = ['interview', 'interviewed', 'offer', 'shortlisted', 'new', 'hired', 'rejected', 'withdrawn'];
  ap.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.created_at.localeCompare(b.created_at));
  MAIN.innerHTML = `<a href="#/staff?tab=recruit" class="crumb">${icon('arrow-left', 16)}Recruitment</a>
    <div class="head"><div><h1>${esc(v.title)}</h1><p>${esc(v.ref)} · ${esc(v.department || '')} · ${pill(cls, lab)}</p></div><div class="acts" style="display:flex;gap:8px;flex-wrap:wrap">${d.full ? acts : ''}</div></div>
    ${v.legacy && !v.approved ? `<div class="notice">${icon('info', 18)}<div>This advert went live before the recruitment procedure. The Operations Head should check the details (Edit: hiring manager, salary range, reason) and approve it — or close it. Applicants can't be shortlisted until then.</div></div>` : ''}
    <div class="grid2" style="align-items:start">
    <section class="panel"><div class="panel-h"><div class="t">${icon('file-text', 20)}<h3>Request</h3></div></div>
      <dl class="dl">
        <dt>Reason</dt><dd>${v.reason === 'new' ? 'New post' : 'Replacing ' + esc(v.replacing || '—')}</dd>
        <dt>Type · hours</dt><dd>${esc(D.emp[v.emp_type] || v.emp_type)}${v.hours ? ' · ' + esc(v.hours) : ''}</dd>
        <dt>Salary range</dt><dd>${v.salary_min ? `${money(v.salary_min)} – ${money(v.salary_max)} a month` : '<span class="muted">not set</span>'}</dd>
        <dt>Start · posts</dt><dd>${esc(fDate(v.start_date) || '—')} · ${v.openings}</dd>
        <dt>Essential</dt><dd style="white-space:pre-line">${esc(v.essential || '—')}</dd>
        ${v.desirable ? `<dt>Desirable</dt><dd style="white-space:pre-line">${esc(v.desirable)}</dd>` : ''}
      </dl></section>
    <section class="panel"><div class="panel-h"><div class="t">${icon('shield-check', 20)}<h3>Approvals &amp; advert</h3></div></div>
      <div class="rows">
        <div class="row"><div class="grow"><b>Requested</b><span>${esc(v.manager_name || '—')} (hiring manager) · ${esc(fAt(v.created_at))}</span></div></div>
        <div class="row"><div class="grow"><b>Operations Head</b><span>${v.ops_at ? `Approved by ${esc(v.ops_name)} · ${esc(fAt(v.ops_at))}` : 'Waiting'}</span></div>${v.ops_at ? pill('completed', 'Done') : pill('draft', 'Waiting')}</div>
        ${v.needs_md ? `<div class="row"><div class="grow"><b>MD (new post)</b><span>${v.md_at ? `Approved by ${esc(v.md_name)} · ${esc(fAt(v.md_at))}` : 'Waiting'}</span></div>${v.md_at ? pill('completed', 'Done') : pill('draft', 'Waiting')}</div>` : ''}
        ${v.decision_note ? `<div class="row"><div class="grow"><b>Note</b><span>${esc(v.decision_note)}</span></div></div>` : ''}
        <div class="row"><div class="grow"><b>Website advert</b><span>${v.job_id ? `${v.job_status === 'published' ? 'Live' : 'Closed'}${v.closing_date ? ' · closes ' + esc(fDate(v.closing_date)) : ''} · <a href="/careers/${esc(v.slug)}/" target="_blank" rel="noopener">view</a>` : 'Not advertised'}</span></div></div>
      </div></section></div>
    <section class="panel flush" style="margin-top:16px"><div class="panel-h" style="padding:16px 20px 0"><h3>Applicants (${ap.length})</h3></div>
      <div class="table-wrap"><table class="t"><thead><tr><th>Name</th><th>Applied</th><th>Qualification · experience</th><th>Stage</th><th>Interview</th><th>Panel scores</th></tr></thead><tbody>
      ${ap.map(a => `<tr class="click" data-a="${a.id}" style="cursor:pointer"><td><b>${esc(a.name)}</b>${a.on_panel && !a.i_scored && ['interview', 'interviewed'].includes(a.status) ? ' ' + pill('warn', 'Your score needed') : ''}</td><td class="small">${esc(fDate(a.created_at.slice(0, 10)))}</td>
        <td class="small">${esc([a.qualification, a.experience_years ? a.experience_years + ' yrs' : ''].filter(Boolean).join(' · ') || '—')}</td><td>${pill(ASTATE[a.status] || 'draft', D.stages[a.status] || a.status)}</td>
        <td class="small">${a.interview_at ? esc(fDT(a.interview_at)) : '—'}</td><td class="small">${a.panel.length ? `${a.n_scores} of ${a.panel.length}` : '—'}</td></tr>`).join('') || `<tr><td colspan="6">${emptyState('users', v.job_id ? 'No applications yet.' : 'Applicants appear here once the vacancy is advertised.')}</td></tr>`}
      </tbody></table></div></section>`;
  const on = (sel2, fn) => { const x = MAIN.querySelector(sel2); if (x) x.onclick = fn; };
  on('[data-edit]', () => vacancyForm(v, D, reload));
  on('[data-ok]', () => decide(v, 'approve', reload));
  on('[data-rej]', () => decide(v, 'reject', reload));
  on('[data-pub]', () => publish(v, reload));
  on('[data-closead]', () => confirm('Close the advert? The vacancy stays open for the applicants you already have.') && api(`/clinic/hr/recruit/vacancies/${v.id}/close`, { method: 'POST', body: { what: 'advert' } }).then(() => { toast('Advert closed'); reload(); }).catch(() => {}));
  on('[data-filled]', () => confirm('Mark this vacancy as filled? The advert closes.') && api(`/clinic/hr/recruit/vacancies/${v.id}/close`, { method: 'POST', body: { what: 'filled' } }).then(() => { toast('Marked filled'); reload(); }).catch(() => {}));
  on('[data-cancel]', () => { const note = prompt('Why is this vacancy being cancelled?'); if (!note) return; api(`/clinic/hr/recruit/vacancies/${v.id}/close`, { method: 'POST', body: { what: 'cancel', note } }).then(() => { toast('Cancelled'); reload(); }).catch(() => {}); });
  MAIN.querySelectorAll('[data-a]').forEach(r => r.onclick = () => applicant(ap.find(a => a.id === +r.dataset.a), v, D, d.full, reload));
  const pre = new URLSearchParams(location.hash.split('?')[1] || '').get('a');
  if (pre && ap.find(a => a.id === +pre)) applicant(ap.find(a => a.id === +pre), v, D, d.full, reload);
}

function decide(v, decision, reload) {
  modal({ title: decision === 'approve' ? 'Approve ' + v.ref : 'Turn down ' + v.ref,
    body: `<form data-f class="stack" style="gap:12px"><p class="small">${decision === 'approve' ? (v.needs_md ? 'A new post needs both the Operations Head and the MD.' : 'Once approved, HR can advertise it on the website.') : 'The hiring manager will see your reason.'}</p>${field(decision === 'approve' ? 'Note (optional)' : 'Reason', area('note', '', 2))}</form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn ${decision === 'approve' ? 'gold' : ''}" data-go>${decision === 'approve' ? 'Approve' : 'Turn down'}</button>`,
    onMount(el, close) { const g = el.querySelector('[data-go]'); g.onclick = () => busy(g, () => api(`/clinic/hr/recruit/vacancies/${v.id}/decide`, { method: 'POST', body: { decision, note: formData(el.querySelector('[data-f]')).note } }))
      .then(r => { close(); toast(decision === 'reject' ? 'Turned down' : r.approved ? 'Approved' : 'Approved — now waiting for the MD'); reload(); }).catch(() => {}); } });
}

function publish(v, reload) {
  modal({ title: 'Advertise ' + v.title,
    body: `<form data-f class="stack" style="gap:12px"><p class="small">The job goes live on the website Careers page and Google Jobs. Share its link on Instagram, WhatsApp and job portals — every applicant applies through the website form, including walk-ins and referrals.</p>
      ${field('Closing date', inp('closing_date', addDays(today(), 14), `type="date" min="${addDays(today(), 7)}"`), 'at least 7 days away')}
      <label class="check"><input type="checkbox" name="show_salary"> Show the salary range on the website (${money(v.salary_min)} – ${money(v.salary_max)})</label></form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn gold" data-go>Publish</button>`,
    onMount(el, close) { const g = el.querySelector('[data-go]'); g.onclick = () => busy(g, () => api(`/clinic/hr/recruit/vacancies/${v.id}/publish`, { method: 'POST', body: formData(el.querySelector('[data-f]')) })).then(() => { close(); toast('Live on the website'); reload(); }).catch(() => {}); } });
}

function scoreTable(a, D) {
  if (!a.scores.length) return a.scores_hidden ? `<p class="small muted">${a.n_scores} of ${a.panel.length} score sheets in. Scores stay hidden until ${a.on_panel ? 'you have submitted yours' : 'the whole panel has scored'}.</p>` : '';
  return `<div class="table-wrap"><table class="t"><thead><tr><th>Area</th>${a.scores.map(s => `<th class="num">${esc(s.staff_name)}</th>`).join('')}</tr></thead><tbody>
    ${D.areas.map(([k, l]) => `<tr><td class="small">${esc(l)}</td>${a.scores.map(s => `<td class="num">${s.scores[k] || ''}</td>`).join('')}</tr>`).join('')}
    <tr><td><b>Total (of 35)</b></td>${a.scores.map(s => `<td class="num"><b>${s.total}</b></td>`).join('')}</tr>
    <tr><td><b>Recommendation</b></td>${a.scores.map(s => `<td class="num">${esc(D.rec[s.recommendation])}</td>`).join('')}</tr></tbody></table></div>
    ${a.scores.map(s => `<p class="small"><b>${esc(s.staff_name)}:</b> ${esc(s.notes)}${s.knows === 'work' ? ` <span class="muted">(knows the candidate: ${esc(s.knows_how)})</span>` : ''}</p>`).join('')}
    ${a.scores_hidden ? `<p class="small muted">${a.n_scores} of ${a.panel.length} sheets in.</p>` : ''}`;
}

function applicant(a, v, D, full, reload) {
  const me = D.me, o = a.offers[a.offers.length - 1];
  const canHandle = full;
  const msg = kind => {
    const t = { invite: `Dear ${a.name}, thank you for applying for the ${v.title} post at Hasta Wellness Clinic. We would like to invite you for an interview on ${fDT(a.interview_at)} at ${a.interview_place}. Please bring your original certificates, registration, ID and CV. Kindly confirm. — Hasta Wellness, Kazhakkoottam`,
      regret: `Dear ${a.name}, thank you for your interest in the ${v.title} post at Hasta Wellness Clinic. After careful consideration we will not be taking your application further on this occasion. We wish you every success. — Hasta Wellness`,
      offer: `Dear ${a.name}, we are pleased to offer you the ${v.title} post at Hasta Wellness Clinic${o ? `, starting ${fDate(o.start_date)}` : ''}. Your appointment letter follows — please sign and return a copy within 5 working days. — Hasta Wellness` }[kind];
    return a.phone ? `<a class="btn sm ghost" target="_blank" rel="noopener" href="${wa(a.phone, t)}">${icon('message-circle', 16)}WhatsApp: ${kind === 'invite' ? 'invitation' : kind === 'regret' ? 'regret' : 'offer'}</a>` : '';
  };
  const stageActs = [];
  if (canHandle && v.approved) {
    if (a.status === 'new') stageActs.push('<button class="btn sm gold" data-mv="shortlisted">Shortlist</button><button class="btn sm ghost" data-mv="rejected">Reject</button>');
    if (a.status === 'rejected') stageActs.push(msg('regret'), '<button class="btn sm ghost" data-mv="shortlisted">Shortlist after all</button>');
    if (['shortlisted', 'interview'].includes(a.status)) stageActs.push(`<button class="btn sm gold" data-int>${a.status === 'interview' ? 'Change interview / panel' : 'Book interview'}</button>`, a.status === 'interview' ? msg('invite') : '', '<button class="btn sm ghost" data-mv="rejected">Reject</button>');
    if (a.status === 'interviewed') stageActs.push(me.hr ? '<button class="btn sm gold" data-offer>Checks &amp; offer (Form R4)</button>' : '', '<button class="btn sm ghost" data-mv="rejected">Not appointed</button>');
    if (['new', 'shortlisted', 'interview', 'interviewed', 'offer'].includes(a.status)) stageActs.push('<button class="btn sm quiet" data-mv="withdrawn">Withdrew</button>');
  }
  const scoreBtn = a.on_panel && ['interview', 'interviewed'].includes(a.status) ? `<button class="btn sm ${a.i_scored ? 'ghost' : 'gold'}" data-score>${a.i_scored ? 'Change my score' : 'Score this candidate (Form R3)'}</button>` : '';
  const offerBox = o ? (() => { const [oc, ol] = OSTATE[o.status] || ['draft', o.status]; const k = o.checks || {};
    return `<h4 style="margin:14px 0 6px">Offer ${pill(oc, ol)}</h4><dl class="dl"><dt>Salary · start</dt><dd>${money(o.salary)} a month · ${esc(fDate(o.start_date))}${o.needs_md ? ' · needs the MD' : ''}</dd>
      <dt>Checks</dt><dd class="small">ID and certificates seen · ${k.reg && k.reg.na ? 'not a clinical post' : `registration ${esc(k.reg ? `${k.reg.council} ${k.reg.no}, valid to ${fDate(k.reg.valid_to)}` : '')}`} · relieving letter ${k.relieving === 'na' ? 'n/a' : 'received'}</dd>
      <dt>References</dt><dd class="small">${esc(k.ref1 || '')}<br>${esc(k.ref2 || '')}</dd><dt>Panel decision</dt><dd class="small">${esc(o.panel_note || '')}</dd>
      <dt>Prepared</dt><dd class="small">${esc(o.created_name)} · ${esc(fAt(o.created_at))}</dd>
      <dt>Approved</dt><dd class="small">${o.ops_at ? `${esc(o.ops_name)} (Operations)` : 'waiting'}${o.needs_md ? ` · ${o.md_at ? esc(o.md_name) + ' (MD)' : 'MD waiting'}` : ''}${o.decision_note ? ' · ' + esc(o.decision_note) : ''}</dd>
      ${o.letter ? `<dt>Signed letter</dt><dd><a href="${BASE}/api/clinic/hr/recruit/offers/${o.id}/letter" target="_blank" rel="noopener">${esc(o.letter.name)}</a></dd>` : ''}</dl>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${o.status === 'pending' && me.lead && (o.created_by !== me.id || me.sup) ? '<button class="btn sm gold" data-oapp>Approve offer</button><button class="btn sm ghost" data-orej>Turn down</button>' : ''}
      ${o.status === 'approved' && me.hr ? `${msg('offer')}<button class="btn sm gold" data-oacc>Candidate accepted — upload signed letter</button><button class="btn sm ghost" data-odec>Declined</button>` : ''}
      ${o.status === 'accepted' && !o.staff_id ? `<a class="btn sm gold" href="#/settings?tab=team">Create their staff account</a>` : ''}</div>`; })() : '';
  modal({ title: a.name, wide: true,
    body: `<div class="stack" style="gap:10px"><p>${pill(ASTATE[a.status] || 'draft', D.stages[a.status] || a.status)} ${a.decision_reason ? `<span class="small muted">${esc(a.decision_reason)}</span>` : ''}</p>
      <dl class="dl"><dt>Contact</dt><dd>${a.phone ? `<a href="tel:${esc(a.phone)}">${esc(a.phone)}</a>` : '—'}${a.email ? ' · ' + esc(a.email) : ''}</dd>
        <dt>Qualification</dt><dd>${esc(a.qualification || '—')}${a.experience_years ? ' · ' + esc(a.experience_years) + ' years' : ''}</dd>
        <dt>Location · notice</dt><dd>${esc(a.current_location || '—')} · ${esc(a.notice_period || '—')}</dd>
        ${a.message ? `<dt>Message</dt><dd class="small" style="white-space:pre-line">${esc(a.message)}</dd>` : ''}
        <dt>CV</dt><dd>${a.cv_name ? `<a href="${BASE}/api/clinic/hr/recruit/applicants/${a.id}/cv" target="_blank" rel="noopener">${esc(a.cv_name)}</a>` : '<span class="muted">none</span>'}</dd>
        ${a.interview_at ? `<dt>Interview</dt><dd>${esc(fDT(a.interview_at))} · ${esc(a.interview_place)} · panel: ${esc(a.panel.map(id => (D.staff.find(s => s.id === id) || {}).name || '#' + id).join(', '))}</dd>` : ''}</dl>
      ${!v.approved && canHandle ? '<p class="small" style="color:var(--alert)">Approve the vacancy before taking applicants forward.</p>' : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap">${stageActs.join('')}${scoreBtn}</div>
      ${a.panel.length ? `<h4 style="margin:14px 0 6px">Panel scores</h4>${scoreTable(a, D)}` : ''}${offerBox}</div>`,
    actions: '<button class="btn ghost" data-close>Close</button>',
    onMount(el, close) {
      const next = () => { close(); reload(); };
      el.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => {
        const to = b.dataset.mv; let note = '';
        if (to === 'rejected' || to === 'withdrawn') { note = prompt(to === 'rejected' ? 'Reason (against the essential criteria):' : 'What happened?'); if (!note) return; }
        busy(b, () => api(`/clinic/hr/recruit/applicants/${a.id}/move`, { method: 'POST', body: { to, note } })).then(() => { toast('Updated'); next(); }).catch(() => {}); });
      const x = (s2, fn) => { const b = el.querySelector(s2); if (b) b.onclick = fn; };
      x('[data-int]', () => { close(); interviewForm(a, v, D, reload); });
      x('[data-score]', () => { close(); scoreForm(a, D, reload); });
      x('[data-offer]', () => { close(); offerForm(a, v, D, reload); });
      x('[data-oapp]', () => { const note = prompt('Note (optional):') ?? null; if (note === null) return; api(`/clinic/hr/recruit/offers/${o.id}/decide`, { method: 'POST', body: { decision: 'approve', note } }).then(r => { toast(r.approved ? 'Offer approved' : 'Approved — now waiting for the MD'); next(); }).catch(() => {}); });
      x('[data-orej]', () => { const note = prompt('Why is the offer turned down?'); if (!note) return; api(`/clinic/hr/recruit/offers/${o.id}/decide`, { method: 'POST', body: { decision: 'reject', note } }).then(() => { toast('Turned down'); next(); }).catch(() => {}); });
      x('[data-odec]', () => { const note = prompt('Why did they decline (if known)?'); if (!note) return; api(`/clinic/hr/recruit/offers/${o.id}/outcome`, { method: 'POST', body: { outcome: 'declined', note } }).then(() => { toast('Recorded'); next(); }).catch(() => {}); });
      x('[data-oacc]', () => { close(); acceptForm(o, reload); });
    } });
}

function interviewForm(a, v, D, reload) {
  const pre = a.panel.length ? a.panel : [...new Set([v.manager_id, ...D.ops].filter(Boolean))];
  modal({ title: 'Interview · ' + a.name, wide: true,
    body: `<form data-f class="stack" style="gap:12px"><div class="grid2">${field('Date and time', inp('interview_at', a.interview_at || '', `type="datetime-local" min="${today()}T00:00"`))}${field('Where', inp('interview_place', a.interview_place || 'Hasta Wellness Clinic, Kazhakkoottam', 'maxlength="120"'), 'or "Video call" and the link')}</div>
      ${field('Panel (at least two, including the Operations Head or the MD)', `<div class="checks">${D.staff.map(s => `<label><input type="checkbox" name="pn" value="${s.id}"${pre.includes(s.id) ? ' checked' : ''}> ${esc(s.name)}</label>`).join('')}</div>`)}
      <p class="small muted">Anyone who knows the candidate personally (a friend or relative) must not sit on the panel. Each member scores separately in the app.</p></form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn gold" data-go>Save</button>`,
    onMount(el, close) { const g = el.querySelector('[data-go]'); g.onclick = () => { const f = el.querySelector('[data-f]'); const body = formData(f); body.panel = [...f.querySelectorAll('[name=pn]:checked')].map(x => +x.value); delete body.pn;
      busy(g, () => api(`/clinic/hr/recruit/applicants/${a.id}/interview`, { method: 'POST', body })).then(() => { close(); toast('Interview booked — send the invitation from the applicant'); reload(); }).catch(() => {}); }; } });
}

function scoreForm(a, D, reload) {
  const mine = a.scores.find(s => s.staff_id === D.me.id) || { scores: {}, knows: 'no' };
  const opts = [['', '—'], [1, '1 poor'], [2, '2 below'], [3, '3 meets'], [4, '4 strong'], [5, '5 outstanding']];
  modal({ title: 'Score · ' + a.name + ' (Form R3)', wide: true,
    body: `<form data-f class="stack" style="gap:12px">
      <div class="grid2">${field('Do you know this candidate?', sel('knows', Object.entries(D.knows), mine.knows))}<div data-how>${field('How', inp('knows_how', mine.knows_how || '', 'maxlength="200"'))}</div></div>
      <div class="table-wrap"><table class="t"><thead><tr><th>Area</th><th style="width:160px">Score</th></tr></thead><tbody>${D.areas.map(([k, l]) => `<tr><td>${esc(l)}</td><td>${sel('s.' + k, opts, mine.scores[k] || '')}</td></tr>`).join('')}</tbody></table></div>
      <p class="small muted">1 = poor · 2 = below what the role needs · 3 = meets the role · 4 = strong · 5 = outstanding. A 1 for patient care and safety means not appointable.</p>
      ${field('Recommendation', sel('recommendation', [['', 'Choose']].concat(Object.entries(D.rec)), mine.recommendation || ''))}
      ${field('Evidence / notes', area('notes', mine.notes, 3, 'what the candidate said or did that supports your scores'))}</form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn gold" data-go>Submit my scores</button>`,
    onMount(el, close) { const f = el.querySelector('[data-f]'); const sync = () => { el.querySelector('[data-how]').style.visibility = formData(f).knows === 'work' ? 'visible' : 'hidden'; }; f.querySelector('[name=knows]').onchange = sync; sync();
      const g = el.querySelector('[data-go]'); g.onclick = () => { const v = formData(f); const body = { knows: v.knows, knows_how: v.knows_how, recommendation: v.recommendation, notes: v.notes, scores: v.s || {} };
        busy(g, () => api(`/clinic/hr/recruit/applicants/${a.id}/score`, { method: 'POST', body })).then(r => { close(); toast(r.all_in ? 'Submitted — the whole panel has now scored' : 'Submitted'); reload(); }).catch(() => {}); }; } });
}

function offerForm(a, v, D, reload) {
  modal({ title: 'Checks & offer · ' + a.name + ' (Form R4)', wide: true,
    body: `<form data-f class="stack" style="gap:12px">
      <div class="checks"><label><input type="checkbox" name="c.id_seen"> Original ID proof seen (copy kept)</label><label><input type="checkbox" name="c.quals_seen"> Original qualification certificates seen</label></div>
      <label class="check"><input type="checkbox" name="c.reg_na" data-na> Not a clinical post — no professional registration</label>
      <div class="grid3" data-reg>${field('Registration council', inp('c.reg_council', '', 'maxlength="80" placeholder="e.g. Kerala State Dental Council"'))}${field('Registration no.', inp('c.reg_no', '', 'maxlength="40"'))}${field('Valid until (checked online)', inp('c.reg_valid_to', '', 'type="date"'))}</div>
      ${field('Reference 1', inp('c.ref1', '', 'maxlength="300" placeholder="name, role / employer, what they said"'), 'most recent employer or college')}
      ${field('Reference 2', inp('c.ref2', '', 'maxlength="300" placeholder="name, role / employer, what they said"'))}
      ${field('Relieving letter', sel('c.relieving', [['', 'Choose'], ['received', 'Received'], ['na', 'Not applicable (first job / student)']], ''))}
      <div class="grid2">${field('Salary (₹ per month)', inp('salary', '', 'type="number" min="1"'), `approved range ${money(v.salary_min)} – ${money(v.salary_max)}; above it needs the MD`)}${field('Start date', inp('start_date', v.start_date && v.start_date >= today() ? v.start_date : addDays(today(), 14), `type="date" min="${today()}"`))}</div>
      ${field('Panel decision and why', area('panel_note', '', 3))}
      <p class="small muted">The offer goes to the Operations Head for approval (and the MD for a new post or a salary above the range). Don't tell the candidate until it is approved.</p></form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn gold" data-go>Send for approval</button>`,
    onMount(el, close) { const f = el.querySelector('[data-f]'); const na = f.querySelector('[data-na]'); na.onchange = () => { f.querySelector('[data-reg]').hidden = na.checked; };
      const g = el.querySelector('[data-go]'); g.onclick = () => { const x = formData(f); const body = { salary: x.salary, start_date: x.start_date, panel_note: x.panel_note, checks: x.c || {} };
        busy(g, () => api(`/clinic/hr/recruit/applicants/${a.id}/offer`, { method: 'POST', body })).then(() => { close(); toast('Offer sent for approval'); reload(); }).catch(() => {}); }; } });
}

function acceptForm(o, reload) {
  modal({ title: 'Offer accepted · ' + o.candidate_name,
    body: `<div class="stack" style="gap:12px"><p class="small">Upload the appointment letter signed by the candidate (PDF or photo). It is filed in their staff record when their account is created.</p>
      ${field('Signed appointment letter', '<input class="in" type="file" accept="application/pdf,image/*" data-file>')}</div>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn gold" data-go>Save</button>`,
    onMount(el, close) { const g = el.querySelector('[data-go]'); g.onclick = () => busy(g, async () => {
      const fi = el.querySelector('[data-file]').files[0]; if (!fi) throw new Error('Choose the signed letter.');
      const res = await fetch(`${BASE}/api/clinic/hr/docs/file`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': fi.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(fi.name) }, body: fi });
      const j = await res.json(); if (!j.ok) throw new Error(j.error || 'Upload failed');
      return api(`/clinic/hr/recruit/offers/${o.id}/outcome`, { method: 'POST', body: { outcome: 'accepted', letter: j.file } });
    }).then(r => { close(); toast(r.filled ? 'Accepted — vacancy filled. Now create their account in Settings → Team.' : 'Accepted. Now create their account in Settings → Team.'); reload(); }).catch(e => e && e.message && toast(e.message, true)); } });
}

// ---------- Induction ----------
export async function viewInduction(MAIN, q, ctx) {
  const D = await api('/clinic/hr/induction');
  const me = D.me;
  const reload = () => viewInduction(MAIN, q, ctx);
  MAIN.innerHTML = ctx.head('Five-day induction (Form R5). Until it is signed off, the new person cannot be booked with patients.', (me.hr || me.lead) && D.not_started.length ? `<button class="btn ghost" data-start>${icon('user-plus', 18)}Start induction for someone already on the team</button>` : '') + `
    <section class="panel flush"><div class="rows">${D.inductions.map(i => `<div class="row click" data-i="${i.id}" style="cursor:pointer${i.active ? '' : ';opacity:.5'}"><div class="grow"><b>${esc(i.staff_name)}</b><span>${i.kind === 'consultant' ? 'Visiting consultant (short induction)' : 'Full induction'} · from ${esc(fDate(i.start_date))} · supervisor ${esc(i.supervisor_name || 'not set')} · ${i.done} of ${i.total} items</span>
      <div style="height:5px;background:var(--line-soft);border-radius:3px;margin-top:6px;max-width:320px"><div style="height:5px;width:${Math.round(100 * i.done / i.total)}%;background:var(--gold);border-radius:3px"></div></div></div>
      ${i.signed_off_at ? pill('completed', 'Signed off') : pill('warn', 'In progress — not bookable')}</div>`).join('') || `<div class="row">${emptyState('graduation-cap', 'No inductions yet. They start automatically when a new staff account is created.')}</div>`}</div></section>`;
  const sb = MAIN.querySelector('[data-start]');
  if (sb) sb.onclick = () => modal({ title: 'Start induction',
    body: `<form data-f class="stack" style="gap:12px"><p class="small">For someone who joined without going through the procedure. They can't be booked with patients until the induction is signed off.</p>
      ${field('Staff member', sel('staff_id', [['', 'Choose']].concat(D.not_started.map(s => [s.id, s.name + (s.external ? ' (consultant)' : '')])), ''))}
      ${field('Supervisor (hiring manager)', sel('supervisor_id', [['', 'Choose']].concat(D.supervisors.map(s => [s.id, s.name])), ''))}
      ${field('Start date', inp('start_date', today(), 'type="date"'))}</form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn gold" data-go>Start</button>`,
    onMount(el, close) { const g = el.querySelector('[data-go]'); g.onclick = () => busy(g, () => api('/clinic/hr/induction', { method: 'POST', body: formData(el.querySelector('[data-f]')) })).then(() => { close(); toast('Induction started'); reload(); }).catch(() => {}); } });
  MAIN.querySelectorAll('[data-i]').forEach(r => r.onclick = () => inductionModal(D.inductions.find(i => i.id === +r.dataset.i), D, reload));
}

const DAY = ['Before day 1', 'Day 1 · Welcome', 'Day 2 · Clinic app', 'Day 3 · Patient flow', 'Day 4 · Department', 'Day 5 · Sign-off'];
function checklist(i, canTick) {
  let last = -1;
  return i.list.map(([k, d, l]) => { const t = i.items[k]; const h = d !== last ? `<h4 style="margin:12px 0 4px">${DAY[d]}</h4>` : ''; last = d;
    return `${h}<label class="check" style="align-items:flex-start"><input type="checkbox" data-k="${k}" ${t ? 'checked' : ''} ${canTick ? '' : 'disabled'}><span>${esc(l)}${t ? `<br><small class="muted">${esc(t.name)} · ${esc(fAt(t.at))}</small>` : ''}</span></label>`; }).join('');
}
function inductionModal(i, D, reload) {
  const me = D.me, canTick = !i.signed_off_at && (me.hr || me.lead || i.supervisor_id === me.id) && i.staff_id !== me.id;
  const all = i.done === i.total;
  modal({ title: 'Induction · ' + i.staff_name, wide: true,
    body: `<div class="stack" style="gap:6px"><p class="small">${i.kind === 'consultant' ? 'Visiting consultant — short induction.' : 'Full five-day induction, starting 10:30 am each day.'} Started ${esc(fDate(i.start_date))}.
        Supervisor: <b>${esc(i.supervisor_name || 'not set')}</b>${(me.hr || me.lead) && !i.signed_off_at ? ` · <a href="#" data-sup>change</a>` : ''}</p>
      ${checklist(i, canTick)}
      <h4 style="margin:16px 0 6px">Sign-off</h4>
      <div class="rows">
        <div class="row"><div class="grow"><b>New staff member confirms</b><span>${i.ack_at ? `${esc(i.ack_name)} · ${esc(fAt(i.ack_at))}` : 'They confirm from their own login (My attendance) once every item is ticked.'}</span></div>${i.ack_at ? pill('completed', 'Done') : pill('draft', 'Waiting')}</div>
        <div class="row"><div class="grow"><b>Hiring manager / supervisor</b><span>${i.hm_at ? `${esc(i.hm_name)} · ${esc(fAt(i.hm_at))}${i.alone ? `<br>On their own: ${esc(i.alone)}` : ''}${i.supervised ? `<br>Still supervised: ${esc(i.supervised)}` : ''}` : 'Waiting'}</span></div>${i.hm_at ? pill('completed', 'Done') : (all && !i.signed_off_at && (i.supervisor_id === me.id || me.lead) && i.staff_id !== me.id ? '<button class="btn sm gold" data-hm>Sign</button>' : pill('draft', 'Waiting'))}</div>
        <div class="row"><div class="grow"><b>HR</b><span>${i.hr_at ? `${esc(i.hr_name)} · ${esc(fAt(i.hr_at))}` : 'Waiting'}</span></div>${i.hr_at ? pill('completed', 'Done') : (all && !i.signed_off_at && me.hr && i.staff_id !== me.id ? '<button class="btn sm gold" data-hr>Sign</button>' : pill('draft', 'Waiting'))}</div>
      </div>
      ${i.signed_off_at ? `<p class="small" style="margin-top:8px">${pill('completed', 'Signed off')} ${esc(fAt(i.signed_off_at))} — can now be booked with patients.</p>` : `<p class="small muted" style="margin-top:8px">Unticking an item clears the sign-offs.</p>`}</div>`,
    actions: '<button class="btn ghost" data-close>Close</button>',
    onMount(el, close) {
      const again = () => { close(); reload(); };
      el.querySelectorAll('[data-k]').forEach(cb => cb.onchange = () => api(`/clinic/hr/induction/${i.id}/tick`, { method: 'POST', body: { key: cb.dataset.k, done: cb.checked } }).then(() => { i.items[cb.dataset.k] = cb.checked ? { name: 'you', at: new Date().toISOString() } : undefined; if (!cb.checked) delete i.items[cb.dataset.k]; }).catch(() => { cb.checked = !cb.checked; }));
      const sup = el.querySelector('[data-sup]'); if (sup) sup.onclick = e => { e.preventDefault(); close(); modal({ title: 'Supervisor', body: `<form data-f>${field('Supervisor (hiring manager)', sel('supervisor_id', D.supervisors.filter(s => s.id !== i.staff_id).map(s => [s.id, s.name]), i.supervisor_id || ''))}</form>`,
        actions: '<button class="btn ghost" data-close>Cancel</button><button class="btn" data-go>Save</button>', onMount(e2, c2) { const g = e2.querySelector('[data-go]'); g.onclick = () => busy(g, () => api(`/clinic/hr/induction/${i.id}/supervisor`, { method: 'POST', body: formData(e2.querySelector('[data-f]')) })).then(() => { c2(); reload(); }).catch(() => {}); } }); };
      const hm = el.querySelector('[data-hm]'); if (hm) hm.onclick = () => { close(); modal({ title: 'Hiring manager sign-off',
        body: `<form data-f class="stack" style="gap:12px">${field('What they may now do on their own', area('alone', '', 2, 'procedures / tasks'))}${field('What stays under supervision', area('supervised', '', 2, 'until competence is signed off — EMS needs the Academy certificate'))}</form>`,
        actions: '<button class="btn ghost" data-close>Cancel</button><button class="btn gold" data-go>Sign</button>',
        onMount(e2, c2) { const g = e2.querySelector('[data-go]'); g.onclick = () => busy(g, () => api(`/clinic/hr/induction/${i.id}/sign`, { method: 'POST', body: { as: 'hm', ...formData(e2.querySelector('[data-f]')) } })).then(r => { c2(); toast(r.signed_off ? 'Induction signed off' : 'Signed'); reload(); }).catch(() => {}); } }); };
      const hr = el.querySelector('[data-hr]'); if (hr) hr.onclick = () => busy(hr, () => api(`/clinic/hr/induction/${i.id}/sign`, { method: 'POST', body: { as: 'hr' } })).then(r => { toast(r.signed_off ? 'Induction signed off' : 'Signed'); again(); }).catch(() => {});
      el.querySelector('[data-close]').addEventListener('click', () => reload());
    } });
}

// On "My attendance": the new staff member's own induction, and their confirmation.
export async function myInductionCard(host, name) {
  let d; try { d = await api('/clinic/hr/induction/mine'); } catch { return; }
  const i = d.induction; if (!i) return;
  const all = i.done === i.total;
  host.innerHTML = `<section class="panel" style="margin-bottom:16px"><div class="panel-h"><div class="t">${icon('graduation-cap', 20)}<h3>Your induction</h3></div>${pill('warn', `${i.done} of ${i.total} done`)}</div>
    <p class="small">Welcome to Hasta. Your supervisor and HR tick each part as you complete it. ${all ? (i.ack_at ? 'You have confirmed — waiting for the final sign-off.' : 'Everything is ticked: please confirm below.') : 'You will be asked to confirm at the end.'}</p>
    <div style="max-height:260px;overflow:auto">${checklist({ ...i, list: i.list }, false)}</div>
    ${all && !i.ack_at ? `<form data-ack class="stack" style="gap:8px;margin-top:10px">${field('Type your full name to confirm you completed the induction', inp('name', '', `placeholder="${esc(name)}"`))}<button class="btn gold">Confirm</button></form>` : ''}</section>`;
  const f = host.querySelector('[data-ack]');
  if (f) f.onsubmit = e => { e.preventDefault(); busy(f.querySelector('button'), () => api(`/clinic/hr/induction/${i.id}/sign`, { method: 'POST', body: { as: 'staff', name: formData(f).name } })).then(() => { toast('Thank you — confirmed'); myInductionCard(host, name); }).catch(() => {}); };
}
