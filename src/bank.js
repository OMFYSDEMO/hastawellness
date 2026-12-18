// Bank — import the bank statement and match every line to what the finance team entered in the app.
// Matching finds two kinds of problem:
//   1. lines in the bank with no app entry ("not in app"), and app entries paid by bank/UPI/card with no bank line ("not in bank");
//   2. entry mistakes on matched records: wrong or missing reference, wrong amount, wrong date, or a bank payment entered as cash.
// Access: managers and admins (bank accounts: admins).
// Routes (clinic app, under /clinic/bank/...):
//   GET  /bank?account=&tab=          accounts, lines, review (not in bank, card machine, entry mistakes)
//   POST /bank/accounts               add / edit an account (admin)
//   POST /bank/import                 statement rows parsed in the browser → lines (duplicates skipped) → auto-match
//   POST /bank/automatch              re-run matching and re-check flags
//   GET  /bank/lines/:id/candidates   app records that could be this line
//   POST /bank/lines/:id/match        { records: [{entity, id}] }
//   POST /bank/lines/:id/create       { type: expense | supplier_payment | director_loan, ... } → creates the record and matches it
//   POST /bank/lines/:id/unmatch | /ignore { note } | /accept { note } | /reopen
import { clean, nz } from './util.js';
import { audit } from './hr.js';
import * as EXP from './expenses.js';
import { addSupplierPayment } from './stock.js';
import { saveLoan } from './codocs.js';

