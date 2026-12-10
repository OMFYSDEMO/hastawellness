// Company documents — HASWEL CARE records and the register of directors and shareholders (clinic admin only).
import { api, esc, icon, toast, modal, formData, busy, field, inp, sel, emptyState, BASE, initials } from '../ems/core.js?v=15';

const fD = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const maskPan = p => p ? p.slice(0, 2) + '•••' + p.slice(5, 9) + p.slice(9) : '';
const fileUrl = (id, dl) => `${BASE}/api/clinic/company/docs/${id}/file${dl ? '?dl=1' : ''}`;

function expiryPill(d, today) {
  if (!d.expires_on) return '';
  const days = Math.round((new Date(d.expires_on) - new Date(today)) / 864e5);
  const [bg, fg, t] = days < 0 ? ['#fdeaea', '#a33', `Expired ${fD(d.expires_on)}`] : days <= 60 ? ['var(--gold-soft,#f6efdc)', 'var(--gold-ink,#7a5d1a)', `Expires ${fD(d.expires_on)} (${days} days)`] : ['var(--teal-mist,#eef5f4)', 'var(--teal,#34595e)', `Valid to ${fD(d.expires_on)}`];
  return `<span class="pill" style="background:${bg};color:${fg}">${esc(t)}</span>`;
}

