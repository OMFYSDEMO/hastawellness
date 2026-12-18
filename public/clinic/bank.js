// Bank — upload the bank statement, match every line to the app, and see missing entries and entry mistakes.
import { api, esc, icon, toast, modal, formData, busy, field, inp, sel, emptyState } from '../ems/core.js?v=15';

const m2 = n => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fD = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const fS = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
const amt = l => l.debit > 0 ? l.debit : l.credit;
const shortDesc = s => String(s || '').replace(/\/PC\d+/g, '').replace(/IMPS\/NA\/XXXX\d+\//, 'IMPS · ').replace(/\s+/g, ' ').slice(0, 110);
const MODE = { upi: 'UPI', card: 'Card', bank: 'Bank', cheque: 'Cheque', cash: 'Cash', deposit: 'Deposit', online: 'Online', finance: 'Finance' };

export async function viewBank(MAIN, q, ctx) {
  const tab = q.get('tab') || 'sort';
  const qs = new URLSearchParams(); ['account', 'from', 'to'].forEach(k => q.get(k) && qs.set(k, q.get(k)));
  const D = await api('/clinic/bank?' + qs);
  const go = (patch) => { const n = new URLSearchParams(q); Object.entries(patch).forEach(([k, v]) => v ? n.set(k, v) : n.delete(k)); ctx.go('#/bank?' + n); };
  const reload = () => viewBank(MAIN, q, ctx);

  if (!D.accounts.length) {
    MAIN.innerHTML = `<div class="head"><div><h1>Bank</h1><p>Match the bank statement to the app, line by line.</p></div></div>
      <section class="panel">${emptyState('wallet', D.admin ? 'Add the clinic bank account first, then upload its statement.' : 'Ask an admin to add the clinic bank account.')}
      ${D.admin ? `<p style="text-align:center"><button class="btn" data-acc>${icon('plus', 16)}Add bank account</button></p>` : ''}</section>`;
    MAIN.querySelector('[data-acc]')?.addEventListener('click', () => accountModal(D, null, reload));
    return;
  }
  const A = D.account, T = D.totals || {};
  const lines = D.lines || [];
  const flagged = l => l.status === 'matched' && l.flags && !l.accepted;
  const toSort = l => !l.pos && (l.status === 'open' || flagged(l));
  const tabs = [['sort', `To sort${T.open + T.flagged ? ` (${T.open + T.flagged})` : ''}`], ['all', 'All lines'], ['notbank', `Not in bank${D.not_in_bank?.length ? ` (${D.not_in_bank.length})` : ''}`], ['pos', `Card machine${T.pos_flagged ? ` (${T.pos_flagged})` : ''}`], ['mistakes', 'Entry mistakes'], ['imports', 'Statements']];

  const recLine = x => x.entity === 'pos'
    ? `Card + UPI billed on ${esc(fS(x.date))}: card ${m2(x.card)} + UPI ${m2(x.upi)} = <b>${m2(x.amount)}</b>`
    : `${esc(D.ents[x.entity] || x.entity)} #${x.id} · ${m2(x.amount)} · ${esc(fS(x.d))}${x.mode ? ' · ' + esc(MODE[x.mode] || x.mode) : ''}${x.ref ? ' · ref ' + esc(x.ref) : ' · <i>no reference</i>'} · ${esc(x.label || '')}${x.who ? ` · <span class="muted">entered by ${esc(x.who)}</span>` : ''}`;
  const statusPill = l => l.status === 'ignored' ? `<span class="pill closed">No entry needed</span>`
    : l.status === 'open' ? `<span class="pill alert">Not in app</span>`
    : l.flags && !l.accepted ? `<span class="pill warn">Check</span>` : l.flags ? `<span class="pill good">Checked</span>` : `<span class="pill good">Matched</span>`;
  const lineRow = l => `<div class="row" style="align-items:flex-start;flex-wrap:wrap">
      <div style="flex:none;width:62px" class="small"><b>${esc(fS(l.txn_date))}</b></div>
      <div class="grow" style="min-width:260px"><span title="${esc(l.description)}">${esc(shortDesc(l.description))}</span>
        ${l.matches?.length ? `<span class="small" style="display:block;margin-top:3px">${l.matches.map(recLine).join('<br>')}</span>` : ''}
        ${l.status === 'matched' && l.flags ? `<span class="small" style="display:block;margin-top:3px;color:${l.accepted ? 'var(--muted)' : 'var(--gold-ink)'}">${icon('alert-triangle', 13)} ${l.flags.split(',').map(f => esc(D.flags[f] || f)).join(' · ')}${l.flags.includes('pos') ? posDiff(l) : ''}</span>` : ''}
        ${l.note ? `<span class="small muted" style="display:block">Note: ${esc(l.note)}${l.matched_by ? ' (' + esc(l.matched_by) + ')' : ''}</span>` : ''}</div>
      <div style="flex:none;width:120px;text-align:right;font-variant-numeric:tabular-nums"><b style="color:${l.debit > 0 ? '#a33' : 'var(--good,#2e7d4f)'}">${l.debit > 0 ? '−' : '+'}${m2(amt(l))}</b>${l.balance != null ? `<span class="small muted" style="display:block">bal ${m2(l.balance)}</span>` : ''}</div>
      <div style="flex:none;width:96px;text-align:center">${statusPill(l)}</div>
      <div style="flex:none;display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;min-width:150px">
        ${l.status === 'open' ? `<button class="btn sm" data-match="${l.id}">Match</button><button class="btn sm ghost" data-create="${l.id}">Add entry</button><button class="btn sm quiet" data-ignore="${l.id}" title="No entry needed (e.g. bank test credit)">${icon('x', 14)}</button>` : ''}
        ${flagged(l) && !l.pos ? `<button class="btn sm ghost" data-accept="${l.id}">Accept</button>` : ''}${flagged(l) && l.pos ? `<button class="btn sm ghost" data-accept="${l.id}">Explained</button>` : ''}
        ${l.status === 'matched' && !l.pos ? `<button class="btn sm quiet" data-unmatch="${l.id}">Unmatch</button>` : ''}
        ${l.status === 'ignored' ? `<button class="btn sm quiet" data-reopen="${l.id}">Reopen</button>` : ''}</div></div>`;
  function posDiff(l) { const x = l.matches.find(z => z.entity === 'pos'); if (!x) return ''; const d = l.credit - x.amount; return ` — bank ${m2(l.credit)} vs billed ${m2(x.amount)} (${d > 0 ? 'bank has ' + m2(d) + ' more: a card/UPI payment entered as cash or not entered?' : 'bank has ' + m2(-d) + ' less: a payment entered as card/UPI that was cash, or a refund?'})`; }

  let body = '';
  if (!lines.length && !A.last_date) body = `<section class="panel">${emptyState('upload', 'No statement yet. Download the statement from Yes Bank net banking as Excel (.xlsx) or CSV and upload it here.')}</section>`;
  else if (tab === 'sort' || tab === 'all') {
    const list = tab === 'all' ? lines : lines.filter(toSort);
    body = `${tab === 'sort' ? `<p class="small muted" style="margin:-4px 0 10px"><b>Not in app</b>: money moved in the bank with no entry in the app — match it to an entry, or add the entry. <b>Check</b>: matched, but the app entry has a mistake (reference, amount, date or cash/bank). Fix the entry in Expenses, Supplier payments or Payments, then press “Re-check”, or Accept it with a reason.</p>${T.pos_flagged ? `<div class="notice">${icon('alert-triangle', 16)}<span>${T.pos_flagged} card machine settlement${T.pos_flagged > 1 ? 's differ' : ' differs'} from the card + UPI billed. <a href="#" data-gopos><b>Open the Card machine tab</b></a></span></div>` : ''}` : ''}
      <section class="panel flush"><div class="rows">${list.length ? list.map(lineRow).join('') : emptyState('check', tab === 'sort' ? 'Everything in this period is matched. Nice work.' : 'No lines in this period.')}</div></section>`;
  } else if (tab === 'notbank') {
    const nb = D.not_in_bank || [];
    body = `<p class="small muted" style="margin:-4px 0 10px">Entered in the app as paid or received through the bank (bank transfer, UPI, card, cheque or cash deposit), but there is no matching line in the statement for ${esc(fD(D.from))} – ${esc(fD(D.to))}. Usually the reference or amount was typed wrongly (then use Match on the bank line), it was really cash (change the mode), it went through another account, or it was entered twice (void the duplicate). UPI paid at the counter is checked on the Card machine tab.</p>
      <section class="panel flush"><div class="rows">${nb.length ? nb.map(r => `<div class="row"><div style="flex:none;width:62px" class="small"><b>${esc(fS(r.d))}</b></div><div class="grow">${esc(D.ents[r.entity])} #${r.id} · ${esc(r.label)}<span class="small muted" style="display:block">${esc(MODE[r.mode] || r.mode)}${r.ref ? ' · ref ' + esc(r.ref) : ' · no reference'}${r.who ? ' · entered by ' + esc(r.who) : ''}</span></div><b style="color:${r.dir === 'out' ? '#a33' : 'var(--good,#2e7d4f)'}">${r.dir === 'out' ? '−' : '+'}${m2(r.amount)}</b></div>`).join('') : emptyState('check', 'Every bank entry in the app is in the statement.')}</div></section>`;
  } else if (tab === 'pos') {
    const P = lines.filter(l => l.pos).slice().reverse();
    let run = 0;
    const rows = P.map(l => { const x = (l.matches || []).find(z => z.entity === 'pos') || { amount: 0, card: 0, upi: 0, date: '' }; const d = Math.round((l.credit - x.amount) * 100) / 100; run += d;
      return `<tr style="${l.flags && !l.accepted ? 'background:var(--gold-soft)' : ''}"><td>${esc(fS(l.txn_date))}</td><td>${esc(fS(x.date))}</td><td class="n">${m2(x.card)}</td><td class="n">${m2(x.upi)}</td><td class="n">${m2(x.amount)}</td><td class="n"><b>${m2(l.credit)}</b></td><td class="n" style="color:${Math.abs(d) < 5 ? 'inherit' : d > 0 ? '#2e7d4f' : '#a33'}">${d > 0 ? '+' : ''}${m2(d)}</td><td class="n muted">${m2(run)}</td><td>${l.flags && !l.accepted ? `<button class="btn sm ghost" data-accept="${l.id}">Explained</button>` : l.accepted ? `<span title="${esc(l.note || '')}">Explained</span>` : 'OK'}</td></tr>`; }).join('');
    body = `<p class="small muted" style="margin:-4px 0 10px">The card machine pays each day's card and UPI (QR) collections into the bank the next day, less a small card fee. Each settlement is compared with the card + UPI payments entered in the app for the day before. <b>Bank more than the app</b>: a card or UPI payment was entered as cash, or not entered. <b>Bank less</b>: a payment entered as card/UPI was really cash, or there was a refund. The running total shows whether a difference evens out the next day.</p>
      <section class="panel flush" style="overflow:auto"><table class="bank-t" style="width:100%;border-collapse:collapse;font-size:13.5px"><thead><tr><th>Paid in</th><th>Billed on</th><th class="n">Card</th><th class="n">UPI</th><th class="n">App total</th><th class="n">Bank</th><th class="n">Difference</th><th class="n">Running</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan=9>No card machine settlements in this period.</td></tr>'}</tbody></table></section>`;
  } else if (tab === 'mistakes') {
    const M = D.mistakes || [];
    const byFlag = Object.keys(D.flags).filter(f => f !== 'pos').map(f => [f, lines.filter(l => l.status === 'matched' && (l.flags || '').split(',').includes(f))]).filter(([, l]) => l.length);
    body = `<p class="small muted" style="margin:-4px 0 10px">Mistakes found by checking the app's entries against the bank for ${esc(fD(D.from))} – ${esc(fD(D.to))}, by the person who made the entry. Use it to coach, not to blame: most are typing slips in references and dates.</p>
      <section class="panel flush" style="overflow:auto;margin-bottom:14px"><table class="bank-t" style="width:100%;border-collapse:collapse;font-size:13.5px"><thead><tr><th>Entered by</th><th class="n">Wrong / missing reference</th><th class="n">Wrong amount</th><th class="n">Wrong date</th><th class="n">Cash vs bank</th><th class="n">Not in bank</th><th class="n">Total</th></tr></thead><tbody>
      ${M.length ? M.map(p => `<tr><td><b>${esc(p.who)}</b></td><td class="n">${p.ref || ''}</td><td class="n">${p.amount || ''}</td><td class="n">${p.date || ''}</td><td class="n">${p.mode || ''}</td><td class="n">${p.notbank || ''}</td><td class="n"><b>${p.total}</b></td></tr>`).join('') : '<tr><td colspan=7>No entry mistakes found in this period.</td></tr>'}
      <tr><td><b>Bank lines with no app entry</b></td><td colspan=5 class="small muted">Not entered by anyone yet</td><td class="n"><b>${T.open || 0}</b></td></tr></tbody></table></section>
      ${byFlag.map(([f, l]) => `<section class="panel flush" style="margin-bottom:14px"><div style="padding:14px 18px 4px"><b>${esc(D.flags[f])}</b> <span class="muted">(${l.length})</span></div><div class="rows">${l.map(lineRow).join('')}</div></section>`).join('')}`;
  } else {
    body = `<section class="panel flush"><div class="rows">${(D.imports || []).length ? D.imports.map(i => `<div class="row"><span style="flex:none;width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:var(--teal-mist,#eef5f4);color:var(--teal)">${icon('file-text', 17)}</span><div class="grow"><b>${esc(i.file_name || 'Statement')}</b> · ${esc(fD(i.from_date))} – ${esc(fD(i.to_date))}
      <span class="small muted" style="display:block">${i.lines_added} lines added${i.lines_skipped ? `, ${i.lines_skipped} already there` : ''} · uploaded by ${esc(i.staff_name || '—')} · ${esc(fD(i.created_at.slice(0, 10)))}${i.opening != null ? ` · opening ${m2(i.opening)}` : ''}${i.closing != null ? ` · closing ${m2(i.closing)}` : ''}</span>
      ${i.check_note ? `<span class="small" style="display:block;color:#a33">${icon('alert-triangle', 13)} Check: ${esc(i.check_note)}</span>` : `<span class="small" style="display:block;color:var(--good,#2e7d4f)">${icon('check', 13)} Balances add up</span>`}</div></div>`).join('') : emptyState('file-text', 'No statements uploaded yet.')}</div></section>`;
  }

  MAIN.innerHTML = `<div class="head"><div><h1>Bank</h1><p>${esc(A.name)}${A.bank ? ' · ' + esc(A.bank) : ''}${A.last4 ? ' ••' + esc(A.last4) : ''}${A.last_date ? ` · statement up to ${esc(fD(A.last_date))}` : ''}</p></div>
    <div class="acts">${D.accounts.length > 1 ? sel('acct', D.accounts.map(a => [a.id, a.name]), A.id).replace('<select', '<select data-acct style="width:auto"') : ''}
      <button class="btn" data-up>${icon('upload', 16)}Upload statement</button>${A.last_date ? `<button class="btn ghost" data-rerun>${icon('refresh-cw', 16)}Re-check</button>` : ''}${D.admin ? `<button class="btn ghost icon" data-accs aria-label="Bank accounts" title="Bank accounts">${icon('settings', 16)}</button>` : ''}</div></div>
    ${A.last_date ? `<div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="kpi"><span class="l">${icon('wallet', 16)}Bank balance</span><span class="v">${m2(A.balance)}</span><span class="s">as at ${esc(fD(A.last_date))}</span></div>
      <div class="kpi"><span class="l">${icon('info', 16)}Not in app</span><span class="v" style="color:${T.open ? '#a33' : 'inherit'}">${T.open}</span><span class="s">bank lines with no entry</span></div>
      <div class="kpi"><span class="l">${icon('alert-triangle', 16)}Entries to check</span><span class="v" style="color:${T.flagged ? 'var(--gold-ink)' : 'inherit'}">${T.flagged}</span><span class="s">matched, with a mistake${T.pos_flagged ? ` · ${T.pos_flagged} card days differ` : ''}</span></div>
      <div class="kpi"><span class="l">${icon('check', 16)}Matched</span><span class="v">${T.matched}</span><span class="s">of ${lines.length} lines · ${(D.not_in_bank || []).length} app entries not in bank</span></div></div>
    ${T.opening != null ? `<p class="small muted" style="margin:-8px 0 12px">${esc(fD(D.from))} – ${esc(fD(D.to))}: opening ${m2(T.opening)} + in ${m2(T.in)} − out ${m2(T.out)} = closing ${m2(T.closing)}${Math.abs(T.opening + T.in - T.out - T.closing) < 0.01 ? ' ✓' : ' <b style="color:#a33">— does not add up: a line may be missing</b>'}</p>` : ''}
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px"><div class="seg">${tabs.map(([k, l]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>
      <span style="margin-left:auto;display:flex;gap:6px;align-items:center" class="small">From <input class="in" type="date" data-from value="${esc(D.from)}" style="width:auto"> to <input class="in" type="date" data-to value="${esc(D.to)}" style="width:auto"></span></div>` : ''}${body}`;

  MAIN.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go({ tab: b.dataset.t }));
  MAIN.querySelector('[data-gopos]')?.addEventListener('click', e => { e.preventDefault(); go({ tab: 'pos' }); });
  MAIN.querySelector('[data-acct]')?.addEventListener('change', e => go({ account: e.target.value, from: '', to: '' }));
  MAIN.querySelector('[data-from]')?.addEventListener('change', e => go({ from: e.target.value }));
  MAIN.querySelector('[data-to]')?.addEventListener('change', e => go({ to: e.target.value }));
  MAIN.querySelector('[data-up]').onclick = () => uploadModal(D, reload);
  MAIN.querySelector('[data-accs]')?.addEventListener('click', () => accountModal(D, A, reload));
  const rr = MAIN.querySelector('[data-rerun]');
  if (rr) rr.onclick = () => busy(rr, () => api('/clinic/bank/automatch', { method: 'POST', body: { account_id: A.id } })).then(x => { toast(x.matched ? `${x.matched} more line${x.matched > 1 ? 's' : ''} matched` : 'Re-checked'); reload(); }).catch(() => {});
  const byId = id => lines.find(l => l.id === +id);
  const post = (id, act, body) => api(`/clinic/bank/lines/${id}/${act}`, { method: 'POST', body: body || {} });
  MAIN.querySelectorAll('[data-match]').forEach(b => b.onclick = () => matchModal(D, byId(b.dataset.match), reload));
  MAIN.querySelectorAll('[data-create]').forEach(b => b.onclick = () => createModal(D, byId(b.dataset.create), reload));
  MAIN.querySelectorAll('[data-ignore]').forEach(b => b.onclick = () => { const note = prompt('Why does this line need no entry in the app? (e.g. bank test credit, reversed transaction)'); if (note) post(b.dataset.ignore, 'ignore', { note }).then(() => { toast('Marked'); reload(); }).catch(e => toast(e.message, true)); });
  MAIN.querySelectorAll('[data-accept]').forEach(b => b.onclick = () => { const note = prompt('Why is this difference fine? (e.g. card fee, Azelia confirmed the payment, collected late)'); if (note) post(b.dataset.accept, 'accept', { note }).then(() => { toast('Accepted'); reload(); }).catch(e => toast(e.message, true)); });
  MAIN.querySelectorAll('[data-unmatch]').forEach(b => b.onclick = () => { if (confirmUnmatch()) post(b.dataset.unmatch, 'unmatch').then(() => { toast('Unmatched'); reload(); }).catch(e => toast(e.message, true)); });
  MAIN.querySelectorAll('[data-reopen]').forEach(b => b.onclick = () => post(b.dataset.reopen, 'reopen').then(() => { toast('Reopened'); reload(); }).catch(e => toast(e.message, true)));
}
const confirmUnmatch = () => true; // unmatching only removes the link; the app entry itself is untouched

