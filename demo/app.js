// Solum privacy-lens demo — live Canton ledger via same-origin Go API.
// Visibility is never omniscient: each role switch re-queries ACS as that party;
// the matrix is the union of the seven per-party responses.

const API = ''; // same origin

// ─── Parties (UI identity; API keys map cnbv→reg_cnbv, sfc→reg_sfc) ────────
const PARTIES = [
  {id:'operator', name:'Solum',         tag:'operator',       color:'var(--slate)',          reg:false,
   sub:'Matches offers to commitments. Sees the order flow it must match and the audit trail it signs — it never custodies assets.'},
  {id:'issuer',   name:'AndesRobotics', tag:'issuer',         color:'var(--sand)',           reg:false,
   sub:'The private company. Signatory on its own share contracts: a live, always-accurate cap table with no manual transfer approvals.'},
  {id:'alice',    name:'Alice',         tag:'seller · MX',    color:'var(--bronze-soft)',    reg:false,
   sub:'Holds shares from a crowdfunding round. Wants partial liquidity years before any exit.'},
  {id:'bob',      name:'Bob',           tag:'buyer · CO',     color:'var(--verdigris-soft)', reg:false,
   sub:'Cross-border buyer, paying in cETH.'},
  {id:'carol',    name:'Carol',         tag:'investor · MX',  color:'var(--stone)',          reg:false,
   sub:'Same company, same share class, same jurisdiction as Alice. The privacy control subject.'},
  {id:'cnbv',     name:'CNBV',          tag:'regulator · MX', color:'var(--bronze-soft)',    reg:true,
   sub:'Mexico. Observer on MX-jurisdiction contracts — and nothing beyond them.'},
  {id:'sfc',      name:'SFC',           tag:'regulator · CO', color:'var(--verdigris-soft)', reg:true,
   sub:'Colombia. Observer on CO-jurisdiction contracts — and nothing beyond them.'},
];
const ALLP = PARTIES.map(p => p.id);
const PNAME = Object.fromEntries(PARTIES.map(p => [p.id, p.name]));

const STEPS = [
  {label:'Onboard investors', cap:'KYC credentials for Alice (MX) and Bob (CO)'},
  {label:'Issue shares',      cap:'Primary issuance to Alice and Carol'},
  {label:'Fund the buyer',    cap:'TestToken / registry mints 2.5 cETH to Bob'},
  {label:'List a slice',      cap:'Alice splits 250 sh and posts a SellOffer'},
  {label:'Commit funds',      cap:'Bob posts a BuyCommitment up to 1.0 cETH'},
  {label:'Atomic settlement', cap:'CIP-56 Match → allocate → Settle (DvP)'},
];
const NUM = ['I','II','III','IV','V','VI'];
const CETH_TEMPLATES = new Set(['TestHolding', 'CethHolding', 'Token', 'Amulet']);

// ─── State ────────────────────────────────────────────────────────────────
let stepIdx = 0;          // next step to run (0-based; API is 1-based)
let activeRole = 'alice';
let view = 'contracts';
let runId = '';
let mode = 'local';
let log = [];             // {t, msg, updateId?}
let partyContracts = {};  // partyId → contracts[]
let loading = false;
let lastAtomic = null;
let allocationStatus = 'none';
let settlementUpdateId = '';

// ─── API helpers ──────────────────────────────────────────────────────────
async function api(method, path, body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(API + path, opts);
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) {
    const msg = (data && data.error) || text || res.statusText;
    throw new Error(msg);
  }
  return data;
}

function shortHash(cid) {
  if (!cid) return '—';
  return cid.length > 14 ? cid.slice(0, 12) + '…' : cid;
}

function toast(msg, isError) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.style.cssText = 'position:fixed;bottom:28px;left:50%;transform:translateX(-50%);z-index:9999;padding:12px 20px;border-radius:6px;font-family:var(--mono);font-size:12px;letter-spacing:.04em;max-width:min(560px,92vw);box-shadow:0 8px 32px rgba(0,0,0,.45);transition:opacity .25s;opacity:0;pointer-events:none';
    document.body.appendChild(el);
  }
  el.style.background = isError ? '#5a2020' : '#1f2e28';
  el.style.color = isError ? '#f0c0c0' : 'var(--bone)';
  el.style.border = isError ? '1px solid #a04040' : '1px solid var(--verdigris)';
  el.textContent = msg;
  el.style.opacity = '1';
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.style.opacity = '0'; }, isError ? 6000 : 3200);
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => toast('Copied contract id')).catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}
function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text; document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); toast('Copied contract id'); } catch { toast('Copy failed', true); }
  document.body.removeChild(ta);
}

