/**
 * OmicLens — ui/gene-search.js
 * Global gene/metabolite search modal (the magnifying-glass header button).
 *
 * Workflow:
 *   1. User opens modal (Cmd/Ctrl+K or button) → openGeneSearch()
 *   2. Types a query → onGSInput → autocomplete suggestions appear
 *   3. Selects a name (mouse or keyboard) → gsSelectGene → _gsRunSearch
 *   4. Cards render for each omic layer where the gene was found
 *   5. Clicking a found card jumps to that plot via load(plotKey)
 *
 * Coupling notes (resolved progressively in later steps):
 *   - Reads `_liveData`, `_isDemoData` from legacy.js via window.*
 *   - Reads `_GI_LAYERS`, `_kbLookup`, `_broadcastGene` (still in legacy.js;
 *     they move with gene-inspector in Step 3c).
 *   - Reads spatial helpers (`spSetMode`, `spRenderGene`) from legacy.js.
 *
 * Each access uses optional chaining so a missing helper degrades gracefully.
 *
 * XSS hardening: autocomplete items now use `data-name` + `addEventListener`
 * instead of `onclick="gsSelectGene('${name}')"` — prevents quote-escape
 * exploits via malicious CSV gene names.
 */

import { state, userData } from '../core/state.js';
import { ND } from '../core/demo-data.js';
import { load } from '../core/ui-bootstrap.js';

const Security = (typeof window !== 'undefined' && window.Security) || { esc: (s) => String(s ?? '') };

// ── Module-private state ─────────────────────────────────
let _gsCurrentGene = null;
let _gsAcIndex = -1;

// Expose current gene to legacy code that still wants to refresh on plot
// switch (legacy `_registerLiveData` reads `_gsCurrentGene`).
export function getCurrentGene() { return _gsCurrentGene; }

// ── Public API ───────────────────────────────────────────
export function openGeneSearch() {
  const modal = document.getElementById('gene-search-modal');
  if (!modal) return;
  modal.classList.add('open');
  setTimeout(() => {
    const input = document.getElementById('gene-search-input');
    if (input) input.focus();
  }, 80);
}

export function closeGeneSearch() {
  const modal = document.getElementById('gene-search-modal');
  if (!modal) return;
  modal.classList.remove('open');
  const input = document.getElementById('gene-search-input');
  if (input) input.value = '';
  const ac = document.getElementById('gs-autocomplete');
  if (ac) ac.innerHTML = '';
  _gsCurrentGene = null;
  _gsAcIndex = -1;
}

export function handleGSOverlayClick(e) {
  // Close if the click landed on the backdrop, not the inner box.
  if (e.target === document.getElementById('gene-search-modal')) closeGeneSearch();
}

// ── Build the master name index from currently-rendered plots ────
function gsGetAllNames() {
  const live = new Map();   // name → Set<source>  (from CSV / real data)
  const demo = new Map();   // name → Set<source>  (from demo generators)
  const liveData    = window._liveData    || {};
  const isDemoData  = window._isDemoData  || {};

  const addTo = (map, n, src) => {
    if (!n || typeof n !== 'string' || n.length < 2) return;
    const key = n.trim();
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(src);
  };
  const add = (plotKey, n, src) => addTo(isDemoData[plotKey] ? demo : live, n, src);

  // Volcano
  const vd = liveData['volcano'];
  if (Array.isArray(vd)) vd.forEach(d => add('volcano', d.id, 'Volcano'));

  // Heatmap
  const hd = liveData['heatmap'];
  if (hd?.genes) hd.genes.forEach(g => add('heatmap', g, 'Heatmap'));

  // CpG volcano
  const cpd = liveData['cpgvolcano'];
  if (Array.isArray(cpd)) cpd.forEach(d => { if (d.gene) add('cpgvolcano', d.gene, 'Methylation'); });

  // Manhattan
  const mhd = liveData['manhattan'];
  if (mhd?.snps) mhd.snps.forEach(s => { if (s.gene) add('manhattan', s.gene, 'GWAS'); });

  // Lollipop
  const ld    = liveData['lollipop'];
  const lmuts = ld?.muts || (Array.isArray(ld) ? ld : null);
  if (lmuts) lmuts.forEach(m => { if (m.gene) add('lollipop', m.gene, 'Mutations'); });

  // UMAP
  const umapd = liveData['umap'];
  if (Array.isArray(umapd)) {
    if (umapd._geneCols?.length) umapd._geneCols.forEach(g => add('umap', g, 'UMAP'));
    else                          umapd.forEach(d => { if (d.gene) add('umap', d.gene, 'UMAP'); });
  }

  // Metabolomics — index both metabolite name and linked gene
  const mvd = liveData['metvolcano'];
  if (Array.isArray(mvd)) mvd.forEach(d => {
    add('metvolcano', d.name, 'Metabolomics');
    if (d.gene) add('metvolcano', d.gene, 'Metabolomics');
  });

  // Proteomics
  const pvd = liveData['protvolcano'];
  if (Array.isArray(pvd)) pvd.forEach(d => { if (d.id) add('protvolcano', d.id, 'Proteomics'); });

  // PPI: nodes derived from edges
  const ppid = liveData['ppi'];
  if (Array.isArray(ppid)) {
    const ppiNodes = new Set();
    ppid.forEach(e => { if (e.a) ppiNodes.add(e.a); if (e.b) ppiNodes.add(e.b); });
    ppiNodes.forEach(n => add('ppi', n, 'PPI'));
  }

  return { live, demo };
}