function matchModal(D, l, reload) {
  modal({ title: `Match ${l.debit > 0 ? 'payment' : 'receipt'} of ${m2(amt(l))} on ${fD(l.txn_date)}`, wide: true, body: `<p class="small muted" style="margin-top:0">${esc(shortDesc(l.description))}</p><div data-c>Loading…</div>`,
    actions: `<span class="small" data-sum style="margin-right:auto"></span><button class="btn ghost" data-close>Cancel</button><button class="btn" data-save disabled>${icon('check', 16)}Match</button>`,
    async onMount(el, close) {
      const C = await api(`/clinic/bank/lines/${l.id}/candidates`).catch(e => { toast(e.message, true); return null; }); if (!C) return;
      const box = el.querySelector('[data-c]'), sv = el.querySelector('[data-save]'), sum = el.querySelector('[data-sum]');
      box.innerHTML = C.candidates.length ? `<p class="small" style="margin:0 0 8px">Tick the app entr${l.debit > 0 ? 'y' : 'y'} (or entries, if one bank transfer paid several) that this bank line is.</p><div class="rows" style="max-height:52vh;overflow:auto;border:1px solid var(--line-soft);border-radius:12px">${C.candidates.map((r, i) => `<label class="row" style="cursor:pointer;align-items:flex-start"><input type="checkbox" value="${i}" style="margin-top:4px">
        <div class="grow">${esc(D.ents[r.entity])} #${r.id} · <b>${m2(r.amount)}</b> · ${esc(fS(r.d))} · ${esc(MODE[r.mode] || r.mode || '')}${r.ref ? ' · ref ' + esc(r.ref) : ''}<span class="small muted" style="display:block">${esc(r.label)}${r.who ? ' · entered by ' + esc(r.who) : ''}</span>
        <span class="small">${r.refHit ? '<span class="pill good">Same reference</span> ' : ''}${r.same ? '<span class="pill good">Same amount</span> ' : ''}${r.dd ? `<span class="pill ${Math.abs(r.dd) > 3 ? 'warn' : ''}">${Math.abs(r.dd)} day${Math.abs(r.dd) > 1 ? 's' : ''} ${r.dd > 0 ? 'after' : 'before'} the bank</span> ` : ''}${r.mode === 'cash' ? '<span class="pill warn">Entered as cash</span>' : ''}</span></div></label>`).join('')}</div>`
        : `<p>${icon('info', 16)} No app entry looks like this line. Use <b>Add entry</b> instead${l.credit > 0 ? ', or record the patient payment / cash deposit first and come back' : ''}.</p>`;
      const pick = () => [...box.querySelectorAll('input:checked')].map(i => C.candidates[+i.value]);
      box.onchange = () => { const p = pick(), t = p.reduce((a, r) => a + r.amount, 0); sv.disabled = !p.length; sum.innerHTML = p.length ? `Selected ${m2(t)} of ${m2(amt(l))}${Math.abs(t - amt(l)) > 0.5 ? ' <b style="color:var(--gold-ink)">— amounts differ, it will be flagged</b>' : ' ✓'}` : ''; };
      sv.onclick = () => busy(sv, () => api(`/clinic/bank/lines/${l.id}/match`, { method: 'POST', body: { records: pick().map(r => ({ entity: r.entity, id: r.id })) } }), true)
        .then(x => { toast(x.flags && x.flags.length ? 'Matched — flagged for checking' : 'Matched'); close(); reload(); }).catch(e => toast(e.message, true));
    } });
}