const IST = 5.5 * 3600e3;
const today = () => new Date(Date.now() + IST).toISOString().slice(0, 10);
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5);
const ymd = d => +d.replace(/-/g, '');
const unymd = n => { const s = String(n); return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`; };
const isMgr = me => me.admin || me.role === 'manager';

export const FLAGS = {
  ref: 'Reference missing or wrong in the app',
  amount: 'Amount in the app differs from the bank',
  date: 'Date in the app is more than 3 days from the bank date',
  mode: 'Entered as cash, but it went through the bank',
  pos: 'Card machine settlement differs from card + UPI billed',
};
const ENT = { expense: 'Expense', supplier_payment: 'Supplier payment', cash_deposit: 'Cash deposit', payment: 'Patient payment', director_loan: 'Director loan', pos: 'Card machine' };
const BANK_MODES = { expense: ['upi', 'card', 'bank'], supplier_payment: ['bank', 'upi', 'cheque', 'card'], director_loan: ['bank', 'upi', 'cheque', 'card'], payment: ['upi', 'bank'], cash_deposit: null };

const SQL = {
  expense: `SELECT 'expense' entity, e.id, e.spent_on d, e.amount, e.reference ref, e.mode, e.category || ' · ' || COALESCE(e.payee || ' · ', '') || e.description label, e.staff_name who, 'out' dir FROM cl_expenses e WHERE e.voided=0 AND e.spent_on BETWEEN ? AND ?`,
  supplier_payment: `SELECT 'supplier_payment' entity, p.id, p.paid_on d, p.amount, p.reference ref, p.mode, 'Supplier payment · ' || s.name || COALESCE(' · ' || p.notes, '') label, st.name who, 'out' dir FROM cl_supplier_payments p JOIN cl_suppliers s ON s.id=p.supplier_id LEFT JOIN ems_staff st ON st.id=p.staff_id WHERE p.voided=0 AND p.paid_on BETWEEN ? AND ?`,
  director_loan: `SELECT 'director_loan' entity, l.id, l.txn_date d, l.amount, l.reference ref, l.mode, (CASE l.kind WHEN 'in' THEN 'Director loan in · ' ELSE 'Director loan repaid · ' END) || cp.name label, l.created_by who, CASE l.kind WHEN 'in' THEN 'in' ELSE 'out' END dir FROM co_director_loans l JOIN co_people cp ON cp.id=l.person_id WHERE l.voided=0 AND l.expense_id IS NULL AND l.txn_date BETWEEN ? AND ?`,
  cash_deposit: `SELECT 'cash_deposit' entity, c.id, c.deposited_on d, c.amount, c.reference ref, 'deposit' mode, 'Cash deposit' || COALESCE(' · ' || c.bank, '') label, c.staff_name who, 'in' dir FROM cl_cash_deposits c WHERE c.deposited_on BETWEEN ? AND ?`,
  payment: `SELECT 'payment' entity, py.id, py.paid_on d, CASE WHEN py.mode='finance' THEN py.amount - COALESCE((SELECT fc.charges FROM cl_finance_cases fc WHERE fc.payment_id=py.id),0) ELSE py.amount END amount, py.reference ref, py.mode, CASE WHEN py.mode='finance' AND EXISTS (SELECT 1 FROM cl_finance_cases fc WHERE fc.payment_id=py.id) THEN 'Finance loan (net of lender charges) · ' ELSE 'Patient payment · ' END || pt.name label, st.name who, 'in' dir FROM cl_payments py JOIN cl_patients pt ON pt.id=py.patient_id LEFT JOIN ems_staff st ON st.id=py.received_by WHERE py.voided=0 AND py.amount>0 AND py.paid_on BETWEEN ? AND ?`,
};
async function records(env, from, to, ents = Object.keys(SQL)) {
  const res = await env.DB.batch(ents.map(k => env.DB.prepare(SQL[k]).bind(from, to)));
  return res.flatMap(r => r.results || []);
}
async function matchedSet(env) {
  const { results } = await env.DB.prepare("SELECT m.entity, m.entity_id, m.line_id FROM cl_bank_matches m JOIN cl_bank_lines l ON l.id=m.line_id WHERE l.status='matched'").all();
  const s = new Map(); for (const r of results || []) s.set(r.entity + ':' + r.entity_id, r.line_id); return s;
}

/* ---------------- reference tokens ---------------- */
const norm = r => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function tokens(line, mid) {
  const s = (line.description + ' ' + (line.ref || '')).toUpperCase(), t = new Set();
  for (const m of s.matchAll(/[A-Z]*\d[A-Z0-9]{5,}/g)) t.add(m[0]);
  for (const m of s.matchAll(/\d{6,}/g)) t.add(m[0]);
  if (mid) t.delete(norm(mid));
  return [...t];
}
function refHit(toks, ref) {
  const r = norm(ref); if (r.length < 6) return false;
  return toks.some(t => t === r || (r.length >= 8 && t.includes(r)) || (t.length >= 10 && r.includes(t)));
}
const isPos = (l, mid) => /\bPOS\b.*PYMT|ME POS/i.test(l.description) || (mid && l.description.toUpperCase().includes(String(mid).toUpperCase()) && l.credit > 0);
const lineAmt = l => l.debit > 0 ? l.debit : l.credit;
const lineDir = l => l.debit > 0 ? 'out' : 'in';
const bankish = r => !BANK_MODES[r.entity] || BANK_MODES[r.entity].includes(r.mode);

function flagsFor(line, recs, toks) {
  const f = new Set();
  const sum = r2(recs.reduce((a, r) => a + r.amount, 0));
  if (Math.abs(sum - lineAmt(line)) > 0.5) f.add('amount');
  if (!/^PCA:/i.test(line.description) && recs.some(r => !refHit(toks, r.ref))) f.add('ref'); // card purchases carry no bank reference
  if (recs.some(r => Math.abs(dayDiff(line.txn_date, r.d)) > 3)) f.add('date');
  if (recs.some(r => r.mode === 'cash')) f.add('mode');
  return [...f];
}

/* ---------------- card machine (POS) settlement ---------------- */
async function posFigures(env, from, to) {
  const { results } = await env.DB.prepare(`SELECT py.paid_on d, py.mode, SUM(py.amount) amt FROM cl_payments py
    WHERE py.voided=0 AND py.amount>0 AND py.mode IN ('card','upi') AND py.paid_on BETWEEN ? AND ?
    AND NOT EXISTS (SELECT 1 FROM cl_bank_matches m JOIN cl_bank_lines l ON l.id=m.line_id WHERE m.entity='payment' AND m.entity_id=py.id AND l.status='matched')
    GROUP BY py.paid_on, py.mode`).bind(from, to).all();
  const by = {};
  for (const r of results || []) { by[r.d] = by[r.d] || { card: 0, upi: 0 }; by[r.d][r.mode] = r2(r.amt); }
  return by;
}
const posFlag = (bank, card, upi) => { const app = r2(card + upi), diff = r2(bank - app); return diff > 5 || -diff > card * 0.025 + 5; };

/* ---------------- automatic matching ---------------- */
export async function autoMatch(env, accountId, who = 'Auto-match') {
  const acct = await env.DB.prepare('SELECT * FROM cl_bank_accounts WHERE id=?').bind(accountId).first();
  if (!acct) return { matched: 0 };
  const { results: lines } = await env.DB.prepare("SELECT * FROM cl_bank_lines WHERE account_id=? AND status<>'ignored' ORDER BY txn_date, id").bind(accountId).all();
  if (!lines.length) return { matched: 0 };
  const from = addDays(lines[0].txn_date, -10), to = addDays(lines[lines.length - 1].txn_date, 10);
  const recs = await records(env, from, to);
  const key = r => r.entity + ':' + r.id, byKey = new Map(recs.map(r => [key(r), r]));
  const { results: mrows } = await env.DB.prepare(`SELECT m.* FROM cl_bank_matches m JOIN cl_bank_lines l ON l.id=m.line_id WHERE l.account_id=? AND l.status='matched'`).bind(accountId).all();
  const stmts = [], now = new Date().toISOString();
  let matched = 0, rechecked = 0;

  // 1. Re-check lines already matched: a voided record sends the line back to open; flags follow the record as it is now.
  const linesById = new Map(lines.map(l => [l.id, l]));
  const used = await matchedSet(env);
  const mByLine = new Map(); for (const m of mrows) { if (!mByLine.has(m.line_id)) mByLine.set(m.line_id, []); mByLine.get(m.line_id).push(m); }
  for (const [lid, ms] of mByLine) {
    const l = linesById.get(lid); if (!l || ms.some(m => m.entity === 'pos')) continue;
    const rs = ms.map(m => byKey.get(m.entity + ':' + m.entity_id));
    if (rs.some(r => !r)) {
      stmts.push(env.DB.prepare("DELETE FROM cl_bank_matches WHERE line_id=?").bind(lid), env.DB.prepare("UPDATE cl_bank_lines SET status='open', flags=NULL, accepted=0, matched_by=NULL, matched_at=NULL, note=COALESCE(note || ' · ', '') || 'Matched record was voided or removed' WHERE id=?").bind(lid));
      ms.forEach(m => used.delete(m.entity + ':' + m.entity_id)); l.status = 'open'; rechecked++; continue;
    }
    const f = flagsFor(l, rs, tokens(l, acct.pos_mid)).join(',') || null;
    if (f !== (l.flags || null)) { stmts.push(env.DB.prepare('UPDATE cl_bank_lines SET flags=? WHERE id=?').bind(f, lid)); rechecked++; }
  }
  const free = r => !used.has(key(r));
  const open = lines.filter(l => l.status === 'open' && !isPos(l, acct.pos_mid));
  const assign = (l, rs, how) => {
    const f = flagsFor(l, rs, tokens(l, acct.pos_mid));
    stmts.push(env.DB.prepare("UPDATE cl_bank_lines SET status='matched', flags=?, matched_by=?, matched_at=? WHERE id=?").bind(f.join(',') || null, who, now, l.id));
    for (const r of rs) { stmts.push(env.DB.prepare('INSERT INTO cl_bank_matches (line_id, entity, entity_id, amount, how, created_by) VALUES (?,?,?,?,?,?)').bind(l.id, r.entity, r.id, r.amount, how, who)); used.set(key(r), l.id); }
    l.status = 'matched'; matched++;
  };

  // 2. Same bank reference. A record can only go to one line: take equal amounts first, then the nearest date.
  const pairs = [];
  for (const l of open) {
    const toks = tokens(l, acct.pos_mid);
    for (const r of recs) if (r.dir === lineDir(l) && free(r) && refHit(toks, r.ref)) {
      const dd = Math.abs(dayDiff(l.txn_date, r.d)), eq = Math.abs(r.amount - lineAmt(l)) <= 0.5;
      if (eq || dd <= 5) pairs.push({ l, r, eq, dd });
    }
  }
  pairs.sort((a, b) => (b.eq - a.eq) || (a.dd - b.dd));
  const take = new Map();
  for (const p of pairs) {
    if (take.has(key(p.r))) continue;
    const cur = [...take.values()].filter(x => x.l === p.l);
    if (cur.some(x => x.eq)) continue; // line already has an exact match
    if (p.eq && cur.length) continue;
    take.set(key(p.r), p);
  }
  const grouped = new Map(); for (const p of take.values()) { if (!grouped.has(p.l.id)) grouped.set(p.l.id, { l: p.l, rs: [] }); grouped.get(p.l.id).rs.push(p.r); }
  for (const { l, rs } of grouped.values()) assign(l, rs, 'ref');

  // 3. Same amount within 4 days, only when there is one clear record (its reference is then flagged as wrong).
  for (const l of open.filter(x => x.status === 'open' && lineAmt(x) >= 100)) {
    const c = recs.filter(r => r.dir === lineDir(l) && free(r) && bankish(r) && Math.abs(r.amount - lineAmt(l)) <= 0.5 && Math.abs(dayDiff(l.txn_date, r.d)) <= 4)
      .map(r => ({ r, dd: Math.abs(dayDiff(l.txn_date, r.d)) })).sort((a, b) => a.dd - b.dd);
    if (c.length === 1 || (c.length > 1 && c[0].dd < c[1].dd)) assign(l, [c[0].r], 'amount');
  }
  if (stmts.length) for (let i = 0; i < stmts.length; i += 80) await env.DB.batch(stmts.slice(i, i + 80));

  // 4. Card machine: each settlement is the card + UPI billed the day before (UPI paid straight into the account is excluded).
  const posLines = lines.filter(l => isPos(l, acct.pos_mid));
  if (posLines.length) {
    const figs = await posFigures(env, from, to), ps = [];
    for (const l of posLines) {
      const cd = addDays(l.txn_date, -1), f = figs[cd] || { card: 0, upi: 0 }, app = r2(f.card + f.upi);
      ps.push(env.DB.prepare("DELETE FROM cl_bank_matches WHERE line_id=? AND entity='pos'").bind(l.id),
        env.DB.prepare('INSERT INTO cl_bank_matches (line_id, entity, entity_id, amount, how, created_by) VALUES (?,?,?,?,?,?)').bind(l.id, 'pos', ymd(cd), app, 'pos', who),
        env.DB.prepare("UPDATE cl_bank_lines SET status='matched', flags=?, matched_by=COALESCE(matched_by, ?), matched_at=COALESCE(matched_at, ?) WHERE id=?").bind(posFlag(l.credit, f.card, f.upi) ? 'pos' : null, who, now, l.id));
      if (l.status === 'open') matched++;
    }
    for (let i = 0; i < ps.length; i += 90) await env.DB.batch(ps.slice(i, i + 90));
  }
  return { matched, rechecked };
}

/* ---------------- import ---------------- */
async function fingerprint(acct, r) {
  const s = [acct, r.date, r.debit.toFixed(2), r.credit.toFixed(2), r.balance == null ? '' : r.balance.toFixed(2), r.desc.slice(0, 80), r.ref || ''].join('|');
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function importStatement(env, me, b) {
  const acct = await env.DB.prepare('SELECT * FROM cl_bank_accounts WHERE id=? AND active=1').bind(parseInt(b.account_id, 10)).first();
  if (!acct) return [400, 'Choose the bank account.'];
  const raw = Array.isArray(b.rows) ? b.rows.slice(0, 5000) : [];
  const rows = [];
  for (const x of raw) {
    const r = { date: String(x.date || ''), desc: clean(x.desc, 300), ref: clean(x.ref, 80), debit: r2(Math.abs(Number(x.debit) || 0)), credit: r2(Math.abs(Number(x.credit) || 0)), balance: x.balance === '' || x.balance == null || isNaN(Number(x.balance)) ? null : r2(x.balance) };
    if (!isDate(r.date) || r.date > today()) return [400, `A row has a date that could not be read (${String(x.date).slice(0, 30)}). Check the date column.`];
    if (!r.desc || (r.debit > 0) === (r.credit > 0)) continue;
    rows.push(r);
  }
  if (!rows.length) return [400, 'No transactions found in the file.'];
  // Check the running balance from line to line: a break means a line is missing or was read wrongly.
  const notes = [];
  const opening = b.opening === '' || b.opening == null ? null : r2(b.opening), closing = b.closing === '' || b.closing == null ? null : r2(b.closing);
  let breaks = 0;
  for (let i = 1; i < rows.length; i++) if (rows[i].balance != null && rows[i - 1].balance != null && Math.abs(r2(rows[i - 1].balance + rows[i].credit - rows[i].debit) - rows[i].balance) > 0.01) breaks++;
  if (breaks) notes.push(`${breaks} place${breaks > 1 ? 's' : ''} where the running balance does not follow on`);
  const tin = r2(rows.reduce((a, r) => a + r.credit, 0)), tout = r2(rows.reduce((a, r) => a + r.debit, 0));
  if (opening != null && closing != null && Math.abs(r2(opening + tin - tout) - closing) > 0.01) notes.push(`opening ₹${opening} + money in ₹${tin} − money out ₹${tout} is not the closing ₹${closing}`);
  const last = await env.DB.prepare('SELECT balance, txn_date FROM cl_bank_lines WHERE account_id=? AND txn_date < ? AND balance IS NOT NULL ORDER BY txn_date DESC, id DESC LIMIT 1').bind(acct.id, rows[0].date).first();
  const first = rows[0], startBal = first.balance != null ? r2(first.balance - first.credit + first.debit) : opening;
  if (last && startBal != null && Math.abs(last.balance - startBal) > 0.01) notes.push(`this statement starts at ₹${startBal}, but the last imported balance (${last.txn_date}) was ₹${last.balance}; a statement in between may be missing`);

  const fps = await Promise.all(rows.map(r => fingerprint(acct.id, r)));
  const imp = (await env.DB.prepare('INSERT INTO cl_bank_imports (account_id, file_name, from_date, to_date, opening, closing, staff_name) VALUES (?,?,?,?,?,?,?)')
    .bind(acct.id, nz(clean(b.file_name, 120)), rows[0].date, rows[rows.length - 1].date, opening ?? startBal, closing ?? rows[rows.length - 1].balance, me.name).run()).meta.last_row_id;
  const ins = rows.map((r, i) => env.DB.prepare('INSERT OR IGNORE INTO cl_bank_lines (account_id, import_id, txn_date, description, ref, debit, credit, balance, fp) VALUES (?,?,?,?,?,?,?,?,?)').bind(acct.id, imp, r.date, r.desc, nz(r.ref), r.debit, r.credit, r.balance, fps[i]));
  let added = 0;
  for (let i = 0; i < ins.length; i += 90) for (const res of await env.DB.batch(ins.slice(i, i + 90))) added += res.meta.changes || 0;
  const skipped = rows.length - added;
  await env.DB.prepare('UPDATE cl_bank_imports SET lines_added=?, lines_skipped=?, check_note=? WHERE id=?').bind(added, skipped, notes.join('; ') || null, imp).run();
  const am = await autoMatch(env, acct.id, 'Auto-match');
  await audit(env, me, 'bank.import', 'bank_account', acct.id, `${b.file_name || 'statement'}: ${added} lines added, ${skipped} already there, ${am.matched} matched${notes.length ? '. Check: ' + notes.join('; ') : ''}`);
  return [200, null, { added, skipped, matched: am.matched, notes }];
}

/* ---------------- view data ---------------- */
async function overview(env, accountId, from, to) {
  const { results: accounts } = await env.DB.prepare(`SELECT a.*, (SELECT balance FROM cl_bank_lines WHERE account_id=a.id ORDER BY txn_date DESC, id DESC LIMIT 1) balance,
    (SELECT MAX(txn_date) FROM cl_bank_lines WHERE account_id=a.id) last_date, (SELECT MIN(txn_date) FROM cl_bank_lines WHERE account_id=a.id) first_date FROM cl_bank_accounts a WHERE a.active=1 ORDER BY a.id`).all();
  const acct = accounts.find(a => a.id === accountId) || accounts[0];
  if (!acct) return { accounts: [], flags: FLAGS };
  if (!acct.last_date) return { accounts, account: acct, lines: [], flags: FLAGS, imports: [] };
  from = isDate(from) ? from : acct.first_date; to = isDate(to) ? to : acct.last_date;
  const [{ results: lines }, { results: ms }, { results: imports }] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM cl_bank_lines WHERE account_id=? AND txn_date BETWEEN ? AND ? ORDER BY txn_date DESC, id DESC').bind(acct.id, from, to),
    env.DB.prepare('SELECT m.* FROM cl_bank_matches m JOIN cl_bank_lines l ON l.id=m.line_id WHERE l.account_id=? AND l.txn_date BETWEEN ? AND ?').bind(acct.id, from, to),
    env.DB.prepare('SELECT * FROM cl_bank_imports WHERE account_id=? ORDER BY id DESC LIMIT 30').bind(acct.id),
  ]);
  const recs = await records(env, addDays(from, -15), addDays(to, 15));
  const byKey = new Map(recs.map(r => [r.entity + ':' + r.id, r]));
  const figs = await posFigures(env, addDays(from, -2), to);
  for (const l of lines) {
    l.pos = isPos(l, acct.pos_mid);
    l.matches = ms.filter(m => m.line_id === l.id).map(m => m.entity === 'pos'
      ? { entity: 'pos', date: unymd(m.entity_id), amount: m.amount, ...(figs[unymd(m.entity_id)] || { card: 0, upi: 0 }) }
      : { entity: m.entity, id: m.entity_id, how: m.how, ...(byKey.get(m.entity + ':' + m.entity_id) || { label: 'Record not found', amount: m.amount }) });
  }
  // App entries paid through the bank in this period that have no bank line.
  const used = await matchedSet(env);
  const nb = recs.filter(r => r.d >= from && r.d <= addDays(to, -1) && !used.has(r.entity + ':' + r.id) && (r.entity === 'cash_deposit' || (BANK_MODES[r.entity] || []).includes(r.mode)) && !(r.entity === 'payment' && r.mode === 'upi'));
  // Entry mistakes, by the person who made the entry.
  const people = {};
  const bump = (who, k) => { who = who || 'Not recorded'; people[who] = people[who] || { who, ref: 0, amount: 0, date: 0, mode: 0, notbank: 0, total: 0 }; people[who][k]++; people[who].total++; };
  for (const l of lines) if (l.status === 'matched' && l.flags) for (const f of l.flags.split(',')) if (f !== 'pos') for (const m of l.matches) if (m.entity !== 'pos') bump(m.who, f);
  for (const r of nb) bump(r.who, 'notbank');
  const tin = r2(lines.reduce((a, l) => a + l.credit, 0)), tout = r2(lines.reduce((a, l) => a + l.debit, 0));
  const oldest = lines[lines.length - 1];
  return { accounts, account: acct, from, to, lines, imports, flags: FLAGS, ents: ENT, not_in_bank: nb, mistakes: Object.values(people).sort((a, b) => b.total - a.total),
    totals: { in: tin, out: tout, opening: oldest && oldest.balance != null ? r2(oldest.balance - oldest.credit + oldest.debit) : null, closing: lines[0] ? lines[0].balance : null,
      open: lines.filter(l => l.status === 'open').length, flagged: lines.filter(l => !l.pos && l.status === 'matched' && l.flags && !l.accepted).length, pos_flagged: lines.filter(l => l.pos && l.flags && !l.accepted).length, matched: lines.filter(l => l.status === 'matched').length, ignored: lines.filter(l => l.status === 'ignored').length } };
}

async function candidates(env, line) {
  const amt = lineAmt(line), dir = lineDir(line);
  const recs = await records(env, addDays(line.txn_date, -20), addDays(line.txn_date, 10));
  const used = await matchedSet(env);
  const toks = tokens(line, null);
  return recs.filter(r => r.dir === dir && !used.has(r.entity + ':' + r.id))
    .map(r => ({ ...r, refHit: refHit(toks, r.ref), dd: dayDiff(line.txn_date, r.d), same: Math.abs(r.amount - amt) <= 0.5 }))
    .filter(r => r.refHit || r.same || (r.amount < amt && Math.abs(r.dd) <= 7))
    .sort((a, b) => (b.refHit - a.refHit) || (b.same - a.same) || (Math.abs(a.dd) - Math.abs(b.dd)))
    .slice(0, 40);
}

async function matchLine(env, me, line, list, how = 'manual') {
  if (!Array.isArray(list) || !list.length) return [400, 'Choose at least one app record.'];
  const recs = [];
  for (const x of list.slice(0, 20)) {
    if (!SQL[x.entity]) return [400, 'Unknown record type.'];
    const r = (await env.DB.prepare(SQL[x.entity].replace(/ BETWEEN \? AND \?$/, ' BETWEEN ? AND ? AND ' + { expense: 'e', supplier_payment: 'p', director_loan: 'l', cash_deposit: 'c', payment: 'py' }[x.entity] + '.id=?')).bind('0000-01-01', '9999-12-31', parseInt(x.id, 10)).first());
    if (!r) return [404, 'That record was not found (it may have been voided).'];
    if (r.dir !== lineDir(line)) return [400, line.debit > 0 ? 'This is money paid out of the bank; choose a payment, not money received.' : 'This is money received; choose a receipt, not a payment.'];
    const dup = await env.DB.prepare("SELECT l.id, l.txn_date FROM cl_bank_matches m JOIN cl_bank_lines l ON l.id=m.line_id WHERE m.entity=? AND m.entity_id=? AND l.status='matched' AND l.id<>?").bind(r.entity, r.id, line.id).first();
    if (dup) return [409, `${ENT[r.entity]} #${r.id} is already matched to the bank line of ${dup.txn_date}.`];
    recs.push(r);
  }
  const acct = await env.DB.prepare('SELECT pos_mid FROM cl_bank_accounts WHERE id=?').bind(line.account_id).first();
  const f = flagsFor(line, recs, tokens(line, acct && acct.pos_mid));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM cl_bank_matches WHERE line_id=?').bind(line.id),
    ...recs.map(r => env.DB.prepare('INSERT INTO cl_bank_matches (line_id, entity, entity_id, amount, how, created_by) VALUES (?,?,?,?,?,?)').bind(line.id, r.entity, r.id, r.amount, how, me.name)),
    env.DB.prepare("UPDATE cl_bank_lines SET status='matched', flags=?, accepted=0, matched_by=?, matched_at=? WHERE id=?").bind(f.join(',') || null, me.name, new Date().toISOString(), line.id),
  ]);
  await audit(env, me, 'bank.match', 'bank_line', line.id, `${line.txn_date} ₹${lineAmt(line)} → ${recs.map(r => ENT[r.entity] + ' #' + r.id).join(', ')}${f.length ? ' · flags: ' + f.join(',') : ''}`);
  return [200, null, { flags: f }];
}

