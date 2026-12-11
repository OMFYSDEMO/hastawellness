// Hasta EMS Academy — staff screens (framework v1.0).
import { api, esc, icon, toast, modal, formData, busy, field, inp, sel, emptyState, today, fDate, fDay, pill, BASE, prettyPhone, wa, initials } from './core.js?v=15';

const TABS = [['overview', 'graduation-cap', 'Overview'], ['curriculum', 'book-open', 'Curriculum'], ['questions', 'list-checks', 'Question bank'],
  ['masters', 'stethoscope', 'Master Trainers'], ['trainees', 'users', 'Trainees'], ['certificates', 'award', 'Certificates']];
const fileUrl = key => `${BASE}/api/staff/academy/file?key=${encodeURIComponent(key)}`;
const pct = (a, b) => Math.min(100, Math.round((a / Math.max(1, b)) * 100));
const meter = (a, b) => `<div class="score" style="display:flex;align-items:center;gap:8px"><div class="meter"><i style="width:${pct(a, b)}%"></i></div><span style="font-size:13px;font-weight:700;white-space:nowrap">${a}/${b}</span></div>`;
const tick = (ok, text) => `<li class="${ok ? 'done' : ''}" style="display:flex;gap:8px;align-items:flex-start;padding:4px 0">${icon(ok ? 'check-circle' : 'clock', 18)}<span>${text}</span></li>`;
const CERT_STATUS = c => c.status === 'revoked' ? pill('closed', 'Revoked') : c.status === 'pending' ? pill('warn', 'Awaiting countersignature') : c.valid_until < today() ? pill('alert', 'Expired') : pill('good', 'Valid');

async function upload(file) {
  if (!file) return null;
  if (file.size > 8 * 1024 * 1024) throw new Error('Files must be under 8 MB.');
  const res = await fetch(BASE + '/api/staff/academy/upload', { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file, credentials: 'same-origin' });
  const d = await res.json().catch(() => ({}));
  if (!d.ok) throw new Error(d.error || 'Upload failed.');
  return { key: d.key, name: file.name };
}

export async function viewAcademy(MAIN, ME, MACHINES, tab = 'overview', go) {
  const ov = await api('/staff/academy');
  const me = ov.me, mName = id => (ov.machines.find(m => m.id === id) || {}).name || 'Machine';
  const approved = ov.curricula.find(c => c.status === 'approved' && (c.track || 'wbems') === 'wbems') || ov.curricula.find(c => c.status === 'approved');
  const mgr = ME.role === 'admin' || ME.role === 'manager';
  const tabs = TABS.concat(mgr || me.master_on.length ? [['batches', 'calendar-days', 'Batches']] : [], mgr ? [['admissions', 'user-plus', 'Admissions']] : []);
  MAIN.innerHTML = `<div class="head"><div><h1>Hasta Academy</h1><p>Training and certification for every EMS trainer and body sculpting operator, on every machine.</p></div>
      <div class="acts">${me.medical_lead ? pill('good', 'Medical lead') : ''}${me.master_on.length ? pill('active', 'Master Trainer') : ''}</div></div>
    <nav class="tabs">${tabs.map(([k, ic, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${icon(ic, 17)}${l}</button>`).join('')}</nav><div data-body></div>`;
  MAIN.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => go(`#/academy?tab=${b.dataset.tab}`)));
  const body = MAIN.querySelector('[data-body]');
  const again = () => viewAcademy(MAIN, ME, MACHINES, tab, go);
  const ctx = { ov, me, mName, approved, again, go };
  await ({ overview: tOverview, curriculum: tCurriculum, questions: tQuestions, masters: tMasters, trainees: tTrainees, certificates: tCerts, admissions: tAdmissions, batches: tBatches }[tab] || tOverview)(body, ctx);
}

/* ---------- Overview ---------- */
async function tOverview(el, { ov, me, mName, approved }) {
  const { records } = await api('/staff/academy/records?mine=1');
  const masters = ov.people.filter(p => p.master_on.length);
  const r = ov.rules;
  el.innerHTML = `<div class="grid2" style="align-items:start">
    <section class="panel"><div class="panel-h"><div class="t">${icon('clipboard-check', 20)}<h3>Is the Academy ready?</h3></div></div>
      <ul style="list-style:none;margin:0;padding:0">
        ${Object.values(ov.tracks || {}).map(t => { const a = ov.curricula.find(c => c.status === 'approved' && (c.track || 'wbems') === t.key); const rdy = (ov.ready_by_track || {})[t.key];
          return tick(!!a, a ? `${esc(t.programme)}: curriculum v${esc(a.version)} approved by ${esc(a.approver_name)}` : `${esc(t.programme)}: curriculum awaiting approval by the medical lead`) + tick(rdy, rdy ? `${esc(t.programme)}: question bank approved in every area` : `${esc(t.programme)}: question bank needs approval by the medical lead`); }).join('')}
        ${tick(masters.length > 0, masters.length ? `${masters.length} Master Trainer${masters.length === 1 ? '' : 's'}: ${esc(masters.map(p => p.name).join(', '))}` : 'No Master Trainers yet: needs a verified external qualification and the Master Trainer course')}
        ${tick(ov.people.some(p => p.skills.includes('medical_lead')), ov.people.some(p => p.skills.includes('medical_lead')) ? 'Medical lead account set up' : 'Give the medical lead\'s account the "Medical lead" skill (Settings → Team accounts)')}
      </ul></section>
    <section class="panel"><div class="panel-h"><div class="t">${icon('shield-check', 20)}<h3>The standard</h3></div></div>
      <ul class="small" style="margin:0;padding-left:18px;line-height:1.7">
        <li>Theory test: pass mark ${r.pass_mark}%, ${r.max_attempts} attempts then retraining</li>
        ${Object.values(ov.tracks || {}).map(t => `<li><b>${esc(t.programme)}</b>: ${t.questions}-question test; ${t.supervised} supervised sessions including ${t.first_sessions} ${esc(t.first_label)}; practical checklist of ${t.checklist.length} items (${t.checklist.filter(c => c.crit).length} safety-critical)</li>`).join('')}
        <li>Certificates are per machine and last ${r.cert_months} months; Master Trainer course renews every ${r.master_months} months</li>
        <li>Nobody certifies, verifies, assesses or logs for themselves</li></ul></section></div>
    <section class="panel" style="margin-top:16px"><div class="panel-h"><div class="t">${icon('graduation-cap', 20)}<h3>My training</h3></div></div>
      ${records.length ? `<div class="rows">${records.map(x => recordRow(x, mName, true)).join('')}</div>` : `<p class="muted">You have no open training. ${me.skills.includes('trainer') ? 'A Master Trainer opens training for you on each machine.' : ''}</p>`}</section>`;
  el.querySelectorAll('[data-take]').forEach(b => b.addEventListener('click', () => takeTest(+b.dataset.take, () => tOverview(el, { ov, me, mName, approved }))));
}

function recordRow(x, mName, mine) {
  const q = x.req;
  const st = x.status === 'certified' ? pill('good', 'Certified') : x.status === 'retraining' ? pill('alert', 'Retraining needed') : x.status === 'closed' ? pill('closed', 'Closed') : q.ready ? pill('good', 'Ready to certify') : pill('warn', 'In training');
  return `<div class="row" style="align-items:flex-start;flex-wrap:wrap;gap:12px"><div class="grow" style="min-width:220px"><b>${mine ? esc(x.machine_name) : esc(x.trainee_name) + ' · ' + esc(x.machine_name)}</b>${!mine && x.trainee_role === 'trainee' ? ' ' + pill('active', 'Academy candidate') : ''}
      <span>${x.kind === 'renewal' ? 'Renewal' : 'Initial'} · curriculum v${esc(x.curriculum_version)} · opened ${fDate(x.created_at)}${q.renewal ? ` · ${q.renewal.activity} session${q.renewal.activity === 1 ? '' : 's'} on this machine in 12 months${q.renewal.reduced ? ' (reduced renewal)' : ' (full requirements apply)'}` : ''}</span></div>
    <div style="min-width:150px"><div class="small muted">Theory test</div>${q.test.done ? pill('good', `Passed ${q.test.score}%`) : q.test.attempts ? pill('alert', `Last ${q.test.score}% · ${q.test.left} left`) : pill('closed', 'Not taken')}</div>
    <div style="min-width:150px"><div class="small muted">Supervised (${q.logs.first}/${q.logs.need_first} first)</div>${meter(q.logs.count, q.logs.need)}</div>
    <div style="min-width:120px"><div class="small muted">Practical</div>${q.practical.done ? pill('good', 'Passed') : q.practical.last ? pill('alert', 'Not passed') : pill('closed', 'Not done')}</div>
    <div>${st}${mine && x.status === 'in_training' && !q.test.done && q.test.left ? `<div style="margin-top:6px"><button class="btn sm gold" data-take="${x.id}">${icon('pencil', 15)}Take the test</button></div>` : ''}</div></div>`;
}

async function takeTest(recordId, after) {
  let t;
  try { t = await api(`/staff/academy/records/${recordId}/test`, { method: 'POST', body: {} }); } catch (e) { return toast(e.message, true); }
  modal({
    title: `Theory test · ${t.questions.length} questions · pass mark ${t.pass_mark}%`, wide: true,
    body: `<p class="small muted">Answer every question. You can close this window and come back; the same questions stay open until you submit.</p><form data-f class="stack" style="gap:14px">
      ${t.questions.map((q, i) => `<fieldset style="border:1px solid var(--line-soft);border-radius:12px;padding:12px 14px;margin:0"><legend class="small muted">${i + 1} of ${t.questions.length}</legend><b>${esc(q.question)}</b>
        <div class="stack" style="gap:6px;margin-top:8px">${q.options.map((o, j) => `<label class="check"><input type="radio" name="q${q.id}" value="${j}"><span>${esc(o)}</span></label>`).join('')}</div></fieldset>`).join('')}</form>`,
    actions: `<button class="btn ghost" data-close>Close</button><button class="btn gold" data-save>Submit answers</button>`,
    onMount(m, close) {
      const b = m.querySelector('[data-save]');
      b.addEventListener('click', () => {
        const f = formData(m.querySelector('[data-f]')), answers = {};
        t.questions.forEach(q => { if (f['q' + q.id] !== undefined) answers[q.id] = +f['q' + q.id]; });
        if (Object.keys(answers).length < t.questions.length) return toast(`Answer all ${t.questions.length} questions first (${t.questions.length - Object.keys(answers).length} left).`, true);
        busy(b, () => api(`/staff/academy/attempts/${t.attempt_id}`, { method: 'POST', body: { answers } })).then(r => {
          close();
          modal({ title: r.passed ? 'Passed' : 'Not passed', body: `<p style="font-size:18px"><b>${r.score}%</b> (${r.correct} of ${r.total} correct)</p><p class="muted">${r.passed ? 'Well done. Your Master Trainer will now complete your supervised sessions and practical assessment.' : `The pass mark is ${t.pass_mark}%. Talk to your Master Trainer about the areas to revise before your next attempt.`}</p>`, actions: '<button class="btn" data-close>Done</button>' });
          after();
        }).catch(() => {});
      });
    },
  });
}

