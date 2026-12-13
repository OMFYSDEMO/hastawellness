// Recruitment & induction — Staff → Recruitment and Staff → Induction (Recruitment & Induction Procedure v1.0).
//
//   1. Vacancy request   — a doctor or manager (the hiring manager) asks for a post with the salary range.
//                          The Operations Head (Settings: hr_leads, else the leave approvers) approves; a new post also
//                          needs the MD (the clinic admin / super admin). Nobody approves their own request.
//   2. Advertise         — HR (a manager) publishes the approved vacancy as a website job (Careers + Google Jobs).
//   3. Shortlist         — applicants from the website are shortlisted or rejected (a reason is recorded for rejection).
//   4. Interview         — a panel of at least two, including the Operations Head or the MD. Each member declares whether
//                          they know the candidate (a friend or relative must step off) and scores on their own; nobody
//                          sees the other scores until they have submitted theirs.
//   5. Checks & offer    — ID, qualifications, registration, two references, relieving letter; the offer is approved by
//                          the Operations Head, and by the MD for a new post or a salary above the approved range.
//   6. Letter            — the signed appointment letter is uploaded; the offer is accepted.
//   7. Staff account     — Settings → Team creates the account from the accepted offer (the MD alone may override, with a
//                          reason). The letter is filed in the staff record and an induction is opened.
//   8. Induction         — a checklist signed off by the hiring manager and HR and confirmed by the new staff member.
//                          Until it is signed off the person cannot be booked with patients (clinic or EMS).
import { clean, nz, json } from './util.js';
import { settings } from './clinic.js';
import { audit, isSuper, approverIds } from './hr.js';
import { insertJob, TEMPLATES } from './careers.js';
import { nextRef } from './docs.js';

const R = (s, e, x) => [s, e, x];
const OK = x => [200, null, x];
const IST = 330 * 60000;
const today = () => new Date(Date.now() + IST).toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString().slice(0, 19) + 'Z';
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const isLocal = s => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s || '');
const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const parse = (s, f) => { try { return s ? JSON.parse(s) : f; } catch { return f; } };
const int = v => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };
const done = ([s, e, x]) => json(s === 200 ? { ok: true, ...(x || {}) } : { ok: false, error: e, ...(x || {}) }, s, { 'cache-control': 'no-store' });

const isMgr = u => !!u.admin || u.role === 'manager';
const isDoctor = u => (u.skills || []).includes('doctor');
export const opsIds = s => { const x = String(s.hr_leads || '').split(',').map(Number).filter(Boolean); return x.length ? x : approverIds(s); };
const isOps = (u, s) => opsIds(s).includes(u.id);

export const AREAS = [['knowledge', 'Clinical or technical knowledge for the role'], ['practical', 'Practical task'], ['care', 'Patient care, safety and hygiene'],
  ['comms', 'Communication (English / Malayalam), manner with patients'], ['team', 'Teamwork and following procedures'], ['reliability', 'Reliability: timekeeping, notice period, stability'], ['app', 'Computer and app use']];
export const REC = { appoint: 'Appoint', reserve: 'Reserve', not: 'Not appointable' };
export const KNOWS = { no: 'No', work: 'Yes — through work or study only', personal: 'Yes — a friend or relative' };
export const APP_STAGES = { new: 'New', shortlisted: 'Shortlisted', interview: 'Interview booked', interviewed: 'Interviewed', offer: 'Offer', hired: 'Hired', rejected: 'Rejected', withdrawn: 'Withdrawn / declined' };
export const EMP = { FULL_TIME: 'Full-time', PART_TIME: 'Part-time', CONTRACTOR: 'Visiting', TEMPORARY: 'Temporary', INTERN: 'Intern' };

// Induction checklist (Form R5). 'day' 0 = before day 1. Consultants do the short version.
export const INDUCTION = [
  ['pre_docs', 0, 'Signed appointment letter and joining documents on file; staff account created; uniform and badge ready'],
  ['d1_welcome', 1, 'Welcome; clinic tour; fire exits and first aid; who\'s who'],
  ['d1_terms', 1, 'Working hours, attendance QR set up on their phone, leave, conduct and uniform'],
  ['d1_privacy', 1, 'Patient privacy and confidentiality; policies issued in the app and signed'],
  ['d2_self', 2, 'Clinic app: own profile, attendance and leave'],
  ['d2_role', 2, 'Clinic app for their role: appointments, patient records, billing, stock, EMS app (on test records)'],
  ['d3_flow', 3, 'Front desk first: register → book → check in → consult → bill'],
  ['d3_consent', 3, 'Consent, photographs, complaints, phone and WhatsApp etiquette'],
  ['d3_ipc', 3, 'Infection control, sterilisation and waste segregation'],
  ['d4_dept', 4, 'Department protocols, equipment safety checks and emergencies (shadowing)'],
  ['d5_assess', 5, 'Assessment: app tasks and the front-desk flow'],
  ['d5_skill', 5, 'Role skill check observed by the hiring manager'],
  ['d5_goals', 5, 'First-month goals agreed; probation reviews set for 30, 60 and 90 days'],
];
const CONSULTANT_KEYS = ['pre_docs', 'd1_welcome', 'd1_privacy', 'd2_role', 'd3_flow', 'd3_consent'];
export const itemsFor = kind => INDUCTION.filter(([k]) => kind !== 'consultant' || CONSULTANT_KEYS.includes(k));

async function ctx(env, me) {
  const s = await settings(env);
  const sup = isSuper(me, s), ops = isOps(me, s);
  return { s, sup, ops, hr: isMgr(me) || sup, lead: ops || sup, raise: isMgr(me) || isDoctor(me) || sup || ops };
}
const approved = v => !!v.ops_at && (!v.needs_md || !!v.md_at);
const vacState = v => v.status === 'requested' && v.ops_at && v.needs_md && !v.md_at ? 'md' : v.status;

async function staffName(env, id) { const r = await env.DB.prepare('SELECT name FROM ems_staff WHERE id=?').bind(id).first(); return r ? r.name : null; }
async function nextVacRef(env) {
  const pre = `VAC-${today().slice(0, 4)}-`;
  const last = await env.DB.prepare("SELECT ref FROM hr_vacancies WHERE ref LIKE ? AND ref NOT LIKE '%-L%' ORDER BY id DESC LIMIT 1").bind(pre + '%').first();
  return pre + String((last ? parseInt(last.ref.slice(pre.length), 10) || 0 : 0) + 1).padStart(3, '0');
}

