/**
 * OmicLens — core/session-glue.js
 * Session persistence: connects the IndexedDB-backed `Session` (in
 * session.js — classic script global) with the module-level state and
 * userData store. Also owns deleteCurrentData() which restores demo mode
 * for the current plot.
 *
 * Coupling:
 *   - `Session` is a window-level global from js/session.js (still classic).
 *   - The plot renderers are window globals via boot.js bridge —
 *     deleteCurrentData uses window[state.cur](box) to call the active one.
 */

import { state, userData, setCur, setPal, setData, PALS } from './state.js';
import { META } from './meta.js';
import {
  notif, setStats, setLabels,
} from './utils.js';
import {
  buildCtrls, buildPals, render, updateDataBadge,
} from './ui-bootstrap.js';
import {
  _liveData, _isDemoData,
} from '../ui/gene-inspector.js';
import {
  _plotSnapshots, _updateReportBadge,
} from '../ui/report-modal.js';

// Session is read lazily — see ui/sessions-modal.js getSession() for rationale.
function getSession() { return (typeof window !== 'undefined' && window.Session) || null; }

export function deleteCurrentData() {
  if (!userData[state.cur]) return;
  delete userData[state.cur];
  delete _liveData[state.cur];
  delete _isDemoData[state.cur];
  delete _plotSnapshots[state.cur];
  setData(null); // must be null BEFORE render() so plot falls through to demo branch
  // remove has-state.data dot from sidebar button
  const btn = [...document.querySelectorAll('.plot-btn')].find(b => b.getAttribute('onclick') && b.getAttribute('onclick').includes("'" + state.cur + "'"));
  if (btn) btn.classList.remove('has-state.data');
  updateDataBadge();
  // wipe box immediately so user sees instant feedback
  const box = document.getElementById('plot-box');
  box.innerHTML = '';
  box.classList.remove('ani');
  void box.offsetWidth;
  box.classList.add('ani');
  // call the plot function directly — bypasses the userData check in render()
  try {
    window[state.cur](box);
  } catch(e) { console.error(e); }
  notif('Demo state.data restored');
}

// ══════════════════════════════════════════════════════
export async function _sessionSave() {
  for (const [key, ud] of Object.entries(userData)) {
    if (ud) await getSession().saveUserData(key, ud);
  }
  await getSession().saveAppState({ cur: state.cur, PAL: state.PAL });
  await getSession().saveSnapshots(_plotSnapshots);
}

export async function _sessionRestore() {
  try {
    const saved = await getSession().loadAllUserData();
    let anyRestored = false;
    for (const [key, ud] of Object.entries(saved)) {
      if (ud && ud.raw) {
        userData[key] = ud;
        anyRestored = true;
        const btn = [...document.querySelectorAll('.plot-btn')]
          .find(b => b.getAttribute('onclick') && b.getAttribute('onclick').includes("'" + key + "'"));
        if (btn) btn.classList.add('has-state.data');
      }
    }
    const appState = await getSession().loadAppState();
    const validPlots = {manhattan:1,volcano:1,heatmap:1,umap:1,lollipop:1,rainfall:1,
      chromhmm:1,chipseq:1,cpgvolcano:1,protein3d:1,protvolcano:1,
      ppi:1,metvolcano:1,upset:1,spatial_viewer:1};
    if (appState) {
      if (appState.PAL && PALS[appState.PAL]) setPal(appState.PAL);
      if (appState.cur && validPlots[appState.cur]) {
        setCur(appState.cur);
        const meta = META[state.cur];
        if (meta) {
          document.getElementById('ptitle').textContent = meta.title;
          document.getElementById('pdesc').textContent  = meta.desc;
        }
        const matchBtn = [...document.querySelectorAll('.plot-btn')]
          .find(b => b.getAttribute('onclick') && b.getAttribute('onclick').includes("'" + state.cur + "'"));
        if (matchBtn) {
          document.querySelectorAll('.plot-btn').forEach(b => b.classList.remove('active'));
          matchBtn.classList.add('active');
        }
      }
    }
    const snaps = await getSession().loadSnapshots();
    for (const [k, v] of Object.entries(snaps)) _plotSnapshots[k] = v;
    _updateReportBadge();
    buildCtrls(state.cur); buildPals(); render(); updateDataBadge();
    if (anyRestored) notif('✓ Session restored');
  } catch(e) {
    console.warn('[OmicLens] Session restore failed:', e);
    buildCtrls(state.cur); buildPals(); render(); updateDataBadge();
  }
}