/* ---------- Curriculum & materials ---------- */
async function tCurriculum(el, ctx) {
  const { ov, me, again } = ctx;
  const { materials } = await api('/staff/academy/materials');
  const canEdit = ME_canManage(me);
  el.innerHTML = `${ov.curricula.map(c => `<section class="panel flush" style="margin-bottom:16px"><div class="panel-h" style="padding:18px 20px 4px"><div class="t">${icon('book-open', 20)}<div><h3>${esc(((ov.tracks || {})[c.track || 'wbems'] || {}).programme || 'Hasta EMS Trainer Programme')} v${esc(c.version)}</h3>
        <p class="small muted">${c.status === 'approved' ? `Approved by ${esc(c.approver_name)} on ${fDate(c.approved_at)}` : c.status === 'draft' ? 'Draft: training cannot start until the medical lead approves it' : 'Retired'}${c.notes ? ' · ' + esc(c.notes) : ''}</p></div></div>
        <div class="acts" style="display:flex;gap:8px">${pill(c.status === 'approved' ? 'good' : c.status === 'draft' ? 'warn' : 'closed', c.status === 'approved' ? 'Approved' : c.status === 'draft' ? 'Draft' : 'Retired')}
        ${c.status === 'draft' && me.medical_lead ? `<button class="btn sm gold" data-approve="${c.id}">${icon('check', 16)}Approve v${esc(c.version)}</button>` : ''}
        ${c.status !== 'retired' && canEdit ? `<button class="btn sm ghost" data-mat="${c.id}">${icon('plus', 16)}Add material</button>` : ''}</div></div>
      <table class="t"><thead><tr><th>#</th><th>Module</th><th>Content</th><th>Hours</th><th>Assessed by</th><th>Materials</th></tr></thead><tbody>
      ${c.modules.map(m => { const mats = materials.filter(x => x.curriculum_id === c.id && x.module_no === m.no); return `<tr><td>${m.no}</td><td><b>${esc(m.title)}</b></td><td class="small">${esc(m.content)}</td><td class="small">${esc(m.hours)}</td><td class="small">${esc(m.assessed)}</td>
        <td class="small">${mats.map(x => `<div><a href="${esc(x.kind === 'file' ? fileUrl(x.file_key) : x.url)}" target="_blank" rel="noopener">${icon(x.kind === 'file' ? 'file-text' : 'external-link', 14)} ${esc(x.title)}</a>${x.source ? ` <span class="muted">(${esc(x.source)})</span>` : ''}</div>`).join('') || '<span class="muted">None yet</span>'}</td></tr>`; }).join('')}</tbody></table></section>`).join('')}
    <div style="display:flex;gap:8px;flex-wrap:wrap">${canEdit ? Object.values(ov.tracks || {}).filter(t => !ov.curricula.some(c => c.status === 'draft' && (c.track || 'wbems') === t.key)).map(t => `<button class="btn ghost" data-newver="${t.key}">${icon('plus', 16)}New version: ${esc(t.programme)}</button>`).join('') : ''}</div>
    ${!me.medical_lead ? '<p class="small muted" style="margin-top:10px">Only the medical lead can approve a curriculum. Admins and the medical lead can add materials.</p>' : ''}`;
  el.querySelectorAll('[data-approve]').forEach(b => b.addEventListener('click', () => {
    if (!confirm('Approve this curriculum? Training records opened from now on use this version, and any previous version is retired.')) return;
    busy(b, () => api(`/staff/academy/curriculum/${b.dataset.approve}/approve`, { method: 'POST', body: {} })).then(() => { toast('Curriculum approved'); again(); }).catch(() => {});
  }));
  el.querySelectorAll('[data-newver]').forEach(nb => nb.addEventListener('click', () => modal({
    title: `New curriculum version · ${esc(ov.tracks[nb.dataset.newver].programme)}`, body: `<form data-f class="stack" style="gap:12px">${field('Version', inp('version', '', 'placeholder="1.1"'))}${field('What changed', `<textarea class="in" name="notes" maxlength="300"></textarea>`)}<p class="small muted">The new version starts as a copy of the latest modules. It must be approved by the medical lead before use.</p></form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Create draft</button>`,
    onMount(m, close) { const b = m.querySelector('[data-save]'); b.addEventListener('click', () => busy(b, () => api('/staff/academy/curriculum', { method: 'POST', body: { ...formData(m.querySelector('[data-f]')), track: nb.dataset.newver } })).then(() => { close(); again(); }).catch(() => {})); },
  })));
  el.querySelectorAll('[data-mat]').forEach(b => b.addEventListener('click', () => {
    const c = ov.curricula.find(x => x.id === +b.dataset.mat);
    modal({
      title: `Add material · v${c.version}`, body: `<form data-f class="stack" style="gap:12px">${field('Module', sel('module_no', c.modules.map(m => [m.no, `${m.no}. ${m.title}`])))}${field('Title', inp('title', '', 'maxlength="120" placeholder="e.g. Supplier operator course manual"'))}
        ${field('Source', inp('source', '', 'maxlength="80" placeholder="e.g. Equipment supplier, medical lead"'))}${field('Link', inp('url', '', 'placeholder="https://…"'), 'or upload a file')}${field('File', '<input class="in" type="file" name="file" accept=".pdf,image/*">', 'PDF or image, under 8 MB')}</form>`,
      actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Add</button>`,
      onMount(m, close) {
        const s = m.querySelector('[data-save]');
        s.addEventListener('click', () => busy(s, async () => { const f = formData(m.querySelector('[data-f]')); delete f.file; const up = await upload(m.querySelector('[name=file]').files[0]); if (up) { f.file_key = up.key; f.file_name = up.name; } f.curriculum_id = c.id; return api('/staff/academy/materials', { method: 'POST', body: f }); }).then(() => { close(); toast('Material added'); again(); }).catch(() => {}));
      },
    });
  }));
}
const ME_canManage = me => me.role === 'admin' || me.medical_lead;

/* ---------- Question bank ---------- */
let Q_TRACK = 'wbems';
async function tQuestions(el, ctx) {
  let { ov } = ctx; const { me, again } = ctx;
  const all = (await api('/staff/academy/questions')).questions;
  const T = (ov.tracks || {})[Q_TRACK] || { key: 'wbems', blueprint: ov.blueprint, areas: ov.areas, questions: ov.rules.questions, programme: 'Hasta EMS Trainer Programme' };
  const questions = all.filter(q => (q.track || 'wbems') === T.key);
  ov = { ...ov, blueprint: T.blueprint, areas: T.areas };
  const canEdit = ME_canManage(me);
  const count = (a, s) => questions.filter(q => q.area === a && (!s || q.status === s)).length;
  el.innerHTML = `${Object.keys(ctx.ov.tracks || {}).length > 1 ? `<div class="seg" style="margin-bottom:12px">${Object.values(ctx.ov.tracks).map(t => `<button data-qt="${t.key}" class="${t.key === T.key ? 'on' : ''}">${esc(t.programme)}</button>`).join('')}</div>` : ''}<section class="panel flush"><div class="panel-h" style="padding:18px 20px 4px"><div class="t">${icon('list-checks', 20)}<div><h3>Question bank · ${esc(T.programme)}</h3><p class="small muted">Each test draws ${T.questions} approved questions by area. Any edit returns a question to draft for re-approval.</p></div></div>
      <div class="acts" style="display:flex;gap:8px">${canEdit ? `<button class="btn sm ghost" data-newq>${icon('plus', 16)}New question</button>` : ''}${me.medical_lead ? `<button class="btn sm gold" data-approve-sel>${icon('check', 16)}Approve selected</button><button class="btn sm ghost" data-retire-sel>Retire selected</button>` : ''}</div></div>
    <table class="t"><thead><tr><th>Area</th><th class="n">Per test</th><th class="n">Approved</th><th class="n">Draft</th><th>Ready</th></tr></thead><tbody>
      ${Object.entries(ov.blueprint).map(([a, n]) => `<tr><td>${esc(ov.areas[a])}</td><td class="n">${n}</td><td class="n">${count(a, 'approved')}</td><td class="n">${count(a, 'draft')}</td><td>${count(a, 'approved') >= n ? pill('good', 'Ready') : pill('warn', `Needs ${n - count(a, 'approved')}`)}</td></tr>`).join('')}</tbody></table></section>
    <section class="panel flush" style="margin-top:16px">${me.medical_lead ? `<div style="padding:12px 20px 0"><label class="check"><input type="checkbox" data-all> <span>Select all drafts</span></label></div>` : ''}
      <div class="rows">${questions.map(q => `<div class="row" style="align-items:flex-start">${me.medical_lead ? `<input type="checkbox" data-q="${q.id}" data-st="${q.status}" style="width:18px;height:18px;margin-top:3px;accent-color:var(--teal)">` : ''}
        <div class="grow"><b>${esc(q.question)}</b><span class="small">${q.options.map((o, i) => i === q.answer ? `<b style="color:var(--good)">✓ ${esc(o)}</b>` : esc(o)).join(' · ')}</span><span class="small muted">${esc(ov.areas[q.area])}${q.approver_name ? ` · approved by ${esc(q.approver_name)}` : ''}</span></div>
        ${pill(q.status === 'approved' ? 'good' : q.status === 'draft' ? 'warn' : 'closed', q.status[0].toUpperCase() + q.status.slice(1))}${canEdit ? `<button class="btn sm quiet icon" data-edit="${q.id}" aria-label="Edit">${icon('pencil', 16)}</button>` : ''}</div>`).join('')}</div></section>`;
  el.querySelectorAll('[data-qt]').forEach(b => b.addEventListener('click', () => { Q_TRACK = b.dataset.qt; tQuestions(el, ctx); }));
  const picked = () => [...el.querySelectorAll('[data-q]:checked')].map(x => +x.dataset.q);
  el.querySelector('[data-all]')?.addEventListener('change', e => el.querySelectorAll('[data-q][data-st=draft]').forEach(x => { x.checked = e.target.checked; }));
  const bulk = (b, status) => { const ids = picked(); if (!ids.length) return toast('Select questions first.', true); busy(b, () => api('/staff/academy/questions/approve', { method: 'POST', body: { ids, status } })).then(r => { toast(`${r.count} question${r.count === 1 ? '' : 's'} ${status === 'retired' ? 'retired' : 'approved'}`); again(); }).catch(() => {}); };
  el.querySelector('[data-approve-sel]')?.addEventListener('click', e => bulk(e.currentTarget, 'approved'));
  el.querySelector('[data-retire-sel]')?.addEventListener('click', e => bulk(e.currentTarget, 'retired'));
  const edit = q => modal({
    title: q ? 'Edit question' : 'New question', wide: true,
    body: `<form data-f class="stack" style="gap:12px">${field('Area', sel('area', Object.entries(ov.areas), q && q.area))}${field('Question', `<textarea class="in" name="question" maxlength="300">${esc(q ? q.question : '')}</textarea>`)}
      ${[0, 1, 2, 3].map(i => `<div style="display:flex;gap:10px;align-items:center"><label class="check" style="flex:none"><input type="radio" name="answer" value="${i}"${q && q.answer === i ? ' checked' : ''}><span class="small">Correct</span></label>${inp('o' + i, q ? q.options[i] || '' : '', `placeholder="Option ${i + 1}${i === 3 ? ' (optional)' : ''}" maxlength="200" style="flex:1"`)}</div>`).join('')}
      ${field('Explanation (shown to Master Trainers)', inp('explanation', q ? q.explanation || '' : '', 'maxlength="300"'))}</form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Save as draft</button>`,
    onMount(m, close) {
      const b = m.querySelector('[data-save]');
      b.addEventListener('click', () => { const f = formData(m.querySelector('[data-f]')); const opts = [f.o0, f.o1, f.o2, f.o3]; const body = { area: f.area, question: f.question, answer: f.answer, explanation: f.explanation, options: opts.filter(Boolean), track: T.key };
        if (f.answer !== undefined && !opts[+f.answer]) return toast('The correct answer must have text.', true);
        busy(b, () => api(q ? `/staff/academy/questions/${q.id}` : '/staff/academy/questions', { method: q ? 'PUT' : 'POST', body })).then(() => { close(); toast('Saved as draft'); again(); }).catch(() => {}); });
    },
  });
  el.querySelector('[data-newq]')?.addEventListener('click', () => edit(null));
  el.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => edit(questions.find(q => q.id === +b.dataset.edit))));
}

/* ---------- Master Trainers ---------- */
async function tMasters(el, ctx) {
  const { ov, me, mName, again } = ctx;
  const { quals } = await api('/staff/academy/quals');
  const eligible = ov.people.filter(p => p.skills.includes('coach') || p.skills.includes('doctor'));
  const courseOk = p => p.master_course_on && p.master_course_on >= new Date(Date.now() - 730 * 864e5).toISOString().slice(0, 10);
  el.innerHTML = `<section class="panel"><p class="small muted" style="margin:0">A Master Trainer is a Hasta wellness coach or doctor with (1) an external Level A qualification on the machine, checked with the issuer by a head-office admin or the medical lead, and (2) the Hasta Master Trainer course, recorded by someone else and renewed every ${ov.rules.master_months} months.</p></section>
    ${eligible.length ? eligible.map(p => { const mine = quals.filter(q => q.staff_id === p.id); return `<section class="panel flush" style="margin-top:16px"><div class="panel-h" style="padding:18px 20px 4px"><div class="t"><span class="avatar">${esc(p.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase())}</span><div><h3>${esc(p.name)}</h3>
        <p class="small muted">${esc(p.skills.filter(k => k === 'coach' || k === 'doctor').map(k => k === 'coach' ? 'Wellness coach' : 'Doctor').join(', '))}${p.reg_no ? ' · Reg. ' + esc(p.reg_no) : ''}${p.skills.includes('medical_lead') ? ' · Medical lead' : ''}</p></div></div>
        <div class="acts" style="display:flex;gap:8px;flex-wrap:wrap">${p.master_on.length ? pill('good', 'Master Trainer: ' + p.master_on.map(mName).join(', ')) : pill('closed', 'Not yet a Master Trainer')}
        ${p.id === me.id || me.role === 'admin' ? `<button class="btn sm ghost" data-qual="${p.id}">${icon('upload', 16)}Add qualification</button>` : ''}
        ${me.can_verify && p.id !== me.id ? `<button class="btn sm ghost" data-course="${p.id}">${icon('graduation-cap', 16)}Record course</button>` : ''}</div></div>
      <div style="padding:0 20px 12px;display:flex;gap:6px;align-items:center" class="small">${courseOk(p) ? `${icon('check-circle', 15)} Master Trainer course ${fDate(p.master_course_on)}, recorded by ${esc(p.master_course_by)}` : p.master_course_on ? `${icon('alert-triangle', 15)} Master Trainer course ${fDate(p.master_course_on)} is over ${ov.rules.master_months} months old: renew it` : `${icon('clock', 15)} Master Trainer course not yet recorded`}</div>
      ${mine.length ? `<table class="t"><thead><tr><th>Qualification</th><th>Covers</th><th>Valid</th><th>Check with issuer</th><th></th></tr></thead><tbody>${mine.map(q => `<tr><td><b>${esc(q.issuer)}</b><div class="small muted">No. ${esc(q.certificate_no)} · ${esc(q.holder_name)}${q.file_key ? ` · <a href="${fileUrl(q.file_key)}" target="_blank" rel="noopener">view copy</a>` : ''}${q.verify_link ? ` · <a href="${esc(q.verify_link)}" target="_blank" rel="noopener">issuer's check</a>` : ''}</div></td>
        <td class="small">${esc(q.machine_types.map(mName).join(', '))}</td><td class="small">${fDate(q.issued_on)} to ${fDate(q.expires_on)}${q.expires_on < today() ? ' ' + pill('alert', 'Expired') : ''}</td>
        <td class="small">${q.status === 'verified' ? `${pill('good', 'Verified')}<div class="muted">by ${esc(q.verifier_name)}, ${fDay(q.verified_at)} · ${esc(q.verify_method)} with ${esc(q.verify_contact)}${q.verify_ref ? ' · ref ' + esc(q.verify_ref) : ''}</div>` : q.status === 'rejected' ? `${pill('alert', 'Rejected')}<div class="muted">${esc(q.reject_reason)} (${esc(q.verifier_name)})</div>` : pill('warn', 'Awaiting check')}</td>
        <td>${q.status === 'pending' && me.can_verify && q.staff_id !== me.id && q.created_by !== me.id ? `<button class="btn sm gold" data-verify="${q.id}">Check</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="small muted" style="padding:0 20px 16px">No external qualifications added yet.</p>'}</section>`; }).join('')
    : emptyState('stethoscope', 'No team members have the Wellness coach or Doctor skill yet.')}`;
  el.querySelectorAll('[data-qual]').forEach(b => b.addEventListener('click', () => modal({
    title: 'Add an external qualification', wide: true,
    body: `<form data-f class="stack" style="gap:12px"><div class="grid2">${field('Issuer', inp('issuer', '', 'maxlength="120" placeholder="Equipment supplier or institute"'))}${field('Certificate number', inp('certificate_no', '', 'maxlength="80"'))}</div>
      ${field('Name as printed on the certificate', inp('holder_name', ov.people.find(p => p.id === +b.dataset.qual).name, 'maxlength="120"'))}
      <div class="grid2">${field('Issued on', inp('issued_on', '', 'type="date"'))}${field('Expires on', inp('expires_on', '', 'type="date"'))}</div>
      <div class="f">Machines this qualification covers<div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:6px">${ov.machines.map(m => `<label class="check"><input type="checkbox" name="mt.${m.id}"><span>${esc(m.name)}</span></label>`).join('')}</div></div>
      ${field("Issuer's online check (if any)", inp('verify_link', '', 'placeholder="https://…"'))}${field('Copy of the certificate', '<input class="in" type="file" name="file" accept=".pdf,image/*">', 'PDF or photo, under 8 MB')}
      <p class="small muted">A head-office admin or the medical lead will check this directly with the issuer before it counts. You cannot check your own.</p></form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>${icon('upload', 16)}Submit for checking</button>`,
    onMount(m, close) {
      const s = m.querySelector('[data-save]');
      s.addEventListener('click', () => busy(s, async () => { const f = formData(m.querySelector('[data-f]')); const up = await upload(m.querySelector('[name=file]').files[0]); if (!up) throw new Error('Upload a copy of the certificate.');
        const body = { ...f, staff_id: +b.dataset.qual, machine_types: Object.entries(f.mt || {}).filter(([, v]) => v).map(([k]) => +k), file_key: up.key, file_name: up.name }; delete body.mt; delete body.file;
        return api('/staff/academy/quals', { method: 'POST', body }); }).then(() => { close(); toast('Submitted for checking'); again(); }).catch(() => {}));
    },
  })));
  el.querySelectorAll('[data-verify]').forEach(b => b.addEventListener('click', () => { const q = quals.find(x => x.id === +b.dataset.verify); modal({
    title: 'Check a qualification with the issuer',
    body: `<p><b>${esc(q.issuer)}</b> · No. ${esc(q.certificate_no)} · ${esc(q.holder_name)} · ${fDate(q.issued_on)} to ${fDate(q.expires_on)}</p>${q.file_key ? `<p><a href="${fileUrl(q.file_key)}" target="_blank" rel="noopener">${icon('file-text', 15)} Open the copy</a></p>` : ''}
      <form data-f class="stack" style="gap:12px">${field('How you confirmed it', sel('method', [['online', "Issuer's online check"], ['email', 'Email from the issuer'], ['phone', 'Phone call to the issuer']]))}
      ${field('Who you contacted / where you checked', inp('contact', '', 'maxlength="160" placeholder="e.g. Training manager, supplier India office"'))}${field('Reference', inp('ref', '', 'maxlength="160" placeholder="Email date, page link or call note"'))}
      <label class="check"><input type="checkbox" name="confirm"><span>The issuer confirmed the holder's name, certificate number, dates and machines.</span></label>
      ${field('Or reject it — reason', inp('reason', '', 'maxlength="300"'))}</form>`,
    actions: `<button class="btn ghost" data-reject>Reject</button><button class="btn gold" data-save>${icon('shield-check', 16)}Mark verified</button>`,
    onMount(m, close) {
      const f = () => formData(m.querySelector('[data-f]'));
      const s = m.querySelector('[data-save]'), r = m.querySelector('[data-reject]');
      s.addEventListener('click', () => busy(s, () => api(`/staff/academy/quals/${q.id}/verify`, { method: 'POST', body: f() })).then(() => { close(); toast('Qualification verified'); again(); }).catch(() => {}));
      r.addEventListener('click', () => busy(r, () => api(`/staff/academy/quals/${q.id}/reject`, { method: 'POST', body: f() })).then(() => { close(); toast('Qualification rejected'); again(); }).catch(() => {}));
    },
  }); }));
  el.querySelectorAll('[data-course]').forEach(b => b.addEventListener('click', () => modal({
    title: 'Record the Master Trainer course', body: `<form data-f>${field('Completed on', inp('day', today(), `type="date" max="${today()}"`))}</form><p class="small muted">Recorded in your name. The course must be renewed every ${ov.rules.master_months} months.</p>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Save</button>`,
    onMount(m, close) { const s = m.querySelector('[data-save]'); s.addEventListener('click', () => busy(s, () => api(`/staff/academy/master-course/${b.dataset.course}`, { method: 'POST', body: formData(m.querySelector('[data-f]')) })).then(() => { close(); toast('Course recorded'); again(); }).catch(() => {})); },
  })));
}

/* ---------- Trainees ---------- */
async function tTrainees(el, ctx) {
  const { ov, me, mName, approved, again } = ctx;
  const { records } = await api('/staff/academy/records');
  const isMaster = me.master_on.length > 0;
  const trainees = ov.people.filter(p => ['trainer', 'doctor', 'nurse'].some(k => p.skills.includes(k)) && p.id !== me.id);
  const anyApproved = ov.curricula.some(c => c.status === 'approved');
  const open = records.filter(r => r.status === 'in_training' || r.status === 'retraining');
  el.innerHTML = `<div class="head" style="margin-bottom:12px"><div><p class="muted" style="margin:0">${isMaster ? `You are a Master Trainer for ${esc(me.master_on.map(mName).join(', '))}.` : 'Only Master Trainers can open training, sign sessions, assess and certify.'}</p></div>
      <div class="acts">${isMaster ? `<button class="btn gold" data-open ${anyApproved ? '' : 'disabled title="The curriculum must be approved first"'}>${icon('plus', 16)}Open training</button>` : ''}</div></div>
    <section class="panel flush"><div class="rows">${open.length ? open.map(r => recordRow(r, mName, false) + (isMaster && me.master_on.includes(r.machine_type_id) && r.staff_id !== me.id ? `<div class="row" style="padding-top:0;gap:8px;flex-wrap:wrap;justify-content:flex-end">
        ${r.status === 'in_training' ? `<button class="btn sm ghost" data-log="${r.id}">${icon('calendar-check', 15)}Log supervised session</button><button class="btn sm ghost" data-prac="${r.id}">${icon('clipboard-check', 15)}Practical assessment</button>
        <button class="btn sm gold" data-cert="${r.id}" ${r.req.ready ? '' : 'disabled'}>${icon('award', 15)}Issue certificate</button>` : `<button class="btn sm gold" data-retrain="${r.id}">${icon('refresh-cw', 15)}Record retraining</button>`}</div>` : '')).join('') : `<div class="row">${emptyState('users', 'No open training.')}</div>`}</div></section>
    ${records.some(r => r.status === 'certified' || r.status === 'closed') ? `<h3 style="margin:22px 0 10px">Completed</h3><section class="panel flush"><div class="rows">${records.filter(r => r.status === 'certified' || r.status === 'closed').map(r => recordRow(r, mName, false)).join('')}</div></section>` : ''}`;
  el.querySelector('[data-open]')?.addEventListener('click', () => modal({
    title: 'Open training', body: `<form data-f class="stack" style="gap:12px">${field('Trainee', sel('staff_id', trainees.map(t => [t.id, t.name])))}${field('Machine', sel('machine_type_id', me.master_on.map(id => [id, mName(id)])))}${field('Type', sel('kind', [['initial', 'Initial certification'], ['renewal', 'Renewal']]))}
      <p class="small muted">Uses the approved curriculum for the machine's programme. EMS suits: trainees need the EMS trainer skill. Body sculpting (EMSzero Neo): doctors, nurses or EMS trainers who have had the device training.</p></form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Open</button>`,
    onMount(m, close) { const s = m.querySelector('[data-save]'); s.addEventListener('click', () => busy(s, () => api('/staff/academy/records', { method: 'POST', body: formData(m.querySelector('[data-f]')) })).then(() => { close(); toast('Training opened'); again(); }).catch(() => {})); },
  }));
  el.querySelectorAll('[data-log]').forEach(b => b.addEventListener('click', () => modal({
    title: 'Log a supervised session', body: `<form data-f class="stack" style="gap:12px">${field('Session date', inp('session_date', today(), `type="date" max="${today()}"`))}${field('Booking ID', inp('appointment_id', '', 'inputmode="numeric" placeholder="Optional"'), 'links the log to an attended booking')}
      <label class="check"><input type="checkbox" name="first_session"><span>This was the client's first session (first EMS session, or first treatment of a new body sculpting course)</span></label>
      ${(records.find(r => r.id === +b.dataset.log) || {}).trainee_role === 'trainee' ? '<label class="check"><input type="checkbox" name="client_consent"><span>The client agreed, before the session, to an Academy trainee working with them under my supervision</span></label>' : ''}${field('Notes', `<textarea class="in" name="notes" maxlength="300"></textarea>`)}
      <p class="small muted">You confirm you directly supervised this session. Signed in your name.</p></form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Sign session</button>`,
    onMount(m, close) { const s = m.querySelector('[data-save]'); s.addEventListener('click', () => busy(s, () => api(`/staff/academy/records/${b.dataset.log}/logs`, { method: 'POST', body: formData(m.querySelector('[data-f]')) })).then(() => { close(); toast('Session logged'); again(); }).catch(() => {})); },
  })));
  el.querySelectorAll('[data-prac]').forEach(b => b.addEventListener('click', () => { const rec = records.find(r => r.id === +b.dataset.prac) || {}; const cl = ((ov.tracks || {})[rec.track] || {}).checklist || ov.checklist; modal({
    title: 'Practical assessment', wide: true,
    body: `<p class="small muted">Tick each item the trainee did correctly. Every item must pass; items marked <b style="color:var(--alert)">Safety</b> are safety-critical.</p><form data-f class="stack" style="gap:8px">
      ${cl.map((c, i) => `<label class="check"><input type="checkbox" name="items.${c.k}"><span>${i + 1}. ${esc(c.t)}${c.crit ? ' <b style="color:var(--alert)">Safety</b>' : ''}</span></label>`).join('')}
      ${field('Notes', `<textarea class="in" name="notes" maxlength="500"></textarea>`)}</form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Record assessment</button>`,
    onMount(m, close) { const s = m.querySelector('[data-save]'); s.addEventListener('click', () => busy(s, () => api(`/staff/academy/records/${b.dataset.prac}/practical`, { method: 'POST', body: formData(m.querySelector('[data-f]')) })).then(r => { close(); toast(r.passed ? 'Practical passed' : 'Recorded: not passed. Reassess when ready.', !r.passed); again(); }).catch(() => {})); },
  }); }));
  el.querySelectorAll('[data-retrain]').forEach(b => b.addEventListener('click', () => modal({
    title: 'Record retraining', body: `<form data-f>${field('Retraining given', `<textarea class="in" name="notes" maxlength="300" placeholder="Areas covered and how"></textarea>`)}</form><p class="small muted">This closes the current record and opens a new one with three fresh test attempts. History is kept.</p>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Save</button>`,
    onMount(m, close) { const s = m.querySelector('[data-save]'); s.addEventListener('click', () => busy(s, () => api(`/staff/academy/records/${b.dataset.retrain}/retrain`, { method: 'POST', body: formData(m.querySelector('[data-f]')) })).then(() => { close(); toast('Retraining recorded'); again(); }).catch(() => {})); },
  })));
  el.querySelectorAll('[data-cert]').forEach(b => b.addEventListener('click', () => {
    if (!confirm('Issue the certificate? It will be signed in your name, valid for 12 months on this machine.')) return;
    busy(b, () => api(`/staff/academy/records/${b.dataset.cert}/certify`, { method: 'POST', body: {} })).then(r => { toast(r.pending ? `Certificate ${r.code} issued — needs a countersignature from another Master Trainer` : `Certificate ${r.code} issued`); ctx.go('#/academy?tab=certificates'); }).catch(() => {});
  }));
}

/* ---------- Certificates ---------- */
async function tCerts(el, ctx) {
  const { me, again } = ctx;
  const { certifications } = await api('/staff/certifications');
  const site = location.origin.replace('//ems.', '//');
  el.innerHTML = `<section class="panel flush"><div class="panel-h" style="padding:18px 20px 4px"><div class="t">${icon('award', 20)}<div><h3>Certificates</h3><p class="small muted">Anyone can check a certificate at <a href="${site}/verify" target="_blank" rel="noopener">${site.replace(/^https?:\/\//, '')}/verify</a>. Only valid certificates allow bookings.</p></div></div></div>
    <table class="t"><thead><tr><th>Trainer</th><th>Machine</th><th>Certificate</th><th>Certified by</th><th>Valid</th><th>Status</th><th></th></tr></thead><tbody>
    ${certifications.map(c => `<tr><td><b>${esc(c.trainer_name)}</b></td><td>${esc(c.machine_name)}</td><td class="small">${c.code ? `<a href="${site}/verify/${esc(c.code)}" target="_blank" rel="noopener">${esc(c.code)}</a><div class="muted">v${esc(c.curriculum_version)} · theory ${c.theory_score}% · ${c.sessions_logged} sessions</div>` : '<span class="muted">Pre-Academy</span>'}</td>
      <td class="small">${esc(c.certifier_name)}<div class="muted">${esc(c.certifier_role)}${c.countersigner_name ? ' · countersigned by ' + esc(c.countersigner_name) : ''}</div></td><td class="small">${fDate(c.issued_on)} to ${fDate(c.valid_until)}</td><td>${CERT_STATUS(c)}</td>
      <td style="white-space:nowrap">${c.code ? `<a class="btn sm quiet" href="${BASE}/api/staff/academy/certificates/${c.id}/pdf">${icon('printer', 15)}PDF</a>` : ''}${c.status === 'pending' && me.master_on.includes(c.machine_type_id) && c.certified_by !== me.id && c.staff_id !== me.id ? `<button class="btn sm gold" data-cs="${c.id}">Countersign</button>` : ''}
        ${c.status !== 'revoked' && (me.role === 'admin' || me.master_on.length) ? `<button class="btn sm quiet" data-revoke="${c.id}">Revoke</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="7">${emptyState('award', 'No certificates yet.')}</td></tr>`}</tbody></table></section>`;
  el.querySelectorAll('[data-cs]').forEach(b => b.addEventListener('click', () => { if (!confirm('Countersign this certificate? You confirm the training record meets the Academy standard.')) return; busy(b, () => api(`/staff/academy/certificates/${b.dataset.cs}/countersign`, { method: 'POST', body: {} })).then(() => { toast('Countersigned — certificate is now valid'); again(); }).catch(() => {}); }));
  el.querySelectorAll('[data-revoke]').forEach(b => b.addEventListener('click', () => { const reason = prompt('Reason for revoking this certificate?'); if (reason === null) return; busy(b, () => api(`/staff/certifications/${b.dataset.revoke}/revoke`, { method: 'POST', body: { reason } })).then(() => { toast('Certificate revoked'); again(); }).catch(() => {}); }));
}

/* ---------- Admissions (external candidates) ---------- */
const CLINIC = location.hostname.startsWith('ems.') ? location.origin.replace('//ems.', '//clinicapp.') : location.origin + '/clinicapp';
const SITE = location.hostname.startsWith('ems.') ? location.origin.replace('//ems.', '//') : location.origin;
const money = n => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const APP_PILL = { submitted: 'warn', interview: 'warn', offered: 'active', enrolled: 'good', completed: 'good', waitlisted: 'closed', rejected: 'closed', withdrawn: 'closed' };
const BATCH_PILL = { draft: 'closed', open: 'good', closed: 'warn', completed: 'closed', cancelled: 'alert' };
const gst = fee => Math.round((fee + 2 * Math.round(fee * 9) / 100) * 100) / 100;
const feePill = a => !a.invoice ? '' : a.paid ? pill('good', 'Fee paid') : a.invoice.status === 'draft' ? pill('warn', 'Bill ready · not paid') : pill('alert', `Due ${money(a.invoice.total - a.invoice.paid)}`);

async function tAdmissions(el, ctx) {
  const d = await api('/staff/academy/admissions');
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  let fBatch = params.get('batch') || '', fStatus = params.get('st') || 'active';
  const draw = () => {
    const list = d.applications.filter(a => (!fBatch || a.batch_id === +fBatch) && (fStatus === 'all' || (fStatus === 'active' ? ['submitted', 'interview', 'offered', 'enrolled'].includes(a.status) : a.status === fStatus)));
    const bCode = id => (d.batches.find(b => b.id === id) || {}).code || '';
    el.innerHTML = `<div class="head" style="margin-bottom:12px"><div><p class="muted" style="margin:0">Applications come from <a href="${SITE}/academy/" target="_blank" rel="noopener">${SITE.replace(/^https?:\/\//, '')}/academy/</a>. Offer a seat → the course-fee bill (fee + 18% GST) appears in the clinic app → once paid, enrol to create the trainee's login.</p></div>
      <div class="acts" style="display:flex;gap:8px">${ctx.me.role === 'admin' ? `<button class="btn ghost" data-terms>${icon('pencil', 16)}Course page text</button>` : ''}<button class="btn gold" data-newbatch>${icon('plus', 16)}New batch</button></div></div>
    <section class="panel flush"><div class="panel-h" style="padding:18px 20px 4px"><div class="t">${icon('calendar-days', 20)}<h3>Batches</h3></div></div>
      <table class="t"><thead><tr><th>Batch</th><th>Dates</th><th>Machine</th><th class="n">Seats</th><th class="n">Fee + GST</th><th>Status</th><th class="n">To review</th><th></th></tr></thead><tbody>
      ${d.batches.map(b => `<tr><td><b>${esc(b.code)}</b><div class="small muted">${esc(b.title)}</div></td><td class="small">${fDate(b.start_date)}${b.end_date ? ' – ' + fDate(b.end_date) : ''}${b.apply_by ? `<div class="muted">apply by ${fDate(b.apply_by)}</div>` : ''}</td>
        <td class="small">${esc(b.machine_name || '—')}</td><td class="n">${b.taken}/${b.seats}</td><td class="n small">${b.fee ? `${money(b.fee_total)}<div class="muted">${money(b.fee)} + GST</div>` : '<span style="color:var(--alert)">Not set</span>'}</td>
        <td>${pill(BATCH_PILL[b.status], b.status[0].toUpperCase() + b.status.slice(1))}</td><td class="n">${b.to_review ? `<b>${b.to_review}</b>` : '—'}</td><td style="white-space:nowrap"><a class="btn sm ghost" href="#/academy?tab=batches&batch=${b.id}">Open</a> <button class="btn sm quiet icon" data-eb="${b.id}" aria-label="Edit batch">${icon('pencil', 16)}</button></td></tr>`).join('') || `<tr><td colspan="8">${emptyState('calendar-days', 'No batches yet. Create one, set the fee and open it for applications.')}</td></tr>`}</tbody></table></section>
    <section class="panel flush" style="margin-top:16px"><div class="panel-h" style="padding:18px 20px 8px;flex-wrap:wrap;gap:10px"><div class="t">${icon('inbox', 20)}<h3>Applications</h3></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${sel('fb', [['', 'All batches']].concat(d.batches.map(b => [b.id, b.code])), fBatch, 'data-fb style="height:38px;width:auto"')}
      ${sel('fs', [['active', 'In progress'], ['submitted', 'New'], ['interview', 'Interview'], ['offered', 'Offered'], ['enrolled', 'Enrolled'], ['completed', 'Certified'], ['waitlisted', 'Waitlisted'], ['rejected', 'Not accepted'], ['withdrawn', 'Withdrawn'], ['all', 'All']], fStatus, 'data-fs style="height:38px;width:auto"')}</div></div>
      <div class="rows">${list.map(a => `<div class="row" data-app="${a.id}" style="cursor:pointer"><span class="avatar">${esc(initials(a.name))}</span><div class="grow"><b>${esc(a.name)}</b><span>${esc(a.app_no)} · ${esc(bCode(a.batch_id))} · ${esc(d.quals[a.qualification] || '')} · ${esc((a.experience || '').split(' — ')[0])} · BLS ${esc(a.bls)} · applied ${fDay(a.created_at)}</span></div>
        <div class="end" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">${feePill(a)}${pill(APP_PILL[a.status], d.statuses[a.status])}</div></div>`).join('') || `<div class="row">${emptyState('inbox', 'No applications here.')}</div>`}</div></section>`;
    el.querySelector('[data-fb]').onchange = e => { fBatch = e.target.value; draw(); };
    el.querySelector('[data-fs]').onchange = e => { fStatus = e.target.value; draw(); };
    el.querySelector('[data-newbatch]').onclick = () => batchModal(null);
    el.querySelectorAll('[data-eb]').forEach(b => b.onclick = () => batchModal(d.batches.find(x => x.id === +b.dataset.eb)));
    el.querySelectorAll('[data-app]').forEach(r => r.onclick = () => appModal(+r.dataset.app));
    el.querySelector('[data-terms]')?.addEventListener('click', () => modal({
      title: 'Course page text', wide: true,
      body: `<form data-f class="stack" style="gap:12px">${field('Entry requirements (one per line)', `<textarea class="in" name="requirements" rows="6">${esc(d.settings.requirements)}</textarea>`)}${field('Fee and refund terms', `<textarea class="in" name="terms" rows="6" maxlength="1500">${esc(d.settings.terms)}</textarea>`, 'shown on the course page; applicants tick that they have read them')}</form>`,
      actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Save</button>`,
      onMount(m, close) { const s = m.querySelector('[data-save]'); s.onclick = () => busy(s, () => api('/staff/academy/admissions/terms', { method: 'PUT', body: formData(m.querySelector('[data-f]')) })).then(() => { close(); toast('Saved'); ctx.again(); }).catch(() => {}); },
    }));
  };
  const batchModal = b => modal({
    title: b ? `Batch ${b.code}` : 'New batch', wide: true,
    body: `<form data-f class="stack" style="gap:12px"><div class="grid2">${field('Code', inp('code', b ? b.code : `EMSA-${today().slice(0, 4)}-`, 'maxlength="30" placeholder="EMSA-2026-12"'))}${field('Title', inp('title', b ? b.title : 'EMS Trainer Programme', 'maxlength="120"'))}</div>
      <div class="grid3">${field('Starts', inp('start_date', b ? b.start_date : '', 'type="date"'))}${field('Ends', inp('end_date', b ? b.end_date || '' : '', 'type="date"'), 'optional')}${field('Applications close', inp('apply_by', b ? b.apply_by || '' : '', 'type="date"'), 'optional')}</div>
      ${field('Schedule', inp('schedule', b ? b.schedule || '' : '', 'maxlength="200" placeholder="e.g. Classroom Mon–Fri 10 am – 4 pm, then supervised sessions over 4 weeks"'))}
      <div class="grid3">${field('Machine', sel('machine_type_id', [['', 'Choose']].concat(d.machines.map(m => [m.id, m.name])), b ? b.machine_type_id : (d.machines[0] || {}).id))}${field('Seats', inp('seats', b ? b.seats : 6, 'type="number" min="1" max="50"'))}${field('Course fee before GST (₹)', inp('fee', b ? b.fee || '' : d.default_fee, 'type="number" min="0" step="1" data-fee'), '18% GST is added on the bill')}</div>
      <p class="small" data-feeinfo></p>
      ${field('Status', sel('status', [['draft', 'Draft — not on the website'], ['open', 'Open for applications'], ['closed', 'Closed to applications'], ['completed', 'Completed'], ['cancelled', 'Cancelled']], b ? b.status : 'draft'))}
      <label class="check"><input type="checkbox" name="internal" ${b && b.internal ? 'checked' : ''}> Internal batch — for our own staff, not listed on the website</label>
      ${b && b.internal ? `<p class="small muted" style="margin:-4px 0 0">Private application link: <b>${esc(location.origin.replace('ems.', ''))}/academy/?batch=${b.id}#apply</b></p>` : ''}
      ${field('Internal notes', inp('notes', b ? b.notes || '' : '', 'maxlength="300"'))}</form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Save batch</button>`,
    onMount(m, close) {
      const fee = m.querySelector('[data-fee]'), info = m.querySelector('[data-feeinfo]');
      const upd = () => { const f = +fee.value || 0; info.innerHTML = f ? `Candidates pay <b>${money(gst(f))}</b> (${money(f)} + CGST ${money(Math.round(f * 9) / 100)} + SGST ${money(Math.round(f * 9) / 100)}).` : '<span class="muted">Set the fee before opening the batch.</span>'; };
      fee.oninput = upd; upd();
      const s = m.querySelector('[data-save]');
      s.onclick = () => busy(s, () => api(b ? `/staff/academy/batches/${b.id}` : '/staff/academy/batches', { method: b ? 'PUT' : 'POST', body: formData(m.querySelector('[data-f]')) })).then(() => { close(); toast('Batch saved'); ctx.again(); }).catch(() => {});
    },
  });
  const credsModal = (r, title) => {
    const login = location.origin + BASE + '/#/staff';
    const msg = `Hello ${r.name.split(' ')[0]}, welcome to the Hasta EMS Academy. Sign in to your course at ${login}\nUsername: ${r.username}\nTemporary password: ${r.password}\nPlease change the password after signing in (Settings).`;
    modal({ title, body: `<p>Share these with the trainee now. The password is not shown again (you can reset it later).</p>
      <div class="panel" style="margin:12px 0;font-family:ui-monospace,monospace;font-size:14px">Sign in: ${esc(login)}<br>Username: <b>${esc(r.username)}</b><br>Password: <b>${esc(r.password)}</b></div>${r.record === false ? '<p class="small" style="color:var(--gold-ink)">The training record opens once the medical lead approves the curriculum (use "Open training record" on the application then).</p>' : ''}`,
      actions: `<button class="btn ghost" data-copy>${icon('copy', 16)}Copy</button><a class="btn gold" href="${esc(wa(r.phone, msg))}" target="_blank" rel="noopener">${icon('message-circle', 16)}Send on WhatsApp</a>`,
      onMount(m) { m.querySelector('[data-copy]').onclick = () => navigator.clipboard.writeText(msg).then(() => toast('Copied')); } });
  };
  const appModal = async id => {
    let x; try { x = await api(`/staff/academy/applications/${id}`); } catch (e) { return toast(e.message, true); }
    const a = x.application, st = a.status;
    const post = (action, body, btn, okMsg) => busy(btn, () => api(`/staff/academy/applications/${id}/${action}`, { method: 'POST', body })).then(r => { toast(okMsg); return r; });
    const docUrl = k => `${BASE}/api/staff/academy/applications/${id}/doc/${k}`;
    const inv = a.invoice;
    modal({
      title: `${a.name} · ${a.app_no}`, wide: true,
      body: `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">${pill(APP_PILL[st], d.statuses[st])}${feePill(a)}${a.offer_expires && st === 'offered' ? pill(a.offer_expires < today() ? 'alert' : 'closed', 'Offer held until ' + fDate(a.offer_expires)) : ''}</div>
      <div class="grid2" style="align-items:start"><div>
        <dl class="small" style="display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;margin:0">
          <dt class="muted">Batch</dt><dd>${esc(a.batch_code)} · starts ${fDate(a.start_date)}</dd>
          <dt class="muted">Mobile</dt><dd><a href="${esc(wa(a.phone, `Hello ${a.name.split(' ')[0]}, this is the Hasta EMS Academy about your application ${a.app_no}.`))}" target="_blank" rel="noopener">${esc(prettyPhone(a.phone))}</a></dd>
          <dt class="muted">Email</dt><dd>${esc(a.email || '')}</dd><dt class="muted">Born</dt><dd>${fDate(a.dob)}${a.gender ? ' · ' + esc(a.gender) : ''}</dd><dt class="muted">City</dt><dd>${esc(a.city || '')}</dd>
          <dt class="muted">Role</dt><dd>${esc(d.quals[a.qualification] || '')}<div>${esc(a.qualification_body || '')}${a.registration_no ? ' · Reg. ' + esc(a.registration_no) : ''}</div></dd>
          <dt class="muted">Experience</dt><dd>${esc(a.experience || '—')}${a.employer ? ' · ' + esc(a.employer) : ''}</dd><dt class="muted">BLS</dt><dd>${esc(a.bls)}</dd>
          ${a.statement ? `<dt class="muted">Why</dt><dd>${esc(a.statement)}</dd>` : ''}${a.how_heard ? `<dt class="muted">Heard via</dt><dd>${esc(a.how_heard)}</dd>` : ''}
          ${a.patient_no ? `<dt class="muted">Clinic record</dt><dd>${esc(a.patient_no)}</dd>` : ''}${a.username ? `<dt class="muted">Login</dt><dd>${esc(a.username)}</dd>` : ''}
        </dl>
        <h4 style="margin:16px 0 6px">Documents</h4>${Object.entries(d.docs).map(([k, l]) => a.docs[k] ? `<div class="small" style="padding:2px 0"><a href="${docUrl(k)}" target="_blank" rel="noopener" style="display:inline-flex;gap:6px;align-items:center">${icon('file-text', 15)}${esc(l.split(' (')[0])}</a></div>` : `<div class="small muted">${esc(l.split(' (')[0])}: not uploaded</div>`).join('')}
      </div><div>
        <h4 style="margin:0 0 6px">Checks</h4><form data-checks class="stack" style="gap:6px">${Object.entries(((d.checks_by_track || {})[(d.batches.find(x => x.id === a.batch_id) || {}).machine_track]) || d.checks).map(([k, l]) => `<label class="check"><input type="checkbox" name="${k}"${a.checks[k] ? ' checked' : ''}${['enrolled', 'completed', 'withdrawn', 'rejected'].includes(st) ? ' disabled' : ''}><span>${esc(l)}${d.offer_checks.includes(k) ? '' : ' <span class="muted">(before practice)</span>'}</span></label>`).join('')}</form>
        ${['enrolled', 'completed', 'withdrawn', 'rejected'].includes(st) ? '' : `<button class="btn sm ghost" data-savechecks style="margin-top:8px">Save checks</button>`}
        ${inv ? `<h4 style="margin:16px 0 6px">Course fee</h4><p class="small" style="margin:0">${inv.no ? esc(inv.no) : 'Draft bill'} · ${money(inv.total)} · paid ${money(inv.paid)}</p><a class="btn sm ghost" style="margin-top:6px" href="${esc(CLINIC + '/#/invoice/' + inv.id)}" target="_blank" rel="noopener">${icon('external-link', 15)}Open bill in the clinic app</a>` : ''}
        <h4 style="margin:16px 0 6px">History</h4><div class="small" style="max-height:180px;overflow:auto">${x.events.map(e => `<div style="padding:3px 0"><b>${fDay(e.at)}</b> ${esc(e.action)}${e.note ? ` — <span class="muted">${esc(e.note)}</span>` : ''}${e.by_name ? ` <span class="muted">(${esc(e.by_name)})</span>` : ''}</div>`).join('')}</div>
      </div></div>
      <form data-act class="stack" style="gap:10px;margin-top:16px;border-top:1px solid var(--line-soft);padding-top:14px">
        ${['submitted', 'waitlisted', 'interview'].includes(st) ? `<div class="grid3">${field('Interview', inp('interview_at', a.interview_at || '', 'type="datetime-local"'))}${field('Offer held until', inp('offer_expires', '', `type="date" min="${today()}"`))}${field('Move to batch', sel('batch_id', [['', '—']].concat(d.batches.filter(b => b.id !== a.batch_id && !['completed', 'cancelled'].includes(b.status)).map(b => [b.id, b.code]))))}</div>` : ''}
        ${st === 'offered' && ctx.me.role === 'admin' && !a.paid ? field('Enrol before payment — reason (admin only)', inp('waive_reason', '', 'maxlength="200" placeholder="Leave blank unless agreed"')) : ''}
        ${field('Note / reason', inp('note', '', 'maxlength="500" placeholder="Added to the history; required to decline or withdraw"'))}</form>`,
      actions: `<button class="btn ghost" data-close>Close</button>
        <button class="btn ghost" data-a="note">Add note</button>
        ${['submitted', 'waitlisted'].includes(st) ? '<button class="btn ghost" data-a="interview">Set interview</button>' : ''}${st === 'interview' ? '<button class="btn ghost" data-a="interview">Change interview</button>' : ''}
        ${['submitted', 'waitlisted', 'interview'].includes(st) ? '<button class="btn ghost" data-a="move">Move batch</button><button class="btn ghost" data-a="reject">Decline</button>' : ''}
        ${['submitted', 'interview', 'offered'].includes(st) ? '<button class="btn ghost" data-a="waitlist">Waitlist</button>' : ''}
        ${['submitted', 'interview', 'waitlisted', 'offered', 'enrolled'].includes(st) ? '<button class="btn ghost" data-a="withdraw">Withdraw</button>' : ''}
        ${['submitted', 'interview', 'waitlisted'].includes(st) ? `<button class="btn gold" data-a="offer">${icon('check', 16)}Offer a seat</button>` : ''}
        ${st === 'offered' ? `<button class="btn gold" data-a="enrol">${icon('user-plus', 16)}Enrol</button>` : ''}
        ${st === 'enrolled' && !a.record_id ? '<button class="btn" data-a="open-record">Open training record</button>' : ''}${st === 'enrolled' ? `<button class="btn ghost" data-a="reset-password">${icon('key-round', 16)}New password</button>` : ''}`,
      onMount(m, close) {
        const f = () => formData(m.querySelector('[data-act]'));
        const reopen = () => { close(); ctx.again().then(() => appModal(id)); };
        m.querySelector('[data-savechecks]')?.addEventListener('click', e => { const c = formData(m.querySelector('[data-checks]')); const checks = Object.fromEntries(Object.keys(d.checks).map(k => [k, !!c[k]])); post('checks', { checks }, e.currentTarget, 'Checks saved').then(reopen).catch(() => {}); });
        m.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
          const k = b.dataset.a, body = f();
          if (k === 'withdraw' && !confirm(st === 'enrolled' ? 'Withdraw this trainee? Their login is switched off and their training record closed. Any refund is handled in the clinic app under the terms.' : 'Withdraw this application?')) return;
          if (k === 'offer') {
            const go = extra => post('offer', { ...body, ...extra }, b, 'Seat offered — the bill is ready in the clinic app').then(reopen).catch(e => {
              if (e.data && e.data.matches) modal({ title: 'Same mobile number in the clinic', body: `<p>${esc(e.message)}</p>${e.data.matches.map(p => `<label class="check"><input type="radio" name="pid" value="${p.id}"><span>${esc(p.name)} · ${esc(p.patient_no)}</span></label>`).join('')}<label class="check"><input type="radio" name="pid" value="new"><span>A different person — create a new clinic record</span></label>`,
                actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Continue</button>`,
                onMount(m2, c2) { m2.querySelector('[data-save]').onclick = () => { const v = (m2.querySelector('[name=pid]:checked') || {}).value; if (!v) return toast('Choose one.', true); c2(); go(v === 'new' ? { new_patient: true } : { patient_id: +v }); }; } });
            });
            return go({});
          }
          if (k === 'enrol' || k === 'reset-password') return post(k, body, b, k === 'enrol' ? 'Enrolled' : 'New password made').then(r => { close(); ctx.again(); credsModal(r, k === 'enrol' ? 'Trainee enrolled' : 'New password'); }).catch(() => {});
          post(k, body, b, 'Saved').then(reopen).catch(() => {});
        });
      },
    });
  };
  draw();
}