// ── Autocomplete: filter names by prefix/substring ───────
export function onGSInput(val) {
  const q = (val || '').trim();
  _gsAcIndex = -1;
  const ac = document.getElementById('gs-autocomplete');
  if (!ac) return;
  if (!q) {
    ac.innerHTML = '';
    gsShowPlaceholder();
    _gsCurrentGene = null;
    return;
  }

  const { live: liveNames, demo: demoNames } = gsGetAllNames();
  const ql = q.toLowerCase();

  const matchFrom = (map, isDemo) => {
    const out = [];
    map.forEach((srcs, name) => {
      const nl = name.toLowerCase();
      if      (nl.startsWith(ql)) out.push({ name, srcs, score: 0, isDemo });
      else if (nl.includes(ql))   out.push({ name, srcs, score: 1, isDemo });
    });
    return out;
  };

  const liveMatches = matchFrom(liveNames, false)
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));

  // Demo autocomplete: ND library + anything in `demoNames` not already live
  const ndDemoNames = new Map();
  ND.GENES.forEach(g => { if (!ndDemoNames.has(g.id)) ndDemoNames.set(g.id, new Set(['Demo'])); });
  ND.METABOLITES.forEach(m => { if (!ndDemoNames.has(m.name)) ndDemoNames.set(m.name, new Set(['Demo'])); });
  demoNames.forEach((srcs, name) => { if (!ndDemoNames.has(name)) ndDemoNames.set(name, srcs); });

  const liveSet = new Set([...liveNames.keys()].map(n => n.toLowerCase()));
  const demoMatches = matchFrom(ndDemoNames, true)
    .filter(m => !liveSet.has(m.name.toLowerCase()))
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));

  const topLive = liveMatches.slice(0, 6);
  const topDemo = demoMatches.slice(0, Math.max(0, 8 - topLive.length));

  if (!topLive.length && !topDemo.length) { ac.innerHTML = ''; return; }

  // Build DOM (no inline onclick — XSS-safe)
  ac.innerHTML = '';

  const appendItem = (m, globalIdx) => {
    const item = document.createElement('div');
    item.className = 'gs-ac-item';
    item.dataset.name = m.name;
    if (m.isDemo) item.style.color = '#3a4a6a';

    const left  = document.createElement('span');
    const match = document.createElement('span');
    match.className = 'gs-ac-match';
    match.textContent = m.name.slice(0, q.length);
    left.appendChild(match);
    left.appendChild(document.createTextNode(m.name.slice(q.length)));

    const right = document.createElement('span');
    right.className = 'gs-ac-source';
    if (m.isDemo) right.style.color = '#2a3550';
    right.textContent = m.isDemo ? 'demo' : [...m.srcs].join(', ');

    item.appendChild(left);
    item.appendChild(right);

    item.addEventListener('click',     () => gsSelectGene(m.name));
    item.addEventListener('mouseover', () => gsACHover(globalIdx));
    ac.appendChild(item);
  };

  topLive.forEach((m, i) => appendItem(m, i));
  if (topDemo.length) {
    if (topLive.length) {
      const sep = document.createElement('div');
      sep.style.cssText = 'border-top:1px solid #1a2535;margin:2px 0;font-size:8px;color:#2a3550;padding:3px 18px;letter-spacing:1px;text-transform:uppercase;';
      sep.textContent = 'Demo simulation';
      ac.appendChild(sep);
    }
    topDemo.forEach((m, i) => appendItem(m, topLive.length + i));
  }
}