export async function viewCompany(MAIN, tab, ctx) {
  const D = await api('/clinic/company');
  const docsOf = pid => D.docs.filter(d => (d.person_id || null) === (pid || null) && (tab === 'archived' ? d.archived : !d.archived));
  const totalShares = D.people.filter(p => p.active && p.shares).reduce((a, p) => a + p.shares, 0);
  const who = D.access.map(id => (D.staff.find(s => s.id === id) || {}).name).filter(Boolean);
  const tabs = [['company', 'Company'], ['people', 'Directors & shareholders'], ['loans', 'Director loans'], ['archived', 'Archived']].concat(D.super ? [['access', 'Access']] : []);
  const docRow = d => `<div class="row" style="flex-wrap:wrap"><span style="flex:none;width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:var(--teal-mist,#eef5f4);color:var(--teal)">${icon(d.file_type === 'application/pdf' ? 'file-text' : 'camera', 17)}</span>
      <div class="grow" style="min-width:220px"><b>${esc(d.title)}</b> ${expiryPill(d, D.today)}
        <span class="small muted" style="display:block">${esc(d.category)}${d.doc_no ? ' · No. ' + esc(d.doc_no) : ''}${d.issued_on ? ' · issued ' + esc(fD(d.issued_on)) : ''}${d.file_size ? ' · ' + kb(d.file_size) : ''} · added by ${esc(d.uploaded_by || '—')}</span>
        ${d.notes ? `<span class="small" style="display:block">${esc(d.notes)}</span>` : ''}</div>
      <a class="btn sm ghost" href="${fileUrl(d.id)}" target="_blank" rel="noopener">${icon('eye', 15)}View</a><a class="btn sm ghost icon" href="${fileUrl(d.id, 1)}" aria-label="Download">${icon('download', 15)}</a>
      <button class="btn sm ghost icon" data-ed="${d.id}" aria-label="Edit">${icon('pencil', 15)}</button></div>`;
  const byCat = (list, cats) => cats.map(c => [c, list.filter(d => d.category === c)]).filter(([, l]) => l.length)
    .map(([c, l]) => `<div class="small muted" style="padding:12px 18px 4px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">${esc(c)}</div>${l.map(docRow).join('')}`).join('');

  let body = '', L = null;
  if (tab === 'loans') {
    L = await api('/clinic/company/loans');
    const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
    const nameOf = id => (L.directors.find(p => p.id === id) || {}).name || '—';
    body = `<p class="small muted" style="margin:-4px 0 12px">Money a director lends HASWEL CARE to cover a shortfall, and what the company has paid back. Remuneration is not recorded here: it goes in Expenses as "Directors' remuneration".</p>
      ${L.directors.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin-bottom:14px">${L.balances.map(b => `<section class="panel" style="margin:0"><b>${esc(b.name)}</b>
        <table style="width:100%;margin-top:8px;font-size:14px"><tr><td class="muted">Lent to the company</td><td style="text-align:right">${inr(b.lent)}</td></tr><tr><td class="muted">Repaid by the company</td><td style="text-align:right">${inr(b.repaid)}</td></tr>
        <tr><td style="padding-top:6px"><b>${b.owed >= 0 ? 'Company owes' : 'Over-repaid'}</b></td><td style="text-align:right;padding-top:6px"><b style="font-size:18px;color:${b.owed < 0 ? '#a33' : 'var(--teal)'}">${inr(Math.abs(b.owed))}</b></td></tr></table>
        ${b.owed < 0 ? '<p class="small" style="color:#a33;margin:6px 0 0">Repayments are more than the loans recorded. Add the money lent.</p>' : ''}</section>`).join('')}</div>` : `<section class="panel">${emptyState('users', 'Add the directors on the "Directors & shareholders" tab first.')}</section>`}
      ${L.unmatched.length ? `<section class="panel flush" style="margin-bottom:14px"><div style="padding:14px 18px 4px"><b>Repayments in Expenses not yet matched to a director</b><span class="small muted" style="display:block">Expenses under "Director loans & reimbursements". Match each one so it counts once.</span></div>
        <div class="rows">${L.unmatched.map(x => `<div class="row"><div class="grow"><b>${inr(x.amount)}</b> · ${esc(fD(x.spent_on))} · ${esc(x.payee || '')}<span class="small muted" style="display:block">${esc(x.description || '')}</span></div><button class="btn sm" data-match="${x.id}">Match to director</button></div>`).join('')}</div></section>` : ''}
      <section class="panel flush"><div class="rows">${L.entries.length ? L.entries.map(e => `<div class="row" style="${e.voided ? 'opacity:.5' : ''}"><span class="pill" style="background:${e.kind === 'in' ? 'var(--teal-mist,#eef5f4)' : '#fff4e0'};color:${e.kind === 'in' ? 'var(--teal)' : '#8a5a00'}">${e.kind === 'in' ? 'Lent' : 'Repaid'}</span>
        <div class="grow"><b>${inr(e.amount)}</b> · ${esc(nameOf(e.person_id))} · ${esc(fD(e.txn_date))}${e.mode ? ' · ' + esc(L.modes[e.mode] || e.mode) : ''}${e.reference ? ' · ref ' + esc(e.reference) : ''}
          <span class="small muted" style="display:block">${esc(e.note || e.exp_desc || '')}${e.expense_id ? ' · linked to expense' : ''}${e.voided ? ' · VOIDED: ' + esc(e.void_reason || '') : ''}</span></div>
        ${e.voided ? '' : `<button class="btn sm ghost" data-void="${e.id}">Void</button>`}</div>`).join('') : emptyState('file-text', 'No entries yet. Record each time a director puts money in, and each repayment.')}</div></section>`;
  } else if (tab === 'company') {
    const list = docsOf(null);
    body = `<section class="panel flush"><div class="rows">${list.length ? byCat(list, D.cats) : emptyState('file-text', 'No company documents yet. Start with the Certificate of Incorporation, company PAN, GST certificate, MOA and AOA.')}</div></section>`;
  } else if (tab === 'people') {
    body = `${D.people.length && totalShares ? `<section class="panel" style="margin-bottom:14px"><h3 style="margin:0 0 8px">Shareholding</h3><table style="width:100%;border-collapse:collapse">${D.people.filter(p => p.active && p.shares).map(p => `<tr><td style="padding:6px 0;border-bottom:1px solid var(--line)">${esc(p.name)}</td><td style="text-align:right;border-bottom:1px solid var(--line)">${p.shares.toLocaleString('en-IN')} ${esc(p.share_class || 'equity')}</td><td style="text-align:right;width:80px;border-bottom:1px solid var(--line)"><b>${(p.shares * 100 / totalShares).toFixed(2)}%</b></td></tr>`).join('')}<tr><td style="padding:6px 0"><b>Total</b></td><td style="text-align:right"><b>${totalShares.toLocaleString('en-IN')}</b></td><td style="text-align:right"><b>100%</b></td></tr></table></section>` : ''}
      ${D.people.length ? D.people.map(p => `<section class="panel flush" style="margin-bottom:14px;${p.active ? '' : 'opacity:.6'}"><div class="row" style="flex-wrap:wrap"><span class="avatar">${esc(initials(p.name))}</span>
        <div class="grow" style="min-width:240px"><b style="font-size:17px">${esc(p.name)}</b> ${p.roles.split(',').filter(Boolean).map(r => `<span class="pill" style="background:var(--teal-mist,#eef5f4);color:var(--teal)">${esc(D.roles[r] || r)}</span>`).join(' ')}${p.active ? '' : ' <span class="pill">Ceased</span>'}
          <span class="small muted" style="display:block">${[p.din ? 'DIN ' + esc(p.din) : '', p.pan ? 'PAN ' + esc(maskPan(p.pan)) : '', p.nationality ? esc(p.nationality) : '', p.shares ? `${p.shares.toLocaleString('en-IN')} shares${totalShares ? ` (${(p.shares * 100 / totalShares).toFixed(2)}%)` : ''}` : '', p.appointed_on ? 'appointed ' + esc(fD(p.appointed_on)) : '', p.ceased_on ? 'ceased ' + esc(fD(p.ceased_on)) : ''].filter(Boolean).join(' · ')}</span>
          ${p.email || p.phone ? `<span class="small muted" style="display:block">${esc([p.email, p.phone].filter(Boolean).join(' · '))}</span>` : ''}</div>
        <button class="btn sm" data-addp="${p.id}">${icon('upload', 15)}Add document</button><button class="btn sm ghost icon" data-ep="${p.id}" aria-label="Edit">${icon('pencil', 15)}</button></div>
        <div class="rows">${docsOf(p.id).map(docRow).join('') || '<p class="small muted" style="padding:6px 18px 14px">No documents yet.</p>'}</div></section>`).join('')
        : `<section class="panel">${emptyState('users', 'Add each director and shareholder, then attach their passport, PAN, DIN/KYC and appointment documents.')}</section>`}`;
  } else if (tab === 'archived') {
    const list = D.docs.filter(d => d.archived);
    body = `<section class="panel flush"><div class="rows">${list.length ? list.map(docRow).join('') : emptyState('file-text', 'Nothing archived. Archive old versions when you upload a renewed licence or new passport.')}</div></section>`;
  } else {
    body = `<section class="panel"><h3 style="margin:0 0 6px">Who can open company documents</h3><p class="small muted">The clinic admin always can. Tick anyone else who needs access (for example the company accountant's login). Every view and download is recorded.</p>
      <form data-acc class="stack" style="margin-top:10px">${D.staff.map(s => `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" value="${s.id}" ${D.access.includes(s.id) ? 'checked' : ''}> ${esc(s.name)}</label>`).join('')}</form>
      <p style="margin-top:12px"><button class="btn" data-saveacc>${icon('check', 16)}Save access</button></p></section>`;
  }

  MAIN.innerHTML = `<div class="head"><div><h1>Company documents</h1><p>HASWEL CARE Private Limited · company records, directors and shareholders.<br><span style="display:inline-flex;gap:5px;align-items:center">${icon('lock', 13)}Private: clinic admin${who.length ? ', ' + esc(who.join(', ')) : ' only'}. Every view and download is logged.</span></p></div>
    <div class="acts">${tab === 'people' ? `<button class="btn ghost" data-newp>${icon('user-plus', 16)}Add person</button>` : ''}${tab === 'loans' ? `<button class="btn" data-lin>${icon('plus', 16)}Money lent</button><button class="btn ghost" data-lout>${icon('check', 16)}Repayment</button>` : tab !== 'access' ? `<button class="btn" data-newd>${icon('upload', 16)}Add document</button>` : ''}</div></div>
    ${D.expiring.length ? `<div class="notice" style="margin-bottom:12px">${icon('alert-triangle', 16)}<span><b>Renew soon:</b> ${D.expiring.map(d => `${esc(d.title)}${d.person_id ? ' — ' + esc((D.people.find(p => p.id === d.person_id) || {}).name || '') : ''} (${d.expires_on < D.today ? 'expired' : 'expires'} ${esc(fD(d.expires_on))})`).join(' · ')}</span></div>` : ''}
    <div class="seg" style="margin-bottom:14px">${tabs.map(([k, l]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>${body}`;

  const reload = () => viewCompany(MAIN, tab, ctx);
  MAIN.querySelectorAll('[data-t]').forEach(b => b.onclick = () => ctx.go(`#/company?tab=${b.dataset.t}`));
  MAIN.querySelector('[data-newd]')?.addEventListener('click', () => docModal(D, null, tab === 'people' && D.people[0] ? D.people[0].id : null, reload));
  MAIN.querySelector('[data-newp]')?.addEventListener('click', () => personModal(D, null, reload));
  if (L) {
    MAIN.querySelector('[data-lin]')?.addEventListener('click', () => loanModal(L, 'in', null, reload));
    MAIN.querySelector('[data-lout]')?.addEventListener('click', () => loanModal(L, 'out', null, reload));
    MAIN.querySelectorAll('[data-match]').forEach(b => b.onclick = () => loanModal(L, 'out', L.unmatched.find(x => x.id === +b.dataset.match), reload));
    MAIN.querySelectorAll('[data-void]').forEach(b => b.onclick = () => { const reason = prompt('Reason for voiding this entry?'); if (reason) api(`/clinic/company/loans/${b.dataset.void}/void`, { method: 'PUT', body: { reason } }).then(() => { toast('Voided'); reload(); }).catch(e => toast(e.message, true)); });
  }
  MAIN.querySelectorAll('[data-addp]').forEach(b => b.onclick = () => docModal(D, null, +b.dataset.addp, reload));
  MAIN.querySelectorAll('[data-ep]').forEach(b => b.onclick = () => personModal(D, D.people.find(p => p.id === +b.dataset.ep), reload));
  MAIN.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => { const d = D.docs.find(x => x.id === +b.dataset.ed); docModal(D, d, d.person_id, reload); });
  const sa = MAIN.querySelector('[data-saveacc]');
  if (sa) sa.onclick = () => busy(sa, () => api('/clinic/company/access', { method: 'PUT', body: { ids: [...MAIN.querySelectorAll('[data-acc] input:checked')].map(i => +i.value) } }), true).then(() => { toast('Access saved'); reload(); }).catch(e => toast(e.message, true));
}

function personModal(D, p, reload) {
  p = p || { roles: 'director', active: 1 };
  const roles = p.roles.split(',');
  modal({ title: p.id ? `Edit ${p.name}` : 'Add director / shareholder', wide: true, body: `<form data-f class="stack">
    ${field('Full name (as on PAN / passport)', inp('name', p.name || '', 'maxlength="100"'))}
    <div><div class="small muted" style="margin-bottom:6px">Roles</div><div style="display:flex;flex-wrap:wrap;gap:12px">${Object.entries(D.roles).map(([k, l]) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="r_${k}" ${roles.includes(k) ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div></div>
    <div class="grid2">${field('DIN', inp('din', p.din || '', 'inputmode="numeric" maxlength="8" placeholder="8 digits (directors)"'))}${field('PAN', inp('pan', p.pan || '', 'maxlength="10" style="text-transform:uppercase"'))}</div>
    <div class="grid2">${field('Nationality', inp('nationality', p.nationality || '', 'maxlength="40"'))}${field('Shares held', inp('shares', p.shares ?? '', 'type="number" min="0" step="1"'))}</div>
    <div class="grid2">${field('Share class', inp('share_class', p.share_class || '', 'placeholder="Equity"'))}${field('Appointed on', `<input class="in" type="date" name="appointed_on" value="${esc(p.appointed_on || '')}">`)}</div>
    <div class="grid2">${field('Email', inp('email', p.email || '', 'type="email"'))}${field('Mobile', inp('phone', p.phone || '', 'type="tel"'))}</div>
    ${field('Address', inp('address', p.address || '', 'maxlength="300"'))}
    <div class="grid2">${field('Ceased on (if resigned / transferred)', `<input class="in" type="date" name="ceased_on" value="${esc(p.ceased_on || '')}">`)}${field('Notes', inp('notes', p.notes || '', 'maxlength="500"'))}</div>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Current (untick if no longer a director or shareholder)</label></form>
    <p class="small muted">Don't type Aadhaar numbers here. Upload a masked Aadhaar copy as a document instead.</p>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>${icon('check', 16)}Save</button>`,
    onMount(el, close) {
      const f = el.querySelector('[data-f]'), sv = el.querySelector('[data-save]');
      sv.onclick = () => { const d = formData(f); d.roles = Object.keys(D.roles).filter(k => f['r_' + k].checked); d.active = f.active.checked;
        busy(sv, () => api(p.id ? `/clinic/company/people/${p.id}` : '/clinic/company/people', { method: p.id ? 'PUT' : 'POST', body: d }), true).then(() => { toast('Saved'); close(); reload(); }).catch(e => toast(e.message, true)); };
    } });
}

async function uploadFile(file) {
  const res = await fetch(`${BASE}/api/clinic/company/upload`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) }, body: file });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.ok) throw new Error(j.error || 'Upload failed.');
  return j.file;
}