/* ---------- Trainee: My course (Academy-only accounts) ---------- */
export async function mountTrainee(app, me) {
  app.innerHTML = `<div class="shell"><aside class="side"><div class="brand"><img src="/img/hasta-emblem.webp" alt="" width="34" height="34"><div><b>Hasta EMS Academy</b><span>My course</span></div></div>
    <nav class="nav" aria-label="Main"><a href="#/" class="on">${icon('graduation-cap', 20)}<span>My course</span></a><a href="#/password" data-pw>${icon('key-round', 20)}<span>Change password</span></a></nav>
    <div class="me"><span class="avatar">${esc(initials(me.name))}</span><div><b>${esc(me.name)}</b><span>Trainee</span></div><button data-logout aria-label="Sign out" title="Sign out">${icon('log-out', 18)}</button></div></aside>
    <div class="mainwrap"><main class="main" id="main"></main></div></div>`;
  const MAIN = app.querySelector('#main');
  app.querySelector('[data-logout]').onclick = async () => { await api('/auth/logout', { method: 'POST', body: {} }); location.hash = ''; location.reload(); };
  app.querySelector('[data-pw]').onclick = e => { e.preventDefault(); modal({
    title: 'Change your password', body: `<form data-f class="stack" style="gap:12px">${field('Current password', inp('current', '', 'type="password" autocomplete="current-password"'))}${field('New password', inp('next', '', 'type="password" autocomplete="new-password" minlength="8"'), 'at least 8 characters')}</form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Save</button>`,
    onMount(m, close) { const s = m.querySelector('[data-save]'); s.onclick = () => busy(s, () => api('/me/secret', { method: 'POST', body: formData(m.querySelector('[data-f]')) })).then(() => { close(); toast('Password changed'); }).catch(() => {}); } }); };
  const render = async () => {
    MAIN.innerHTML = '<div class="boot" style="min-height:50vh"><img src="/img/hasta-emblem.webp" alt="" width="44" height="44"></div>';
    let d; try { d = await api('/staff/academy/my'); } catch (e) { MAIN.innerHTML = `<div class="panel"><p class="err">${esc(e.message)}</p></div>`; return; }
    const a = d.application, mName = () => a && a.machine_name || 'EMS';
    MAIN.innerHTML = `<div class="head"><div><h1>Welcome, ${esc(me.name.split(' ')[0])}</h1><p>${a ? `${esc(a.title)} · batch ${esc(a.code)} · ${fDate(a.start_date)}${a.end_date ? ' – ' + fDate(a.end_date) : ''}${a.machine_name ? ' · ' + esc(a.machine_name) : ''}` : 'Hasta EMS Academy'}</p>${a && a.schedule ? `<p class="small muted">${esc(a.schedule)}</p>` : ''}</div></div>
      <section class="panel"><div class="panel-h"><div class="t">${icon('clipboard-check', 20)}<h3>My progress</h3></div></div>
        ${d.records.length ? `<div class="rows">${d.records.map(x => recordRow(x, mName, true)).join('')}</div>` : '<p class="muted">Your training record opens on your first day. Ask your Master Trainer if it does not appear.</p>'}
        <ul class="small muted" style="margin:12px 0 0;padding-left:18px;line-height:1.7"><li>Theory test: ${d.rules.questions} questions, pass mark ${d.rules.pass_mark}%, ${d.rules.max_attempts} attempts. Take it when your Master Trainer says you are ready.</li><li>${d.rules.supervised} supervised sessions with Hasta clients, including ${d.rules.first_sessions} first sessions — logged by your Master Trainer.</li><li>Practical assessment: every checklist item must pass.</li></ul>
        ${d.gate && (d.gate.modules.length || !d.gate.attendanceOk || !d.gate.bls) ? `<div class="small" style="margin-top:10px;padding:10px 12px;background:var(--soft,#f3f6f5);border-radius:8px"><b>Still needed:</b> ${[d.gate.modules.length ? `modules ${d.gate.modules.join(', ')} signed off (before the test)` : '', !d.gate.attendanceOk ? `attendance of ${d.min_attendance}% — yours is ${d.gate.attendance.pct}% (before the test)` : '', !d.gate.bls ? 'a verified BLS certificate (before supervised sessions)' : ''].filter(Boolean).join(' · ')}</div>` : ''}</section>
      <div class="grid2" style="align-items:start;margin-top:16px">
      <section class="panel"><div class="panel-h"><div class="t">${icon('calendar-days', 20)}<h3>Timetable and attendance</h3></div>${d.attendance && d.attendance.pct !== null ? pill(d.attendance.pct >= d.min_attendance ? 'good' : 'alert', `Attendance ${d.attendance.pct}%`) : ''}</div>
        ${(d.timetable || []).length ? `<div class="rows">${d.timetable.map(t => `<div class="row"><span class="time">${t.day_date.slice(8)}/${t.day_date.slice(5, 7)}</span><div class="grow"><b>${fDate(t.day_date)}${t.start_time ? ' · ' + t.start_time + (t.end_time ? '–' + t.end_time : '') : ''}</b><span>${[t.modules.length ? 'Modules ' + t.modules.join(', ') : '', t.trainer_name ? esc(t.trainer_name) : '', t.topic ? esc(t.topic) : ''].filter(Boolean).join(' · ')}</span></div>${t.mark ? pill(ATT_P[t.mark], ATT_L[t.mark]) : t.day_date > today() ? '<span class="small muted">Upcoming</span>' : ''}</div>`).join('')}</div>` : '<p class="muted">The timetable will appear here.</p>'}</section>
      <section class="panel"><div class="panel-h"><div class="t">${icon('shield-check', 20)}<h3>BLS certificate</h3></div>${d.bls ? pill(d.bls.status === 'verified' ? 'good' : d.bls.status === 'pending' ? 'warn' : d.bls.status === 'rejected' ? 'alert' : 'closed', { verified: 'Verified', pending: 'Being checked', rejected: 'Not accepted' }[d.bls.status] || 'Not uploaded') : ''}</div>
        ${d.bls && d.bls.status === 'verified' ? `<p class="muted">Verified, valid until ${fDate(d.bls.expiry)}.</p>` : `<p class="small">A valid Basic Life Support (BLS / CPR) certificate is needed before your supervised sessions with clients.${d.bls && d.bls.status === 'rejected' ? ' Your last upload was not accepted — please upload a clearer or valid certificate.' : ''}</p>
        ${d.bls && d.bls.status === 'pending' ? '<p class="muted small">We are checking the certificate you uploaded.</p>' : `<form data-bls class="stack" style="gap:10px">${field('Valid until', inp('expiry', '', `type="date" min="${today()}"`))}${field('Certificate (PDF, JPG or PNG, up to 5 MB)', '<input class="in" type="file" name="file" accept=".pdf,.jpg,.jpeg,.png">')}<button class="btn" type="submit">Upload</button></form>`}`}</section></div>
      ${d.feedback && (d.feedback.open || d.feedback.done) ? `<section class="panel" style="margin-top:16px"><div class="panel-h"><div class="t">${icon('message-circle', 20)}<h3>Course feedback</h3></div></div>${d.feedback.done ? '<p class="muted">Thank you for your feedback.</p>' : `<form data-fb class="stack" style="gap:10px"><p class="small muted" style="margin:0">Rate each from 1 (poor) to 5 (excellent).</p>
        ${Object.entries(d.feedback.labels).map(([k, l]) => `<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><span>${esc(l)}</span><div style="display:flex;gap:10px">${[1, 2, 3, 4, 5].map(n => `<label class="check" style="gap:3px"><input type="radio" name="${k}" value="${n}"><span>${n}</span></label>`).join('')}</div></div>`).join('')}
        ${field('How likely are you to recommend this course to a colleague? (0–10)', inp('recommend', '', 'type="number" min="0" max="10"'))}${field('What was best?', '<textarea class="in" name="best" rows="2" maxlength="600"></textarea>')}${field('What should we improve?', '<textarea class="in" name="improve" rows="2" maxlength="600"></textarea>')}<button class="btn" type="submit">Send feedback</button></form>`}</section>` : ''}
      ${d.certificates.length ? `<section class="panel" style="margin-top:16px"><div class="panel-h"><div class="t">${icon('award', 20)}<h3>My certificates</h3></div></div><div class="rows">${d.certificates.map(c => `<div class="row"><div class="grow"><b>${esc(c.machine_name)}</b><span>${esc(c.code)} · valid ${fDate(c.issued_on)} to ${fDate(c.valid_until)}</span></div>${CERT_STATUS(c)}<a class="btn sm ghost" href="${BASE}/api/staff/academy/certificates/${c.id}/pdf">${icon('printer', 15)}PDF</a></div>`).join('')}</div></section>` : ''}
      <section class="panel flush" style="margin-top:16px"><div class="panel-h" style="padding:18px 20px 4px"><div class="t">${icon('book-open', 20)}<h3>Course modules${d.curriculum ? ' · v' + esc(d.curriculum.version) : ''}</h3></div></div>
        ${d.curriculum ? `<div class="rows">${d.curriculum.modules.map(mo => { const mats = d.materials.filter(x => x.module_no === mo.no); return `<div class="row" style="align-items:flex-start"><span class="time">${mo.no}</span><div class="grow"><b>${esc(mo.title)}</b><span class="small">${esc(mo.content)}</span>
          <span class="small muted">${esc(mo.hours)}${/^\d+$/.test(mo.hours) ? (mo.hours === '1' ? ' hour' : ' hours') : ''} · assessed by ${esc(mo.assessed)}${(() => { const sg = (d.signed || []).find(x => x.module_no === mo.no); return sg ? ` · <b style="color:var(--good,#2e7d5b)">✓ signed off by ${esc(sg.signed_name)}</b>` : ''; })()}</span>${mats.map(x => `<div class="small"><a href="${esc(x.kind === 'file' ? fileUrl(x.file_key) : x.url)}" target="_blank" rel="noopener" style="display:inline-flex;gap:6px;align-items:center">${icon(x.kind === 'file' ? 'file-text' : 'external-link', 14)}${esc(x.title)}</a></div>`).join('')}</div></div>`; }).join('')}</div>`
          : '<p class="muted" style="padding:0 20px 18px">The course materials appear here once the curriculum is approved.</p>'}
        <p class="small muted" style="padding:0 20px 18px">Course handbook: <a href="/ems/academy/Hasta-EMS-Trainer-Curriculum-v1.1.pdf" target="_blank" rel="noopener">Hasta EMS Trainer Curriculum (PDF)</a></p></section>`;
    MAIN.querySelectorAll('[data-take]').forEach(b => b.addEventListener('click', () => takeTest(+b.dataset.take, render)));
    MAIN.querySelector('[data-bls]')?.addEventListener('submit', async e => {
      e.preventDefault(); const f = e.currentTarget, file = f.file.files[0], btn = f.querySelector('button');
      if (!f.expiry.value) return toast('Enter the expiry date.', true);
      if (!file) return toast('Choose the certificate file.', true);
      if (file.size > 5 * 1024 * 1024) return toast('The file must be under 5 MB.', true);
      btn.disabled = true;
      try { const r = await fetch(`${BASE}/api/staff/academy/my/bls?expiry=${encodeURIComponent(f.expiry.value)}`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file }); const j = await r.json(); if (!j.ok) throw new Error(j.error || 'Upload failed'); toast('Uploaded — we will check it'); render(); }
      catch (err) { toast(err.message, true); btn.disabled = false; }
    });
    MAIN.querySelector('[data-fb]')?.addEventListener('submit', e => { e.preventDefault(); const btn = e.currentTarget.querySelector('button'); busy(btn, () => api('/staff/academy/my/feedback', { method: 'POST', body: formData(e.currentTarget) })).then(() => { toast('Thank you!'); render(); }).catch(() => {}); });
  };
  render();
}

