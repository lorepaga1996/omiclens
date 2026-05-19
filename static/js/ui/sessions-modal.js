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

const Security = (typeof window !== 'undefined' && window.Security) ||
                 { esc: (s) => String(s ?? ''), escAttr: (s) => String(s ?? '') };

// IMPORTANT: Session is read lazily on every use.
// If session.js loaded *after* this module's top level executed (rare
// but possible with mis-ordered script tags), capturing `window.Session`
// once at load time would freeze it as null forever.
function getSession() {
  return (typeof window !== 'undefined' && window.Session) || null;
}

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
  if (!listEl) return;
  const sess = getSession();
  if (!sess) {
    listEl.innerHTML =
      '<div style="padding:14px;color:var(--red);font-size:11px;">' +
      '⚠ Session storage not loaded. The js/session.js classic script ' +
      'must load before js/boot.js. Check the page source and the network tab.</div>';
    console.error('[sessions] window.Session is null — session.js did not load before sessions-modal.js was used');
    return;
  }

  let sessions = [];
  let currentId = null;
  try {
    console.log('[sessions] calling Session.listSessions()…');
    sessions   = await sess.listSessions();
    console.log('[sessions] got', sessions.length, 'session(s)');
    currentId  = await sess.getCurrentSessionId();
    console.log('[sessions] currentId =', currentId);
  } catch (e) {
    console.error('[sessions] read failed:', e);
    listEl.innerHTML =
      '<div style="padding:14px;color:var(--red);font-size:11px;">' +
      'Could not read sessions: ' + Security.esc(e.message) + '<br>' +
      '<span style="color:var(--muted);font-size:10px">See console for details.</span></div>';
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
  if (!getSession()) return;
  try {
    await getSession().setCurrentSessionId(sid);
    _currentSessionId = sid;

    // Clear in-memory state, then repopulate from the new session
    for (const k of Object.keys(userData)) delete userData[k];
    Object.keys(_plotSnapshots).forEach(k => delete _plotSnapshots[k]);

    const newUd = await getSession().loadAllUserData();
    for (const [k, v] of Object.entries(newUd)) userData[k] = v;

    const newSnaps = await getSession().loadSnapshots();
    for (const [k, v] of Object.entries(newSnaps)) _plotSnapshots[k] = v;
    _updateReportBadge();

    const appState = await getSession().loadAppState();
    let nextCur = 'manhattan';
    if (appState) {
      if (appState.PAL && PALS[appState.PAL]) setPal(appState.PAL);
      if (appState.cur && META[appState.cur]) nextCur = appState.cur;
    }
    setCur(nextCur);
    setData(null);   // force re-fetch from userData / demo on next render

    // Re-sync UI: plot-btn elements use onclick="load('<plotkey>',this)".
    // Parse that to identify each button's plot key.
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

    // Update the displayed name + close
    const sess = await getSession().getCurrentSession();
    if (sess) _currentSessionName = sess.name;
    updateCurrentSessionBadge();
    closeSessionsModal();
    notif('✓ Switched to "' + _currentSessionName + '"');
  } catch (e) {
    console.error('[sessions] switch failed', e);
    notif('⚠ Could not switch: ' + e.message);
  }
}

