/**
 * OmicLens — ui/sessions-modal.js
 * Named sessions manager.
 *
 * Lists sessions, lets user switch/create/rename/delete/export/import.
 * Triggered by the "🗂 Sessions" button in the header.
 */

import { state, userData, setData, setCur, setPal, PALS } from '../core/state.js';
import { notif } from '../core/utils.js';
import { META } from '../core/meta.js';
import {
  load, render, buildCtrls, buildPals, updateDataBadge,
} from '../core/ui-bootstrap.js';
import { _plotSnapshots, _updateReportBadge } from './report-modal.js';

const Security = (typeof window !== 'undefined' && window.Security) ||
                 { esc: (s) => String(s ?? ''), escAttr: (s) => String(s ?? '') };

// IMPORTANT: Session is looked up lazily on every use. Capturing
// window.Session at module load time would freeze it as null if
// session.js loaded after this module's top level executed.
function getSession() {
  return (typeof window !== 'undefined' && window.Session) || null;
}

let _currentSessionId   = null;
let _currentSessionName = 'Untitled';

export function getCurrentSessionId()   { return _currentSessionId; }
export function getCurrentSessionName() { return _currentSessionName; }

function fmtDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts), diff = Date.now() - ts;
  if (diff < 60_000)          return 'just now';
  if (diff < 3_600_000)       return Math.floor(diff / 60000) + 'm ago';
  if (diff < 86_400_000)      return Math.floor(diff / 3600000) + 'h ago';
  if (diff < 604_800_000)     return Math.floor(diff / 86400000) + 'd ago';
  return d.toLocaleDateString();
}

export async function openSessionsModal() {
  const modal = document.getElementById('sessions-modal');
  if (!modal) return;
  modal.classList.add('show');
  await renderSessionsList();
}
export function closeSessionsModal() {
  const m = document.getElementById('sessions-modal');
  if (m) m.classList.remove('show');
}
export function handleSessionsOverlayClick(e) {
  if (e.target === document.getElementById('sessions-modal')) closeSessionsModal();
}

async function renderSessionsList() {
  const listEl = document.getElementById('sessions-list');
  if (!listEl) return;
  const sess = getSession();
  if (!sess) {
    listEl.innerHTML = '<div style="padding:14px;color:var(--red);font-size:11px;">' +
      '⚠ Session storage not loaded. The js/session.js classic script ' +
      'must load before js/boot.js.</div>';
    return;
  }
  let sessions = [], currentId = null;
  try {
    sessions  = await sess.listSessions();
    currentId = await sess.getCurrentSessionId();
  } catch (e) {
    listEl.innerHTML = '<div style="padding:14px;color:var(--red);font-size:11px;">' +
      'Could not read sessions: ' + Security.esc(e.message) + '</div>';
    return;
  }
  _currentSessionId = currentId;

  if (sessions.length === 0) {
    listEl.innerHTML = '<div style="padding:18px;color:var(--muted);font-size:11px;text-align:center;">' +
      'No sessions yet. Click "+ New session" to create one.</div>';
    return;
  }

  listEl.innerHTML = '';
  for (const s of sessions) {
    const isCurrent = s.id === currentId;
    if (isCurrent) _currentSessionName = s.name;
    const row = document.createElement('div');
    row.className = 'sess-row' + (isCurrent ? ' sess-current' : '');
    row.dataset.sid = s.id;
    row.innerHTML = `
      <div class="sess-row-main">
        <div class="sess-row-name">
          ${isCurrent ? '<span class="sess-dot">●</span> ' : ''}${Security.esc(s.name)}
        </div>
        <div class="sess-row-meta">
          updated ${Security.esc(fmtDate(s.updatedAt))} · created ${Security.esc(fmtDate(s.createdAt))}
        </div>
        ${s.description ? `<div class="sess-row-desc">${Security.esc(s.description)}</div>` : ''}
      </div>
      <div class="sess-row-actions">
        ${isCurrent ? '<span class="sess-tag">current</span>'
                    : `<button class="sess-btn sess-load" data-sid="${Security.escAttr(s.id)}" title="Open">▶ Load</button>`}
        <button class="sess-btn" data-act="rename" data-sid="${Security.escAttr(s.id)}" title="Rename">✏️</button>
        <button class="sess-btn" data-act="export" data-sid="${Security.escAttr(s.id)}" title="Download JSON">⬇️</button>
        <button class="sess-btn sess-del" data-act="delete" data-sid="${Security.escAttr(s.id)}" title="Delete">🗑</button>
      </div>`;
    listEl.appendChild(row);
  }

  listEl.querySelectorAll('.sess-load').forEach(b => b.addEventListener('click', () => switchSession(b.dataset.sid)));
  listEl.querySelectorAll('[data-act="rename"]').forEach(b => b.addEventListener('click', () => renameSessionUI(b.dataset.sid)));
  listEl.querySelectorAll('[data-act="export"]').forEach(b => b.addEventListener('click', () => exportSessionUI(b.dataset.sid)));
  listEl.querySelectorAll('[data-act="delete"]').forEach(b => b.addEventListener('click', () => deleteSessionUI(b.dataset.sid)));

  updateCurrentSessionBadge();
}

