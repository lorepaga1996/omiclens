/**
 * OmicLens — core/ui-bootstrap.js
 * Bootstrap UI wiring: controls panel, palette picker, render loop,
 * upload modal, and the sidebar `load()` entry point that switches plots.
 *
 * These functions are the glue between the DOM (sidebar buttons,
 * upload modal, right panel) and the plot renderers (still in legacy.js).
 * They are re-exposed on `window` by boot.js for the inline onclick
 * handlers in index.html and for legacy.js itself.
 */

import { state, setCur, setPal, setData, PALS, userData, getParsedCSV, setParsedCSV } from './state.js';
import { META } from './meta.js';
import { adaptDataForPlot } from './csv-adapter.js';
import { setLabels, notif } from './utils.js';

// ── Sidebar plot switcher ────────────────────────────────
/**
 * Activate a plot: update state, sidebar highlight, toolbar text,
 * right-panel controls, then render.
 *
 * @param {string}       key  Plot key (must exist in META)
 * @param {HTMLElement?} btn  The clicked button, for highlight. Optional.
 */
export function load(key, btn) {
  setCur(key);
  setData(null);

  document.querySelectorAll('.plot-btn').forEach(b => b.classList.remove('active'));
  if (btn) {
    btn.classList.add('active');
  } else {
    // No button passed (e.g. called from Gene Inspector / Gene Search):
    // find the sidebar button whose onclick attribute references this key.
    const match = [...document.querySelectorAll('.plot-btn')].find(b => {
      const oc = b.getAttribute('onclick') || '';
      return oc.includes("'" + key + "'");
    });
    if (match) match.classList.add('active');
  }

  const meta = META[key];
  document.getElementById('ptitle').textContent = meta.title;
  document.getElementById('pdesc').textContent  = meta.desc;

  const upBtn = document.getElementById('upload-btn');
  if (upBtn) upBtn.style.display = (key === 'protein3d' || key === 'spatial_morph') ? 'none' : '';

  // Protein 3D viewer needs a wider, non-scrolling layout
  const canvasWrap = document.querySelector('.canvas-wrap');
  const plotBox   = document.getElementById('plot-box');
  if (key === 'protein3d') {
    canvasWrap.classList.add('protein3d-wrap');
    plotBox.classList.add('protein3d-mode');
  } else {
    canvasWrap.classList.remove('protein3d-wrap');
    plotBox.classList.remove('protein3d-mode');
  }

  buildCtrls(key);
  buildPals();
  render();
  updateDataBadge();

  // Only show CSV export for plots that support it
  const csvBtn = document.getElementById('xcsv-btn');
  if (csvBtn) {
    csvBtn.style.display = ['manhattan', 'volcano', 'metvolcano', 'cpgvolcano', 'protvolcano', 'heatmap'].includes(key) ? '' : 'none';
  }

  // Recalculate gene-inspector padding after plot switch
  const giPanel = document.getElementById('gene-inspector');
  if (giPanel && giPanel.classList.contains('open')) {
    const panelH = giPanel.offsetHeight || Math.min(window.innerHeight * 0.42, 320);
    document.querySelector('.canvas-wrap').style.paddingBottom = (panelH + 28) + 'px';
  }

  // AI Morpho panel — only on spatial_viewer
  const morphSec = document.getElementById('ai-morph-rsec');
  if (morphSec) morphSec.style.display = key === 'spatial_viewer' ? 'block' : 'none';
  if (key === 'spatial_viewer' && typeof window._buildMorphRPanel === 'function') {
    window._buildMorphRPanel();
  }

  // Hide palette picker on plots that have their own colouring
  const palSec = document.getElementById('pals')?.closest('.rsec');
  if (palSec) palSec.style.display = (key === 'protein3d' || key === 'spatial_viewer') ? 'none' : '';
}

// ── Render loop ───────────────────────────────────────────
/**
 * Clear the plot box, resolve data (user-uploaded vs demo), and hand off
 * to the plot renderer. Plot renderers live in legacy.js (for now) and
 * are referenced by name via `window[cur]`.
 */
