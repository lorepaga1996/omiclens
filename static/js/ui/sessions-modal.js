/**
 * OmicLens — ui/sessions-modal.js
 * Named sessions manager.
 *
 * Lists all saved sessions, lets the user switch between them, create new
 * ones, rename, delete, and export/import as JSON. The modal lives at
 * #sessions-modal (markup in index.html).
 *
 * Switching sessions triggers a full reload of userData + app state +
 * snapshots into the in-memory state, then re-renders the current plot.
 */

import { state, userData, setData, setCur, setPal, PALS } from '../core/state.js';
import { notif } from '../core/utils.js';
import { META } from '../core/meta.js';
import {
  load, render, buildCtrls, buildPals, updateDataBadge,
} from '../core/ui-bootstrap.js';
import { _plotSnapshots, _updateReportBadge } from './report-modal.js';

const Session = (typeof window !== 'undefined' && window.Session) || null;
const Security = (typeof window !== 'undefined' && window.Security) ||
                 { esc: (s) => String(s ?? ''), escAttr: (s) => String(s ?? '') };

// ── Module state ─────────────────────────────────────────
let _currentSessionId   = null;
let _currentSessionName = 'Untitled';

export function getCurrentSessionId()   { return _currentSessionId; }
export function getCurrentSessionName() { return _currentSessionName; }

// ── Format helpers ───────────────────────────────────────
function fmtDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  const now = Date.now();
  const diff = now - ts;
  if (diff < 60 * 1000)        return 'just now';
  if (diff < 60 * 60 * 1000)   return Math.floor(diff / 60000) + 'm ago';
  if (diff < 24 * 60 * 60 * 1000) return Math.floor(diff / 3600000) + 'h ago';
  if (diff < 7 * 24 * 60 * 60 * 1000) return Math.floor(diff / 86400000) + 'd ago';
  return d.toLocaleDateString();
}

// ── Public: open/close modal ─────────────────────────────
export async function openSessionsModal() {
  const modal = document.getElementById('sessions-modal');
  if (!modal) return;
  modal.classList.add('show');
  await renderSessionsList();
}

export function closeSessionsModal() {
  const modal = document.getElementById('sessions-modal');
  if (modal) modal.classList.remove('show');
}

export function handleSessionsOverlayClick(e) {
  if (e.target === document.getElementById('sessions-modal')) closeSessionsModal();
}