/* ---------- Batches: running a batch after admission ---------- */
const ATT_L = { present: 'Present', late: 'Late', absent: 'Absent', excused: 'Excused' };
const ATT_P = { present: 'good', late: 'warn', absent: 'alert', excused: 'closed' };
const dmy = d => d ? d.split('-').reverse().join('/') : '';
const TEMPLATES = {
  start: ['Course start reminder', (n, b) => `Hello ${n}, a reminder that the Hasta EMS Trainer Programme (batch ${b.code}) starts on ${fDate(b.start_date)}${b.schedule ? ' — ' + b.schedule : ''}. Venue: Hasta Wellness, Technopark Phase 3 Service Road, Kazhakkoottam. Please bring a photo ID and wear comfortable clothes. See you there!`],
  day: ['Next teaching day', (n, b, x) => { const d = x.days.find(d => d.day_date >= today()); return `Hello ${n}, your next Academy day is ${d ? fDate(d.day_date) + (d.start_time ? ' at ' + d.start_time : '') + (d.modules.length ? ', modules ' + d.modules.join(', ') : '') : 'to be confirmed'}. Please be on time.`; }],
  bls: ['BLS certificate reminder', n => `Hello ${n}, please upload your valid BLS / CPR certificate in your Academy account (My course → BLS certificate). We need it verified before you can start supervised sessions with clients.`],
  test: ['Theory test ready', n => `Hello ${n}, your modules are signed off — you can now take the theory test in your Academy account (My course). 40 questions, pass mark 80%, up to 3 attempts. All the best!`],
  sessions: ['Supervised sessions pending', (n, b, x, t) => `Hello ${n}, you have completed ${t.record ? t.record.logs.count : 0} of ${t.record ? t.record.logs.need : 10} supervised sessions. Please contact the clinic to book your remaining sessions with your Master Trainer.`],
  feedback: ['Feedback request', n => `Hello ${n}, thank you for training with the Hasta EMS Academy. Please take two minutes to share your feedback in your Academy account (My course → Course feedback).`],
  custom: ['Custom message', n => `Hello ${n}, `],
};

