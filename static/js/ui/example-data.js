/**
 * OmicLens — ui/example-data.js
 * Loader for the bundled example datasets (static/example_data/).
 */

import { state, userData, setData, setCur } from '../core/state.js';
import { META } from '../core/meta.js';
import { notif } from '../core/utils.js';
import {
  load, render, buildCtrls, buildPals, updateDataBadge,
} from '../core/ui-bootstrap.js';
import { _plotSnapshots, _updateReportBadge } from './report-modal.js';

function getSession() {
  return (typeof window !== 'undefined' && window.Session) || null;
}

let _metaCache = null;

export async function getExampleMeta() {
  if (_metaCache) return _metaCache;
  const res = await fetch('example_data/meta.json');
  if (!res.ok) throw new Error('example_data/meta.json not found (HTTP ' + res.status + ')');
  _metaCache = await res.json();
  return _metaCache;
}

export async function getDatasetsForPlot(plotKey) {
  try {
    const meta = await getExampleMeta();
    return Object.entries(meta.datasets || {})
      .filter(([_, d]) => d.plot === plotKey)
      .map(([path, d]) => ({ path, ...d }));
  } catch (e) {
    return [];
  }
}

export async function loadExampleDataset(plotKey, datasetPath) {
  try {
    const url = 'example_data/' + datasetPath;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Fetch failed: HTTP ' + res.status);
    const csvText = await res.text();
    const fileName = datasetPath.split('/').pop();
    const blob = new Blob([csvText], { type: 'text/csv' });
    const file = new File([blob], fileName, { type: 'text/csv' });

    if (state.cur !== plotKey) {
      load(plotKey);
      await new Promise(r => setTimeout(r, 50));
    }

    if (typeof window.handleFile === 'function') {
      window.handleFile(file);
      notif('Loading example into "' + (META[plotKey]?.title || plotKey) + '"…');
    } else {
      throw new Error('window.handleFile not available');
    }
  } catch (e) {
    console.error('[example-data] load failed', e);
    notif('⚠ Could not load example: ' + e.message);
  }
}

export async function loadExampleBundle() {
  const sess = getSession();
  if (!sess) { notif('⚠ Session storage not available'); return; }

  try {
    const meta = await getExampleMeta();
    const bundle = meta.bundle;
    if (!bundle || !bundle.datasets) throw new Error('No bundle defined in meta.json');

    const session = await sess.createSession(bundle.name || 'AD demo bundle',
                                              bundle.description || '');
    await sess.setCurrentSessionId(session.id);

    for (const k of Object.keys(userData)) delete userData[k];
    Object.keys(_plotSnapshots).forEach(k => delete _plotSnapshots[k]);
    _updateReportBadge();
    setData(null);

    notif('Loading 3 datasets…');

    const fetches = await Promise.all(bundle.datasets.map(async (rel) => {
      const dsMeta = meta.datasets[rel];
      const res = await fetch('example_data/' + rel);
      if (!res.ok) throw new Error('Fetch failed: ' + rel);
      return { rel, csv: await res.text(), plot: dsMeta.plot };
    }));

    for (const f of fetches) {
      await autoApplyCSV(f.plot, f.csv, f.rel.split('/').pop());
    }

    const firstPlot = fetches[0]?.plot || 'manhattan';
    setCur(firstPlot);
    buildCtrls(firstPlot);
    buildPals();
    render();
    updateDataBadge();

    document.querySelectorAll('.plot-btn').forEach(b => {
      b.classList.remove('active', 'has-data');
      const m = (b.getAttribute('onclick') || '').match(/load\(['"]([^'"]+)['"]/);
      const key = m ? m[1] : null;
      if (key === firstPlot)    b.classList.add('active');
      if (key && userData[key]) b.classList.add('has-data');
    });
    const titleEl = document.getElementById('ptitle');
    const descEl  = document.getElementById('pdesc');
    if (titleEl && META[firstPlot]) titleEl.textContent = META[firstPlot].title;
    if (descEl  && META[firstPlot]) descEl.textContent  = META[firstPlot].desc;

    if (typeof window.updateCurrentSessionBadge === 'function') {
      window.updateCurrentSessionBadge();
    }
    notif('✓ Loaded "' + session.name + '" — ' + fetches.length + ' datasets ready');
  } catch (e) {
    console.error('[example-data] bundle failed', e);
    notif('⚠ Could not load bundle: ' + e.message);
  }
}

// Apply CSV directly to plot's userData with auto column mapping.
// Bypasses the upload modal flow (which would pop up 3 times for the bundle).
async function autoApplyCSV(plotKey, csvText, fileName) {
  const { adaptDataForPlot } = await import('../core/csv-adapter.js');

  const lines = csvText.split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) throw new Error('CSV has fewer than 2 lines');
  const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
  const rows = lines.slice(1).map(l => {
    const cols = l.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
    const obj = {};
    headers.forEach((h, i) => { obj[h] = cols[i]; });
    return obj;
  });

  const colMap = inferColMap(plotKey, headers);
  userData[plotKey] = { raw: rows, colMap, headers, fileName };

  const sess = getSession();
  if (sess && typeof sess.saveUserData === 'function') {
    await sess.saveUserData(plotKey, userData[plotKey]);
  }

  if (state.cur === plotKey) {
    setData(adaptDataForPlot(plotKey, rows, colMap));
    render();
  }
}

function inferColMap(plotKey, headers) {
  const lower = headers.map(h => h.toLowerCase());
  const find = (...patterns) => {
    for (const p of patterns) {
      const i = lower.findIndex(h => h === p || h.includes(p));
      if (i >= 0) return headers[i];
    }
    return null;
  };
  const map = {};
  if (plotKey === 'manhattan') {
    map.chr    = find('chr', 'chromosome');
    map.pos    = find('pos', 'position', 'bp');
    map.pvalue = find('pvalue', 'p_value', 'pval', 'p');
    map.gene   = find('gene', 'symbol', 'nearest_gene');
    map.rsid   = find('rsid', 'snp', 'id');
  } else if (plotKey === 'volcano' || plotKey === 'protvolcano' || plotKey === 'metvolcano') {
    map.id     = find('gene', 'symbol', 'protein', 'name', 'metabolite');
    map.fc     = find('log2fc', 'log2foldchange', 'logfc', 'lfc');
    map.pval   = find('padj', 'p_adj', 'fdr', 'q_value', 'pvalue', 'p');
    map.mean   = find('basemean', 'mean', 'expr');
  } else if (plotKey === 'heatmap') {
    map.gene   = find('gene', 'symbol', 'feature');
  } else if (plotKey === 'cpgvolcano') {
    map.id     = find('cpg', 'probe', 'gene');
    map.fc     = find('delta', 'beta', 'methdiff');
    map.pval   = find('padj', 'fdr', 'pvalue');
  }
  return map;
}