// ---------- vacancies ----------
function readVacancy(b) {
  const v = {
    title: clean(b.title, 120), department: clean(b.department, 60) || null, template: TEMPLATES[b.template] ? b.template : null,
    reason: b.reason === 'new' ? 'new' : 'replacement', replacing: nz(clean(b.replacing, 80)), emp_type: EMP[b.emp_type] ? b.emp_type : 'FULL_TIME',
    hours: nz(clean(b.hours, 120)), salary_min: int(b.salary_min), salary_max: int(b.salary_max), start_date: isDate(b.start_date) ? b.start_date : null,
    openings: Math.min(10, Math.max(1, int(b.openings) || 1)), essential: String(b.essential || '').trim().slice(0, 2000), desirable: nz(String(b.desirable || '').trim().slice(0, 2000)),
    summary: nz(String(b.summary || '').trim().slice(0, 1500)), responsibilities: nz(String(b.responsibilities || '').trim().slice(0, 3000)),
  };
  if (v.title.length < 3) return [null, 'Enter the job title.'];
  if (!v.department) return [null, 'Choose the department.'];
  if (v.reason === 'replacement' && !v.replacing) return [null, 'Say who is being replaced.'];
  if (!(v.salary_min > 0 && v.salary_max >= v.salary_min && v.salary_max < 10000000)) return [null, 'Enter the salary range (₹ per month), lowest first.'];
  if (!v.start_date) return [null, 'Choose the hoped-for start date.'];
  if (v.essential.length < 10) return [null, 'List the essential criteria (qualification, registration, experience…).'];
  return [v, null];
}