export function render() {
  const box = document.getElementById('plot-box');
  const cur = state.cur;

  // protein3d manages its own DOM — only re-init when switching to it,
  // not on palette/slider changes that trigger a re-render.
  if (cur === 'protein3d') {
    if (!box.querySelector('#\\31 mol-viewer, [id^="mol-viewer-"]')) {
      box.innerHTML = '';
      box.classList.remove('ani');
      void box.offsetWidth;
      box.classList.add('ani');
      try { window.protein3d(box); }
      catch (e) { console.error('OmicLens render error:', e); }
    }
    return;
  }

  box.innerHTML = '';
  box.classList.remove('ani');
  void box.offsetWidth;
  box.classList.add('ani');

  // Always reset data first — prevents stale data from previous loads
  setData(null);

  // If user has loaded data for this plot, adapt it
  if (userData[cur]) {
    const ud = adaptDataForPlot(cur);
    if (ud) setData(ud);
  }

  try {
    const fn = window[cur];
    if (typeof fn !== 'function') {
      throw new Error(`No renderer found for plot '${cur}'`);
    }
    fn(box);
  } catch (e) {
    box.innerHTML =
      `<div style="color:var(--red);font-size:11px;padding:20px;font-family:'DM Mono',monospace">` +
      `⚠ Render error: ${e.message}<br><br>` +
      `<span style="color:var(--muted)">${e.stack?.split('\n')[1] || ''}</span></div>`;
    console.error('OmicLens render error:', e);
  }
}

// ── Debounced re-render (sliders, inputs) ─────────────────
let _dt;
export function debounce() {
  clearTimeout(_dt);
  _dt = setTimeout(() => {
    render();

    // Refresh Gene Inspector if open
    const giPanel = document.getElementById('gene-inspector');
    if (giPanel && giPanel.classList.contains('open')) {
      const giName = document.getElementById('gi-gene-name');
      if (giName && giName.textContent && typeof window.openGeneInspector === 'function') {
        window.openGeneInspector(giName.textContent, state.cur);
      }
    }
    // Refresh Gene Search if open and has a gene selected
    if (typeof window._gsCurrentGene === 'string' && window._gsCurrentGene) {
      const modal = document.getElementById('gene-search-modal');
      if (modal && modal.style.display !== 'none' && modal.style.display !== '') {
        if (typeof window._gsRunSearch === 'function') window._gsRunSearch(window._gsCurrentGene);
      }
    }
  }, 160);
}

// ── Right-panel: parameter controls ───────────────────────
export function buildCtrls(key) {
  const m = META[key];
  const box = document.getElementById('ctrls');
  box.innerHTML = '<h3>Parameters</h3>';
  m.ctrls.forEach(c => {
    const d = document.createElement('div');
    d.className = 'ctrl';
    if (c.type === 'text') {
      d.innerHTML =
        `<label>${c.l}</label>` +
        `<input type="text" id="c_${c.id}" value="${c.def}" placeholder="${c.hint || ''}" ` +
        `style="width:100%;box-sizing:border-box;background:var(--panel);color:var(--text);` +
        `border:1px solid var(--border2);border-radius:4px;padding:4px 7px;` +
        `font-family:'DM Mono',monospace;font-size:11px;outline:none;" ` +
        `onchange="debounce()" onkeydown="if(event.key==='Enter'){debounce();}">`;
    } else if (c.type === 'select') {
      d.innerHTML =
        `<label>${c.l}</label>` +
        `<select id="c_${c.id}" onchange="debounce()" ` +
        `style="width:100%;background:var(--panel);color:var(--text);` +
        `border:1px solid var(--border2);border-radius:4px;padding:3px 6px;` +
        `font-family:'DM Mono',monospace;font-size:11px">` +
        c.opts.map(o => `<option value="${o}"${o === c.def ? ' selected' : ''}>${o}</option>`).join('') +
        `</select>`;
    } else {
      d.innerHTML =
        `<label>${c.l} <span class="rv" id="v_${c.id}">${c.def}</span></label>` +
        `<input type="range" id="c_${c.id}" min="${c.min}" max="${c.max}" step="${c.step}" value="${c.def}" ` +
        `oninput="document.getElementById('v_${c.id}').textContent=this.value;debounce()">`;
    }
    box.appendChild(d);
  });
  setLabels(...m.labels);
}