export function updateCurrentSessionBadge() {
  const badge = document.getElementById('current-session-badge');
  if (badge) {
    badge.textContent = _currentSessionName || 'Untitled';
    badge.title = 'Current session — click to manage';
  }
}

async function switchSession(sid) {
  const sess = getSession();
  if (!sess) return;
  try {
    await sess.setCurrentSessionId(sid);
    _currentSessionId = sid;

    for (const k of Object.keys(userData)) delete userData[k];
    Object.keys(_plotSnapshots).forEach(k => delete _plotSnapshots[k]);

    const newUd = await sess.loadAllUserData();
    for (const [k, v] of Object.entries(newUd)) userData[k] = v;

    const newSnaps = await sess.loadSnapshots();
    for (const [k, v] of Object.entries(newSnaps)) _plotSnapshots[k] = v;
    _updateReportBadge();

    const appState = await sess.loadAppState();
    let nextCur = 'manhattan';
    if (appState) {
      if (appState.PAL && PALS[appState.PAL]) setPal(appState.PAL);
      if (appState.cur && META[appState.cur]) nextCur = appState.cur;
    }
    setCur(nextCur);
    setData(null);

    // The HTML plot buttons use onclick="load('manhattan',this)" — parse it
    document.querySelectorAll('.plot-btn').forEach(b => {
      b.classList.remove('active', 'has-data');
      const m = (b.getAttribute('onclick') || '').match(/load\(['"]([^'"]+)['"]/);
      const key = m ? m[1] : null;
      if (key === nextCur)        b.classList.add('active');
      if (key && userData[key])   b.classList.add('has-data');
    });
    const titleEl = document.getElementById('ptitle');
    const descEl  = document.getElementById('pdesc');
    if (titleEl && META[nextCur]) titleEl.textContent = META[nextCur].title;
    if (descEl  && META[nextCur]) descEl.textContent  = META[nextCur].desc;

    buildCtrls(nextCur);
    buildPals();
    render();
    updateDataBadge();

    const s = await sess.getCurrentSession();
    if (s) _currentSessionName = s.name;
    updateCurrentSessionBadge();
    closeSessionsModal();
    notif('✓ Switched to "' + _currentSessionName + '"');
  } catch (e) {
    console.error('[sessions] switch failed', e);
    notif('⚠ Could not switch: ' + e.message);
  }
}

async function renameSessionUI(sid) {
  const sess = getSession();
  if (!sess) return;
  const row = document.querySelector(`.sess-row[data-sid="${sid}"]`);
  if (!row) return;
  const nameEl = row.querySelector('.sess-row-name');
  if (!nameEl || nameEl.querySelector('input')) return;

  const currentName = nameEl.textContent.trim().replace(/^●\s*/, '');
  const isCurrent   = row.classList.contains('sess-current');

  nameEl.innerHTML = '';
  if (isCurrent) {
    const dot = document.createElement('span');
    dot.className = 'sess-dot';
    dot.textContent = '● ';
    nameEl.appendChild(dot);
  }
  const input = document.createElement('input');
  input.type  = 'text';
  input.value = currentName;
  input.style.cssText =
    'background:transparent;border:none;outline:none;border-bottom:1px solid var(--accent);' +
    "color:#d8e1f0;font-family:'Syne',sans-serif;font-size:13px;font-weight:600;" +
    'min-width:200px;padding:2px 0;';
  nameEl.appendChild(input);

  const commit = async () => {
    const newName = (input.value || '').trim();
    if (!newName || newName === currentName) { await renderSessionsList(); return; }
    try {
      await sess.renameSession(sid, newName);
      if (sid === _currentSessionId) _currentSessionName = newName;
      await renderSessionsList();
      notif('✓ Renamed to "' + newName + '"');
    } catch (e) {
      notif('⚠ Rename failed: ' + e.message);
      await renderSessionsList();
    }
  };
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter')  { e.preventDefault(); commit(); }
    if (e.key === 'Escape') { e.preventDefault(); renderSessionsList(); }
  });
  input.addEventListener('blur', commit);
  setTimeout(() => { input.focus(); input.select(); }, 30);
}