// ─── Boot / health ────────────────────────────────────────────────────────
async function boot() {
  try {
    const h = await api('GET', '/api/health');
    mode = h.mode || 'local';
    runId = h.runId || '';
    allocationStatus = h.allocationStatus || 'none';
    settlementUpdateId = h.settlementUpdateId || '';
    setTagline();
    const parties = await api('GET', '/api/parties');
    if (parties.runId) runId = parties.runId;
    if (parties.nextStep) stepIdx = Math.max(0, Math.min(6, parties.nextStep - 1));
    await refreshLog();
    await fetchRoleContracts(activeRole);
    renderAll();
  } catch (e) {
    setTagline();
    toast('Backend unreachable: ' + e.message, true);
    renderAll();
  }
}

function setTagline() {
  const el = document.querySelector('.app-top .sub');
  if (el) el.textContent = `Registry demo · live on Canton — ${mode}`;
}

// ─── Steps ────────────────────────────────────────────────────────────────
async function runStep(i) {
  if (i !== stepIdx || loading) return;
  loading = true;
  renderSteps();
  try {
    const sr = await api('POST', `/api/steps/${i + 1}/run`);
    stepIdx++;
    const uid = sr.updateId || '';
    if (sr.allocationStatus) allocationStatus = sr.allocationStatus;
    if (sr.settlementUpdateId) settlementUpdateId = sr.settlementUpdateId;
    log.unshift({ t: new Date().toLocaleTimeString(), msg: sr.message || `Step ${i + 1} completed`, updateId: uid });
    if (i === 5) {
      lastAtomic = [
        ['Payment',  'CIP-56 Allocation_ExecuteTransfer — cETH Bob → Alice'],
        ['Delivery', '250 sh Class A — Alice → Bob · observer moves CNBV → SFC'],
        ['Audit',    'SettlementRecord delivered to Alice, Bob, CNBV and SFC'],
      ];
    }
    await refreshLog();
    await fetchRoleContracts(activeRole);
    if (view === 'matrix') await fetchAllPartyContracts();
    toast(`Step ${NUM[i]} committed` + (uid ? ` · ${shortHash(uid)}` : ''));
  } catch (e) {
    toast(e.message, true);
  } finally {
    loading = false;
    renderAll();
  }
}

async function runAll() {
  while (stepIdx < STEPS.length) {
    await runStep(stepIdx);
    if (loading) break; // stopped on error
    // runStep sets loading false; if stepIdx didn't advance, stop
    // (runStep advances only on success)
    // Guard: if still same after error, stepIdx unchanged and we break via toast
    // After success stepIdx increased; continue.
    // If error, stepIdx same — detect by checking we need to break:
  }
  // Safer sequential:
}

// Override runAll with explicit loop that stops on failure
async function runAllSteps() {
  if (loading) return;
  while (stepIdx < STEPS.length) {
    const before = stepIdx;
    await runStep(stepIdx);
    if (stepIdx === before) break; // failed
  }
}

async function resetLedger() {
  if (loading) return;
  loading = true;
  renderSteps();
  try {
    const r = await api('POST', '/api/demo/reset');
    runId = r.runId || '';
    if (r.mode) mode = r.mode;
    stepIdx = 0;
    lastAtomic = null;
    partyContracts = {};
    allocationStatus = 'none';
    settlementUpdateId = '';
    log = [{ t: new Date().toLocaleTimeString(), msg: `Reset — runId=${runId}` }];
    setTagline();
    await fetchRoleContracts(activeRole);
    toast('Ledger demo reset');
  } catch (e) {
    toast(e.message, true);
  } finally {
    loading = false;
    renderAll();
  }
}

