// Company documents — HASWEL CARE's records and the register of directors and shareholders.
// Access: the clinic admin (super admin) plus staff ids in cl_settings.codocs_access. Everything is audited.
// Routes (clinic app, under /clinic/company/...):
//   GET  /company                      summary: people, documents, expiring, access list
//   POST /company/people               add person            PUT /company/people/:id   edit
//   POST /company/upload               raw file body → R2 key (PDF/JPG/PNG/WebP, ≤ 15 MB)
//   POST /company/docs                 add document          PUT /company/docs/:id     edit details / archive
//   GET  /company/docs/:id/file        view or download (?dl=1)
//   PUT  /company/access               super admin only: who else can open this area
//   GET  /company/loans                director loan account: entries, balances, repayments in Expenses not yet matched
//   POST /company/loans                record money lent (in) or a repayment (out)   PUT /company/loans/:id/void
import { clean, nz } from './util.js';
import { audit, isSuper } from './hr.js';

export const CO_CATS = ['Incorporation & constitution', 'Tax & registrations', 'Clinic licences & permits', 'Banking', 'Statutory filings (ROC/MCA)', 'Board & shareholder records', 'Agreements & contracts', 'Property & lease', 'Insurance', 'Accounts & audit', 'Other'];
export const PERSON_CATS = ['Passport', 'PAN card', 'Aadhaar (masked)', 'DIN / DIR-3 KYC', 'Address proof', 'Photograph', 'Consent & appointment (DIR-2 / DIR-12)', 'Share certificate', 'Declarations (DIR-8 / MBP-1)', 'Visa / OCI / residence', 'Other'];
export const ROLES = { director: 'Director', md: 'Managing Director', shareholder: 'Shareholder', signatory: 'Authorised signatory', secretary: 'Company Secretary', auditor: 'Auditor', nominee: 'Nominee' };
const TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX = 15 * 1024 * 1024;
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

async function settingsMap(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM cl_settings WHERE key IN ('super_admins','codocs_access')").all();
  return Object.fromEntries((results || []).map(r => [r.key, r.value]));
}
const accessIds = s => String(s.codocs_access || '').split(',').map(Number).filter(Boolean);
export async function canCompanyDocs(env, me) {
  const s = await settingsMap(env);
  return isSuper(me, s) || accessIds(s).includes(me.id);
}

export async function companyRoute(request, env, me, p, m, b, q, H) {
  if (!p.startsWith('/company')) return null;
  const { api, done } = H;
  const s = await settingsMap(env);
  const sup = isSuper(me, s);
  if (!sup && !accessIds(s).includes(me.id)) return api({ ok: false, error: 'Only the clinic admin can open company documents.' }, 403);
  let r;
  if (p === '/company' && m === 'GET') return api({ ok: true, ...(await summary(env, s)), super: sup, cats: CO_CATS, person_cats: PERSON_CATS, roles: ROLES });
  if (p === '/company/people' && m === 'POST') return done(await savePerson(env, me, null, b));
  if ((r = p.match(/^\/company\/people\/(\d+)$/)) && m === 'PUT') return done(await savePerson(env, me, +r[1], b));
  if (p === '/company/upload' && m === 'POST') return upload(request, env, me, api);
  if (p === '/company/docs' && m === 'POST') return done(await saveDoc(env, me, null, b));
  if ((r = p.match(/^\/company\/docs\/(\d+)$/)) && m === 'PUT') return done(await saveDoc(env, me, +r[1], b));
  if ((r = p.match(/^\/company\/docs\/(\d+)\/file$/)) && m === 'GET') return file(env, me, +r[1], q('dl') === '1');
  if (p === '/company/loans' && m === 'GET') return api({ ok: true, ...(await loans(env)) });
  if (p === '/company/loans' && m === 'POST') return done(await saveLoan(env, me, b));
  if ((r = p.match(/^\/company\/loans\/(\d+)\/void$/)) && m === 'PUT') return done(await voidLoan(env, me, +r[1], b));
  if (p === '/company/access' && m === 'PUT') {
    if (!sup) return api({ ok: false, error: 'Only the clinic admin can change who sees company documents.' }, 403);
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter(n => n > 0).slice(0, 10);
    await env.DB.prepare("INSERT INTO cl_settings (key, value) VALUES ('codocs_access', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(ids.join(',')).run();
    await audit(env, me, 'codocs.access', 'settings', null, `access: ${ids.join(',') || 'clinic admin only'}`);
    return api({ ok: true, ids });
  }
  return null;
}

async function summary(env, s) {
  const [pp, dd, staff] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM co_people ORDER BY active DESC, name'),
    env.DB.prepare('SELECT id, person_id, category, title, doc_no, issued_on, expires_on, file_name, file_type, file_size, notes, uploaded_by, uploaded_at, archived, (file_key IS NOT NULL) has_file FROM co_docs ORDER BY archived, category, title'),
    env.DB.prepare("SELECT id, name FROM ems_staff WHERE active=1 AND role IN ('admin','manager') ORDER BY name"),
  ]);
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 330 * 60000 + 60 * 864e5).toISOString().slice(0, 10);
  const docs = dd.results || [];
  return { people: pp.results || [], docs, today,
    expiring: docs.filter(d => !d.archived && d.expires_on && d.expires_on <= soon).sort((a, b) => a.expires_on.localeCompare(b.expires_on)),
    access: accessIds(s), staff: staff.results || [] };
}