function createModal(D, l, reload) {
  const out = l.debit > 0;
  modal({ title: `Add the app entry for ${m2(amt(l))} on ${fD(l.txn_date)}`, wide: true, body: `<p class="small muted" style="margin-top:0">${esc(shortDesc(l.description))}</p><div data-c>Loading…</div>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save disabled>${icon('check', 16)}Save and match</button>`,
    async onMount(el, close) {
      const C = await api(`/clinic/bank/lines/${l.id}/candidates`).catch(e => { toast(e.message, true); return null; }); if (!C) return;
      const box = el.querySelector('[data-c]'), sv = el.querySelector('[data-save]');
      const types = out ? [['expense', 'Expense'], ['supplier_payment', 'Supplier payment'], ['director_loan', 'Director loan repayment']] : [['director_loan', 'Money lent by a director']];
      const sup = C.suppliers.map(s => [s.id, s.name]), dirs = C.directors.map(p => [p.id, p.name]);
      const guessSup = (C.suppliers.find(s => l.description.toUpperCase().includes(s.name.toUpperCase().split(' ')[0]) && s.name.split(' ')[0].length > 2) || {}).id || '';
      box.innerHTML = `<form data-f class="stack">
        <div style="display:flex;gap:14px;flex-wrap:wrap">${types.map(([k, t], i) => `<label style="display:flex;gap:6px;align-items:center"><input type="radio" name="type" value="${k}" ${i === 0 ? 'checked' : ''}> ${t}</label>`).join('')}</div>
        <div data-x="expense" class="stack">${field('Category', sel('category', [['', 'Choose…'], ...D.cats.map(c => [c, c])], ''))}<div class="grid2">${field('Paid to', inp('payee', '', 'maxlength="100"'))}${field('Paid by', sel('mode', Object.entries(D.exp_modes).filter(([k]) => k !== 'cash'), /PCA:|POS/.test(l.description) ? 'card' : /UPI/.test(l.description) ? 'upi' : 'bank'))}</div>${field('What it was for', inp('description', '', 'maxlength="200"'))}${field('Bill / invoice no.', inp('bill_no', '', 'maxlength="60"'), 'optional')}</div>
        <div data-x="supplier_payment" class="stack" hidden>${field('Supplier', sel('supplier_id', [['', 'Choose…'], ...sup], guessSup))}<div data-plink></div><p class="small muted">The payment must be against the supplier's bill (goods received), or an approved order if it was an advance. If the bill is not entered yet, enter it in Stock first and come back.</p></div>
        <div data-x="director_loan" class="stack" hidden>${dirs.length ? field('Director', sel('person_id', dirs, dirs[0][0])) : '<p>Add the directors in Company docs first.</p>'}</div>
        ${field('Bank reference', inp('reference', C.ref || l.ref || '', 'maxlength="80"'))}</form>
        ${!out ? '<p class="small muted">A patient payment or cash deposit? Record it in the patient’s bill or the cash book first, then use <b>Match</b>.</p>' : ''}`;
      sv.disabled = false;
      const f = box.querySelector('[data-f]');
      const show = () => { const t = formData(f).type; box.querySelectorAll('[data-x]').forEach(x => x.hidden = x.dataset.x !== t); };
      const plink = box.querySelector('[data-plink]'); let lastSup = null;
      const loadLinks = async () => { const sid = f.supplier_id && f.supplier_id.value; if (!plink || sid === lastSup) return; lastSup = sid; if (!sid) { plink.innerHTML = ''; return; }
        const d = await api('/clinic/suppliers/' + sid).catch(() => null); if (!d || f.supplier_id.value !== sid) return;
        plink.innerHTML = field('Against', sel('link', window.payLinkOpts ? window.payLinkOpts(d) : [['', '—']], ''), 'bill, or approved order for an advance'); };
      f.onchange = () => { show(); loadLinks(); }; show(); loadLinks();
      sv.onclick = () => busy(sv, () => api(`/clinic/bank/lines/${l.id}/create`, { method: 'POST', body: formData(f) }), true).then(() => { toast('Entry added and matched'); close(); reload(); }).catch(e => toast(e.message, true));
    } });
}