// ─── Live ACS per party ───────────────────────────────────────────────────
async function fetchRoleContracts(roleId) {
  try {
    const q = runId ? `?runId=${encodeURIComponent(runId)}` : '';
    const data = await api('GET', `/api/ledger/${roleId}/contracts${q}`);
    partyContracts[roleId] = data.contracts || [];
  } catch (e) {
    partyContracts[roleId] = [];
    toast(`ACS ${roleId}: ${e.message}`, true);
  }
}

async function fetchAllPartyContracts() {
  await Promise.all(ALLP.map(id => fetchRoleContracts(id)));
}

async function setRole(r) {
  activeRole = r;
  renderRoles();
  document.getElementById('viewerSub').textContent = 'Loading live ACS query as this party…';
  await fetchRoleContracts(r);
  if (view === 'matrix') await fetchAllPartyContracts();
  renderView();
}

async function refreshLog() {
  try {
    const data = await api('GET', '/api/log');
    if (data.log && data.log.length) {
      log = data.log.slice().reverse().map(e => ({
        t: e.time || '',
        msg: e.text || '',
        updateId: e.updateId || '',
      }));
    }
  } catch { /* keep local log */ }
}

// ─── Rendering ────────────────────────────────────────────────────────────
function renderSteps() {
  document.getElementById('steps').innerHTML = STEPS.map((s, i) => `
    <button class="rstep ${i < stepIdx ? 'done' : ''} ${loading && i === stepIdx ? 'loading' : ''}"
      ${i !== stepIdx || loading ? 'disabled' : ''} onclick="runStep(${i})">
      <span class="rn">${NUM[i]}</span>
      <span><b>${s.label}</b><span class="cap">${loading && i === stepIdx ? 'submitting…' : s.cap}</span></span>
    </button>`).join('');
}

function renderRoles() {
  document.getElementById('roles').innerHTML = PARTIES.map(p => `
    <button class="role ${p.reg ? 'regulator' : ''} ${p.id === activeRole ? 'active' : ''}"
      style="--pc:${p.color}" onclick="setRole('${p.id}')">
      <span class="swatch"></span>${p.name}<span class="j">${p.tag}</span>
    </button>`).join('');
}

function fieldEntries(args) {
  if (!args || typeof args !== 'object') return [];
  return Object.entries(args).filter(([k]) => !k.startsWith('_')).map(([k, v]) => {
    let display = v;
    if (v && typeof v === 'object') display = JSON.stringify(v);
    else display = String(v);
    // Shorten party ids and cids in field values
    if (typeof v === 'string' && v.includes('::')) display = v.split('::')[0];
    if (typeof v === 'string' && v.length > 40 && /^[0-9a-f]{10}/i.test(v)) display = shortHash(v);
    return [k, display];
  });
}

function kindFor(template) {
  if (template === 'SettlementRecord') return 'settlement';
  if (template === 'SellOffer' || template === 'BuyCommitment') return 'offer';
  return '';
}

function contractsView() {
  const visible = partyContracts[activeRole] || [];
  // Total on ledger = union size across all fetched parties (best effort)
  const union = new Map();
  Object.values(partyContracts).forEach(list => {
    (list || []).forEach(c => union.set(c.contractId, c));
  });
  const totalKnown = union.size || visible.length;

  if (!visible.length && stepIdx === 0 && totalKnown === 0) {
    return `<div class="empty">The registry is empty. Run step <b>I</b> in the workflow rail to begin.</div>`;
  }
  if (!visible.length) {
    const hidden = Math.max(0, totalKnown - visible.length);
    return `<div class="empty"><b>${hidden || 'Some'} contract${hidden !== 1 ? 's' : ''}</b> exist on the ledger — this party's node holds none of them.<br>Not encrypted. Not locked. Simply never delivered here.</div>`;
  }

  let html = `<div class="section-label">visible contracts · ${visible.length}${totalKnown > visible.length ? ` of ${totalKnown} known from party lenses` : ''} · live ACS</div>` +
    visible.map(c => {
      const tpl = c.template || (c.templateId || '').split(':').pop();
      const fields = fieldEntries(c.createArguments);
      const cid = c.contractId || '';
      return `
      <div class="contract ${kindFor(tpl)}">
        <div class="tpl">${tpl}
          <span class="cid-row">
            <code class="cid" title="${cid}">${shortHash(cid)}</code>
            <button type="button" class="cid-copy" onclick="copyText('${cid.replace(/'/g, "\\'")}')" title="Copy full contract id">copy</button>
          </span>
        </div>
        <div class="fields">${fields.map(([k, v]) => `<span><b>${k}:</b> ${escapeHtml(v)}</span>`).join('')}</div>
      </div>`;
    }).join('');

  if (totalKnown > visible.length) {
    const hidden = totalKnown - visible.length;
    html += `<div class="empty" style="margin-top:10px">+ <b>${hidden}</b> more contract${hidden !== 1 ? 's' : ''} known from other party lenses that this node cannot see.</div>`;
  }
  if (lastAtomic && ['operator', 'alice', 'bob', 'cnbv', 'sfc'].includes(activeRole)) {
    html += `<div class="atomic"><div class="ahead">Atomic transaction — three legs, one commit</div>` +
      lastAtomic.map((l, i) => `<div class="aleg"><span class="an">${i + 1}</span><span><b>${l[0]}:</b> ${l[1]}</span></div>`).join('') + `</div>`;
  }
  return html;
}