async function savePerson(env, me, id, b) {
  const name = clean(b.name, 100);
  if (name.length < 2) return [400, 'Enter the full name.'];
  const roles = (Array.isArray(b.roles) ? b.roles : []).filter(x => ROLES[x]);
  if (!roles.length) return [400, 'Choose at least one role (director, shareholder…).'];
  const din = clean(b.din, 8).replace(/\D/g, '');
  if (din && din.length !== 8) return [400, 'A DIN has 8 digits.'];
  const pan = clean(b.pan, 10).toUpperCase();
  if (pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) return [400, 'That PAN does not look right (e.g. ABCDE1234F).'];
  const shares = b.shares === '' || b.shares == null ? null : parseInt(b.shares, 10);
  if (shares != null && !(shares >= 0)) return [400, 'Enter the number of shares.'];
  for (const k of ['appointed_on', 'ceased_on']) if (b[k] && !isDate(b[k])) return [400, 'Check the dates.'];
  const vals = [name, roles.join(','), nz(din), nz(pan), nz(clean(b.nationality, 40)), nz(clean(b.email, 120)), nz(clean(b.phone, 20)), nz(clean(b.address, 300)),
    nz(b.appointed_on), nz(b.ceased_on), shares, nz(clean(b.share_class, 40)), nz(clean(b.notes, 500)), b.active === false ? 0 : 1];
  if (id) {
    const r = await env.DB.prepare(`UPDATE co_people SET name=?, roles=?, din=?, pan=?, nationality=?, email=?, phone=?, address=?, appointed_on=?, ceased_on=?, shares=?, share_class=?, notes=?, active=?, updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id=?`).bind(...vals, id).run();
    if (!r.meta.changes) return [404, 'Not found.'];
  } else {
    id = (await env.DB.prepare('INSERT INTO co_people (name, roles, din, pan, nationality, email, phone, address, appointed_on, ceased_on, shares, share_class, notes, active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(...vals).run()).meta.last_row_id;
  }
  await audit(env, me, 'codocs.person', 'co_person', id, `${name} (${roles.join(', ')})`);
  return [200, null, { id }];
}

async function upload(request, env, me, api) {
  if (!env.CVS) return api({ ok: false, error: 'File storage is not set up.' }, 500);
  const type = (request.headers.get('content-type') || '').split(';')[0].trim();
  if (!TYPES[type]) return api({ ok: false, error: 'Upload a PDF or a photo (JPG, PNG, WebP).' }, 400);
  const buf = await request.arrayBuffer();
  if (!buf.byteLength) return api({ ok: false, error: 'The file is empty.' }, 400);
  if (buf.byteLength > MAX) return api({ ok: false, error: 'Files can be up to 15 MB.' }, 400);
  const name = clean(decodeURIComponent(request.headers.get('x-file-name') || 'document'), 140) || 'document';
  const key = `company-docs/${crypto.randomUUID()}.${TYPES[type]}`;
  await env.CVS.put(key, buf, { httpMetadata: { contentType: type } });
  return api({ ok: true, file: { key, name, type, size: buf.byteLength, sha256: hex(await crypto.subtle.digest('SHA-256', buf)) } });
}

async function saveDoc(env, me, id, b) {
  const personId = b.person_id ? parseInt(b.person_id, 10) : null;
  if (personId && !(await env.DB.prepare('SELECT 1 FROM co_people WHERE id=?').bind(personId).first())) return [400, 'Choose the person.'];
  const cats = personId ? PERSON_CATS : CO_CATS;
  if (!cats.includes(b.category)) return [400, 'Choose the type of document.'];
  const title = clean(b.title, 140) || b.category;
  for (const k of ['issued_on', 'expires_on']) if (b[k] && !isDate(b[k])) return [400, 'Check the dates.'];
  const f = b.file && /^company-docs\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/.test(b.file.key || '') ? b.file : null;
  if (id) {
    const old = await env.DB.prepare('SELECT * FROM co_docs WHERE id=?').bind(id).first();
    if (!old) return [404, 'Not found.'];
    await env.DB.prepare(`UPDATE co_docs SET person_id=?, category=?, title=?, doc_no=?, issued_on=?, expires_on=?, notes=?, archived=?
      ${f ? ', file_key=?, file_name=?, file_type=?, file_size=?, sha256=?' : ''} WHERE id=?`)
      .bind(personId, b.category, title, nz(clean(b.doc_no, 60)), nz(b.issued_on), nz(b.expires_on), nz(clean(b.notes, 500)), b.archived ? 1 : 0,
        ...(f ? [f.key, clean(f.name, 140), f.type, f.size | 0, clean(f.sha256, 64)] : []), id).run();
    await audit(env, me, b.archived && !old.archived ? 'codocs.archive' : 'codocs.edit', 'co_doc', id, `${title}${f ? ' (new file)' : ''}`);
    return [200, null, { id }];
  }
  if (!f) return [400, 'Attach the file.'];
  id = (await env.DB.prepare('INSERT INTO co_docs (person_id, category, title, doc_no, issued_on, expires_on, file_key, file_name, file_type, file_size, sha256, notes, uploaded_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(personId, b.category, title, nz(clean(b.doc_no, 60)), nz(b.issued_on), nz(b.expires_on), f.key, clean(f.name, 140), f.type, f.size | 0, clean(f.sha256, 64), nz(clean(b.notes, 500)), me.name).run()).meta.last_row_id;
  await audit(env, me, 'codocs.upload', 'co_doc', id, title);
  return [200, null, { id }];
}

async function file(env, me, id, dl) {
  const d = await env.DB.prepare('SELECT * FROM co_docs WHERE id=?').bind(id).first();
  if (!d || !d.file_key) return new Response('Not found', { status: 404 });
  const obj = await env.CVS.get(d.file_key);
  if (!obj) return new Response('File missing', { status: 404 });
  await audit(env, me, dl ? 'codocs.download' : 'codocs.view', 'co_doc', id, d.title);
  const safe = String(d.file_name || 'document').replace(/[^\w.\- ()]/g, '_');
  return new Response(obj.body, { headers: { 'content-type': d.file_type || 'application/octet-stream', 'content-disposition': `${dl ? 'attachment' : 'inline'}; filename="${safe}"`,
    'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } });
}

/* ---------------- director loan account ---------------- */
export const LOAN_CAT = 'Director loans & reimbursements';
const LOAN_MODES = { bank: 'Bank transfer', upi: 'UPI', cash: 'Cash', card: 'Card', cheque: 'Cheque' };
const r2 = n => Math.round(n * 100) / 100;
async function loans(env) {
  const [pp, ee, ux] = await env.DB.batch([
    env.DB.prepare("SELECT id, name, roles, active FROM co_people WHERE (',' || roles || ',') LIKE '%,director,%' ORDER BY active DESC, name"),
    env.DB.prepare('SELECT l.*, x.description exp_desc FROM co_director_loans l LEFT JOIN cl_expenses x ON x.id=l.expense_id ORDER BY l.txn_date DESC, l.id DESC'),
    env.DB.prepare(`SELECT x.id, x.spent_on, x.payee, x.amount, x.mode, x.description FROM cl_expenses x WHERE x.voided=0 AND x.category=?
      AND NOT EXISTS (SELECT 1 FROM co_director_loans l WHERE l.expense_id=x.id AND l.voided=0) ORDER BY x.spent_on`).bind(LOAN_CAT),
  ]);
  const entries = ee.results || [];
  const balances = (pp.results || []).map(p => {
    const mine = entries.filter(e => e.person_id === p.id && !e.voided);
    const lent = r2(mine.filter(e => e.kind === 'in').reduce((a, e) => a + e.amount, 0)), repaid = r2(mine.filter(e => e.kind === 'out').reduce((a, e) => a + e.amount, 0));
    return { person_id: p.id, name: p.name, active: p.active, lent, repaid, owed: r2(lent - repaid) };
  });
  return { directors: pp.results || [], entries, balances, unmatched: ux.results || [], modes: LOAN_MODES };
}
export async function saveLoan(env, me, b) {
  const pid = parseInt(b.person_id, 10), kind = b.kind === 'out' ? 'out' : b.kind === 'in' ? 'in' : null, amt = r2(Number(b.amount));
  if (!kind) return [400, 'Choose money lent or repayment.'];
  if (!(amt > 0 && amt <= 1e8)) return [400, 'Enter the amount.'];
  if (!isDate(b.txn_date)) return [400, 'Enter the date.'];
  const p = await env.DB.prepare("SELECT id, name FROM co_people WHERE id=? AND (',' || roles || ',') LIKE '%,director,%'").bind(pid).first();
  if (!p) return [400, 'Choose a director.'];
  let exp = null;
  if (b.expense_id) {
    exp = await env.DB.prepare('SELECT id, amount, spent_on, category, voided FROM cl_expenses WHERE id=?').bind(parseInt(b.expense_id, 10)).first();
    if (!exp || exp.voided) return [400, 'That expense was not found.'];
    if (kind !== 'out') return [400, 'Only repayments can be linked to an expense.'];
    const dup = await env.DB.prepare('SELECT id FROM co_director_loans WHERE expense_id=? AND voided=0').bind(exp.id).first();
    if (dup) return [409, 'That expense is already matched to a director.'];
  }
  const mode = LOAN_MODES[b.mode] ? b.mode : null;
  const res = await env.DB.prepare('INSERT INTO co_director_loans (person_id, txn_date, kind, amount, mode, reference, note, expense_id, created_by) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(p.id, b.txn_date, kind, amt, mode, nz(clean(b.reference, 80)), nz(clean(b.note, 300)), exp ? exp.id : null, me.name).run();
  await audit(env, me, kind === 'in' ? 'loan.in' : 'loan.out', 'director_loan', res.meta.last_row_id, `${p.name}: ${kind === 'in' ? 'lent' : 'repaid'} ₹${amt} on ${b.txn_date}${exp ? ` (expense #${exp.id})` : ''}`);
  return [200, null, { id: res.meta.last_row_id }];
}
async function voidLoan(env, me, id, b) {
  const reason = clean(b.reason, 200); if (!reason) return [400, 'Give a reason.'];
  const e = await env.DB.prepare('SELECT * FROM co_director_loans WHERE id=? AND voided=0').bind(id).first();
  if (!e) return [404, 'Entry not found.'];
  await env.DB.prepare('UPDATE co_director_loans SET voided=1, void_reason=?, voided_by=?, voided_at=? WHERE id=?').bind(reason, me.name, new Date().toISOString(), id).run();
  await audit(env, me, 'loan.void', 'director_loan', id, `₹${e.amount} ${e.kind} on ${e.txn_date} voided: ${reason}`);
  return [200];
}
