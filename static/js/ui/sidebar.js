/**
 * OmicLens — ui/sidebar.js
 * Left sidebar accordion + session reset + responsive behaviour.
 *
 * On import (via boot.js), this module:
 *   - Opens all sidebar sections by default
 *   - Injects the "Clear session" button at the bottom of the sidebar
 *   - Sets up a media-query listener for mobile (force-open all sections)
 *
 * Exports:
 *   - openSec / toggleSec — wired to onclick attributes in index.html
 *   - injectSessionResetBtn — invoked on import
 *   - initResponsive — invoked on import
 */

import { state, userData, setPal, setCur } from '../core/state.js';
import { META } from '../core/meta.js';
import { notif } from '../core/utils.js';
import {
  load, render, buildCtrls, buildPals, updateDataBadge,
} from '../core/ui-bootstrap.js';
import { _plotSnapshots, _updateReportBadge } from './report-modal.js';

// Session.* lives in session.js (classic script — global)
// Session is read lazily — see ui/sessions-modal.js getSession() for rationale.
function getSession() { return (typeof window !== 'undefined' && window.Session) || null; }

// ── Public: accordion section helpers ────────────────────
export function toggleSec(id, hdr) {
  const body = document.getElementById(id);
  if (!body) return;
  const isOpen = body.classList.contains('open');
  body.classList.toggle('open', !isOpen);
  hdr.classList.toggle('open', !isOpen);
}

export function openSec(id) {
  const body = document.getElementById(id);
  if (!body) return;
  const hdr = body.previousElementSibling;
  body.classList.add('open');
  if (hdr) hdr.classList.add('open');
}

// ── Session reset button (bottom of sidebar) ─────────────
function injectSessionResetBtn() {
  const sidebar = document.querySelector('.sidebar');
  if (!sidebar) return;

  const wrap = document.createElement('div');
  wrap.style.cssText = 'padding:10px 14px 4px;';

  const btn = document.createElement('button');
  btn.className = 'btn';
  btn.style.cssText = 'width:100%;font-size:10px;color:var(--muted);border-color:var(--border);';
  btn.textContent = '\u{1F5D1} Clear this session';
  btn.title = 'Wipe CSVs, snapshots, and palette of the current session';

  btn.addEventListener('click', async () => {
    // Show current session name in the prompt so the user knows what's at stake
    let sessName = 'this session';
    try {
      if (Session && typeof getSession().getCurrentSession === 'function') {
        const s = await getSession().getCurrentSession();
        if (s) sessName = '"' + s.name + '"';
      }
    } catch (e) {}
    if (!confirm('Clear all data in ' + sessName + ' and reset to demo mode?\n\n' +
                 'This affects only the current session. Other sessions are preserved.')) return;
    if (Session && typeof getSession().clearAll === 'function') {
      await getSession().clearAll();
    }
    for (const k of Object.keys(userData)) delete userData[k];
    Object.keys(_plotSnapshots).forEach(k => delete _plotSnapshots[k]);
    _updateReportBadge();

    setCur('manhattan');
    setPal('muted');

    document.querySelectorAll('.plot-btn').forEach(b => b.classList.remove('active', 'has-data'));
    const firstBtn = document.querySelector('.plot-btn');
    if (firstBtn) firstBtn.classList.add('active');

    document.getElementById('ptitle').textContent = META['manhattan'].title;
    document.getElementById('pdesc').textContent  = META['manhattan'].desc;

    buildCtrls('manhattan');
    buildPals();
    render();
    updateDataBadge();

    notif('\u2713 Session cleared');
  });

  wrap.appendChild(btn);
  sidebar.appendChild(wrap);
}

// ── Responsive: force-open all sections on small screens ──
function initResponsive() {
  if (typeof window === 'undefined' || !window.matchMedia) return;
  const mq = window.matchMedia('(max-width: 860px)');
  function handle(e) {
    if (e.matches) {
      document.querySelectorAll('.sec-body').forEach(b => b.classList.add('open'));
    }
  }
  // Modern browsers: MediaQueryList supports addEventListener; older Safari
  // had .addListener — check both for compatibility.
  if (mq.addEventListener) mq.addEventListener('change', handle);
  else if (mq.addListener) mq.addListener(handle);
  handle(mq);
}

// ── Boot sequence: open sections, inject reset, then session restore ──
function boot() {
  // Open every accordion section by default
  ['sec-genomics', 'sec-epigen', 'sec-tx', 'sec-proteomics',
   'sec-metabolomics', 'sec-spatial'].forEach(openSec);

  injectSessionResetBtn();
  initResponsive();

  // Session restore lives in legacy.js (Session.* persistence glue).
  // If it's available, let it handle initial render; otherwise call directly.
  if (typeof window._sessionRestore === 'function') {
    window._sessionRestore().catch(() => {
      buildCtrls('manhattan');
      buildPals();
      render();
      updateDataBadge();
    });
  } else {
    buildCtrls('manhattan');
    buildPals();
    render();
    updateDataBadge();
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    queueMicrotask(boot);
  }
}