function gsACHover(i) {
  _gsAcIndex = i;
  document.querySelectorAll('#gs-autocomplete .gs-ac-item')
    .forEach((el, j) => el.classList.toggle('selected', j === i));
}

export function onGSKeydown(e) {
  const items = document.querySelectorAll('#gs-autocomplete .gs-ac-item');
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    _gsAcIndex = Math.min(_gsAcIndex + 1, items.length - 1);
    items.forEach((el, j) => el.classList.toggle('selected', j === _gsAcIndex));
    if (items[_gsAcIndex]) items[_gsAcIndex].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    _gsAcIndex = Math.max(_gsAcIndex - 1, 0);
    items.forEach((el, j) => el.classList.toggle('selected', j === _gsAcIndex));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (_gsAcIndex >= 0 && items[_gsAcIndex]) {
      gsSelectGene(items[_gsAcIndex].dataset.name);
    } else {
      const input = document.getElementById('gene-search-input');
      const val = input ? input.value.trim() : '';
      if (val) gsSelectGene(val);
    }
  }
}

// ── Select & display ─────────────────────────────────────
export function gsSelectGene(name) {
  const input = document.getElementById('gene-search-input');
  if (input) input.value = name;
  const ac = document.getElementById('gs-autocomplete');
  if (ac) ac.innerHTML = '';
  _gsAcIndex = -1;
  _gsCurrentGene = name;
  gsRunSearch(name);
}