function accountModal(D, a, reload) {
  modal({ title: 'Bank accounts', body: `${D.accounts.length ? `<div class="small muted" style="margin-bottom:8px">${D.accounts.map(x => `${esc(x.name)}${x.last4 ? ' ••' + esc(x.last4) : ''}`).join(' · ')}</div>` : ''}<form data-f class="stack">
    ${field('Account name', inp('name', a ? a.name : 'Clinic current account', 'maxlength="60"'))}<div class="grid2">${field('Bank', inp('bank', a ? a.bank || '' : 'Yes Bank', 'maxlength="60"'))}${field('Last 4 digits', inp('last4', a ? a.last4 || '' : '', 'inputmode="numeric" maxlength="4"'), 'not the full number')}</div>
    ${field('Card machine merchant ID (MID)', inp('pos_mid', a ? a.pos_mid || '' : '', 'maxlength="30"'), 'as it appears on POS settlement lines, optional')}
    ${a ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="new"> Save as a new account instead</label>` : ''}</form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>${icon('check', 16)}Save</button>`,
    onMount(el, close) { const f = el.querySelector('[data-f]'), sv = el.querySelector('[data-save]'); sv.onclick = () => { const v = formData(f); if (a && !v.new) v.id = a.id; busy(sv, () => api('/clinic/bank/accounts', { method: 'POST', body: v }), true).then(() => { toast('Saved'); close(); reload(); }).catch(e => toast(e.message, true)); }; } });
}

/* ---------------- statement upload (read in the browser) ---------------- */
function loadXlsx() {
  if (window.XLSX && window.XLSX.read) return Promise.resolve(window.XLSX);
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = '/clinic/vendor/xlsx.mini.min.js'; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error('Could not load the spreadsheet reader.')); document.head.appendChild(s); });
}
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = n => String(n).padStart(2, '0');
function toDate(v, XL) {
  if (v instanceof Date) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = XL.SSF.parse_date_code(v); return `${d.y}-${pad(d.m)}-${pad(d.d)}`; }
  const s = String(v || '').trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
  if ((m = s.match(/^(\d{1,2})[\s\-]([A-Za-z]{3})[A-Za-z]*[\s\-,]+(\d{2,4})/))) { const mo = MON[m[2].toLowerCase()]; if (mo) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${pad(mo)}-${pad(m[1])}`; }
  return null;
}
const num = v => { if (typeof v === 'number') return v; const s = String(v || '').replace(/INR|Rs\.?|₹|,|\s/gi, ''); if (!s) return 0; const neg = /\(.*\)|-$|Dr$/i.test(s); const n = parseFloat(s.replace(/[()]|Dr$|Cr$/gi, '')); return isNaN(n) ? 0 : neg ? -Math.abs(n) : n; };
function parseStatement(aoa, XL) {
  const H = r => r.map(c => String(c || '').trim().toLowerCase());
  const hi = aoa.findIndex(r => { const h = H(r); return h.some(c => /date/.test(c)) && (h.some(c => /withdraw|debit/.test(c)) || h.some(c => /^amount/.test(c))) && h.some(c => /narration|description|particular|remark|details/.test(c)); });
  if (hi < 0) throw new Error('Could not find the header row (Date, Description, Withdrawals, Deposits, Balance). Download the statement as Excel or CSV from net banking.');
  const h = H(aoa[hi]), col = (re, not) => h.findIndex(c => re.test(c) && !(not && not.test(c)));
  let cDate = col(/^(transaction|txn|tran)\s*date|^date$/); if (cDate < 0) cDate = col(/date/, /value/);
  const cDesc = col(/narration|description|particular|remark|details/), cRef = col(/ref|chq|cheque|utr/), cDr = col(/withdraw|debit|^dr\b/), cCr = col(/deposit|credit|^cr\b/), cBal = col(/balance/), cAmt = col(/^amount/), cType = col(/dr\s*\/\s*cr|type|cr\/dr/);
  const meta = {}; for (const r of aoa.slice(0, hi)) { const k = String(r[0] || '').toLowerCase(); const v = r.slice(1).find(x => String(x).trim()); if (/opening/.test(k)) meta.opening = num(v); if (/closing/.test(k)) meta.closing = num(v); }
  let rows = [];
  for (const r of aoa.slice(hi + 1)) {
    const date = toDate(r[cDate], XL); if (!date) continue;
    let debit = cDr >= 0 ? Math.abs(num(r[cDr])) : 0, credit = cCr >= 0 ? Math.abs(num(r[cCr])) : 0;
    if (cDr < 0 && cAmt >= 0) { const a = num(r[cAmt]), t = String(r[cType] || '').toLowerCase(); if (/dr|debit|withdraw/.test(t) || a < 0) debit = Math.abs(a); else credit = Math.abs(a); }
    if (!(debit > 0) && !(credit > 0)) continue;
    rows.push({ date, desc: String(r[cDesc] || '').trim(), ref: cRef >= 0 ? String(r[cRef] || '').trim() : '', debit, credit, balance: cBal >= 0 && String(r[cBal]).trim() !== '' ? num(r[cBal]) : null });
  }
  if (rows.length > 1 && rows[0].date > rows[rows.length - 1].date) rows.reverse(); // newest first → oldest first
  return { rows, ...meta };
}
function uploadModal(D, reload) {
  let P = null, fname = '';
  modal({ title: `Upload statement — ${D.account.name}`, wide: true, body: `<div class="stack"><p class="small muted" style="margin:0">Download the statement from net banking as Excel (.xlsx) or CSV, for any period. Lines already uploaded are skipped, so overlapping periods are fine. Matching runs straight after.</p>
    <input class="in" type="file" accept=".xlsx,.xls,.csv" data-file><div data-prev></div></div>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-go disabled>${icon('upload', 16)}Upload and match</button>`,
    onMount(el, close) {
      const gb = el.querySelector('[data-go]'), prev = el.querySelector('[data-prev]');
      el.querySelector('[data-file]').onchange = async e => {
        const f = e.target.files[0]; if (!f) return; fname = f.name; gb.disabled = true; prev.innerHTML = 'Reading…';
        try {
          const XL = await loadXlsx(), wb = XL.read(await f.arrayBuffer(), { type: 'array', cellDates: false, raw: f.name.toLowerCase().endsWith('.csv') });
          const ws = wb.Sheets[wb.SheetNames[0]];
          P = parseStatement(XL.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true }), XL);
          if (!P.rows.length) throw new Error('No transactions found in the file.');
          const tin = P.rows.reduce((a, r) => a + r.credit, 0), tout = P.rows.reduce((a, r) => a + r.debit, 0);
          prev.innerHTML = `<div class="notice" style="background:var(--teal-mist,#eef5f4);color:var(--teal-ink,#16393c)">${icon('file-text', 16)}<span><b>${P.rows.length} transactions</b>, ${esc(fD(P.rows[0].date))} – ${esc(fD(P.rows[P.rows.length - 1].date))}. Money in ${m2(tin)}, money out ${m2(tout)}${P.opening != null ? `. Opening ${m2(P.opening)}` : ''}${P.closing != null ? `, closing ${m2(P.closing)}` : ''}.</span></div>
            <div class="small" style="max-height:200px;overflow:auto">${P.rows.slice(-6).reverse().map(r => `<div>${esc(fS(r.date))} · ${esc(shortDesc(r.desc).slice(0, 70))} · <b>${r.debit ? '−' + m2(r.debit) : '+' + m2(r.credit)}</b></div>`).join('')}<div class="muted">…latest 6 shown</div></div>`;
          gb.disabled = false;
        } catch (err) { prev.innerHTML = `<p style="color:#a33">${esc(err.message)}</p>`; }
      };
      gb.onclick = () => busy(gb, () => api('/clinic/bank/import', { method: 'POST', body: { account_id: D.account.id, file_name: fname, opening: P.opening, closing: P.closing, rows: P.rows } }), true)
        .then(x => { toast(`${x.added} lines added${x.skipped ? `, ${x.skipped} already there` : ''} · ${x.matched} matched`); if (x.notes && x.notes.length) alertNotes(x.notes); close(); reload(); }).catch(e => toast(e.message, true));
    } });
}
function alertNotes(notes) { modal({ title: 'Check the statement', body: `<p>The statement was uploaded, but:</p><ul>${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul><p class="small muted">If a line is missing, download the full period again and upload it — lines already in are skipped.</p>`, actions: '<button class="btn" data-close>OK</button>' }); }