function matrixView() {
  // Matrix = union of contracts across 7 party ACS responses
  const byCid = new Map(); // cid → { template, fields, seenBy: Set }
  ALLP.forEach(pid => {
    (partyContracts[pid] || []).forEach(c => {
      if (!byCid.has(c.contractId)) {
        byCid.set(c.contractId, {
          template: c.template || (c.templateId || '').split(':').pop(),
          args: c.createArguments || {},
          seenBy: new Set(),
        });
      }
      byCid.get(c.contractId).seenBy.add(pid);
    });
  });
  if (!byCid.size) {
    return `<div class="empty">The registry is empty. Run step <b>I</b> to populate the matrix.</div>`;
  }
  const rows = [...byCid.values()].map(c => {
    const label = (() => {
      const a = c.args;
      const who = a.owner || a.seller || a.investor || a.buyer || '';
      const short = typeof who === 'string' && who.includes('::') ? who.split('::')[0] : who;
      return `${c.template}${short ? ` — ${short}` : ''}`;
    })();
    const cells = ALLP.map(p =>
      `<td class="${c.seenBy.has(p) ? 'y' : 'n'}">${c.seenBy.has(p) ? '●' : '·'}</td>`
    ).join('');
    return `<tr><td>${escapeHtml(label)}</td>${cells}</tr>`;
  }).join('');
  return `<div class="section-label">every contract × every node · union of 7 live ACS queries</div>
    <div class="matrix-wrap"><table class="matrix">
      <tr><th>Contract</th>${ALLP.map(p => `<th>${PNAME[p]}</th>`).join('')}</tr>${rows}
    </table></div>
    <div class="matrix-note">No column ever fills completely: nobody — operator, issuer, or regulator — holds the full cap table. Built only from per-party ACS; never from an omniscient source.</div>`;
}

const NOTES = {
  carol: `<b>THE CONTROL CASE —</b> Carol holds the same share class, in the same company, in the same jurisdiction as Alice, and sees only her own parcel. On a public chain, even with encrypted balances, she would at least see the transaction graph. Here: nothing.`,
  cnbv:  `<b>JURISDICTION-SCOPED OVERSIGHT —</b> CNBV observes every Mexico-side position and the cross-border settlement that touched its jurisdiction — in real time, as an observer party, with no decryption key to hold or lose.`,
  sfc:   `<b>JURISDICTION-SCOPED OVERSIGHT —</b> SFC observes Bob's position and the settlement, because Colombia was party to that trade. It never sees Alice's or Carol's remaining Mexican positions.`,
  operator:`<b>THE MATCHING OPERATOR —</b> Solum sees the offers and commitments it must match — the minimum for price discovery — plus the audit trail it signs. Settlement is atomic DvP: no escrow, no custody, which is the legal shield.`,
  issuer:`<b>THE ISSUER —</b> signatory on its own share contracts, so the cap table is live and accurate by construction. No manual transfer approvals, no spreadsheet reconciliation, and no view into how trades were paid.`,
  alice: `<b>THE SELLER —</b> Alice exited a quarter of her position without revealing her stake to any other investor, and without waiting years for an exit. Only her counterparty and the entitled regulators know the trade exists.`,
  bob:   `<b>THE BUYER —</b> Bob paid in cETH atomically against delivery: no escrow, no bridge, no settlement risk. His new holding is observed by his regulator — visibility follows jurisdiction.`,
};