async function tBatches(el, ctx) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const id = +params.get('batch');
  if (id) return batchPage(el, ctx, id, params.get('view') || 'roster');
  const d = await api('/staff/academy/batches');
  el.innerHTML = `<section class="panel flush"><div class="rows">${d.batches.map(b => `<a class="row" href="#/academy?tab=batches&batch=${b.id}"><span class="avatar">${icon('calendar-days', 18)}</span><div class="grow"><b>${esc(b.code)} · ${esc(b.title)}${b.internal ? ' <small class="muted">· internal</small>' : ''}</b><span>${fDate(b.start_date)}${b.end_date ? ' – ' + fDate(b.end_date) : ''} · ${esc(b.machine_name || 'machine not set')} · ${b.taken}/${b.seats} seats</span></div><div class="end">${pill(BATCH_PILL[b.status], b.status[0].toUpperCase() + b.status.slice(1))}</div></a>`).join('') || `<div class="row">${emptyState('calendar-days', d.can_manage ? 'No batches yet. Create one in Admissions.' : 'No batches on a machine you are a Master Trainer for.')}</div>`}</div></section>`;
}

async function batchPage(el, ctx, id, view) {
  let d; try { d = await api(`/staff/academy/batches/${id}`); } catch (e) { el.innerHTML = `<div class="panel"><p class="err">${esc(e.message)}</p></div>`; return; }
  const b = d.batch, active = d.roster.filter(t => ['enrolled', 'completed'].includes(t.status));
  const reload = v => { location.hash = `#/academy?tab=batches&batch=${id}&view=${v || view}`; };
  const refresh = () => batchPage(el, ctx, id, view);
  const VIEWS = [['roster', 'users', 'Roster'], ['timetable', 'calendar-days', 'Timetable & attendance'], ['modules', 'list-checks', 'Modules'], ['feedback', 'message-circle', 'Feedback']];
  el.innerHTML = `<div class="head" style="margin-bottom:10px"><div><p class="small" style="margin:0"><a href="#/academy?tab=batches">← All batches</a></p><h2 style="margin:4px 0">${esc(b.code)} · ${esc(b.title)}</h2>
      <p class="muted" style="margin:0">${fDate(b.start_date)}${b.end_date ? ' – ' + fDate(b.end_date) : ''} · ${esc(b.machine_name || 'machine not set')} · lead trainer: <b>${esc(b.lead_name || 'not set')}</b> · minimum attendance ${b.min_attendance}% · ${pill(BATCH_PILL[b.status], b.status)}</p></div>
    <div class="acts" style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn ghost" href="${BASE}/api/staff/academy/batches/${id}/report" target="_blank" rel="noopener">${icon('printer', 16)}Batch report</a>
      ${d.can_manage && b.internal && b.status !== 'completed' ? `<button class="btn" data-addstaff>${icon('user-plus', 16)}Add staff member</button>` : ''}${d.can_manage ? `<button class="btn ghost" data-msg>${icon('message-circle', 16)}Message</button><button class="btn ghost" data-set>${icon('pencil', 16)}Settings</button>${b.status !== 'completed' ? `<button class="btn gold" data-close-batch>${icon('check', 16)}Close batch</button>` : ''}` : ''}</div></div>
    ${b.status === 'completed' ? `<p class="panel small" style="margin:0 0 12px">Closed ${fDay(b.completed_at)} by ${esc(b.completed_by)}${b.completion_note ? ' — ' + esc(b.completion_note) : ''}</p>` : ''}
    <nav class="tabs" style="margin-bottom:12px">${VIEWS.map(([k, ic, l]) => `<button data-view="${k}" class="${k === view ? 'on' : ''}">${icon(ic, 16)}${l}</button>`).join('')}</nav><div data-v></div>`;
  el.querySelectorAll('[data-view]').forEach(x => x.onclick = () => reload(x.dataset.view));
  const V = el.querySelector('[data-v]');

  if (view === 'roster') {
    const flagged = d.roster.filter(t => t.flags.length && t.status !== 'withdrawn').length;
    V.innerHTML = `${flagged ? `<p class="small" style="margin:0 0 10px;color:var(--gold-ink)">${icon('alert-triangle', 15)} ${flagged} trainee${flagged > 1 ? 's need' : ' needs'} attention — see the notes under each name.</p>` : ''}
    <section class="panel flush" style="overflow:auto"><table class="t"><thead><tr><th>Trainee</th><th>Fee</th><th>BLS</th><th class="n">Attendance</th><th class="n">Modules</th><th>Theory test</th><th class="n">Sessions</th><th>Practical</th><th>Certificate</th></tr></thead><tbody>
    ${d.roster.map(t => { const r = t.record, gone = t.status === 'withdrawn'; return `<tr style="${gone ? 'opacity:.5' : ''}"><td><b>${esc(t.name)}</b><div class="small muted">${esc(t.app_no)} · ${esc(t.status)} · <a href="${esc(wa(t.phone, `Hello ${t.name.split(' ')[0]}, `))}" target="_blank" rel="noopener">${esc(prettyPhone(t.phone))}</a></div>${t.flags.length && !gone ? `<div class="small" style="color:var(--gold-ink);max-width:340px">${t.flags.map(esc).join(' · ')}</div>` : ''}</td>
      <td>${!t.fee ? '—' : t.fee.status === 'final' && t.fee.due <= 0 ? pill('good', 'Paid') : pill('alert', t.fee.status === 'draft' ? 'Not billed' : 'Due ' + money(t.fee.due))}</td>
      <td>${t.bls_status === 'verified' ? pill('good', 'Verified') : t.bls_status === 'pending' ? `${pill('warn', 'To check')}${d.can_manage ? ` <button class="btn sm ghost" data-bls="${t.id}">Check</button>` : ''}` : t.bls_status === 'rejected' ? pill('alert', 'Rejected') : pill('closed', t.bls_doc ? 'Uploaded' : 'None')}${t.bls_doc && d.can_manage && t.bls_status !== 'pending' && t.bls_status !== 'verified' ? ` <button class="btn sm ghost" data-bls="${t.id}">Check</button>` : ''}</td>
      <td class="n">${t.attendance.pct === null ? '—' : `<b style="color:${t.attendance.pct < b.min_attendance ? 'var(--alert)' : 'inherit'}">${t.attendance.pct}%</b><div class="small muted">${t.attendance.attended}/${t.attendance.held - t.attendance.unmarked}</div>`}</td>
      <td class="n">${r ? `${t.modules.length}/${d.taught}` : '—'}</td>
      <td>${!r ? '—' : r.test.done ? pill('good', `Passed ${r.test.score}%`) : r.test.attempts ? pill(r.status === 'retraining' ? 'alert' : 'warn', `${r.test.score}% · ${r.test.attempts}/3`) : '<span class="small muted">Not taken</span>'}</td>
      <td class="n">${r ? `${r.logs.count}/${r.logs.need}<div class="small muted">${r.logs.first}/${r.logs.need_first} first</div>` : '—'}</td>
      <td>${!r ? '—' : r.practical.done ? pill('good', 'Passed') : r.practical.tried ? pill('alert', 'Not passed') : '<span class="small muted">Not done</span>'}</td>
      <td>${t.certificate && t.certificate.code ? `${CERT_STATUS(t.certificate)}<div class="small muted">${esc(t.certificate.code)}</div>` : r && r.ready ? pill('active', 'Ready to certify') : '—'}</td></tr>`; }).join('') || `<tr><td colspan="9">${emptyState('users', 'No one offered or enrolled yet.')}</td></tr>`}</tbody></table></section>
    <p class="small muted">Supervised sessions, the practical and certification are recorded in Academy → Trainees. The theory test opens for a trainee once modules 1–${d.taught} are signed off and attendance is at least ${b.min_attendance}%; supervised sessions need a verified BLS certificate.</p>`;
    V.querySelectorAll('[data-bls]').forEach(x => x.onclick = () => { const t = d.roster.find(t => t.id === +x.dataset.bls); modal({
      title: `BLS certificate · ${t.name}`, body: `<p><a class="btn sm ghost" href="${BASE}/api/staff/academy/applications/${t.id}/doc/bls" target="_blank" rel="noopener">${icon('file-text', 15)}Open the certificate</a></p><form data-f class="stack" style="gap:12px">${field('Valid until', inp('expiry', '', `type="date" min="${today()}"`), 'as printed on the certificate')}${field('If not accepted — reason (the trainee sees it)', inp('note', '', 'maxlength="300"'))}</form>`,
      actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn ghost" data-no>Not accepted</button><button class="btn gold" data-yes>Verify</button>`,
      onMount(m, close) { const go = (dec, btn) => busy(btn, () => api(`/staff/academy/applications/${t.id}/bls`, { method: 'POST', body: { ...formData(m.querySelector('[data-f]')), decision: dec } })).then(() => { close(); toast('Saved'); refresh(); }).catch(() => {}); m.querySelector('[data-yes]').onclick = e => go('verify', e.currentTarget); m.querySelector('[data-no]').onclick = e => go('reject', e.currentTarget); } }); });
  }

  if (view === 'timetable') {
    const trainerOpts = [['', '—']].concat(d.trainers.map(t => [t.id, t.name]));
    V.innerHTML = `${d.can_manage ? `<div style="display:flex;gap:8px;margin-bottom:10px"><button class="btn gold" data-addday>${icon('plus', 16)}Add a day</button><button class="btn ghost" data-adddays>${icon('calendar-days', 16)}Add several days</button></div>` : ''}
    <section class="panel flush"><div class="rows">${d.days.map(day => { const n = active.length, marked = Object.keys(day.marks).length, here = Object.values(day.marks).filter(s => s === 'present' || s === 'late').length, past = day.day_date <= today(); return `<div class="row" style="align-items:flex-start"><span class="time">${dmy(day.day_date).slice(0, 5)}</span><div class="grow"><b>${fDate(day.day_date)}${day.start_time ? ` · ${day.start_time}${day.end_time ? '–' + day.end_time : ''}` : ''}</b>
      <span>${day.modules.length ? 'Modules ' + day.modules.map(n => `${n}${(d.modules.find(m => m.no === n) || {}).title ? ' ' + esc(d.modules.find(m => m.no === n).title) : ''}`).join('; ') : 'No modules set'}${day.trainer_name ? ' · ' + esc(day.trainer_name) : ''}${day.topic ? ' · ' + esc(day.topic) : ''}</span>
      ${past ? `<span class="small ${marked < n ? '' : 'muted'}" style="${marked < n ? 'color:var(--gold-ink)' : ''}">${marked ? `${here} of ${n} attended` : ''}${marked < n ? `${marked ? ' · ' : ''}${n - marked} not marked` : ''}</span>` : ''}</div>
      <div class="end" style="gap:6px">${past && d.can_teach && n ? `<button class="btn sm${marked < n ? ' gold' : ' ghost'}" data-att="${day.id}">Attendance</button>` : ''}${d.can_manage ? `<button class="btn sm quiet icon" data-ed="${day.id}" aria-label="Edit">${icon('pencil', 15)}</button><button class="btn sm quiet icon" data-del="${day.id}" aria-label="Delete">${icon('trash-2', 15)}</button>` : ''}</div></div>`; }).join('') || `<div class="row">${emptyState('calendar-days', 'No teaching days yet. Add the timetable so attendance can be taken.')}</div>`}</div></section>`;
    const modChecks = sel => `<div style="display:flex;flex-wrap:wrap;gap:6px 14px">${d.modules.map(m => `<label class="check"><input type="checkbox" name="mod" value="${m.no}"${sel.includes(m.no) ? ' checked' : ''}><span>${m.no}. ${esc(m.title)}</span></label>`).join('')}</div>`;
    const dayModal = day => modal({
      title: day ? `Teaching day ${fDate(day.day_date)}` : 'Add a teaching day', wide: true,
      body: `<form data-f class="stack" style="gap:12px"><div class="grid3">${field('Date', inp('day_date', day ? day.day_date : (d.days.length ? '' : b.start_date), `type="date" min="${b.start_date}"${b.end_date ? ` max="${b.end_date}"` : ''}`))}${field('Starts', inp('start_time', day ? day.start_time || '' : '10:00', 'type="time"'))}${field('Ends', inp('end_time', day ? day.end_time || '' : '16:00', 'type="time"'))}</div>
        ${field('Trainer', sel('trainer_id', trainerOpts, day ? day.trainer_id : b.lead_trainer_id))}${field('Modules taught', modChecks(day ? day.modules : []))}${field('Topic / notes', inp('topic', day ? day.topic || '' : '', 'maxlength="160"'))}</form>`,
      actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Save</button>`,
      onMount(m, close) { const s = m.querySelector('[data-save]'); s.onclick = () => { const f = formData(m.querySelector('[data-f]')); f.modules = [...m.querySelectorAll('[name=mod]:checked')].map(x => +x.value); busy(s, () => api(day ? `/staff/academy/batches/${id}/days/${day.id}` : `/staff/academy/batches/${id}/days`, { method: day ? 'PUT' : 'POST', body: f })).then(() => { close(); toast('Saved'); refresh(); }).catch(() => {}); }; },
    });
    V.querySelector('[data-addday]')?.addEventListener('click', () => dayModal(null));
    V.querySelector('[data-adddays]')?.addEventListener('click', () => modal({
      title: 'Add several teaching days', body: `<form data-f class="stack" style="gap:12px"><div class="grid2">${field('From', inp('from', b.start_date, 'type="date"'))}${field('To', inp('to', b.end_date || '', 'type="date"'))}</div>
        <div style="display:flex;gap:12px;flex-wrap:wrap">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((w, i) => `<label class="check"><input type="checkbox" name="wd" value="${i}"${i >= 1 && i <= 5 ? ' checked' : ''}><span>${w}</span></label>`).join('')}</div>
        <div class="grid3">${field('Starts', inp('start_time', '10:00', 'type="time"'))}${field('Ends', inp('end_time', '16:00', 'type="time"'))}${field('Trainer', sel('trainer_id', trainerOpts, b.lead_trainer_id))}</div><p class="small muted">Set the modules for each day afterwards with the pencil.</p></form>`,
      actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Add days</button>`,
      onMount(m, close) { const s = m.querySelector('[data-save]'); s.onclick = () => busy(s, async () => {
        const f = formData(m.querySelector('[data-f]')), wds = [...m.querySelectorAll('[name=wd]:checked')].map(x => +x.value);
        if (!f.from || !f.to || f.to < f.from) throw (toast('Choose the dates.', true), new Error('dates'));
        const have = new Set(d.days.map(x => x.day_date)); let n = 0;
        for (let t = new Date(f.from + 'T00:00:00Z'); t <= new Date(f.to + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 1)) {
          const ds = t.toISOString().slice(0, 10);
          if (!wds.includes(t.getUTCDay()) || have.has(ds)) continue;
          await api(`/staff/academy/batches/${id}/days`, { method: 'POST', body: { day_date: ds, start_time: f.start_time, end_time: f.end_time, trainer_id: f.trainer_id, modules: [] } }); n++;
        }
        return n; }).then(n => { close(); toast(`${n} day${n === 1 ? '' : 's'} added`); refresh(); }).catch(() => {}); } }));
    V.querySelectorAll('[data-ed]').forEach(x => x.onclick = () => dayModal(d.days.find(y => y.id === +x.dataset.ed)));
    V.querySelectorAll('[data-del]').forEach(x => x.onclick = () => { if (confirm('Delete this teaching day?')) api(`/staff/academy/batches/${id}/days/${x.dataset.del}`, { method: 'DELETE', body: {} }).then(() => { toast('Deleted'); refresh(); }).catch(e => toast(e.message, true)); });
    V.querySelectorAll('[data-att]').forEach(x => x.onclick = () => { const day = d.days.find(y => y.id === +x.dataset.att); modal({
      title: `Attendance · ${fDate(day.day_date)}`, body: `<form data-f class="stack" style="gap:8px">${active.map(t => `<div style="display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap"><b>${esc(t.name)}</b><div class="seg" style="display:flex;gap:4px">${Object.entries(ATT_L).map(([k, l]) => `<label class="check" style="gap:4px"><input type="radio" name="a${t.id}" value="${k}"${(day.marks[t.id] || (Object.keys(day.marks).length ? '' : 'present')) === k ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></div>`).join('')}</form>`,
      actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Save attendance</button>`,
      onMount(m, close) { const s = m.querySelector('[data-save]'); s.onclick = () => { const marks = {}; for (const t of active) { const c = m.querySelector(`[name=a${t.id}]:checked`); if (c) marks[t.id] = c.value; } busy(s, () => api(`/staff/academy/batches/${id}/days/${day.id}/attendance`, { method: 'POST', body: { marks } })).then(() => { close(); toast('Attendance saved'); refresh(); }).catch(() => {}); }; } }); });
  }

  if (view === 'modules') {
    const withRec = active.filter(t => t.record);
    const taughtBy = n => d.days.filter(x => x.modules.includes(n) && x.day_date <= today()).length;
    V.innerHTML = `<p class="small muted" style="margin:0 0 10px">${d.can_sign ? 'Tick a module once the trainee has been taught it and you are satisfied they understand it. Signed modules show on the trainee’s My course page.' : 'Only a Master Trainer qualified for this machine can sign off modules.'} Module 11 (supervised practice) is the session log in Academy → Trainees.</p>
    <section class="panel flush" style="overflow:auto"><table class="t"><thead><tr><th>Trainee</th>${d.modules.filter(m => m.no <= d.taught).map(m => `<th class="n" title="${esc(m.title)}">${m.no}${taughtBy(m.no) ? '' : '<div class="small muted" style="font-weight:400">not yet</div>'}</th>`).join('')}<th class="n">Done</th>${d.can_sign ? '<th></th>' : ''}</tr></thead><tbody>
    ${withRec.map(t => `<tr><td><b>${esc(t.name)}</b></td>${d.modules.filter(m => m.no <= d.taught).map(m => { const s = t.modules.find(x => x.module_no === m.no); return `<td class="n"><input type="checkbox" data-sign="${t.id}:${m.no}"${s ? ' checked' : ''}${d.can_sign && t.status === 'enrolled' ? '' : ' disabled'} title="${s ? esc(`Signed by ${s.signed_name}, ${fDay(s.signed_at)}`) : esc(m.title)}" style="width:18px;height:18px"></td>`; }).join('')}<td class="n"><b>${t.modules.length}/${d.taught}</b></td>${d.can_sign ? `<td>${t.status === 'enrolled' && t.modules.length < d.taught ? `<button class="btn sm ghost" data-signtaught="${t.id}">Sign all taught</button>` : ''}</td>` : ''}</tr>`).join('') || `<tr><td colspan="13">${emptyState('list-checks', 'No enrolled trainees with an open training record.')}</td></tr>`}</tbody></table></section>
    <div class="small muted" style="margin-top:8px">${d.modules.filter(m => m.no <= d.taught).map(m => `${m.no}. ${esc(m.title)}`).join(' · ')}</div>`;
    V.querySelectorAll('[data-sign]').forEach(c => c.onchange = () => { const [aid, no] = c.dataset.sign.split(':').map(Number); api(`/staff/academy/batches/${id}/modules`, { method: 'POST', body: { application_id: aid, module_no: no, done: c.checked } }).then(() => toast(c.checked ? 'Signed off' : 'Sign-off removed')).catch(e => { c.checked = !c.checked; toast(e.message, true); }); });
    V.querySelectorAll('[data-signtaught]').forEach(x => x.onclick = () => { const t = active.find(t => t.id === +x.dataset.signtaught); const mods = d.modules.filter(m => m.no <= d.taught && taughtBy(m.no) && !t.modules.some(s => s.module_no === m.no)).map(m => m.no);
      if (!mods.length) return toast('No taught modules left to sign for this trainee.', true);
      if (!confirm(`Sign off modules ${mods.join(', ')} for ${t.name}?`)) return;
      busy(x, () => api(`/staff/academy/batches/${id}/modules`, { method: 'POST', body: { application_id: t.id, modules: mods, done: true } })).then(() => { toast('Signed off'); refresh(); }).catch(() => {}); });
  }

  if (view === 'feedback') {
    const f = d.feedback;
    V.innerHTML = `<div class="grid2" style="align-items:start"><section class="panel"><div class="panel-h"><div class="t">${icon('award', 20)}<h3>Scores (${f.count} of ${active.length})</h3></div></div>
      ${f.count ? `<dl style="display:grid;grid-template-columns:1fr auto;gap:6px 14px;margin:0">${Object.entries(f.labels).map(([k, l]) => `<dt>${esc(l)}</dt><dd style="margin:0"><b>${f.averages[k] ?? '—'}</b> / 5</dd>`).join('')}${f.recommend !== null ? `<dt>Would recommend</dt><dd style="margin:0"><b>${f.recommend}</b> / 10</dd>` : ''}</dl>` : '<p class="muted">No feedback yet. It opens for each trainee after they pass the theory test, or when the course ends.</p>'}
      ${active.filter(t => !t.feedback).length && f.count ? `<p class="small muted">Not yet: ${active.filter(t => !t.feedback).map(t => esc(t.name)).join(', ')}</p>` : ''}</section>
      <section class="panel"><div class="panel-h"><div class="t">${icon('message-circle', 20)}<h3>Comments</h3></div></div>${f.comments.filter(c => c.best || c.improve).map(c => `<div style="padding:8px 0;border-bottom:1px solid var(--line-soft)"><b>${esc(c.name)}</b>${c.recommend !== null ? ` <span class="small muted">· ${c.recommend}/10</span>` : ''}${c.best ? `<div class="small"><b>Best:</b> ${esc(c.best)}</div>` : ''}${c.improve ? `<div class="small"><b>Improve:</b> ${esc(c.improve)}</div>` : ''}</div>`).join('') || '<p class="muted">No comments yet.</p>'}</section></div>`;
  }

  el.querySelector('[data-set]')?.addEventListener('click', () => modal({
    title: 'Batch settings', body: `<form data-f class="stack" style="gap:12px">${field('Lead Master Trainer', sel('lead_trainer_id', [['', '—']].concat(d.trainers.map(t => [t.id, t.name])), b.lead_trainer_id), d.trainers.length ? 'Master Trainers qualified on this machine' : 'No Master Trainer is qualified on this machine yet')}${field('Minimum attendance for the theory test (%)', inp('min_attendance', b.min_attendance, 'type="number" min="50" max="100"'))}</form><p class="small muted">Dates, seats, fee and status: Admissions → batch pencil.</p>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>Save</button>`,
    onMount(m, close) { const s = m.querySelector('[data-save]'); s.onclick = () => busy(s, () => api(`/staff/academy/batches/${id}/run`, { method: 'PUT', body: formData(m.querySelector('[data-f]')) })).then(() => { close(); toast('Saved'); refresh(); }).catch(() => {}); } }));
  el.querySelector('[data-close-batch]')?.addEventListener('click', () => { const open = d.roster.filter(t => ['offered', 'enrolled'].includes(t.status)); modal({
    title: `Close batch ${b.code}`, body: `${open.length ? `<p>${open.length} trainee${open.length > 1 ? 's are' : ' is'} not certified or withdrawn yet: <b>${open.map(t => esc(t.name)).join(', ')}</b>. Their records stay open; write how they will be followed up.</p>` : '<p>Everyone is certified or withdrawn. Closing marks the batch completed and takes it off the website.</p>'}<form data-f>${field('Note', inp('note', '', 'maxlength="500"'))}</form><p class="small muted">Download the batch report first if you need it for the file.</p>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn gold" data-save>Close batch</button>`,
    onMount(m, close) { const s = m.querySelector('[data-save]'); s.onclick = () => busy(s, () => api(`/staff/academy/batches/${id}/complete`, { method: 'POST', body: formData(m.querySelector('[data-f]')) })).then(() => { close(); toast('Batch closed'); refresh(); }).catch(() => {}); } }); });
  el.querySelector('[data-addstaff]')?.addEventListener('click', () => { const opts = d.staff_options || []; modal({
    title: `Add a staff member to ${b.code}`, body: opts.length ? `<form data-f class="stack" style="gap:12px">${field('Staff member', sel('staff_id', opts.map(o => [o.id, o.name + (o.eligible ? '' : ' — needs the right skill first')])))}
      <p class="small muted">Hasta staff join this internal batch directly: no application, no fee and no new login. They train with their own staff login, and this batch records their attendance, modules and progress.${(b.machine_name || '').includes('EMSzero') ? ' Body sculpting: doctors, nurses or EMS trainers.' : ''}</p></form>` : '<p>Every active staff member is already on this batch.</p>',
    actions: `<button class="btn ghost" data-close>Cancel</button>${opts.length ? '<button class="btn" data-save>Add to batch</button>' : ''}`,
    onMount(m, close) { const sv = m.querySelector('[data-save]'); if (sv) sv.addEventListener('click', () => busy(sv, () => api(`/staff/academy/batches/${id}/staff`, { method: 'POST', body: formData(m.querySelector('[data-f]')) })).then(r => { close(); toast(r.record ? 'Added — training record open' : 'Added — training opens once the curriculum is approved'); refresh(); }).catch(() => {})); },
  }); });
  el.querySelector('[data-msg]')?.addEventListener('click', () => { const people = d.roster.filter(t => t.status !== 'withdrawn'); modal({
    title: 'Message the batch on WhatsApp', wide: true,
    body: `<div class="stack" style="gap:12px">${field('Message', sel('tpl', Object.entries(TEMPLATES).map(([k, [l]]) => [k, l]), 'start', 'data-tpl'))}${field('Text', '<textarea class="in" rows="4" data-text></textarea>', '“{name}” is replaced with each trainee’s first name')}
      <div class="rows" data-people>${people.map(t => `<div class="row"><div class="grow"><b>${esc(t.name)}</b><span>${esc(prettyPhone(t.phone))} · ${esc(t.status)}${t.flags.length ? ' · ' + esc(t.flags[0]) : ''}</span></div><a class="btn sm gold" data-send="${t.id}" target="_blank" rel="noopener">${icon('message-circle', 15)}Send</a></div>`).join('')}</div>
      <p class="small muted">WhatsApp opens one chat at a time. Each send is noted on the trainee’s history.</p></div>`,
    actions: '<button class="btn ghost" data-close>Done</button>',
    onMount(m) {
      const tpl = m.querySelector('[data-tpl]'), text = m.querySelector('[data-text]');
      const fill = () => { const [, fn] = TEMPLATES[tpl.value]; text.value = fn('{name}', b, d, people[0] || {}); upd(); };
      const upd = () => m.querySelectorAll('[data-send]').forEach(a => { const t = people.find(t => t.id === +a.dataset.send); const msg = (tpl.value === 'sessions' ? TEMPLATES.sessions[1]('{name}', b, d, t) : text.value).replaceAll('{name}', t.name.split(' ')[0]); a.href = wa(t.phone, msg); });
      tpl.onchange = fill; text.oninput = upd; fill();
      m.querySelectorAll('[data-send]').forEach(a => a.addEventListener('click', () => { a.classList.remove('gold'); a.classList.add('ghost'); api(`/staff/academy/batches/${id}/messages`, { method: 'POST', body: { application_ids: [+a.dataset.send], template: TEMPLATES[tpl.value][0] } }).catch(() => {}); }));
    } }); });
}