// ── Right-panel: palette picker ──────────────────────────
export function buildPals() {
  const box = document.getElementById('pals');
  box.innerHTML = '';
  Object.entries(PALS).forEach(([k, c]) => {
    const s = document.createElement('div');
    s.className = 'pal' + (k === state.PAL ? ' active' : '');
    s.style.background = `linear-gradient(90deg,${c[0]},${c[1]},${c[2]})`;
    s.title = k;
    s.onclick = () => { setPal(k); buildPals(); render(); };
    box.appendChild(s);
  });
}

// ── Upload modal ──────────────────────────────────────────
export function openUpload() {
  const m = META[state.cur];
  document.getElementById('modal-plotname').textContent = m.title;
  document.getElementById('modal-desc').textContent = m.uploadDesc || 'Load a CSV or TSV file with your data.';
  document.getElementById('modal-overlay').classList.remove('hidden');
  document.getElementById('file-name').textContent = '';
  document.getElementById('col-mapper-wrap').style.display = 'none';
  document.getElementById('apply-btn').disabled = true;
  document.getElementById('file-input').value = '';
  setParsedCSV(null);
  buildColMapper(null);
  populateExampleDatasets(state.cur);
}

async function populateExampleDatasets(plotKey) {
  const section = document.getElementById('example-data-section');
  const list    = document.getElementById('example-data-list');
  if (!section || !list) return;
  list.innerHTML = '';
  section.style.display = 'none';
  if (typeof window.getDatasetsForPlot !== 'function') return;
  try {
    const datasets = await window.getDatasetsForPlot(plotKey);
    if (!datasets || datasets.length === 0) return;
    for (const d of datasets) {
      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.style.cssText = "background:rgba(255,190,0,.06);border-color:rgba(255,190,0,.25);" +
                          "color:#ffbe00;font-family:'DM Mono',monospace;font-size:10px;" +
                          "padding:8px 12px;text-align:left;line-height:1.4;";
      btn.innerHTML =
        `<div style="font-weight:600;color:#ffbe00;margin-bottom:2px">${_escHTML(d.short_title || d.title || '')}</div>` +
        `<div style="font-size:9px;color:#7a8aa8;font-style:italic">Modeled on: ${_escHTML(d.modeled_on || 'literature')}</div>`;
      btn.title = d.description || '';
      btn.addEventListener('click', () => {
        if (typeof window.loadExampleDataset === 'function') {
          closeUpload();
          window.loadExampleDataset(plotKey, d.path);
        }
      });
      list.appendChild(btn);
    }
    section.style.display = '';
  } catch (e) {
    console.warn('[example-data] could not load:', e.message);
  }
}