async function createFor(env, me, line, b) {
  if (line.status === 'matched') return [400, 'This line is already matched. Unmatch it first.'];
  const amt = lineAmt(line), ref = clean(b.reference, 80) || (tokens(line, null).find(t => /^\d{12}$/.test(t)) || tokens(line, null)[0] || line.ref || '').slice(0, 80);
  let res, entity;
  if (b.type === 'expense') {
    if (line.debit <= 0) return [400, 'Only money paid out can be an expense.'];
    res = await EXP.saveExpense(env, me, null, { spent_on: line.txn_date, category: b.category, description: b.description, payee: b.payee, amount: amt, mode: EXP.EXP_MODES[b.mode] && b.mode !== 'director' ? b.mode : 'bank', reference: ref, bill_no: b.bill_no });
    entity = 'expense';
  } else if (b.type === 'supplier_payment') {
    if (line.debit <= 0) return [400, 'Only money paid out can be a supplier payment.'];
    res = await addSupplierPayment(env, me, { supplier_id: b.supplier_id, link: b.link, allocs: b.allocs, amount: amt, paid_on: line.txn_date, mode: b.mode || 'bank', reference: ref, notes: b.notes || 'Entered from the bank statement' });
    entity = 'supplier_payment';
  } else if (b.type === 'director_loan') {
    res = await saveLoan(env, me, { person_id: b.person_id, kind: line.credit > 0 ? 'in' : 'out', amount: amt, txn_date: line.txn_date, mode: b.mode || 'bank', reference: ref, note: b.note || 'Entered from the bank statement' });
    entity = 'director_loan';
  } else return [400, 'Choose what this is.'];
  if (res[0] !== 200) return res;
  const id = res[2].id, parts = res[2].parts || [{ id, amount: amt }];
  await env.DB.batch([
    ...parts.map(x => env.DB.prepare('INSERT INTO cl_bank_matches (line_id, entity, entity_id, amount, how, created_by) VALUES (?,?,?,?,?,?)').bind(line.id, entity, x.id, x.amount, 'created', me.name)),
    env.DB.prepare("UPDATE cl_bank_lines SET status='matched', flags=NULL, accepted=0, matched_by=?, matched_at=? WHERE id=?").bind(me.name, new Date().toISOString(), line.id),
  ]);
  await audit(env, me, 'bank.create', 'bank_line', line.id, `${line.txn_date} ₹${amt} → new ${ENT[entity]} #${id}`);
  return [200, null, { id }];
}