export function gsRunSearch(gene) {
  const resultHeader = document.getElementById('gs-results-header');
  const placeholder  = document.getElementById('gs-placeholder');
  const cards        = document.getElementById('gs-cards');
  const nameEl       = document.getElementById('gs-gene-name');
  const subtitleEl   = document.getElementById('gs-subtitle');
  if (!cards || !nameEl) return;

  if (placeholder)   placeholder.style.display = 'none';
  if (resultHeader)  resultHeader.style.display = 'flex';
  nameEl.textContent = gene;

  cards.innerHTML = '';
  const liveData   = window._liveData   || {};
  const isDemoData = window._isDemoData || {};
  const layers     = window._GI_LAYERS  || [];
  const kbGS       = (typeof window._kbLookup === 'function') ? window._kbLookup(gene) : null;

  function makeGSCard(layer, isDemo) {
    const liveD  = liveData[layer.key];
    const result = liveD ? layer.find(gene, liveD) : null;
    const found  = !!(result && result.found);
    const hasData    = !!(userData && userData[layer.key]);
    const isKBOmicGS = kbGS && layer.omic === 'Proteomics';
    if (!found && !hasData && !isKBOmicGS) return null;
    const isSigGS = !!(result?.sig);

    const card = document.createElement('div');
    card.className = 'gi-card' + (found ? ' found' : '') + (isSigGS ? ' sig' : '') + (isDemo ? ' demo-card' : '');
    card.style.setProperty('--card-accent', found ? layer.color : '#1a2235');
    card.innerHTML = `
      <div class="gi-card-head">
        <div>
          <div class="gi-card-omic">${Security.esc(layer.label)}</div>
          <div class="gi-card-sublabel">${Security.esc(layer.sublabel || '')}</div>
        </div>
        <span class="gi-card-star">sig</span>
      </div>
      <div class="gi-card-scroll">
        ${hasData || isKBOmicGS ? `<div class="gi-card-status">${found ? Security.esc(result.status) : (hasData ? '— not found' : '')}</div>` : `<span class="gi-card-icon">${Security.esc(layer.icon)}</span>`}
        ${found ? `<div class="gi-card-detail">${Security.esc(result.detail)}</div>` : ''}
        ${kbGS && isKBOmicGS ? `<div class="gi-card-kb"><span class="gi-kb-label">protein</span>${Security.esc(kbGS.protein)}</div><div class="gi-card-kb"><span class="gi-kb-label">MW</span>${Security.esc(kbGS.mw)}</div>` : ''}
      </div>
      ${(found || isKBOmicGS) && !isDemo ? `<div class="gi-card-goto">→ open plot</div>` : ''}
    `;
    if ((found || isKBOmicGS) && !isDemo) {
      card.style.cursor = 'pointer';
      card.classList.add('found');
      card.style.setProperty('--card-accent', layer.color);
      card.title = 'Go to ' + layer.label;
      card.onclick = () => {
        closeGeneSearch();
        if (layer.key === 'protein3d')      window._pendingProteinGene = gene;
        if (layer.key === 'spatial_viewer') window._spPendingGene      = gene;
        if (layer.key === 'umap')           window._umapPendingGene    = gene;
        load(layer.key);
        setTimeout(() => {
          if (layer.key === 'spatial_viewer' && window._spPendingGene) {
            if (typeof window.spSetMode === 'function') window.spSetMode('gene');
            const sel = document.getElementById('sp-gene-select');
            if (sel && typeof window.spRenderGene === 'function') {
              const opt = [...sel.options].find(o => o.value.toLowerCase() === window._spPendingGene.toLowerCase());
              if (opt) { sel.value = opt.value; window.spRenderGene(opt.value); }
              else     { window.spRenderGene(window._spPendingGene); }
            }
            window._spPendingGene = null;
          } else if (layer.key === 'umap' && window._umapPendingGene) {
            const box = document.getElementById('plot-box');
            if (box && box._umapHighlight) box._umapHighlight(window._umapPendingGene);
            window._umapPendingGene = null;
          } else if (typeof window._broadcastGene === 'function') {
            window._broadcastGene(gene, layer.key);
          }
        }, 350);
      };
    }
    return card;
  }

  const liveLayers = layers.filter(l => liveData[l.key] && !isDemoData[l.key]);
  const demoLayers = layers.filter(l => liveData[l.key] &&  isDemoData[l.key]);

  liveLayers.forEach(layer => { const c = makeGSCard(layer, false); if (c) cards.appendChild(c); });

  if (demoLayers.length > 0) {
    const demoFoundGS = demoLayers.filter(l => { const d = liveData[l.key]; return d && l.find(gene, d)?.found; });
    if (demoFoundGS.length > 0) {
      const divGS = document.createElement('div');
      divGS.className = 'gi-demo-divider';
      divGS.innerHTML = `<span>Demo simulation · ${demoFoundGS.length} match${demoFoundGS.length !== 1 ? 'es' : ''}</span><span class="gi-demo-toggle">▾</span>`;
      cards.appendChild(divGS);
      const demoWrapGS = document.createElement('div');
      demoWrapGS.style.cssText = 'display:none';
      let gsOpen = false;
      divGS.addEventListener('click', () => {
        gsOpen = !gsOpen;
        demoWrapGS.style.display = gsOpen ? 'contents' : 'none';
        divGS.classList.toggle('open', gsOpen);
      });
      demoLayers.forEach(layer => {
        const liveD  = liveData[layer.key];
        const result = liveD ? layer.find(gene, liveD) : null;
        if (!result?.found) return;
        const c = makeGSCard(layer, true);
        if (c) demoWrapGS.appendChild(c);
      });
      cards.appendChild(demoWrapGS);
    }
  }

  // Subtitle: "found in N of M live layers"
  const liveOmics = new Set(liveLayers.map(l => l.omic || l.label));
  const foundLive = new Set(liveLayers.filter(l => {
    const d = liveData[l.key];
    return d && l.find(gene, d)?.found;
  }).map(l => l.omic || l.label));
  if (kbGS) { liveOmics.add('Proteomics'); foundLive.add('Proteomics'); }
  if (subtitleEl) {
    subtitleEl.textContent = liveOmics.size === 0
      ? 'no live data — showing demo simulation'
      : `found in ${foundLive.size} of ${liveOmics.size} live layer${liveOmics.size !== 1 ? 's' : ''}`;
  }
}

function gsShowPlaceholder() {
  const ph = document.getElementById('gs-placeholder');
  const rh = document.getElementById('gs-results-header');
  const c  = document.getElementById('gs-cards');
  if (ph) ph.style.display = '';
  if (rh) rh.style.display = 'none';
  if (c)  c.innerHTML = '';
}

// ── "Open inspector" footer button ───────────────────────
export function gsOpenInspector() {
  if (!_gsCurrentGene) return;
  const gene = _gsCurrentGene;
  closeGeneSearch();
  if (typeof window._broadcastGene === 'function') window._broadcastGene(gene, 'search');
}

// ── Global Escape handler (installed once) ───────────────
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', e => {
    const modal = document.getElementById('gene-search-modal');
    if (e.key === 'Escape' && modal && modal.classList.contains('open')) {
      closeGeneSearch();
    }
  });
}