function docModal(D, d, personId, reload) {
  const edit = !!(d && d.id);
  d = d || {};
  const pick = pid => pid ? D.person_cats : D.cats;
  modal({ title: edit ? 'Edit document' : 'Add document', wide: true, body: `<form data-f class="stack">
    ${field('Belongs to', sel('person_id', [['', 'HASWEL CARE Private Limited (company)'], ...D.people.map(p => [p.id, p.name])], personId || ''))}
    <div class="grid2">${field('Type', `<span data-cat>${sel('category', pick(personId), d.category || '')}</span>`)}${field('Title', inp('title', d.title || '', 'maxlength="140" placeholder="e.g. GST registration certificate"'))}</div>
    <div class="grid2">${field('Document / reference no.', inp('doc_no', d.doc_no || '', 'maxlength="60"'), 'optional')}${field('Issued on', `<input class="in" type="date" name="issued_on" value="${esc(d.issued_on || '')}">`)}</div>
    <div class="grid2">${field('Expires on', `<input class="in" type="date" name="expires_on" value="${esc(d.expires_on || '')}">`, 'licences, passports, insurance — you get a reminder 60 days before')}${field('Notes', inp('notes', d.notes || '', 'maxlength="500"'))}</div>
    ${field(edit ? 'Replace file (optional)' : 'File', '<input class="in" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" data-file>', 'PDF or photo, up to 15 MB')}
    ${edit ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="archived" ${d.archived ? 'checked' : ''}> Archived (old version, kept for the record)</label>` : ''}</form>`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>${icon('check', 16)}Save</button>`,
    onMount(el, close) {
      const f = el.querySelector('[data-f]'), sv = el.querySelector('[data-save]');
      f.person_id.onchange = () => { el.querySelector('[data-cat]').innerHTML = sel('category', pick(f.person_id.value), ''); };
      sv.onclick = () => busy(sv, async () => {
        const body = formData(f); body.archived = f.archived ? f.archived.checked : false;
        const file = el.querySelector('[data-file]').files[0];
        if (!edit && !file) throw new Error('Attach the file.');
        if (file) body.file = await uploadFile(file);
        return api(edit ? `/clinic/company/docs/${d.id}` : '/clinic/company/docs', { method: edit ? 'PUT' : 'POST', body });
      }, true).then(() => { toast('Saved'); close(); reload(); }).catch(e => toast(e.message, true));
    } });
}