function renderView() {
  const p = PARTIES.find(x => x.id === activeRole);
  document.getElementById('viewerTitle').textContent = `${p.name} — participant node`;
  document.getElementById('viewerSub').textContent =
    `live ACS query as this party · ${p.sub}`;
  document.getElementById('viewBody').innerHTML = view === 'contracts' ? contractsView() : matrixView();
  document.getElementById('privacyNote').innerHTML = NOTES[activeRole];
  document.getElementById('log').innerHTML = log.map(l => {
    const uid = l.updateId
      ? ` <span class="uid" title="${escapeHtml(l.updateId)}">updateId ${shortHash(l.updateId)}</span>`
      : '';
    return `<div class="log-entry"><span class="t">${escapeHtml(l.t || '')}</span> — ${escapeHtml(l.msg || '')}${uid}</div>`;
  }).join('') || `<div class="log-entry">No transactions yet.</div>`;
}

function renderAllocChip() {
  const el = document.getElementById('allocChip');
  if (!el) return;
  el.className = 'alloc-chip ' + (allocationStatus || 'none');
  el.textContent = allocationStatus || 'none';
  const su = document.getElementById('settleUid');
  if (su) {
    if (settlementUpdateId) {
      su.style.display = 'block';
      su.innerHTML = `<b>settlement updateId</b><code title="${escapeHtml(settlementUpdateId)}">${escapeHtml(settlementUpdateId)}</code>`;
    } else {
      su.style.display = 'none';
      su.innerHTML = '';
    }
  }
}

function renderCethPanel() {
  const el = document.getElementById('cethPanel');
  if (!el) return;
  const list = (partyContracts[activeRole] || []).filter(c => {
    const t = c.template || (c.templateId || '').split(':').pop();
    return CETH_TEMPLATES.has(t);
  });
  if (!list.length) {
    el.innerHTML = `<div class="ceth-empty">No cETH holdings visible to this party.</div>`;
    return;
  }
  el.innerHTML = list.map(c => {
    const args = c.createArguments || {};
    const amt = args.amount != null ? args.amount : (args.holding && args.holding.amount);
    const inst = args.instrumentId || (args.holding && args.holding.instrumentId && args.holding.instrumentId.id) || 'cETH';
    const owner = args.owner || (args.holding && args.holding.owner) || '';
    const ownerShort = typeof owner === 'string' && owner.includes('::') ? owner.split('::')[0] : owner;
    return `<div class="ceth-row"><span>${escapeHtml(String(inst))}${ownerShort ? ` · ${escapeHtml(String(ownerShort))}` : ''}</span><span class="amt">${escapeHtml(String(amt))} cETH</span></div>`;
  }).join('');
}

function renderAll() {
  renderSteps();
  renderRoles();
  renderAllocChip();
  renderCethPanel();
  renderView();
}

async function setView(v) {
  view = v;
  document.getElementById('tabContracts').classList.toggle('active', v === 'contracts');
  document.getElementById('tabMatrix').classList.toggle('active', v === 'matrix');
  if (v === 'matrix') {
    document.getElementById('viewBody').innerHTML = `<div class="empty">Loading visibility matrix from 7 live ACS queries…</div>`;
    await fetchAllPartyContracts();
  }
  renderView();
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ─── Landing ⇄ app ───────────────────────────────────────────────────────
function enterApp(e) {
  if (e) e.preventDefault();
  document.getElementById('landing').style.display = 'none';
  document.getElementById('app').classList.add('active');
  document.body.classList.add('in-app');
  window.scrollTo(0, 0);
  boot();
}
function exitApp() {
  document.getElementById('app').classList.remove('active');
  document.getElementById('landing').style.display = 'block';
  document.body.classList.remove('in-app');
  window.scrollTo(0, 0);
}

// Wire global handlers used by inline onclick attributes
window.enterApp = enterApp;
window.exitApp = exitApp;
window.runStep = runStep;
window.runAll = runAllSteps;
window.resetLedger = resetLedger;
window.setRole = setRole;
window.setView = setView;
window.copyText = copyText;

renderSteps();
renderRoles();
renderView();