async function exportSessionUI(sid) {
  const sess = getSession();
  if (!sess) return;
  try {
    const payload = await sess.exportSession(sid);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    const safeName = (payload.session.name || 'session').replace(/[^\w\-]+/g, '_');
    a.download = 'omiclens_' + safeName + '_' + new Date().toISOString().split('T')[0] + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
    notif('✓ Exported "' + payload.session.name + '"');
  } catch (e) { notif('⚠ Export failed: ' + e.message); }
}

export function triggerImport() {
  const inp = document.getElementById('sessions-import-input');
  if (inp) inp.click();
}
export async function handleImportFile(evt) {
  const sess = getSession();
  if (!sess) return;
  const file = evt.target.files && evt.target.files[0];
  if (!file) return;
  evt.target.value = '';
  try {
    const json = JSON.parse(await file.text());
    const session = await sess.importSession(json);
    await renderSessionsList();
    notif('✓ Imported "' + session.name + '"');
  } catch (e) { notif('⚠ Import failed: ' + e.message); }
}

async function deleteSessionUI(sid) {
  const sess = getSession();
  if (!sess) return;
  try {
    const sessions = await sess.listSessions();
    const entry = sessions.find(s => s.id === sid);
    if (!entry) return;
    if (!confirm('Delete session "' + entry.name + '"?\n\nAll loaded CSVs and ' +
                 'report snapshots will be lost. Cannot be undone.')) return;
    const wasCurrent = (sid === _currentSessionId);
    await sess.deleteSession(sid);
    if (wasCurrent) {
      const newSid = await sess.getCurrentSessionId();
      await switchSession(newSid);
    } else { await renderSessionsList(); }
    notif('✓ Deleted "' + entry.name + '"');
  } catch (e) { notif('⚠ Delete failed: ' + e.message); }
}

// + New session — inline input row (works in modal where prompt() fails)
export async function createNewSession() {
  const sess = getSession();
  if (!sess) { notif('⚠ Session storage not available'); return; }

  const listEl = document.getElementById('sessions-list');
  if (!listEl) return;
  if (document.getElementById('sess-new-input')) { document.getElementById('sess-new-input').focus(); return; }

  const row = document.createElement('div');
  row.className = 'sess-row sess-row-new';
  row.style.cssText = 'background:rgba(77,159,255,.05);border-left:2px solid var(--accent);padding-left:20px;';
  row.innerHTML = `
    <div class="sess-row-main">
      <input id="sess-new-input" type="text" placeholder="Name your session…"
             style="width:100%;background:transparent;border:none;outline:none;
                    color:#d8e1f0;font-family:'Syne',sans-serif;font-size:13px;
                    font-weight:600;padding:2px 0;"/>
      <div class="sess-row-meta" style="margin-top:4px;">Press Enter to create, Esc to cancel</div>
    </div>
    <div class="sess-row-actions">
      <button class="sess-btn sess-load" data-act="confirm" title="Create">✓ Create</button>
      <button class="sess-btn" data-act="cancel" title="Cancel">✕</button>
    </div>`;
  listEl.insertBefore(row, listEl.firstChild);

  const input = row.querySelector('#sess-new-input');
  const cancel = () => row.remove();
  const commit = async () => {
    const name = (input.value || '').trim();
    if (!name) { input.style.borderBottom = '1px solid var(--red)'; setTimeout(() => input.style.borderBottom = '', 700); return; }
    try {
      const session = await sess.createSession(name);
      await switchSession(session.id);
      await openSessionsModal();
    } catch (e) { notif('⚠ Could not create: ' + e.message); cancel(); }
  };
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter')  { e.preventDefault(); commit(); }
    if (e.key === 'Escape') { e.preventDefault(); cancel(); }
  });
  row.querySelector('[data-act="confirm"]').addEventListener('click', commit);
  row.querySelector('[data-act="cancel"]').addEventListener('click', cancel);
  setTimeout(() => input.focus(), 50);
}

// Sync badge on app start
async function bootBadge() {
  const sess = getSession();
  if (!sess) return;
  try {
    const s = await sess.getCurrentSession();
    if (s) { _currentSessionId = s.id; _currentSessionName = s.name; updateCurrentSessionBadge(); }
  } catch (e) {}
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootBadge);
  else queueMicrotask(bootBadge);
}