// ── Rename — inline edit of the name within the row ────────
async function renameSessionUI(sid) {
  if (!getSession()) return;
  try {
    const row = document.querySelector(`.sess-row[data-sid="${sid}"]`);
    if (!row) return;
    const nameEl = row.querySelector('.sess-row-name');
    if (!nameEl || nameEl.querySelector('input')) return;   // already editing

    const currentName = nameEl.textContent.trim().replace(/^●\s*/, '');
    const isCurrent   = row.classList.contains('sess-current');

    // Replace name display with an inline input
    nameEl.innerHTML = '';
    if (isCurrent) {
      const dot = document.createElement('span');
      dot.className = 'sess-dot';
      dot.textContent = '●';
      nameEl.appendChild(dot);
      nameEl.appendChild(document.createTextNode(' '));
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
      if (!newName || newName === currentName) {
        await renderSessionsList();
        return;
      }
      try {
        await getSession().renameSession(sid, newName);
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
  } catch (e) {
    notif('⚠ Rename failed: ' + e.message);
  }
}

// ── Export to JSON file ──────────────────────────────────
async function exportSessionUI(sid) {
  if (!getSession()) return;
  try {
    const payload = await getSession().exportSession(sid);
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
  if (!getSession()) return;
  const file = evt.target.files && evt.target.files[0];
  if (!file) return;
  evt.target.value = '';   // reset so user can re-pick same file later
  try {
    const text = await file.text();
    const json = JSON.parse(text);
    const session = await getSession().importSession(json);
    await renderSessionsList();
    notif('✓ Imported "' + session.name + '"');
  } catch (e) {
    notif('⚠ Import failed: ' + e.message);
  }
}

// ── Delete ───────────────────────────────────────────────
async function deleteSessionUI(sid) {
  if (!getSession()) return;
  try {
    const sessions = await getSession().listSessions();
    const entry = sessions.find(s => s.id === sid);
    if (!entry) return;
    const ok = confirm(
      'Delete session "' + entry.name + '"?\n\n' +
      'All loaded CSVs and report snapshots in this session will be lost. ' +
      'This cannot be undone.'
    );
    if (!ok) return;

    const wasCurrent = (sid === _currentSessionId);
    await getSession().deleteSession(sid);

    if (wasCurrent) {
      // Reload state from whatever session is now current
      const newSid = await getSession().getCurrentSessionId();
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
// Replaces the prompt() approach with an inline input row at the top
// of the sessions list. prompt() can be silently blocked by some
// browsers when fired from an active modal, especially with overlays
// that use backdrop-filter.
export async function createNewSession() {
  const sess = getSession();
  console.log('[sessions] createNewSession invoked, Session=', sess);
  if (!sess) {
    notif('⚠ Session storage not available');
    return;
  }

  const listEl = document.getElementById('sessions-list');
  if (!listEl) return;

  // Avoid creating multiple input rows if the user clicks twice
  if (document.getElementById('sess-new-input')) {
    document.getElementById('sess-new-input').focus();
    return;
  }

  // Insert an "in-progress" creation row at the top of the list
  const row = document.createElement('div');
  row.className = 'sess-row sess-row-new';
  row.style.cssText = 'background:rgba(77,159,255,.05);border-left:2px solid var(--accent);padding-left:20px;';
  row.innerHTML = `
    <div class="sess-row-main">
      <input id="sess-new-input" type="text" placeholder="Name your session…"
             style="width:100%;background:transparent;border:none;outline:none;
                    color:#d8e1f0;font-family:'Syne',sans-serif;font-size:13px;
                    font-weight:600;padding:2px 0;"/>
      <div class="sess-row-meta" style="margin-top:4px;">
        Press Enter to create, Esc to cancel
      </div>
    </div>
    <div class="sess-row-actions">
      <button class="sess-btn sess-load" data-act="confirm" title="Create">✓ Create</button>
      <button class="sess-btn"            data-act="cancel"  title="Cancel">✕</button>
    </div>
  `;
  listEl.insertBefore(row, listEl.firstChild);

  const input = row.querySelector('#sess-new-input');
  const confirmBtn = row.querySelector('[data-act="confirm"]');
  const cancelBtn  = row.querySelector('[data-act="cancel"]');

  const cancel = () => { row.remove(); };

  const commit = async () => {
    const name = (input.value || '').trim();
    if (!name) {
      input.focus();
      input.style.borderBottom = '1px solid var(--red)';
      setTimeout(() => { input.style.borderBottom = ''; }, 700);
      return;
    }
    try {
      const session = await getSession().createSession(name);
      await switchSession(session.id);
      // Re-open modal to show the new state
      await openSessionsModal();
    } catch (e) {
      console.error('[sessions] create failed', e);
      notif('⚠ Could not create session: ' + e.message);
      cancel();
    }
  };

  input.addEventListener('keydown', e => {
    if (e.key === 'Enter')  { e.preventDefault(); commit(); }
    if (e.key === 'Escape') { e.preventDefault(); cancel(); }
  });
  confirmBtn.addEventListener('click', commit);
  cancelBtn.addEventListener('click', cancel);

  // Focus immediately so the user can just start typing
  setTimeout(() => input.focus(), 50);
}

// ── Boot: sync the badge on app start ────────────────────
async function bootBadge() {
  if (!getSession()) return;
  try {
    const s = await getSession().getCurrentSession();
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