async function saveVacancy(env, me, c, id, b) {
  const [v, err] = readVacancy(b);
  if (err) return R(400, err);
  if (id) {
    const old = await env.DB.prepare('SELECT * FROM hr_vacancies WHERE id=?').bind(id).first();
    if (!old) return R(404, 'Vacancy not found.');
    const editable = old.status === 'requested' || (old.legacy && !approved(old));
    if (!editable) return R(400, 'An approved vacancy can no longer be changed. Cancel it and raise a new request.');
    if (!(c.hr || c.lead || old.manager_id === me.id)) return R(403, 'Only the hiring manager, HR or the Operations Head can change this request.');
    const mgr = (c.hr || c.lead) && int(b.manager_id) ? int(b.manager_id) : old.manager_id;
    await env.DB.prepare(`UPDATE hr_vacancies SET title=?, department=?, template=?, reason=?, replacing=?, emp_type=?, hours=?, salary_min=?, salary_max=?, start_date=?, openings=?, essential=?, desirable=?, summary=?, responsibilities=?,
        needs_md=?, manager_id=?, manager_name=?, ops_by=NULL, ops_name=NULL, ops_at=NULL, md_by=NULL, md_name=NULL, md_at=NULL, updated_at=? WHERE id=?`)
      .bind(v.title, v.department, v.template, v.reason, v.replacing, v.emp_type, v.hours, v.salary_min, v.salary_max, v.start_date, v.openings, v.essential, v.desirable, v.summary, v.responsibilities,
        v.reason === 'new' ? 1 : 0, mgr, mgr ? await staffName(env, mgr) : null, nowIso(), id).run();
    await audit(env, me, 'vacancy.edit', 'vacancy', id, `${old.ref} ${v.title}: request changed, approvals reset`);
    return OK({ id });
  }
  if (!c.raise) return R(403, 'Only doctors, managers and the Operations Head can ask for a post.');
  const ref = await nextVacRef(env);
  const r = await env.DB.prepare(`INSERT INTO hr_vacancies (ref, title, department, template, reason, replacing, emp_type, hours, salary_min, salary_max, start_date, openings, essential, desirable, summary, responsibilities, needs_md, manager_id, manager_name)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(ref, v.title, v.department, v.template, v.reason, v.replacing, v.emp_type, v.hours, v.salary_min, v.salary_max, v.start_date, v.openings, v.essential, v.desirable, v.summary, v.responsibilities,
    v.reason === 'new' ? 1 : 0, me.id, me.name).run();
  await audit(env, me, 'vacancy.request', 'vacancy', r.meta.last_row_id, `${ref} ${v.title} (${v.reason === 'new' ? 'new post' : 'replacing ' + v.replacing}) ₹${v.salary_min}–${v.salary_max}`);
  return OK({ id: r.meta.last_row_id, ref });
}

async function decideVacancy(env, me, c, id, b) {
  const v = await env.DB.prepare('SELECT * FROM hr_vacancies WHERE id=?').bind(id).first();
  if (!v) return R(404, 'Vacancy not found.');
  if (!(v.status === 'requested' || (v.legacy && !approved(v) && v.status === 'open'))) return R(400, 'This vacancy is not waiting for a decision.');
  if (!v.manager_id) return R(400, 'Name the hiring manager first (Edit).');
  const note = clean(b.note, 400);
  const own = v.manager_id === me.id && !c.sup;
  if (b.decision === 'reject') {
    if (!(c.lead)) return R(403, 'Only the Operations Head or the MD decides vacancy requests.');
    if (own) return R(403, 'You cannot decide your own request.');
    if (note.length < 5) return R(400, 'Give the reason for turning it down.');
    await env.DB.prepare("UPDATE hr_vacancies SET status='rejected', decision_note=?, updated_at=? WHERE id=?").bind(note, nowIso(), id).run();
    if (v.job_id) await env.DB.prepare("UPDATE jobs SET status='closed', updated_at=? WHERE id=?").bind(nowIso(), v.job_id).run();
    await audit(env, me, 'vacancy.reject', 'vacancy', id, `${v.ref}: ${note}`);
    return OK();
  }
  const sets = [], vals = [];
  if (!v.ops_at) {
    if (!c.lead) return R(403, 'The Operations Head approves vacancy requests first.');
    if (own) return R(403, 'You cannot approve your own request. The MD will decide it.');
    sets.push('ops_by=?', 'ops_name=?', 'ops_at=?'); vals.push(me.id, me.name, nowIso());
  }
  if (v.needs_md && !v.md_at && c.sup) { sets.push('md_by=?', 'md_name=?', 'md_at=?'); vals.push(me.id, me.name, nowIso()); }
  if (!sets.length) return R(400, v.needs_md && !v.md_at ? 'A new post also needs the MD\'s approval.' : 'Already approved.');
  const after = { ...v, ops_at: v.ops_at || 'now', md_at: v.md_at || (v.needs_md && c.sup ? 'now' : null) };
  if (approved(after) && v.status === 'requested') sets.push("status='approved'");
  if (note) { sets.push('decision_note=?'); vals.push(note); }
  await env.DB.prepare(`UPDATE hr_vacancies SET ${sets.join(', ')}, updated_at=? WHERE id=?`).bind(...vals, nowIso(), id).run();
  await audit(env, me, 'vacancy.approve', 'vacancy', id, `${v.ref} ${v.title}: approved${approved(after) ? '' : ' by the Operations Head — waiting for the MD'}`);
  return OK({ approved: approved(after) });
}

async function publishVacancy(env, me, c, id, b) {
  if (!c.hr) return R(403, 'HR (a manager) publishes approved vacancies.');
  const v = await env.DB.prepare('SELECT * FROM hr_vacancies WHERE id=?').bind(id).first();
  if (!v) return R(404, 'Vacancy not found.');
  if (v.status !== 'approved') return R(400, v.status === 'open' ? 'Already advertised.' : 'Only an approved vacancy can be advertised.');
  const closing = isDate(b.closing_date) ? b.closing_date : null;
  if (!closing || closing < addDays(today(), 7)) return R(400, 'Set a closing date at least 7 days away.');
  const t = v.template ? TEMPLATES[v.template] : {};
  const salaryText = b.show_salary ? `₹${v.salary_min.toLocaleString('en-IN')}–₹${v.salary_max.toLocaleString('en-IN')} per month` : null;
  const jobId = await insertJob(env, {
    title: v.title, department: v.department, employment_type: ['FULL_TIME', 'PART_TIME', 'CONTRACTOR', 'TEMPORARY', 'INTERN'].includes(v.emp_type) ? v.emp_type : 'FULL_TIME',
    location: 'Kazhakkoottam, Thiruvananthapuram', experience: t.experience || null, salary_text: salaryText, salary_min: b.show_salary ? v.salary_min : null, salary_max: b.show_salary ? v.salary_max : null,
    openings: v.openings, closing_date: closing, summary: v.summary || t.summary || null, responsibilities: v.responsibilities || t.responsibilities || null,
    qualifications: v.essential, requirements: v.desirable || t.requirements || null, benefits: t.benefits || null, status: 'published',
  });
  await env.DB.prepare("UPDATE hr_vacancies SET status='open', job_id=?, updated_at=? WHERE id=?").bind(jobId, nowIso(), id).run();
  await audit(env, me, 'vacancy.publish', 'vacancy', id, `${v.ref} ${v.title}: advertised on the website until ${closing}`);
  return OK({ job_id: jobId });
}

async function closeVacancy(env, me, c, id, b) {
  const v = await env.DB.prepare('SELECT * FROM hr_vacancies WHERE id=?').bind(id).first();
  if (!v) return R(404, 'Vacancy not found.');
  if (!(c.hr || c.lead || (v.manager_id === me.id && v.status === 'requested'))) return R(403, 'Not allowed.');
  const what = b.what;
  if (what === 'advert') {
    if (!v.job_id) return R(400, 'There is no advert.');
    await env.DB.prepare("UPDATE jobs SET status='closed', updated_at=? WHERE id=?").bind(nowIso(), v.job_id).run();
    await audit(env, me, 'vacancy.advert_close', 'vacancy', id, `${v.ref}: advert closed`);
    return OK();
  }
  const st = what === 'filled' ? 'filled' : 'cancelled';
  if (['filled', 'cancelled', 'rejected'].includes(v.status)) return R(400, 'This vacancy is already closed.');
  const note = clean(b.note, 300);
  if (st === 'cancelled' && note.length < 5) return R(400, 'Give the reason.');
  await env.DB.prepare('UPDATE hr_vacancies SET status=?, decision_note=COALESCE(?, decision_note), updated_at=? WHERE id=?').bind(st, nz(note), nowIso(), id).run();
  if (v.job_id) await env.DB.prepare("UPDATE jobs SET status='closed', updated_at=? WHERE id=?").bind(nowIso(), v.job_id).run();
  await audit(env, me, 'vacancy.' + st, 'vacancy', id, `${v.ref}${note ? ': ' + note : ''}`);
  return OK();
}

// ---------- applicants ----------
async function appCtx(env, appId) {
  const a = await env.DB.prepare('SELECT a.*, v.id vacancy_id FROM applications a JOIN hr_vacancies v ON v.job_id=a.job_id WHERE a.id=?').bind(appId).first();
  if (!a) return [null, null];
  const v = await env.DB.prepare('SELECT * FROM hr_vacancies WHERE id=?').bind(a.vacancy_id).first();
  return [a, v];
}
const panelOf = a => parse(a.panel, []).map(Number);
const canHandle = (me, c, v) => c.hr || c.lead || v.manager_id === me.id;

async function moveApplicant(env, me, c, id, b) {
  const [a, v] = await appCtx(env, id);
  if (!a) return R(404, 'Applicant not found.');
  if (!canHandle(me, c, v)) return R(403, 'Only the hiring manager, HR or the Operations Head can do this.');
  if (!approved(v)) return R(400, 'This vacancy has not been approved yet. Approve it first (it was advertised before the procedure).');
  const to = b.to, note = clean(b.note, 400);
  const allowed = { shortlisted: ['new', 'rejected'], rejected: ['new', 'shortlisted', 'interview', 'interviewed'], new: ['shortlisted', 'rejected'], withdrawn: ['new', 'shortlisted', 'interview', 'interviewed', 'offer'] };
  if (!allowed[to] || !allowed[to].includes(a.status)) return R(400, `Can't move from "${APP_STAGES[a.status] || a.status}" to "${APP_STAGES[to] || to}".`);
  if ((to === 'rejected' || to === 'withdrawn') && note.length < 5) return R(400, to === 'rejected' ? 'Give the reason (against the essential criteria).' : 'Say what happened.');
  if (to === 'withdrawn' && a.status === 'offer') {
    const o = await env.DB.prepare("SELECT id FROM hr_offers WHERE application_id=? AND status IN ('pending','approved') ORDER BY id DESC").bind(id).first();
    if (o) await env.DB.prepare("UPDATE hr_offers SET status='declined', decision_note=? WHERE id=?").bind(note, o.id).run();
  }
  await env.DB.prepare('UPDATE applications SET status=?, decision_reason=?, updated_at=? WHERE id=?').bind(to, nz(note), nowIso(), id).run();
  await audit(env, me, 'applicant.' + to, 'application', id, `${a.name} (${v.ref})${note ? ': ' + note : ''}`);
  return OK();
}

async function scheduleInterview(env, me, c, id, b) {
  const [a, v] = await appCtx(env, id);
  if (!a) return R(404, 'Applicant not found.');
  if (!canHandle(me, c, v)) return R(403, 'Only the hiring manager, HR or the Operations Head can do this.');
  if (!['shortlisted', 'interview'].includes(a.status)) return R(400, 'Shortlist the applicant first.');
  if (!isLocal(b.interview_at) || b.interview_at.slice(0, 10) < today()) return R(400, 'Choose the interview date and time.');
  const place = clean(b.interview_place, 120);
  if (place.length < 3) return R(400, 'Say where (or "video call" with the link).');
  const panel = [...new Set((Array.isArray(b.panel) ? b.panel : []).map(Number).filter(Boolean))];
  if (panel.length < 2) return R(400, 'The panel needs at least two people.');
  const { results } = await env.DB.prepare(`SELECT id, username FROM ems_staff WHERE active=1 AND external=0 AND role <> 'trainee' AND id IN (${panel.map(() => '?').join(',')})`).bind(...panel).all();
  if ((results || []).length !== panel.length) return R(400, 'Choose active staff for the panel.');
  const supIds = String(c.s.super_admins || '1').split(',').map(Number);
  if (!panel.some(p => opsIds(c.s).includes(p) || supIds.includes(p))) return R(400, 'The panel must include the Operations Head or the MD.');
  const scored = (await env.DB.prepare('SELECT staff_id FROM hr_scores WHERE application_id=?').bind(id).all()).results || [];
  const dropped = scored.filter(x => !panel.includes(x.staff_id));
  if (dropped.length) return R(400, 'Someone who has already scored this candidate cannot be taken off the panel.');
  await env.DB.prepare("UPDATE applications SET status='interview', interview_at=?, interview_place=?, panel=?, updated_at=? WHERE id=?").bind(b.interview_at, place, JSON.stringify(panel), nowIso(), id).run();
  await audit(env, me, 'applicant.interview', 'application', id, `${a.name} (${v.ref}): ${b.interview_at.replace('T', ' ')} at ${place}; panel ${panel.join(', ')}`);
  return OK();
}

async function scoreApplicant(env, me, c, id, b) {
  const [a, v] = await appCtx(env, id);
  if (!a) return R(404, 'Applicant not found.');
  if (!panelOf(a).includes(me.id)) return R(403, 'Only members of this interview panel can score.');
  if (!['interview', 'interviewed'].includes(a.status)) return R(400, 'Scores can be given only after the interview is booked and before an offer.');
  const knows = KNOWS[b.knows] ? b.knows : null;
  if (!knows) return R(400, 'Say whether you know this candidate.');
  if (knows === 'personal') return R(400, 'You know this candidate personally, so you must step off this panel. Ask HR to change the panel.');
  if (knows === 'work' && clean(b.knows_how, 200).length < 3) return R(400, 'Say how you know the candidate.');
  const sc = {};
  for (const [k] of AREAS) { const n = int(b.scores && b.scores[k]); if (!(n >= 1 && n <= 5)) return R(400, 'Score every area from 1 to 5.'); sc[k] = n; }
  let rec = REC[b.recommendation] ? b.recommendation : null;
  if (!rec) return R(400, 'Give your recommendation.');
  if (sc.care === 1 && rec !== 'not') return R(400, 'A score of 1 for patient care and safety means not appointable.');
  const notes = clean(b.notes, 1500);
  if (notes.length < 10) return R(400, 'Write the evidence behind your scores.');
  const total = Object.values(sc).reduce((s2, x) => s2 + x, 0);
  await env.DB.prepare(`INSERT INTO hr_scores (application_id, staff_id, staff_name, knows, knows_how, scores, total, recommendation, notes) VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT(application_id, staff_id) DO UPDATE SET knows=excluded.knows, knows_how=excluded.knows_how, scores=excluded.scores, total=excluded.total, recommendation=excluded.recommendation, notes=excluded.notes, at=strftime('%Y-%m-%dT%H:%M:%SZ','now')`)
    .bind(id, me.id, me.name, knows, nz(clean(b.knows_how, 200)), JSON.stringify(sc), total, rec, notes).run();
  const n = await env.DB.prepare('SELECT COUNT(*) n FROM hr_scores WHERE application_id=?').bind(id).first();
  if (n.n >= panelOf(a).length && a.status === 'interview') await env.DB.prepare("UPDATE applications SET status='interviewed', updated_at=? WHERE id=?").bind(nowIso(), id).run();
  await audit(env, me, 'applicant.score', 'application', id, `${a.name} (${v.ref}): ${total}/35, ${REC[rec]}`);
  return OK({ all_in: n.n >= panelOf(a).length });
}

// ---------- offers ----------
const CHECKS = ['id_seen', 'quals_seen'];
async function createOffer(env, me, c, id, b) {
  if (!c.hr) return R(403, 'HR (a manager) prepares the offer.');
  const [a, v] = await appCtx(env, id);
  if (!a) return R(404, 'Applicant not found.');
  if (a.status !== 'interviewed') return R(400, 'The panel must finish scoring first.');
  if (!approved(v)) return R(400, 'The vacancy is not approved.');
  const sheets = (await env.DB.prepare('SELECT * FROM hr_scores WHERE application_id=?').bind(id).all()).results || [];
  if (sheets.length < 2) return R(400, 'At least two panel score sheets are needed.');
  if (sheets.some(x => x.recommendation === 'not')) return R(400, 'A panel member found this candidate not appointable. An offer cannot be made.');
  if (sheets.filter(x => x.recommendation === 'appoint').length * 2 < sheets.length) return R(400, 'Most of the panel must recommend appointing.');
  const k = b.checks || {};
  for (const x of CHECKS) if (!k[x]) return R(400, 'Confirm the original ID and qualification certificates were seen.');
  const reg = k.reg_na ? { na: true } : { council: clean(k.reg_council, 80), no: clean(k.reg_no, 40), valid_to: isDate(k.reg_valid_to) ? k.reg_valid_to : null };
  if (!reg.na && !(reg.council && reg.no && reg.valid_to && reg.valid_to >= today())) return R(400, 'Record the registration council, number and valid-until date (checked online), or tick "not a clinical post".');
  const ref1 = clean(k.ref1, 300), ref2 = clean(k.ref2, 300);
  if (ref1.length < 8 || ref2.length < 8) return R(400, 'Record both references: name, role and what they said.');
  if (!['received', 'na'].includes(k.relieving)) return R(400, 'Say whether the relieving letter was received (or not applicable).');
  const salary = int(b.salary), start = isDate(b.start_date) ? b.start_date : null;
  if (!(salary > 0)) return R(400, 'Enter the salary (₹ per month).');
  if (!start || start < today()) return R(400, 'Choose the start date.');
  const panelNote = clean(b.panel_note, 600);
  if (panelNote.length < 10) return R(400, 'Write the panel\'s decision and why.');
  if (await env.DB.prepare("SELECT 1 FROM hr_offers WHERE application_id=? AND status IN ('pending','approved','accepted')").bind(id).first()) return R(400, 'There is already an offer for this candidate.');
  const needsMd = v.needs_md || salary > v.salary_max ? 1 : 0;
  const checks = { id_seen: true, quals_seen: true, reg, ref1, ref2, relieving: k.relieving };
  const r = await env.DB.prepare('INSERT INTO hr_offers (application_id, vacancy_id, candidate_name, candidate_phone, checks, panel_note, salary, start_date, needs_md, created_by, created_name) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, v.id, a.name, a.phone, JSON.stringify(checks), panelNote, salary, start, needsMd, me.id, me.name).run();
  await env.DB.prepare("UPDATE applications SET status='offer', updated_at=? WHERE id=?").bind(nowIso(), id).run();
  await audit(env, me, 'offer.create', 'offer', r.meta.last_row_id, `${a.name} (${v.ref}) ₹${salary}/month from ${start}${needsMd ? ' — needs MD' : ''}`);
  return OK({ id: r.meta.last_row_id });
}

async function decideOffer(env, me, c, id, b) {
  const o = await env.DB.prepare('SELECT * FROM hr_offers WHERE id=?').bind(id).first();
  if (!o) return R(404, 'Offer not found.');
  if (o.status !== 'pending') return R(400, 'This offer is not waiting for approval.');
  const own = o.created_by === me.id && !c.sup;
  if (!c.lead) return R(403, 'The Operations Head or the MD approves offers.');
  if (own) return R(403, 'You prepared this offer, so someone else must approve it.');
  const note = clean(b.note, 400);
  if (b.decision === 'reject') {
    if (note.length < 5) return R(400, 'Give the reason.');
    await env.DB.prepare("UPDATE hr_offers SET status='rejected', decision_note=? WHERE id=?").bind(note, id).run();
    await env.DB.prepare("UPDATE applications SET status='interviewed', updated_at=? WHERE id=?").bind(nowIso(), o.application_id).run();
    await audit(env, me, 'offer.reject', 'offer', id, `${o.candidate_name}: ${note}`);
    return OK();
  }
  const sets = [], vals = [];
  if (!o.ops_at) { sets.push('ops_by=?', 'ops_name=?', 'ops_at=?'); vals.push(me.id, me.name, nowIso()); }
  if (o.needs_md && !o.md_at && c.sup) { sets.push('md_by=?', 'md_name=?', 'md_at=?'); vals.push(me.id, me.name, nowIso()); }
  if (!sets.length) return R(400, 'This offer also needs the MD\'s approval (new post or salary above the approved range).');
  const fin = !o.needs_md || !!o.md_at || c.sup;
  if (fin) sets.push("status='approved'");
  if (note) { sets.push('decision_note=?'); vals.push(note); }
  await env.DB.prepare(`UPDATE hr_offers SET ${sets.join(', ')} WHERE id=?`).bind(...vals, id).run();
  await audit(env, me, 'offer.approve', 'offer', id, `${o.candidate_name} ₹${o.salary}: approved${fin ? '' : ' by the Operations Head — waiting for the MD'}`);
  return OK({ approved: fin });
}

async function offerOutcome(env, me, c, id, b) {
  if (!c.hr) return R(403, 'HR (a manager) records the candidate\'s answer.');
  const o = await env.DB.prepare('SELECT * FROM hr_offers WHERE id=?').bind(id).first();
  if (!o) return R(404, 'Offer not found.');
  if (o.status !== 'approved') return R(400, 'Only an approved offer can be accepted or declined.');
  if (b.outcome === 'declined') {
    const note = clean(b.note, 300);
    if (note.length < 3) return R(400, 'Say why (if known).');
    await env.DB.prepare("UPDATE hr_offers SET status='declined', decision_note=? WHERE id=?").bind(note, id).run();
    await env.DB.prepare("UPDATE applications SET status='withdrawn', decision_reason=?, updated_at=? WHERE id=?").bind('Declined the offer: ' + note, nowIso(), o.application_id).run();
    await audit(env, me, 'offer.declined', 'offer', id, `${o.candidate_name}: ${note}`);
    return OK();
  }
  const f = b.letter;
  if (!(f && typeof f.key === 'string' && f.key.startsWith('staff-docs/') && /^[a-f0-9]{64}$/.test(f.sha256 || ''))) return R(400, 'Upload the appointment letter signed by the candidate.');
  await env.DB.prepare("UPDATE hr_offers SET status='accepted', letter=?, accepted_at=? WHERE id=?").bind(JSON.stringify({ key: f.key, name: clean(f.name, 120), type: f.type, size: Number(f.size) || null, sha256: f.sha256 }), nowIso(), id).run();
  await env.DB.prepare("UPDATE applications SET status='hired', updated_at=? WHERE id=?").bind(nowIso(), o.application_id).run();
  const v = await env.DB.prepare('SELECT * FROM hr_vacancies WHERE id=?').bind(o.vacancy_id).first();
  const n = await env.DB.prepare("SELECT COUNT(*) n FROM hr_offers WHERE vacancy_id=? AND status='accepted'").bind(v.id).first();
  if (n.n >= v.openings) {
    await env.DB.prepare("UPDATE hr_vacancies SET status='filled', updated_at=? WHERE id=?").bind(nowIso(), v.id).run();
    if (v.job_id) await env.DB.prepare("UPDATE jobs SET status='closed', updated_at=? WHERE id=?").bind(nowIso(), v.job_id).run();
  }
  await audit(env, me, 'offer.accepted', 'offer', id, `${o.candidate_name} accepted (${v.ref}); signed letter uploaded`);
  return OK({ filled: n.n >= v.openings });
}

// ---------- Team: creating a staff account ----------
// Called from Settings → Team before an internal account is created. Returns [error] or [null, offer].
export async function checkNewMember(env, me, b) {
  const s = await settings(env);
  if (b.external) return [null, null];
  const oid = int(b.offer_id);
  if (oid) {
    const o = await env.DB.prepare("SELECT * FROM hr_offers WHERE id=? AND status='accepted' AND staff_id IS NULL").bind(oid).first();
    if (!o) return ['That offer is not accepted, or already has an account.'];
    return [null, o];
  }
  if (!isSuper(me, s)) return ['New staff are added from an accepted offer (Staff → Recruitment). Choose the offer.'];
  if (clean(b.override_reason, 300).length < 10) return ['Choose the accepted offer, or (MD only) give the reason for adding someone without one.'];
  return [null, null];
}
// After the account is created: link the offer, file the signed letter, open the induction.
export async function afterNewMember(env, me, staffId, b, offer) {
  let sup = null;
  if (offer) {
    await env.DB.prepare('UPDATE hr_offers SET staff_id=? WHERE id=?').bind(staffId, offer.id).run();
    const v = await env.DB.prepare('SELECT * FROM hr_vacancies WHERE id=?').bind(offer.vacancy_id).first();
    sup = v && v.manager_id;
    const f = parse(offer.letter, null);
    if (f) {
      const ref = await nextRef(env, 'record');
      const r = await env.DB.prepare(`INSERT INTO cl_docs (ref_no, kind, title, body, file_key, file_name, file_type, file_size, sha256, requires_ack, staff_id, record_type, issued_by, issued_by_name)
        VALUES (?,'record',?,?,?,?,?,?,?,0,?,'contract',?,?)`).bind(ref, `Appointment letter — ${v ? v.title : 'appointment'}`, `Signed by the candidate on acceptance. Salary ₹${offer.salary}/month from ${offer.start_date}.`,
        f.key, f.name, f.type, f.size, f.sha256, staffId, me.id, me.name).run();
      await env.DB.prepare('INSERT OR IGNORE INTO cl_doc_recipients (doc_id, staff_id) VALUES (?,?)').bind(r.meta.last_row_id, staffId).run();
    }
    await audit(env, me, 'team.add_from_offer', 'staff', staffId, `${offer.candidate_name} from offer #${offer.id}`);
  } else if (!b.external) {
    await audit(env, me, 'team.add_override', 'staff', staffId, `Added without an offer: ${clean(b.override_reason, 300)}`);
  }
  await env.DB.prepare('INSERT OR IGNORE INTO hr_inductions (staff_id, offer_id, kind, start_date, supervisor_id, created_by_name) VALUES (?,?,?,?,?,?)')
    .bind(staffId, offer ? offer.id : null, b.external ? 'consultant' : 'full', offer ? offer.start_date : today(), sup || null, me.name).run();
}

// Staff who may not be booked with patients yet (induction open). Used by clinic bookings and EMS allocation.
export async function notInducted(env, ids) {
  ids = [...new Set(ids.filter(Boolean))];
  if (!ids.length) return [];
  const { results } = await env.DB.prepare(`SELECT i.staff_id, s.name FROM hr_inductions i JOIN ems_staff s ON s.id=i.staff_id WHERE i.signed_off_at IS NULL AND i.staff_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
  return results || [];
}

// ---------- induction ----------
async function induction(env, id) { return env.DB.prepare('SELECT i.*, s.name staff_name, s.skills FROM hr_inductions i JOIN ems_staff s ON s.id=i.staff_id WHERE i.id=?').bind(id).first(); }
const indPub = i => { const items = parse(i.items, {}); const list = itemsFor(i.kind); return { ...i, items, total: list.length, done: list.filter(([k]) => items[k]).length, skills: undefined }; };

async function tickItem(env, me, c, id, b) {
  const i = await induction(env, id);
  if (!i) return R(404, 'Not found.');
  if (i.signed_off_at) return R(400, 'This induction is signed off.');
  if (!(c.hr || c.lead || i.supervisor_id === me.id)) return R(403, 'HR or the supervisor ticks the checklist.');
  if (i.staff_id === me.id) return R(403, 'You cannot tick your own induction.');
  const keys = itemsFor(i.kind).map(([k]) => k);
  if (!keys.includes(b.key)) return R(400, 'Unknown item.');
  const items = parse(i.items, {});
  if (b.done) items[b.key] = { by: me.id, name: me.name, at: nowIso() }; else delete items[b.key];
  await env.DB.prepare('UPDATE hr_inductions SET items=?, ack_at=CASE WHEN ? THEN ack_at ELSE NULL END, ack_name=CASE WHEN ? THEN ack_name ELSE NULL END, hm_by=NULL, hm_name=NULL, hm_at=NULL, hr_by=NULL, hr_name=NULL, hr_at=NULL WHERE id=?')
    .bind(JSON.stringify(items), b.done ? 1 : 0, b.done ? 1 : 0, id).run();
  return OK();
}

async function signInduction(env, me, c, id, b) {
  const i = await induction(env, id);
  if (!i) return R(404, 'Not found.');
  if (i.signed_off_at) return R(400, 'Already signed off.');
  const items = parse(i.items, {});
  const list = itemsFor(i.kind);
  if (list.some(([k]) => !items[k])) return R(400, 'Tick every item on the checklist first.');
  if (b.as === 'staff') {
    if (i.staff_id !== me.id) return R(403, 'Only the new staff member confirms their own induction.');
    const nm = clean(b.name, 80);
    if (nm.toLowerCase() !== String(i.staff_name).toLowerCase()) return R(400, 'Type your full name exactly as shown to confirm.');
    await env.DB.prepare('UPDATE hr_inductions SET ack_at=?, ack_name=? WHERE id=?').bind(nowIso(), nm, id).run();
    await audit(env, me, 'induction.ack', 'induction', id, `${i.staff_name} confirmed their induction`);
    return OK();
  }
  if (i.staff_id === me.id) return R(403, 'You cannot sign off your own induction.');
  const clin = parse(i.skills, []).some(x => ['doctor', 'nurse', 'dental_assistant', 'trainer', 'coach', 'medical_lead'].includes(x)) || i.kind === 'consultant';
  if (b.as === 'hm') {
    if (!(i.supervisor_id === me.id || c.lead)) return R(403, 'The hiring manager (supervisor) or the Operations Head signs here.');
    if (i.hr_at && i.hr_by === me.id && !c.sup) return R(400, 'The hiring manager and HR sign-offs must be by different people.');
    const alone = clean(b.alone, 600), supd = clean(b.supervised, 600);
    if (clin && alone.length < 3) return R(400, 'List what they may now do on their own (and what stays supervised).');
    await env.DB.prepare('UPDATE hr_inductions SET hm_by=?, hm_name=?, hm_at=?, alone=?, supervised=? WHERE id=?').bind(me.id, me.name, nowIso(), nz(alone), nz(supd), id).run();
  } else if (b.as === 'hr') {
    if (!c.hr) return R(403, 'HR (a manager) signs here.');
    if (i.hm_at && i.hm_by === me.id && !c.sup) return R(400, 'The hiring manager and HR sign-offs must be by different people.');
    await env.DB.prepare('UPDATE hr_inductions SET hr_by=?, hr_name=?, hr_at=? WHERE id=?').bind(me.id, me.name, nowIso(), id).run();
  } else return R(400, 'Unknown sign-off.');
  const n = await induction(env, id);
  if (n.hm_at && n.hr_at && n.ack_at) {
    await env.DB.prepare('UPDATE hr_inductions SET signed_off_at=? WHERE id=?').bind(nowIso(), id).run();
    await audit(env, me, 'induction.signed_off', 'induction', id, `${i.staff_name}: induction complete — can now be booked with patients`);
    return OK({ signed_off: true });
  }
  await audit(env, me, 'induction.sign', 'induction', id, `${i.staff_name}: ${b.as === 'hm' ? 'hiring manager' : 'HR'} signed`);
  return OK({ signed_off: false });
}

// ---------- routes ----------
export async function recruitRoute(request, env, url, me, p, m, b) {
  if (!p.startsWith('/hr/recruit') && !p.startsWith('/hr/induction')) return null;
  const c = await ctx(env, me);
  let mm;
  // A new staff member's own induction (works for "My attendance"-only accounts too).
  if (p === '/hr/induction/mine' && m === 'GET') {
    const i = await env.DB.prepare('SELECT i.*, s.name staff_name FROM hr_inductions i JOIN ems_staff s ON s.id=i.staff_id WHERE i.staff_id=? AND i.signed_off_at IS NULL').bind(me.id).first();
    return json({ ok: true, induction: i ? { ...indPub(i), list: itemsFor(i.kind) } : null });
  }
  if ((mm = p.match(/^\/hr\/induction\/(\d+)\/sign$/)) && m === 'POST' && b.as === 'staff') return done(await signInduction(env, me, c, +mm[1], b));

  const sees = c.raise || c.hr || c.lead;
  if (!sees) return json({ ok: false, error: 'Not available.' }, 403);

  if (p === '/hr/recruit' && m === 'GET') {
    const { results: vac } = await env.DB.prepare(`SELECT v.*, j.status job_status, j.closing_date, j.slug,
        (SELECT COUNT(*) FROM applications a WHERE a.job_id=v.job_id) n_apps,
        (SELECT COUNT(*) FROM applications a WHERE a.job_id=v.job_id AND a.status='new') n_new,
        (SELECT COUNT(*) FROM applications a WHERE a.job_id=v.job_id AND a.status IN ('interview','interviewed')) n_int,
        (SELECT COUNT(*) FROM hr_offers o WHERE o.vacancy_id=v.id AND o.status='pending') n_offer_pending
      FROM hr_vacancies v LEFT JOIN jobs j ON j.id=v.job_id ORDER BY v.status IN ('filled','cancelled','rejected'), v.id DESC LIMIT 200`).all();
    const mine = (vac || []).filter(v => c.hr || c.lead || v.manager_id === me.id);
    // Interviews where I'm on the panel (even if I can't see the vacancy otherwise).
    const { results: panels } = await env.DB.prepare(`SELECT a.id, a.name, a.interview_at, a.interview_place, a.status, v.title, v.ref, v.id vacancy_id,
        (SELECT 1 FROM hr_scores s WHERE s.application_id=a.id AND s.staff_id=?) scored
      FROM applications a JOIN hr_vacancies v ON v.job_id=a.job_id WHERE a.status IN ('interview','interviewed') AND EXISTS (SELECT 1 FROM json_each(a.panel) WHERE value=?) ORDER BY a.interview_at`).bind(me.id, me.id).all();
    const { results: staff } = await env.DB.prepare("SELECT id, name, role FROM ems_staff WHERE active=1 AND external=0 AND role <> 'trainee' AND username <> 'hasta' ORDER BY name").all();
    return json({ ok: true, vacancies: mine.map(v => ({ ...v, state: vacState(v), approved: approved(v) })), panels: panels || [], staff: staff || [],
      me: { id: me.id, hr: c.hr, lead: c.lead, sup: c.sup, raise: c.raise }, ops: opsIds(c.s), templates: Object.fromEntries(Object.entries(TEMPLATES).map(([k, t]) => [k, { title: t.title, department: t.department, summary: t.summary, responsibilities: t.responsibilities, qualifications: t.qualifications, requirements: t.requirements }])),
      emp: EMP, stages: APP_STAGES, areas: AREAS, rec: REC, knows: KNOWS });
  }
  if (p === '/hr/recruit/vacancies' && m === 'POST') return done(await saveVacancy(env, me, c, null, b));
  if ((mm = p.match(/^\/hr\/recruit\/vacancies\/(\d+)$/))) {
    const id = +mm[1];
    if (m === 'PUT') return done(await saveVacancy(env, me, c, id, b));
    if (m === 'GET') {
      const v = await env.DB.prepare('SELECT v.*, j.status job_status, j.closing_date, j.slug FROM hr_vacancies v LEFT JOIN jobs j ON j.id=v.job_id WHERE v.id=?').bind(id).first();
      if (!v) return json({ ok: false, error: 'Not found.' }, 404);
      const full = c.hr || c.lead || v.manager_id === me.id;
      const { results: apps } = await env.DB.prepare(`SELECT id, created_at, name, phone, email, qualification, experience_years, current_location, notice_period, message, cv_name, status, decision_reason, interview_at, interview_place, panel, notes
        FROM applications WHERE job_id=? ORDER BY created_at`).bind(v.job_id || -1).all();
      const visible = (apps || []).filter(a => full || panelOf(a).includes(me.id));
      if (!full && !visible.length) return json({ ok: false, error: 'Not available.' }, 403);
      const ids = visible.map(a => a.id);
      const sheets = ids.length ? ((await env.DB.prepare(`SELECT * FROM hr_scores WHERE application_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results || []) : [];
      const offers = ids.length ? ((await env.DB.prepare(`SELECT * FROM hr_offers WHERE application_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).bind(...ids).all()).results || []) : [];
      const out = visible.map(a => {
        const panel = panelOf(a), mine = sheets.filter(s => s.application_id === a.id);
        const iScored = mine.some(s => s.staff_id === me.id), onPanel = panel.includes(me.id);
        const allIn = panel.length > 0 && mine.length >= panel.length;
        const showAll = (onPanel && iScored) || (!onPanel && full && allIn);
        return { ...a, panel, n_scores: mine.length, scores: mine.filter(s => showAll || s.staff_id === me.id).map(s => ({ ...s, scores: parse(s.scores, {}) })), scores_hidden: !showAll && mine.length > 0,
          on_panel: onPanel, i_scored: iScored, offers: offers.filter(o => o.application_id === a.id).map(o => ({ ...o, checks: parse(o.checks, {}), letter: o.letter ? { name: parse(o.letter, {}).name } : null })),
          phone: full || onPanel ? a.phone : null };
      });
      return json({ ok: true, vacancy: { ...v, state: vacState(v), approved: approved(v) }, applicants: out, full });
    }
  }
  if ((mm = p.match(/^\/hr\/recruit\/vacancies\/(\d+)\/(decide|publish|close)$/)) && m === 'POST') {
    const id = +mm[1];
    if (mm[2] === 'decide') return done(await decideVacancy(env, me, c, id, b));
    if (mm[2] === 'publish') return done(await publishVacancy(env, me, c, id, b));
    return done(await closeVacancy(env, me, c, id, b));
  }
  if ((mm = p.match(/^\/hr\/recruit\/applicants\/(\d+)\/(move|interview|score|offer)$/)) && m === 'POST') {
    const id = +mm[1], f = { move: moveApplicant, interview: scheduleInterview, score: scoreApplicant, offer: createOffer }[mm[2]];
    return done(await f(env, me, c, id, b));
  }
  if ((mm = p.match(/^\/hr\/recruit\/applicants\/(\d+)\/cv$/)) && m === 'GET') {
    const [a, v] = await appCtx(env, +mm[1]);
    if (!a || !a.cv_key || !env.CVS) return json({ ok: false, error: 'No CV.' }, 404);
    if (!(canHandle(me, c, v) || panelOf(a).includes(me.id))) return json({ ok: false, error: 'Not available.' }, 403);
    const obj = await env.CVS.get(a.cv_key);
    if (!obj) return json({ ok: false, error: 'No CV.' }, 404);
    return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType || 'application/octet-stream', 'content-disposition': `inline; filename="${String(a.cv_name || 'cv').replace(/[^\w.\- ]/g, '_')}"`, 'cache-control': 'private, no-store' } });
  }
  if ((mm = p.match(/^\/hr\/recruit\/offers\/(\d+)\/(decide|outcome)$/)) && m === 'POST') return done(await (mm[2] === 'decide' ? decideOffer : offerOutcome)(env, me, c, +mm[1], b));
  if ((mm = p.match(/^\/hr\/recruit\/offers\/(\d+)\/letter$/)) && m === 'GET') {
    if (!(c.hr || c.lead)) return json({ ok: false, error: 'Not available.' }, 403);
    const o = await env.DB.prepare('SELECT letter FROM hr_offers WHERE id=?').bind(+mm[1]).first();
    const f = o && parse(o.letter, null);
    const obj = f && env.CVS ? await env.CVS.get(f.key) : null;
    if (!obj) return json({ ok: false, error: 'No letter.' }, 404);
    return new Response(obj.body, { headers: { 'content-type': f.type || 'application/pdf', 'content-disposition': `inline; filename="${String(f.name || 'letter').replace(/[^\w.\- ]/g, '_')}"`, 'cache-control': 'private, no-store' } });
  }
  // Accepted offers without an account yet (Settings → Team).
  if (p === '/hr/recruit/offers/ready' && m === 'GET') {
    const { results } = await env.DB.prepare("SELECT o.id, o.candidate_name, o.candidate_phone, o.salary, o.start_date, v.title, v.ref FROM hr_offers o JOIN hr_vacancies v ON v.id=o.vacancy_id WHERE o.status='accepted' AND o.staff_id IS NULL ORDER BY o.accepted_at").all();
    return json({ ok: true, offers: results || [], sup: c.sup });
  }

  // Induction
  if (p === '/hr/induction' && m === 'GET') {
    const { results } = await env.DB.prepare(`SELECT i.*, s.name staff_name, s.active, sv.name supervisor_name FROM hr_inductions i JOIN ems_staff s ON s.id=i.staff_id LEFT JOIN ems_staff sv ON sv.id=i.supervisor_id
      ORDER BY i.signed_off_at IS NOT NULL, i.id DESC LIMIT 200`).all();
    const list = (results || []).filter(i => c.hr || c.lead || i.supervisor_id === me.id).map(i => ({ ...indPub(i), list: itemsFor(i.kind) }));
    const { results: staff } = await env.DB.prepare("SELECT id, name, external FROM ems_staff s WHERE active=1 AND role <> 'trainee' AND username <> 'hasta' AND NOT EXISTS (SELECT 1 FROM hr_inductions i WHERE i.staff_id=s.id) ORDER BY name").all();
    const { results: sups } = await env.DB.prepare("SELECT id, name FROM ems_staff WHERE active=1 AND external=0 AND role <> 'trainee' AND username <> 'hasta' ORDER BY name").all();
    return json({ ok: true, inductions: list, not_started: c.hr || c.lead ? staff || [] : [], supervisors: sups || [], me: { id: me.id, hr: c.hr, lead: c.lead, sup: c.sup } });
  }
  if (p === '/hr/induction' && m === 'POST') {
    if (!(c.hr || c.lead)) return json({ ok: false, error: 'HR or the Operations Head starts an induction.' }, 403);
    const sid = int(b.staff_id), sup = int(b.supervisor_id);
    const st = sid && await env.DB.prepare('SELECT id, name, external FROM ems_staff WHERE id=? AND active=1').bind(sid).first();
    if (!st) return done(R(400, 'Choose the staff member.'));
    if (!sup || sup === sid) return done(R(400, 'Choose their supervisor (hiring manager).'));
    if (await env.DB.prepare('SELECT 1 FROM hr_inductions WHERE staff_id=?').bind(sid).first()) return done(R(400, 'An induction already exists for this person.'));
    const start = isDate(b.start_date) ? b.start_date : today();
    const r = await env.DB.prepare('INSERT INTO hr_inductions (staff_id, kind, start_date, supervisor_id, created_by_name) VALUES (?,?,?,?,?)').bind(sid, st.external ? 'consultant' : 'full', start, sup, me.name).run();
    await audit(env, me, 'induction.start', 'induction', r.meta.last_row_id, `${st.name}: induction started (already on the team); bookings with patients paused until signed off`);
    return done(OK({ id: r.meta.last_row_id }));
  }
  if ((mm = p.match(/^\/hr\/induction\/(\d+)\/(tick|sign|supervisor)$/)) && m === 'POST') {
    const id = +mm[1];
    if (mm[2] === 'tick') return done(await tickItem(env, me, c, id, b));
    if (mm[2] === 'sign') return done(await signInduction(env, me, c, id, b));
    if (!(c.hr || c.lead)) return json({ ok: false, error: 'Not allowed.' }, 403);
    const i = await induction(env, id), sup = int(b.supervisor_id);
    if (!i || !sup || sup === i.staff_id) return done(R(400, 'Choose the supervisor.'));
    await env.DB.prepare('UPDATE hr_inductions SET supervisor_id=? WHERE id=?').bind(sup, id).run();
    return done(OK());
  }
  return json({ ok: false, error: 'Not found.' }, 404);
}