function _escHTML(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

export function closeUpload() {
  document.getElementById('modal-overlay').classList.add('hidden');
}

export function clearData() {
  if (userData[state.cur]) delete userData[state.cur];

  // Also remove this plot's snapshot from the report so it's not stale
  if (window._plotSnapshots && window._plotSnapshots[state.cur]) {
    delete window._plotSnapshots[state.cur];
    if (typeof window._updateReportBadge === 'function') window._updateReportBadge();
  }

  setData(null);
  updateDataBadge();
  render();
  closeUpload();
  notif('Demo mode restored');
}

export function handleFile(file) {
  if (!file) return;
  document.getElementById('file-name').textContent = file.name;
  const reader = new FileReader();
  reader.onload = e => {
    const text = e.target.result;
    // Detect delimiter: tab vs comma
    const firstLine = text.split('\n')[0];
    const delim = firstLine.includes('\t') ? '\t' : ',';
    const rows = text.trim().split('\n').map(l => l.split(delim).map(v => v.trim().replace(/^"|"$/g, '')));
    if (rows.length < 2) { notif('⚠ File too short — need at least 2 rows'); return; }
    const csv = { rows, headers: rows[0], data: rows.slice(1) };
    setParsedCSV(csv);
    buildColMapper(csv);
    buildPreview(csv);
    document.getElementById('col-mapper-wrap').style.display = 'block';
    document.getElementById('apply-btn').disabled = false;
  };
  reader.readAsText(file);
}

/**
 * Populate the column-mapping grid from a parsed CSV.
 * Uses the Security module's DOM-based builder when available
 * (safer — no innerHTML of user values), falls back to the
 * original template-literal build for now.
 */
export function buildColMapper(csv) {
  const m = META[state.cur];
  const grid = document.getElementById('col-grid');
  grid.innerHTML = '';
  if (!csv || !m.colFields) return;

  // Prefer the Security module's safe builder if available.
  if (window.Security && typeof window.Security.buildColMapper === 'function') {
    window.Security.buildColMapper(grid, csv.headers, m.colFields);
    return;
  }

  // Fallback — kept for parity with original behaviour.
  const headers = csv.headers;
  m.colFields.forEach(f => {
    const div = document.createElement('div');
    div.className = 'col-row' + (f.optional ? ' col-row-optional' : '');
    let guess;
    if (f.optional) {
      guess = headers.find(h => h.toLowerCase() === f.id.toLowerCase()) ||
              headers.find(h => h.toLowerCase().includes('gene') && f.id === 'gene') ||
              '';
    } else {
      guess = headers.find(h => h.toLowerCase().includes(f.id.toLowerCase())) ||
              headers.find(h => f.hint.toLowerCase().includes(h.toLowerCase())) ||
              headers[0];
    }
    const optBadge = f.optional
      ? `<span style="font-size:9px;padding:1px 5px;border-radius:3px;background:rgba(255,190,0,.12);color:#ffbe00;border:1px solid rgba(255,190,0,.3);letter-spacing:.5px;margin-left:5px;vertical-align:middle;">🔗 linking</span>`
      : '';
    div.innerHTML =
      `<label>${f.label}${optBadge}</label>` +
      `<select id="colmap_${f.id}">` +
      `<option value="">— ${f.optional ? 'skip (optional)' : 'do not use'} —</option>` +
      headers.map(h => `<option value="${h}" ${h === guess ? 'selected' : ''}>${h}</option>`).join('') +
      `</select>` +
      `<span class="hint">${f.hint}</span>`;
    grid.appendChild(div);
  });
}

export function buildPreview(csv) {
  const table = document.getElementById('preview-table');
  if (window.Security && typeof window.Security.buildPreviewTable === 'function') {
    window.Security.buildPreviewTable(table, csv.headers, csv.data);
    return;
  }
  // Fallback
  const previewRows = csv.data.slice(0, 5);
  table.innerHTML =
    `<tr>${csv.headers.map(h => `<th>${h}</th>`).join('')}</tr>` +
    previewRows.map(r =>
      `<tr>${r.map(v => `<td>${v.length > 18 ? v.slice(0, 18) + '…' : v}</td>`).join('')}</tr>`
    ).join('');
}

export function getColMap() {
  const m = META[state.cur];
  const map = {};
  if (m.colFields) {
    m.colFields.forEach(f => {
      const s = document.getElementById('colmap_' + f.id);
      if (s && s.value) map[f.id] = s.value;
    });
  }
  return map;
}

export function applyData() {
  const csv = getParsedCSV();
  if (!csv) { notif('⚠ No file loaded'); return; }
  const colMap = getColMap();
  userData[state.cur] = { raw: csv, colMap };
  setData(null); // force plot function to re-build from userData
  updateDataBadge();
  render();
  closeUpload();
  notif('✓ Data loaded successfully');
}

export function updateDataBadge() {
  const title = document.getElementById('data-status-title');
  const div   = document.getElementById('data-status');
  const ud    = userData[state.cur];

  if (ud) {
    const nRows = ud.raw.data.length;
    const nCols = ud.raw.meta?.fields?.length || Object.keys(ud.raw.data[0] || {}).length || '—';
    title.textContent = 'Loaded Data';
    title.style.color = '';
    if (window.Security && typeof window.Security.buildDataBadge === 'function') {
      window.Security.buildDataBadge(div, nRows, () => clearData());
    } else {
      div.innerHTML = `<div class="data-badge">📊 ${nRows} rows · ${nCols} cols <button onclick="clearData()" title="Remove">✕</button></div>`;
    }
    const mb = document.getElementById('mode-badge');
    if (mb) { mb.textContent = '● live data'; mb.style.color = 'var(--accent)'; }
  } else {
    title.textContent = 'No Loaded Data';
    title.style.color = 'var(--muted)';
    div.innerHTML = '';
    const mb = document.getElementById('mode-badge');
    if (mb) { mb.textContent = '● demo mode'; mb.style.color = 'var(--green)'; }
  }
}