function loanModal(L, kind, exp, reload) {
  if (!L.directors.length) return toast('Add the directors first.', true);
  const guess = exp ? (L.directors.find(p => (exp.payee || '').toLowerCase().includes(p.name.toLowerCase().split(' ').pop().toLowerCase()) || (exp.payee || '').toLowerCase().includes(p.name.toLowerCase().split(' ')[0].toLowerCase())) || {}).id : '';
  modal({ title: kind === 'in' ? 'Money lent by a director' : exp ? 'Match repayment to a director' : 'Repayment to a director', body: `<form data-f class="stack">
    ${field('Director', sel('person_id', L.directors.map(p => [p.id, p.name]), guess || L.directors[0].id))}
    <div class="grid2">${field('Date', `<input class="in" type="date" name="txn_date" value="${esc(exp ? exp.spent_on : new Date().toISOString().slice(0, 10))}" ${exp ? 'readonly' : ''}>`)}${field('Amount (₹)', inp('amount', exp ? exp.amount : '', `type="number" step="0.01" min="1" ${exp ? 'readonly' : ''}`))}</div>
    <div class="grid2">${field('Paid by', sel('mode', Object.entries(L.modes), exp ? (exp.mode === 'bank' ? 'bank' : exp.mode) : 'bank'))}${field('Reference', inp('reference', '', 'maxlength="80" placeholder="UTR / cheque no."'), 'optional')}</div>
    ${field('Note', inp('note', exp ? exp.description || '' : '', 'maxlength="300" placeholder="' + (kind === 'in' ? 'e.g. to pay rent while collections were short' : 'e.g. part repayment of October loan') + '"'))}</form>
    ${exp ? '<p class="small muted">This repayment is already in Expenses; matching it here does not add a second payment.</p>' : kind === 'out' ? '<p class="small muted">If you also enter this payment in Expenses, use the category "Director loans & reimbursements" and match it here instead, so it is not counted twice.</p>' : ''}`,
    actions: `<button class="btn ghost" data-close>Cancel</button><button class="btn" data-save>${icon('check', 16)}Save</button>`,
    onMount(el, close) {
      const f = el.querySelector('[data-f]'), sv = el.querySelector('[data-save]');
      sv.onclick = () => busy(sv, () => api('/clinic/company/loans', { method: 'POST', body: { ...formData(f), kind, expense_id: exp ? exp.id : null } }), true)
        .then(() => { toast('Saved'); close(); reload(); }).catch(e => toast(e.message, true));
    } });
}