// ── Render the list of sessions ──────────────────────────
async function renderSessionsList() {
  const listEl = document.getElementById('sessions-list');
  if (!listEl || !Session) return;

  let sessions = [];
  let currentId = null;
  try {
    sessions   = await Session.listSessions();
    currentId  = await Session.getCurrentSessionId();
  } catch (e) {
    listEl.innerHTML =
      '<div style="padding:14px;color:var(--red);font-size:11px;">' +
      'Could not read sessions: ' + Security.esc(e.message) + '</div>';
    return;
  }
  _currentSessionId = currentId;

  if (sessions.length === 0) {
    listEl.innerHTML =
      '<div style="padding:18px;color:var(--muted);font-size:11px;text-align:center;">' +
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
          ${isCurrent ? '<span class="sess-dot">●</span>' : ''}
          ${Security.esc(s.name)}
        </div>
        <div class="sess-row-meta">
          updated ${Security.esc(fmtDate(s.updatedAt))} · created ${Security.esc(fmtDate(s.createdAt))}
        </div>
        ${s.description ? `<div class="sess-row-desc">${Security.esc(s.description)}</div>` : ''}
      </div>
      <div class="sess-row-actions">
        ${isCurrent
          ? '<span class="sess-tag">current</span>'
          : `<button class="sess-btn sess-load" data-sid="${Security.escAttr(s.id)}" title="Open this session">▶ Load</button>`}
        <button class="sess-btn"        data-act="rename" data-sid="${Security.escAttr(s.id)}" title="Rename">✏️</button>
        <button class="sess-btn"        data-act="export" data-sid="${Security.escAttr(s.id)}" title="Download as JSON">⬇️</button>
        <button class="sess-btn sess-del" data-act="delete" data-sid="${Security.escAttr(s.id)}" title="Delete (cannot undo)">🗑</button>
      </div>
    `;
    listEl.appendChild(row);
  }

  // Wire up actions
  listEl.querySelectorAll('.sess-load').forEach(b => {
    b.addEventListener('click', () => switchSession(b.dataset.sid));
  });
  listEl.querySelectorAll('[data-act="rename"]').forEach(b => {
    b.addEventListener('click', () => renameSessionUI(b.dataset.sid));
  });
  listEl.querySelectorAll('[data-act="export"]').forEach(b => {
    b.addEventListener('click', () => exportSessionUI(b.dataset.sid));
  });
  listEl.querySelectorAll('[data-act="delete"]').forEach(b => {
    b.addEventListener('click', () => deleteSessionUI(b.dataset.sid));
  });

  // Update header badge
  updateCurrentSessionBadge();
}

// ── Update the small "Session: <name>" badge in the page header ──
export function updateCurrentSessionBadge() {
  const badge = document.getElementById('current-session-badge');
  if (badge) {
    badge.textContent = _currentSessionName || 'Untitled';
    badge.title = 'Current session — click to manage';
  }
}

// ── Switch session: full reload of state from IDB ─────────
async function switchSession(sid) {
  if (!Session) return;
  try {
    await Session.setCurrentSessionId(sid);
    _currentSessionId = sid;

    // Clear in-memory state, then repopulate from the new session
    for (const k of Object.keys(userData)) delete userData[k];
    Object.keys(_plotSnapshots).forEach(k => delete _plotSnapshots[k]);

    const newUd = await Session.loadAllUserData();
    for (const [k, v] of Object.entries(newUd)) userData[k] = v;

    const newSnaps = await Session.loadSnapshots();
    for (const [k, v] of Object.entries(newSnaps)) _plotSnapshots[k] = v;
    _updateReportBadge();

    const appState = await Session.loadAppState();
    let nextCur = 'manhattan';
    if (appState) {
      if (appState.PAL && PALS[appState.PAL]) setPal(appState.PAL);
      if (appState.cur && META[appState.cur]) nextCur = appState.cur;
    }
    setCur(nextCur);
    setData(null);   // force re-fetch from userData / demo on next render

    // Re-sync UI
    document.querySelectorAll('.plot-btn').forEach(b => {
      b.classList.remove('active', 'has-data');
      if (b.dataset.k === nextCur) b.classList.add('active');
      if (userData[b.dataset.k]) b.classList.add('has-data');
    });
    const titleEl = document.getElementById('ptitle');
    const descEl  = document.getElementById('pdesc');
    if (titleEl && META[nextCur]) titleEl.textContent = META[nextCur].title;
    if (descEl  && META[nextCur]) descEl.textContent  = META[nextCur].desc;

    buildCtrls(nextCur);
    buildPals();
    render();
    updateDataBadge();

    // Update the displayed name + close
    const sess = await Session.getCurrentSession();
    if (sess) _currentSessionName = sess.name;
    updateCurrentSessionBadge();
    closeSessionsModal();
    notif('✓ Switched to "' + _currentSessionName + '"');
  } catch (e) {
    console.error('[sessions] switch failed', e);
    notif('⚠ Could not switch: ' + e.message);
  }
}

// ── Rename ───────────────────────────────────────────────
async function renameSessionUI(sid) {
  if (!Session) return;
  try {
    const sessions = await Session.listSessions();
    const entry = sessions.find(s => s.id === sid);
    if (!entry) return;
    const newName = prompt('Rename session:', entry.name);
    if (!newName || newName.trim() === entry.name) return;
    await Session.renameSession(sid, newName.trim());
    if (sid === _currentSessionId) _currentSessionName = newName.trim();
    await renderSessionsList();
    notif('✓ Renamed');
  } catch (e) {
    notif('⚠ Rename failed: ' + e.message);
  }
}

// ── Export to JSON file ──────────────────────────────────
async function exportSessionUI(sid) {
  if (!Session) return;
  try {
    const payload = await Session.exportSession(sid);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    const safeName = (payload.session.name || 'session').replace(/[^\w\-]+/g, '_');
    a.download = 'omiclens_' + safeName + '_' +
                 new Date().toISOString().split('T')[0] + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
    notif('✓ Exported "' + payload.session.name + '"');
  } catch (e) {
    notif('⚠ Export failed: ' + e.message);
  }
}

// ── Import from JSON file ────────────────────────────────
export function triggerImport() {
  const inp = document.getElementById('sessions-import-input');
  if (inp) inp.click();
}

export async function handleImportFile(evt) {
  if (!Session) return;
  const file = evt.target.files && evt.target.files[0];
  if (!file) return;
  evt.target.value = '';   // reset so user can re-pick same file later
  try {
    const text = await file.text();
    const json = JSON.parse(text);
    const session = await Session.importSession(json);
    await renderSessionsList();
    notif('✓ Imported "' + session.name + '"');
  } catch (e) {
    notif('⚠ Import failed: ' + e.message);
  }
}

// ── Delete ───────────────────────────────────────────────
async function deleteSessionUI(sid) {
  if (!Session) return;
  try {
    const sessions = await Session.listSessions();
    const entry = sessions.find(s => s.id === sid);
    if (!entry) return;
    const ok = confirm(
      'Delete session "' + entry.name + '"?\n\n' +
      'All loaded CSVs and report snapshots in this session will be lost. ' +
      'This cannot be undone.'
    );
    if (!ok) return;

    const wasCurrent = (sid === _currentSessionId);
    await Session.deleteSession(sid);

    if (wasCurrent) {
      // Reload state from whatever session is now current
      const newSid = await Session.getCurrentSessionId();
      await switchSession(newSid);
    } else {
      await renderSessionsList();
    }
    notif('✓ Deleted "' + entry.name + '"');
  } catch (e) {
    notif('⚠ Delete failed: ' + e.message);
  }
}

// ── Create new session ───────────────────────────────────
export async function createNewSession() {
  if (!Session) return;
  const name = prompt('Name for the new session:', 'New session');
  if (!name || !name.trim()) return;
  try {
    const session = await Session.createSession(name.trim());
    await switchSession(session.id);
    // switchSession already closes the modal — but the user clicked
    // "+ New" from inside the modal, so let's reopen to show the result.
    await openSessionsModal();
  } catch (e) {
    notif('⚠ Could not create session: ' + e.message);
  }
}

// ── Boot: sync the badge on app start ────────────────────
async function bootBadge() {
  if (!Session) return;
  try {
    const s = await Session.getCurrentSession();
    if (s) {
      _currentSessionId   = s.id;
      _currentSessionName = s.name;
      updateCurrentSessionBadge();
    }
  } catch (e) {}
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootBadge);
  } else {
    queueMicrotask(bootBadge);
  }
}