async function saveAccount(env, me, b) {
  const name = clean(b.name, 60), bank = clean(b.bank, 60), last4 = String(b.last4 || '').replace(/\D/g, '').slice(-4), mid = clean(b.pos_mid, 30);
  if (name.length < 2) return [400, 'Give the account a name.'];
  const id = parseInt(b.id, 10);
  if (id) await env.DB.prepare('UPDATE cl_bank_accounts SET name=?, bank=?, last4=?, pos_mid=?, active=? WHERE id=?').bind(name, nz(bank), nz(last4), nz(mid), b.active === false ? 0 : 1, id).run();
  else await env.DB.prepare('INSERT INTO cl_bank_accounts (name, bank, last4, pos_mid) VALUES (?,?,?,?)').bind(name, nz(bank), nz(last4), nz(mid)).run();
  await audit(env, me, 'bank.account', 'bank_account', id || null, `${name} ${bank} ••${last4}`);
  return [200, null, {}];
}

/* ---------------- routes ---------------- */
export async function bankRoute(env, me, p, m, b, q, H) {
  if (!p.startsWith('/bank')) return null;
  const { api, done } = H;
  if (!isMgr(me)) return api({ ok: false, error: 'Managers or admins only.' }, 403);
  let r;
  if (p === '/bank' && m === 'GET') {
    const acc = parseInt(q('account'), 10) || null;
    return api({ ok: true, ...(await overview(env, acc, q('from'), q('to'))), admin: !!me.admin, cats: EXP.EXP_CATS, exp_modes: Object.fromEntries(Object.entries(EXP.EXP_MODES).filter(([k]) => k !== 'director')) });
  }
  if (p === '/bank/accounts' && m === 'POST') { if (!me.admin) return api({ ok: false, error: 'Admins only.' }, 403); return done(await saveAccount(env, me, b)); }
  if (p === '/bank/import' && m === 'POST') return done(await importStatement(env, me, b));
  if (p === '/bank/automatch' && m === 'POST') { const x = await autoMatch(env, parseInt(b.account_id, 10), me.name); await audit(env, me, 'bank.automatch', 'bank_account', parseInt(b.account_id, 10), `${x.matched} matched, ${x.rechecked} re-checked`); return api({ ok: true, ...x }); }
  if ((r = p.match(/^\/bank\/lines\/(\d+)(?:\/(candidates|match|create|unmatch|ignore|accept|reopen))$/))) {
    const line = await env.DB.prepare('SELECT * FROM cl_bank_lines WHERE id=?').bind(+r[1]).first();
    if (!line) return api({ ok: false, error: 'Bank line not found.' }, 404);
    const act = r[2];
    if (act === 'candidates' && m === 'GET') {
      const [{ results: sup }, { results: dirs }] = await env.DB.batch([env.DB.prepare('SELECT id, name FROM cl_suppliers WHERE active=1 ORDER BY name'), env.DB.prepare("SELECT id, name FROM co_people WHERE active=1 AND (',' || roles || ',') LIKE '%,director,%' ORDER BY id")]);
      return api({ ok: true, line, candidates: await candidates(env, line), suppliers: sup, directors: dirs, ref: tokens(line, null).find(t => /^\d{12}$/.test(t)) || '' });
    }
    if (m !== 'POST') return null;
    if (act === 'match') return done(await matchLine(env, me, line, b.records));
    if (act === 'create') return done(await createFor(env, me, line, b));
    const note = clean(b.note, 200);
    if (act === 'unmatch') {
      await env.DB.batch([env.DB.prepare('DELETE FROM cl_bank_matches WHERE line_id=?').bind(line.id), env.DB.prepare("UPDATE cl_bank_lines SET status='open', flags=NULL, accepted=0, matched_by=NULL, matched_at=NULL WHERE id=?").bind(line.id)]);
      await audit(env, me, 'bank.unmatch', 'bank_line', line.id, `${line.txn_date} ₹${lineAmt(line)}`);
      return api({ ok: true });
    }
    if (act === 'ignore') {
      if (note.length < 3) return api({ ok: false, error: 'Say why this line needs no entry (e.g. bank test credit).' }, 400);
      await env.DB.batch([env.DB.prepare('DELETE FROM cl_bank_matches WHERE line_id=?').bind(line.id), env.DB.prepare("UPDATE cl_bank_lines SET status='ignored', flags=NULL, note=?, matched_by=?, matched_at=? WHERE id=?").bind(note, me.name, new Date().toISOString(), line.id)]);
      await audit(env, me, 'bank.ignore', 'bank_line', line.id, `${line.txn_date} ₹${lineAmt(line)}: ${note}`);
      return api({ ok: true });
    }
    if (act === 'accept') {
      if (line.status !== 'matched' || !line.flags) return api({ ok: false, error: 'Nothing to accept on this line.' }, 400);
      if (note.length < 3) return api({ ok: false, error: 'Say why the difference is fine.' }, 400);
      await env.DB.prepare('UPDATE cl_bank_lines SET accepted=1, note=? WHERE id=?').bind(note, line.id).run();
      await audit(env, me, 'bank.accept', 'bank_line', line.id, `${line.txn_date} ₹${lineAmt(line)} flags ${line.flags}: ${note}`);
      return api({ ok: true });
    }
    if (act === 'reopen') {
      await env.DB.prepare("UPDATE cl_bank_lines SET status='open', note=NULL, accepted=0, matched_by=NULL, matched_at=NULL WHERE id=? AND status='ignored'").bind(line.id).run();
      await audit(env, me, 'bank.reopen', 'bank_line', line.id, `${line.txn_date} ₹${lineAmt(line)}`);
      return api({ ok: true });
    }
  }
  return null;
}
