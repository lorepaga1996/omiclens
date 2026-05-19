/**
 * OmicLens — ui/report-modal.js
 * Snapshot-based report builder + AI interpretation engine.
 *
 * Workflow:
 *   1. "+ Add to Report"  → addToReport()      Captures plot SVG as PNG.
 *   2. "Generate Report"  → exportReport()     Builds HTML from snapshots.
 *   3. "✨ Interpret"     → generateAIReport() Streams Claude analysis.
 *   4. "Download HTML"    → downloadReportHTML() Self-contained file.
 *
 * Coupling left for Step 4 (plot extractions):
 *   - _renderReportCircos, _renderReportUpset → still in legacy.js
 *   - integration() (MOFA/DIABLO modal entry point) → still in legacy.js
 *   - Persistence (Session.saveSnapshots) reads window._plotSnapshots
 *   - Legacy override `_origGenerateAIReport = generateAIReport`
 *     keeps working because the bridge sets window.generateAIReport.
 *
 * All cross-module reads of legacy state use window.* with optional
 * chaining — missing helpers degrade gracefully without crashing.
 */

import { state, userData } from '../core/state.js';
import { META } from '../core/meta.js';
import { gc, notif, setStats, setLabels } from '../core/utils.js';
import { authHeaders, handleAuthError } from '../core/api.js';

const Security = (typeof window !== 'undefined' && window.Security) ||
                 { esc: (s) => String(s ?? ''), escAttr: (s) => String(s ?? ''), safeUrl: (u) => u };

export const _plotSnapshots = {};   // key → {svg, title, desc, data, ts} — populated by addToReport()
export let _snapUndoStack = [];     // [{key, snap}] — last removed snapshots for undo

export function _removeSnapshotWithUndo(key) {
  if (!_plotSnapshots[key]) return;
  _snapUndoStack.push({ key, snap: _plotSnapshots[key] });
  if (_snapUndoStack.length > 5) _snapUndoStack.shift(); // keep last 5
  delete _plotSnapshots[key];
  _updateReportBadge();
  exportReport();
  // Show undo toast
  const n = document.getElementById('notif');
  if (n) {
    n.innerHTML = 'Removed · <span style="color:#4d9fff;cursor:pointer;text-decoration:underline;" onclick="_undoRemoveSnapshot()">Undo</span>';
    n.classList.add('show');
    clearTimeout(n._hideTimer);
    n._hideTimer = setTimeout(() => n.classList.remove('show'), 4000);
  }
}

function _undoRemoveSnapshot() {
  if (!_snapUndoStack.length) return;
  const { key, snap } = _snapUndoStack.pop();
  _plotSnapshots[key] = snap;
  _updateReportBadge();
  exportReport();
  notif('✓ Restored: ' + snap.title);
}

export function _updateReportBadge() {
  const n = Object.keys(_plotSnapshots).length;
  const badge = document.getElementById('report-count-badge');
  if (!badge) return;
  if (n > 0) {
    badge.textContent = n;
    badge.style.display = 'inline';
    // re-trigger pop animation
    badge.style.animation = 'none';
    badge.offsetWidth; // reflow
    badge.style.animation = '';
  } else {
    badge.style.display = 'none';
  }
  // pulse the header button briefly
  const hbtn = document.getElementById('header-report-btn');
  if (hbtn && n > 0) {
    hbtn.style.borderColor = 'var(--accent)';
    hbtn.style.boxShadow = '0 0 18px rgba(77,159,255,.35)';
    setTimeout(() => { hbtn.style.borderColor=''; hbtn.style.boxShadow=''; }, 800);
  }
}

// ──────────────────────────

// ── SVG capture helpers ──────────────────────────────────────────

// Resolve all CSS custom properties in an SVG clone.
// Must run while the SVG is live in DOM so getPropertyValue works.
export function _resolveCSSVars(svgEl) {
  var rootStyle = getComputedStyle(document.documentElement);
  var clone = svgEl.cloneNode(true);

  // Known CSS vars in the app — resolve them to actual values
  var vars = ['--bg','--surface','--panel','--border','--border2',
              '--text','--muted','--accent','--red','--green','--yellow','--purple'];
  var map = {};
  vars.forEach(function(v) {
    map[v] = rootStyle.getPropertyValue(v).trim();
  });

  // Walk all elements and inline their computed fill/stroke/color
  var all = clone.querySelectorAll('*');
  [clone].concat(Array.from(all)).forEach(function(el) {
    if (!el.style) return;
    var s = el.getAttribute('style') || '';
    // Replace var(--xxx) with actual value
    s = s.replace(/var\(([^)]+)\)/g, function(_, name) {
      return map[name.trim()] || rootStyle.getPropertyValue(name.trim()).trim() || '';
    });
    if (s) el.setAttribute('style', s);

    // Also replace in fill/stroke attributes directly
    ['fill','stroke','color'].forEach(function(attr) {
      var val = el.getAttribute(attr);
      if (val && val.indexOf('var(') >= 0) {
        val = val.replace(/var\(([^)]+)\)/g, function(_, name) {
          return map[name.trim()] || '';
        });
        el.setAttribute(attr, val);
      }
    });
  });

  // Ensure background is explicit
  if (!clone.getAttribute('style') || clone.getAttribute('style').indexOf('background') < 0) {
    clone.setAttribute('style', (clone.getAttribute('style')||'') + ';background:#07090f;');
  }

  return clone;
}

// Convert a live SVG element to a PNG data URL (SCALE=2x for retina)
export function _svgToPNG(svgEl) {
  return new Promise(function(resolve) {
    try {
      var resolved = _resolveCSSVars(svgEl);
      resolved.querySelectorAll('.zoom-hint').forEach(function(el) { el.remove(); });

      var w = parseInt(svgEl.getAttribute('width'))  || svgEl.getBoundingClientRect().width  || 600;
      var h = parseInt(svgEl.getAttribute('height')) || svgEl.getBoundingClientRect().height || 400;
      var scale = 2;

      // Add explicit width/height and dark bg to the clone
      resolved.setAttribute('width',  w);
      resolved.setAttribute('height', h);
      resolved.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

      var serialized = new XMLSerializer().serializeToString(resolved);
      // Encode as data URI (avoids blob URL taint issue with external fonts)
      var b64 = btoa(unescape(encodeURIComponent(serialized)));
      var dataUri = 'data:image/svg+xml;base64,' + b64;

      var canvas = document.createElement('canvas');
      canvas.width  = w * scale;
      canvas.height = h * scale;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#07090f';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);

      var img = new Image();
      img.onload = function() {
        try {
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/png'));
        } catch(e) {
          // Fallback: return the SVG data URI itself as a PNG substitute
          resolve(dataUri);
        }
      };
      img.onerror = function() { resolve(dataUri); };
      img.src = dataUri;
    } catch(e) {
      resolve('');
    }
  });
}

// ── addToReport ───────────────────────────────────────────────────
// Captures the PNG immediately while SVG is live — CSS vars resolved,
// fonts loaded. Stores the data URL so export needs no runtime conversion.
export async function addToReport() {
  const svg = document.querySelector('#plot-box svg');
  // Special case: spatial_viewer — composite bg canvas + svg layer into one PNG
  if (state.cur === 'spatial_viewer') {
    const bgCanvas = document.getElementById('spatial-bg-canvas');
    const svgLayer = document.getElementById('spatial-svg-layer');
    if (!bgCanvas && !svgLayer) { notif('⚠ Load Visium data first'); return; }
    const m = META[state.cur];
    const stats = {
      s1: document.getElementById('s1')?.textContent || '',
      s2: document.getElementById('s2')?.textContent || '',
      s3: document.getElementById('s3')?.textContent || '',
      s4: document.getElementById('s4')?.textContent || '',
      l1: document.getElementById('l1')?.textContent || '',
      l2: document.getElementById('l2')?.textContent || '',
      l3: document.getElementById('l3')?.textContent || '',
      l4: document.getElementById('l4')?.textContent || '',
    };
    // Composite: draw bg canvas then SVG layer on top
    const W = bgCanvas ? bgCanvas.width  : (svgLayer ? +svgLayer.getAttribute('width')  || 600 : 600);
    const H = bgCanvas ? bgCanvas.height : (svgLayer ? +svgLayer.getAttribute('height') || 400 : 400);
    const comp = document.createElement('canvas');
    comp.width = W; comp.height = H;
    const ctx = comp.getContext('2d');
    ctx.fillStyle = '#07090f'; ctx.fillRect(0, 0, W, H);
    if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0);
    // Draw SVG layer on top
    let pngDataUrl = '';
    if (svgLayer) {
      try {
        const svgStr = new XMLSerializer().serializeToString(svgLayer);
        const b64 = btoa(unescape(encodeURIComponent(svgStr)));
        await new Promise(resolve => {
          const img = new Image();
          img.onload = () => { ctx.drawImage(img, 0, 0); resolve(); };
          img.onerror = () => resolve();
          img.src = 'data:image/svg+xml;base64,' + b64;
        });
      } catch(e) {}
    }
    try { pngDataUrl = comp.toDataURL('image/png'); } catch(e) { pngDataUrl = ''; }
    _plotSnapshots[state.cur] = { png: pngDataUrl, svg: '', title: m.title, desc: m.desc,
      stats, w: W, h: H, ts: Date.now() };
    _updateReportBadge();
    notif('✓ ' + m.title + ' added to report');
    return;
  }
  if (!svg || state.cur === 'protein3d') { notif('⚠ No plot to add'); return; }
  const m = META[state.cur];

  // Capture stats from the stats bar
  const stats = {
    s1: document.getElementById('s1')?.textContent || '',
    s2: document.getElementById('s2')?.textContent || '',
    s3: document.getElementById('s3')?.textContent || '',
    s4: document.getElementById('s4')?.textContent || '',
    l1: document.getElementById('l1')?.textContent || '',
    l2: document.getElementById('l2')?.textContent || '',
    l3: document.getElementById('l3')?.textContent || '',
    l4: document.getElementById('l4')?.textContent || '',
  };

  // Capture PNG immediately — CSS vars and fonts are live now
  const pngDataUrl = await _svgToPNG(svg);

  _plotSnapshots[state.cur] = {
    png:   pngDataUrl,
    svg:   svg.cloneNode(true).outerHTML,   // kept as fallback
    title: m.title,
    desc:  m.desc,
    stats: stats,
    data:  state.data ? JSON.parse(JSON.stringify(state.data)) : null,   // save current data for report circos
    sigThr: state.cur==='manhattan' ? (parseFloat(document.getElementById('c_sig')?.value)||7.3) : undefined,
    w: parseInt(svg.getAttribute('width'))  || svg.getBoundingClientRect().width  || 600,
    h: parseInt(svg.getAttribute('height')) || svg.getBoundingClientRect().height || 400,
    ts:    Date.now(),
  };

  _updateReportBadge();
  const btn = document.getElementById('add-report-btn');
  if (btn) {
    const orig = btn.textContent;
    btn.textContent = '✓ Added!';
    btn.style.background = 'rgba(77,159,255,.12)';
    btn.style.borderColor = 'var(--accent)';
    btn.style.color = 'var(--accent)';
    setTimeout(function() {
      btn.textContent = orig;
      btn.style.background = '';
      btn.style.borderColor = '';
      btn.style.color = '';
    }, 1200);
  }
  notif('✓ ' + m.title + ' added to report');
}

// ──────────────────────────

export function _detectCrossOmicsLinks() {
  const links = [];
  const snap = _plotSnapshots;

  // DEG (volcano) ↔ Heatmap
  if (snap.volcano && snap.heatmap)
    links.push({ type:'TX↔TX', desc:'Genes in Volcano also present in the Heatmap', color:'#39ff14' });

  // Volcano (DEG) ↔ Lollipop (mutations)
  if (snap.volcano && snap.lollipop)
    links.push({ type:'TX↔GEN', desc:'Differentially expressed genes with somatic mutations in Lollipop', color:'#ffe033' });

  // Manhattan ↔ Volcano
  if (snap.manhattan && snap.volcano)
    links.push({ type:'GEN↔TX', desc:'Significant GWAS loci overlapping DE gene regions in Volcano', color:'#4d9fff' });

  // MultiCircos ↔ UpSet
  if (snap.multicircos && snap.upset)
    links.push({ type:'MULTI↔UPSET', desc:'Omic features from Circos included in UpSet intersections', color:'#ff00cc' });


  // CpG ↔ Volcano
  if (snap.multicircos && snap.volcano)
    links.push({ type:'EPI↔TX', desc:'Significant CpG sites near DE gene regions (epigenomics↔transcriptomics)', color:'#00d4ff' });

  return links;
}

// ──────────────────────────

export async function exportReport() {
  const modal = document.getElementById('report-modal');
  const body  = document.getElementById('report-body');
  const sub   = document.getElementById('report-subtitle');
  const snap  = _plotSnapshots;
  const snaps = Object.values(snap).sort((a,b) => a.ts - b.ts);

  sub.textContent = `${snaps.length} plot${snaps.length!==1?'s':''} · ${new Date().toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}`;
  body.innerHTML = '';

  // ── Helper: section header ──────────────────────────────────────
  const mkSec = (icon, title) => {
    const s = document.createElement('div'); s.className='report-section';
    const h = document.createElement('div'); h.className='report-sec-hdr';
    const t = document.createElement('h3'); t.textContent=`${icon}  ${title}`;
    h.appendChild(t); s.appendChild(h); body.appendChild(s);
    return s;
  };

  // ══ 1. PLOTS IN REPORT ════════════════════════════════════════
  const secPlots = mkSec('📊','Plots in Report');
  const regularSnaps = snaps.filter(s => !s._isIntegration);

  if (regularSnaps.length === 0) {
    secPlots.insertAdjacentHTML('beforeend',`
      <div style="text-align:center;padding:32px;background:var(--surface);border:1px dashed var(--border);border-radius:10px;color:var(--muted);font-family:'DM Mono',monospace;font-size:11px;">
        <div style="font-size:28px;margin-bottom:10px;opacity:.4">📊</div>
        Use <span style="color:var(--accent);">＋ Add to report</span> on the toolbar to include plots here.
      </div>`);
  } else {
    regularSnaps.forEach(s => {
      const card = document.createElement('div'); card.className='report-plot-card';
      const key  = Object.keys(snap).find(k=>snap[k]===s);

      // Thumbnail — use pre-captured PNG if available, fall back to scaled SVG
      const thumbWrap = document.createElement('div');
      thumbWrap.style.cssText = 'flex-shrink:0;width:240px;border-radius:6px;overflow:hidden;border:1px solid var(--border);background:#07090f;';
      if (s.png && s.png.length > 100) {
        const img = document.createElement('img');
        img.src = s.png;
        img.style.cssText = 'width:240px;height:auto;display:block;';
        img.alt = s.title || '';
        thumbWrap.appendChild(img);
      } else if (s.svg) {
        const wM=s.svg.match(/width="(\d+)"/), hM=s.svg.match(/height="(\d+)"/);
        const oW=wM?+wM[1]:600, oH=hM?+hM[1]:400;
        const dH=Math.round(240*oH/oW);
        thumbWrap.innerHTML=s.svg
          .replace(/width="\d+"/,`width="240"`)
          .replace(/height="\d+"/,`height="${dH}"`)
          .replace(/<svg /,`<svg viewBox="0 0 ${oW} ${oH}" preserveAspectRatio="xMidYMid meet" `);
      }

      // Build stats HTML from the stats object {s1,s2,s3,s4,l1,l2,l3,l4}
      let statsHTML = '';
      if (s.stats && typeof s.stats === 'object') {
        const pairs = [
          [s.stats.l1, s.stats.s1], [s.stats.l2, s.stats.s2],
          [s.stats.l3, s.stats.s3], [s.stats.l4, s.stats.s4]
        ].filter(p => p[0] && p[1] && p[1] !== '—');
        if (pairs.length) {
          statsHTML = '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px;">' +
            pairs.map(p =>
              `<div style="background:rgba(77,159,255,.06);border:1px solid rgba(77,159,255,.15);border-radius:6px;padding:4px 10px;text-align:center;">` +
              `<div style="font-family:'Syne',sans-serif;font-size:13px;font-weight:700;color:#c8d8f0;">${p[1]}</div>` +
              `<div style="font-family:'DM Mono',monospace;font-size:8px;color:#4a5878;text-transform:uppercase;letter-spacing:.5px;">${p[0]}</div>` +
              `</div>`
            ).join('') + '</div>';
        }
      } else if (s.stats && typeof s.stats === 'string') {
        // legacy string format
        statsHTML = `<div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:10px;">${s.stats}</div>`;
      }

      // Meta
      const meta = document.createElement('div'); meta.className='report-meta';
      meta.innerHTML = `
        <div style="font-family:'Syne',sans-serif;font-size:14px;font-weight:700;color:#d0dff8;margin-bottom:4px;">${Security.esc(s.title || '')}</div>
        <div style="font-size:10px;color:var(--muted);font-family:'DM Mono',monospace;margin-bottom:10px;">${Security.esc(s.desc || '')}</div>
        ${statsHTML}
        <button class="report-remove-btn" data-key="${Security.escAttr(key)}"
          style="font-size:9px;padding:3px 10px;background:rgba(255,77,109,.06);border:1px solid rgba(255,77,109,.2);border-radius:5px;color:rgba(255,77,109,.7);cursor:pointer;font-family:'DM Mono',monospace;letter-spacing:.5px;transition:all .15s;"
          onmouseover="this.style.background='rgba(255,77,109,.12)';this.style.borderColor='rgba(255,77,109,.4)';this.style.color='#ff4d6d'"
          onmouseout="this.style.background='rgba(255,77,109,.06)';this.style.borderColor='rgba(255,77,109,.2)';this.style.color='rgba(255,77,109,.7)'">
          ✕ Remove
        </button>`;
      // Bind the remove handler safely (no inline onclick → no quote-escape risk)
      const _removeBtn = meta.querySelector('.report-remove-btn');
      if (_removeBtn) {
        _removeBtn.addEventListener('click', () => _removeSnapshotWithUndo(_removeBtn.dataset.key));
      }
      card.appendChild(thumbWrap); card.appendChild(meta);
      secPlots.appendChild(card);
    });
  }

  // ══ 2. OMICS COVERAGE ════════════════════════════════════════
  const secCov = mkSec('🧬','Omics Coverage');
  const omicsMap = {
    'Genomics':      {keys:['manhattan','lollipop','rainfall'],      col:'#ffbe00'},
    'Epigenomics':   {keys:['chromhmm','chipseq','cpgvolcano'],      col:'#00d4ff'},
    'Transcriptomics':{keys:['volcano','heatmap','umap'],            col:'#39ff14'},
    'Proteomics':    {keys:['protein3d','protvolcano','ppi'],        col:'#a78bfa'},
    'Metabolomics':  {keys:['metvolcano'],                           col:'#ff6b35'},
    'Spatial':       {keys:['spatial_viewer'],                       col:'#00eeff'},
  };
  const covWrap = document.createElement('div'); covWrap.className='report-coverage';
  Object.entries(omicsMap).forEach(([name,{keys,col}])=>{
    const active = keys.filter(k=>snap[k]);
    const chip = document.createElement('div');
    chip.className = `report-cov-chip ${active.length?'active':'inactive'}`;
    chip.style.setProperty('--chip-col', active.length?col:'#3a4a6a');
    if(active.length){chip.style.background=col+'0d';chip.style.borderColor=col+'38';chip.style.color=col;}
    chip.innerHTML=`<span class="cov-dot" style="background:${active.length?col:'#2a3550'};"></span>${name} <span style="opacity:.5">${active.length}/${keys.length}</span>`;
    covWrap.appendChild(chip);
  });
  secCov.appendChild(covWrap);

  // ══ 3. MULTI-OMICS PLOT ══════════════════════════════════════
  const secInt = mkSec('🔬','Multi-Omics Plot');

  // Count distinct omic layers present in the report snapshots
  const OMIC_LAYER_MAP = {
    manhattan:'SNP', lollipop:'SNP', rainfall:'SNP',
    cpgvolcano:'CpG', chromhmm:'CpG', chipseq:'CpG',
    volcano:'DEG', heatmap:'DEG', umap:'DEG',
    protvolcano:'PROT', ppi:'PROT', protein3d:'PROT',
    metvolcano:'MET',
    spatial_viewer:'Spatial',
  };
  const coveredLayers = new Set(Object.keys(snap).map(k => OMIC_LAYER_MAP[k]).filter(Boolean));
  const hasEnoughLayers = coveredLayers.size >= 2;

  if (!hasEnoughLayers) {
    const layersList = [...coveredLayers].join(', ') || 'none';
    secInt.insertAdjacentHTML('beforeend',`
      <div style="text-align:center;padding:32px;background:var(--surface);border:1px dashed var(--border);border-radius:10px;color:var(--muted);font-family:'DM Mono',monospace;font-size:11px;">
        <div style="font-size:28px;margin-bottom:10px;opacity:.4">🔬</div>
        <strong style="color:var(--text)">Add plots from at least 2 different omic layers</strong><br><br>
        Currently covered: <span style="color:var(--accent)">${layersList||'—'}</span><br><br>
        <span style="opacity:.6">Need any 2 of: SNP · CpG · DEG · PROT · MET</span>
      </div>`);
  } else {
    const intGrid = document.createElement('div'); intGrid.className='report-integration';

    // ── CIRCOS card ──
    const circosCard = document.createElement('div'); circosCard.className='report-int-card';
    const circosLbl  = document.createElement('div'); circosLbl.className='report-int-label';
    const circosDl   = document.createElement('button');
    circosDl.className='btn'; circosDl.style.cssText='font-size:9px;padding:2px 10px;';
    circosDl.textContent='↓ PNG';
    circosLbl.innerHTML='<span>Circos · SNP · CpG · DEG</span>';
    circosLbl.appendChild(circosDl);
    circosCard.appendChild(circosLbl);
    const circosViz = document.createElement('div');
    circosViz.style.cssText='display:flex;justify-content:center;';
    circosCard.appendChild(circosViz);
    window._renderReportCircos(circosViz, snap);
    circosDl.onclick = () => _downloadSvgAsPng(circosViz.querySelector('svg'), 'omlens_circos');
    intGrid.appendChild(circosCard);

    // ── UPSET card ──
    const upsetCard = document.createElement('div'); upsetCard.className='report-int-card';
    const upsetLbl  = document.createElement('div'); upsetLbl.className='report-int-label';
    const upsetDl   = document.createElement('button');
    upsetDl.className='btn'; upsetDl.style.cssText='font-size:9px;padding:2px 10px;';
    upsetDl.textContent='↓ PNG';
    upsetLbl.innerHTML='<span>UpSet · Omics Intersections</span>';
    upsetLbl.appendChild(upsetDl);
    upsetCard.appendChild(upsetLbl);
    const upsetViz = document.createElement('div');
    upsetViz.style.cssText='overflow-x:auto;';
    upsetCard.appendChild(upsetViz);
    const connData = window._renderReportUpset(upsetViz, snap);
    upsetDl.onclick = () => _downloadSvgAsPng(upsetViz.querySelector('svg'), 'omlens_upset');
    intGrid.appendChild(upsetCard);

    secInt.appendChild(intGrid);

    // ── Connections section ──
    if (connData && connData.links && connData.links.length) {
      const connHdr = document.createElement('div'); connHdr.className='report-sec-hdr';
      connHdr.style.marginTop='24px';
      const connH3 = document.createElement('h3'); connH3.textContent='⚡  Multi-Omics Intersections';
      connHdr.appendChild(connH3); secInt.appendChild(connHdr);

      const pillsGrid = document.createElement('div'); pillsGrid.className='conn-grid';
      const typeColors={
        'SNP↔DEG': {col:'#ffd166',bg:'#ffd16612'},
        'CpG↔DEG': {col:'#06d6f5',bg:'#06d6f512'},
        'SNP↔CpG': {col:'#c77dff',bg:'#c77dff12'},
        'DEG↔PROT':{col:'#a78bfa',bg:'#a78bfa12'},
        'DEG↔MET': {col:'#ff6b35',bg:'#ff6b3512'},
        'CpG↔PROT':{col:'#00eeff',bg:'#00eeff12'},
        'SNP∩CpG∩DEG':{col:'#7bed9f',bg:'#7bed9f12'},
        'SNP∩CpG∩DEG∩PROT':{col:'#7bed9f',bg:'#7bed9f12'},
      };
      const pillIcons={
        'SNP↔DEG':'🧬','CpG↔DEG':'🔵','SNP↔CpG':'🟣',
        'DEG↔PROT':'🔴','DEG↔MET':'🟠','CpG↔PROT':'🔷',
        'SNP∩CpG∩DEG':'⭐','SNP∩CpG∩DEG∩PROT':'💫',
      };

      // Drawer — shared expandable panel below the pills grid
      const drawer = document.createElement('div');
      drawer.style.cssText='grid-column:1/-1;background:var(--panel);border:1px solid transparent;border-radius:10px;overflow:hidden;max-height:0;transition:max-height .35s ease,border-color .2s,padding .2s;padding:0 18px;box-sizing:border-box;';
      let activePill=null;

      connData.links.forEach(lk=>{
        const tc=typeColors[lk.type]||{col:lk.col||'#888',bg:(lk.col||'#888')+'12'};
        const pill=document.createElement('div'); pill.className='conn-pill';
        pill.style.background=tc.bg; pill.style.borderColor=tc.col+'30';
        // Arrow indicator — does NOT rotate, avoids the flipped-text bug
        pill.innerHTML=`
          <div class="conn-pill-icon" style="background:${tc.col}18;">${Security.esc(pillIcons[lk.type]||'●')}</div>
          <div style="flex:1;min-width:0;">
            <div class="conn-pill-type" style="color:${tc.col};">${Security.esc(lk.type)}</div>
            <div class="conn-pill-n" style="color:${tc.col};">${Security.esc(String(lk.n))}</div>
            <div class="conn-pill-desc">${Security.esc(lk.desc)}</div>
          </div>
          <div class="pill-arrow" style="font-size:10px;color:${tc.col}66;">▾</div>`;

        pill.addEventListener('click', ()=>{
          const isActive = activePill === pill;
          // Reset all pills
          pillsGrid.querySelectorAll('.conn-pill').forEach(p=>{
            const pt=typeColors[p._lkType]||{col:'#888',bg:'#88888812'};
            p.style.background=pt.bg; p.style.borderColor=pt.col+'30'; p.style.transform='';
          });
          if(isActive){
            drawer.style.maxHeight='0'; drawer.style.borderColor='transparent';
            drawer.style.padding='0 18px'; activePill=null; return;
          }
          activePill=pill;
          pill.style.background=tc.bg.replace('12','22');
          pill.style.borderColor=tc.col+'80';
          pill.style.transform='translateY(-1px)';

          const filtered=(connData.details||[]).filter(d=>d.type===lk.type);
          drawer.innerHTML='';
          drawer.style.borderColor=tc.col+'30';
          drawer.style.padding='16px 18px';
          drawer.style.maxHeight=Math.min(filtered.length*36+80, 380)+'px';

          if(!filtered.length){
            const meth=typeof overlapMethod!=='undefined'?overlapMethod:'';
            drawer.innerHTML=`<p style="color:var(--muted);font-family:'DM Mono',monospace;font-size:10px;padding:8px 0;line-height:1.8;">
              No <strong style="color:${tc.col}80">${lk.type}</strong> shared features detected.<br>
              <span style="color:#2a3a58;font-size:9px;">${
                meth==='gene-name'?'Gene names were used for matching.':
                meth==='demo'?'Demo data — load real CSVs to compute actual overlaps.':
                'Load CSVs with a gene/id column to enable cross-omics matching.'
              }</span>
            </p>`;
            return;
          }
          // Header row
          const hdr=document.createElement('div');
          hdr.style.cssText='display:grid;grid-template-columns:80px 1fr;gap:0;margin-bottom:5px;padding-bottom:5px;border-bottom:1px solid rgba(255,255,255,0.05);';
          hdr.innerHTML=`<span style="font-size:7px;color:#2a3a58;font-family:'DM Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;padding-left:2px;">GENE</span>
                         <span style="font-size:7px;color:#2a3a58;font-family:'DM Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;">FEATURES</span>`;
          drawer.appendChild(hdr);
          const cw=document.createElement('div');
          cw.style.cssText='display:flex;flex-direction:column;gap:1px;overflow-y:auto;max-height:240px;scrollbar-width:thin;';
          const FEAT_COL={SNP:'#ffe033',CpG:'#00d4ff',DEG:'#39ff14',PROT:'#a78bfa',MET:'#ff6b35'};
          const fmtP=v=>v==null?null:(Math.pow(10,-v)<0.001?Math.pow(10,-v).toExponential(1):Math.pow(10,-v).toFixed(3));
          filtered.forEach(d=>{
            const row=document.createElement('div');
            row.style.cssText='display:grid;grid-template-columns:80px 1fr;padding:3px 2px;border-radius:3px;';
            row.onmouseover=()=>row.style.background='rgba(255,255,255,0.025)';
            row.onmouseout =()=>row.style.background='';
            const gc=document.createElement('div');
            gc.style.cssText=`font-size:10px;font-weight:700;color:${tc.col};font-family:'DM Mono',monospace;line-height:1.6;padding-right:6px;`;
            gc.textContent=d.gene||d.a||'—';
            const fv=document.createElement('div');
            fv.style.cssText='display:flex;flex-direction:column;gap:2px;';
            const feats=d.features||{};
            if(!Object.keys(feats).length){
              const em=document.createElement('span');
              em.style.cssText='font-size:8.5px;color:#2a3a58;font-family:DM Mono,monospace;line-height:1.6;';
              em.textContent=d.method==='demo'?'demo data':'—';
              fv.appendChild(em);
            } else {
              Object.entries(feats).forEach(([layer,items])=>{
                (items||[]).forEach(item=>{
                  const fl=document.createElement('div');
                  fl.style.cssText='display:flex;align-items:baseline;gap:4px;flex-wrap:wrap;line-height:1.5;';
                  const fc=FEAT_COL[layer]||tc.col;
                  const lt=document.createElement('span');
                  lt.style.cssText=`font-size:6.5px;color:${fc};font-family:'DM Mono',monospace;letter-spacing:.8px;text-transform:uppercase;opacity:.6;flex-shrink:0;min-width:22px;`;
                  lt.textContent=layer;
                  fl.appendChild(lt);
                  const fi=document.createElement('span');
                  fi.style.cssText=`font-size:9px;color:${fc};font-family:'DM Mono',monospace;font-weight:600;`;
                  fi.textContent=item.id||'—';
                  fl.appendChild(fi);
                  const stats=[];
                  if(item.lp!=null) stats.push(`p=${fmtP(item.lp)}`);
                  if(item.fc!=null) stats.push(`FC=${item.fc>0?'+':''}${item.fc.toFixed(2)}`);
                  if(item.db!=null) stats.push(`Δβ=${item.db>0?'+':''}${item.db.toFixed(3)}`);
                  if(item.chr!=null&&item.pos!=null) stats.push(`chr${item.chr}:${Number(item.pos).toFixed(1)}Mb`);
                  if(stats.length){
                    const st=document.createElement('span');
                    st.style.cssText='font-size:8px;color:#3a4a6a;font-family:DM Mono,monospace;';
                    st.textContent=stats.join(' ');
                    fl.appendChild(st);
                  }
                  fv.appendChild(fl);
                });
              });
            }
            row.appendChild(gc); row.appendChild(fv); cw.appendChild(row);
          });
          drawer.appendChild(cw);
        });

        pill._lkType=lk.type;
        pillsGrid.appendChild(pill);
      });
      pillsGrid.appendChild(drawer);
      secInt.appendChild(pillsGrid);
    }
  }


  modal.classList.add('show');

  // ══ 5. MULTI-OMICS INTEGRATION (if included) ══════════════════
  const intSnap = snap['_integration'];
  if (intSnap && intSnap._isIntegration) {
    const secInt2 = mkSec('⚛', 'Multi-omics Integration — MOFA+ & DIABLO');
    const d = intSnap.data;
    const LAYER_COLS = ['#4d9fff','#00d478','#b44dff','#ff9f4d','#ff4d9f'];

    // meta line
    secInt2.insertAdjacentHTML('beforeend', `<div style="font-family:'DM Mono',monospace;font-size:10px;color:#3a4a6a;margin-bottom:16px;">
      ${d.layers.map((l,i) => `<span style="color:${LAYER_COLS[i%5]}">${l.name}</span> (${l.nSamples} samples · ${l.nFeatures} features)`).join(' &nbsp;·&nbsp; ')}
      &nbsp;·&nbsp; groups: ${d.layers[0]?.groups?.join(', ')||'—'}
    </div>`);

    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:20px;';

    // ── MOFA+ panel ──
    const mofaPanel = document.createElement('div');
    mofaPanel.style.cssText = 'background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:14px;';
    mofaPanel.innerHTML = `<div style="font-family:'DM Mono',monospace;font-size:10px;font-weight:700;color:#4d9fff;letter-spacing:1px;margin-bottom:12px;">MOFA+ — FACTOR ANALYSIS</div>`;

    const mofa = d.mofa;
    const NF   = Math.min(mofa.n_factors, 6);

    // VE bars
    mofa.layer_names.forEach((ln, li) => {
      const lve = mofa.variance_explained[ln] || [];
      const lDiv = document.createElement('div');
      lDiv.style.marginBottom = '8px';
      lDiv.innerHTML = `<div style="font-family:'DM Mono',monospace;font-size:9px;color:${LAYER_COLS[li%5]};margin-bottom:3px;">${Security.esc(ln)}</div>`;
      for (let k = 0; k < NF; k++) {
        const pct = Math.round((lve[k]||0)*100);
        lDiv.insertAdjacentHTML('beforeend', `<div style="display:flex;align-items:center;gap:6px;padding:2px 0;">
          <span style="font-family:'DM Mono',monospace;font-size:9px;color:#3a4a6a;width:28px;">F${k+1}</span>
          <div style="flex:1;height:4px;background:rgba(77,159,255,.1);border-radius:2px;">
            <div style="width:${pct}%;height:100%;background:${LAYER_COLS[li%5]};opacity:.7;border-radius:2px;"></div>
          </div>
          <span style="font-family:'DM Mono',monospace;font-size:9px;color:#5a6a8a;width:30px;text-align:right;">${pct}%</span>
        </div>`);
      }
      mofaPanel.appendChild(lDiv);
    });

    // Top features
    mofaPanel.insertAdjacentHTML('beforeend', `<div style="font-family:'DM Mono',monospace;font-size:9px;color:#3a4a6a;margin:12px 0 6px;letter-spacing:1px;">TOP FEATURES</div>`);
    for (let k = 0; k < Math.min(NF, 3); k++) {
      const fk = `Factor${k+1}`;
      const fDiv = document.createElement('div');
      fDiv.style.marginBottom = '7px';
      fDiv.innerHTML = `<div style="font-family:'DM Mono',monospace;font-size:9px;color:#2a3a5a;margin-bottom:3px;">${fk}</div><div style="display:flex;flex-wrap:wrap;gap:3px;">`;
      mofa.layer_names.forEach((ln, li) => {
        const top = (mofa.top_features[ln]||{})[fk]||[];
        top.slice(0,4).forEach(f => {
          fDiv.querySelector('div:last-child').insertAdjacentHTML('beforeend',
            `<span style="font-family:'DM Mono',monospace;font-size:9px;padding:2px 7px;border-radius:10px;border:1px solid ${LAYER_COLS[li%5]}44;color:${LAYER_COLS[li%5]};background:${LAYER_COLS[li%5]}11;">${f.feature}</span>`);
        });
      });
      mofaPanel.appendChild(fDiv);
    }

    // Scatter canvas MOFA
    const mofaScatterWrap = document.createElement('div');
    mofaScatterWrap.style.marginTop = '12px';
    mofaScatterWrap.innerHTML = `<div style="font-family:'DM Mono',monospace;font-size:9px;color:#3a4a6a;margin-bottom:6px;letter-spacing:1px;">FACTOR 1 VS FACTOR 2</div>`;
    const mofaCanvas = document.createElement('canvas');
    mofaCanvas.height = 180;
    mofaScatterWrap.appendChild(mofaCanvas);
    mofaPanel.appendChild(mofaScatterWrap);
    grid.appendChild(mofaPanel);

    // ── DIABLO panel ──
    const diabloPanel = document.createElement('div');
    diabloPanel.style.cssText = 'background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:14px;';
    diabloPanel.innerHTML = `<div style="font-family:'DM Mono',monospace;font-size:10px;font-weight:700;color:#00d478;letter-spacing:1px;margin-bottom:12px;">DIABLO — BIOMARKER DISCOVERY</div>`;

    const diablo = d.diablo;
    const NC     = diablo.n_components;
    const sep    = diablo.group_separation||[];

    // Separation bars
    diabloPanel.insertAdjacentHTML('beforeend', `<div style="font-family:'DM Mono',monospace;font-size:9px;color:#3a4a6a;margin-bottom:6px;letter-spacing:1px;">GROUP SEPARATION</div>`);
    for (let c = 0; c < NC; c++) {
      const pct = Math.round((sep[c]||0)*100);
      diabloPanel.insertAdjacentHTML('beforeend', `<div style="display:flex;align-items:center;gap:6px;padding:2px 0;">
        <span style="font-family:'DM Mono',monospace;font-size:9px;color:#3a4a6a;width:44px;">Comp${c+1}</span>
        <div style="flex:1;height:4px;background:rgba(0,212,120,.1);border-radius:2px;">
          <div style="width:${pct}%;height:100%;background:#00d478;opacity:.8;border-radius:2px;"></div>
        </div>
        <span style="font-family:'DM Mono',monospace;font-size:9px;color:#5a6a8a;width:30px;text-align:right;">${pct}%</span>
      </div>`);
    }

    // Biomarkers
    diabloPanel.insertAdjacentHTML('beforeend', `<div style="font-family:'DM Mono',monospace;font-size:9px;color:#3a4a6a;margin:12px 0 6px;letter-spacing:1px;">SELECTED BIOMARKERS</div>`);
    for (let c = 0; c < Math.min(NC, 3); c++) {
      const ck = `Comp${c+1}`;
      const bDiv = document.createElement('div');
      bDiv.style.marginBottom = '7px';
      bDiv.innerHTML = `<div style="font-family:'DM Mono',monospace;font-size:9px;color:#2a3a5a;margin-bottom:3px;">${ck}</div><div style="display:flex;flex-wrap:wrap;gap:3px;">`;
      diablo.layer_names.forEach((ln, li) => {
        const top = (diablo.selected_features[ln]||{})[ck]||[];
        top.slice(0,4).forEach(f => {
          bDiv.querySelector('div:last-child').insertAdjacentHTML('beforeend',
            `<span style="font-family:'DM Mono',monospace;font-size:9px;padding:2px 7px;border-radius:10px;border:1px solid ${LAYER_COLS[li%5]}44;color:${LAYER_COLS[li%5]};background:${LAYER_COLS[li%5]}11;">${Security.esc(f.feature)}</span>`);
        });
      });
      diabloPanel.appendChild(bDiv);
    }

    // Cross-correlations
    const cc = diablo.cross_correlations||[];
    if (cc.length > 0) {
      diabloPanel.insertAdjacentHTML('beforeend', `<div style="font-family:'DM Mono',monospace;font-size:9px;color:#3a4a6a;margin:12px 0 6px;letter-spacing:1px;">TOP CROSS-LAYER CORRELATIONS</div>`);
      cc.slice(0,6).forEach(e => {
        const col = e.correlation > 0 ? '#00d478' : '#ff4d6d';
        diabloPanel.insertAdjacentHTML('beforeend', `<div style="display:flex;align-items:center;gap:6px;padding:3px 0;border-bottom:1px solid rgba(77,159,255,.06);font-family:'DM Mono',monospace;font-size:9px;">
          <span style="color:#4d9fff;flex:1;">${e.from_feature}</span>
          <span style="color:#2a3a58;">${e.from_layer}</span>
          <span style="color:${col};font-weight:700;width:36px;text-align:center;">${e.correlation>0?'+':''}${e.correlation.toFixed(2)}</span>
          <span style="color:#2a3a58;">${e.to_layer}</span>
          <span style="color:#00d478;flex:1;text-align:right;">${e.to_feature}</span>
        </div>`);
      });
    }

    // Scatter canvas DIABLO
    const diabloScatterWrap = document.createElement('div');
    diabloScatterWrap.style.marginTop = '12px';
    diabloScatterWrap.innerHTML = `<div style="font-family:'DM Mono',monospace;font-size:9px;color:#3a4a6a;margin-bottom:6px;letter-spacing:1px;">COMP 1 VS COMP 2 — BY GROUP</div>`;
    const diabloCanvas = document.createElement('canvas');
    diabloCanvas.height = 180;
    diabloScatterWrap.appendChild(diabloCanvas);
    diabloPanel.appendChild(diabloScatterWrap);
    grid.appendChild(diabloPanel);

    secInt2.appendChild(grid);

    // Draw both scatters after DOM insertion
    requestAnimationFrame(() => {
      // MOFA scatter
      const mxArr = mofa.factors.map(r => r[0]);
      const myArr = mofa.factors.map(r => r[1]||0);
      new Chart(mofaCanvas.getContext('2d'), {
        type:'scatter', data:{ datasets:[{ label:'samples', data: mxArr.map((x,i)=>({x,y:myArr[i]})),
          backgroundColor:'#4d9fff88', borderColor:'#4d9fff', borderWidth:1, pointRadius:3, pointHoverRadius:3 }] },
        options:{ responsive:false, maintainAspectRatio:false, animation:false, plugins:{ legend:{display:false} },
          scales:{ x:{ticks:{color:'#3a4a6a',font:{size:8}},grid:{color:'rgba(77,159,255,.08)'},title:{display:true,text:'Factor 1',color:'#3a4a6a',font:{size:8}}},
                   y:{ticks:{color:'#3a4a6a',font:{size:8}},grid:{color:'rgba(77,159,255,.08)'},title:{display:true,text:'Factor 2',color:'#3a4a6a',font:{size:8}}} } }
      });

      // DIABLO scatter by group
      const dGroups = diablo.groups; const dComps = diablo.components;
      const dUniq = [...new Set(dGroups)];
      const dDatasets = dUniq.map((g,gi) => ({
        label: g,
        data: dGroups.map((dg,i) => dg===g ? {x:dComps[i][0], y:dComps[i][1]||0} : null).filter(Boolean),
        backgroundColor: LAYER_COLS[gi%5]+'88', borderColor: LAYER_COLS[gi%5], borderWidth:1, pointRadius:3,
      }));
      new Chart(diabloCanvas.getContext('2d'), {
        type:'scatter', data:{ datasets: dDatasets },
        options:{ responsive:false, maintainAspectRatio:false, animation:false,
          plugins:{ legend:{labels:{color:'#8a9ab8',font:{size:8},boxWidth:8}} },
          scales:{ x:{ticks:{color:'#3a4a6a',font:{size:8}},grid:{color:'rgba(77,159,255,.08)'},title:{display:true,text:'Comp 1',color:'#3a4a6a',font:{size:8}}},
                   y:{ticks:{color:'#3a4a6a',font:{size:8}},grid:{color:'rgba(77,159,255,.08)'},title:{display:true,text:'Comp 2',color:'#3a4a6a',font:{size:8}}} } }
      });
    });
  }
}

// ──────────────────────────

export let _aiRunning = false;
// _plotAiRunning moved to ui/plot-chat.js (Step 3a)

// ── Extract significant features from loaded plots ──
export function _extractFeatures() {
  const out = { snps:[], degs:[], cpgs:[], mutations:[], metabolites:[] };

  const mh = window._liveData['manhattan'];
  if (mh?.snps) {
    const sig = mh.snps.filter(d=>(d.lp||0)>=(mh.sigThr||7.3))
                       .sort((a,b)=>(b.lp||0)-(a.lp||0)).slice(0,50);
    sig.forEach(d=>out.snps.push({id:d.gene||`chr${d.chr}:${d.pos}`,chr:d.chr,pos:d.pos,lp:+(d.lp||0).toFixed(2),gene:d.gene||null}));
  }
  const vd = window._liveData['volcano'];
  if (Array.isArray(vd)) {
    const sig = vd.filter(d=>Math.abs(d.fc||0)>=1&&(d.lp||0)>=2)
                  .sort((a,b)=>(Math.abs(b.fc||0)*(b.lp||0))-(Math.abs(a.fc||0)*(a.lp||0))).slice(0,40);
    sig.forEach(d=>out.degs.push({id:d.id,fc:+(d.fc||0).toFixed(3),lp:+(d.lp||0).toFixed(2),direction:(d.fc||0)>0?'up':'down'}));
  }
  const cpg = window._liveData['cpgvolcano'];
  if (Array.isArray(cpg)) {
    const sig = cpg.filter(d=>Math.abs(d.db||0)>=0.2&&(d.lp||0)>=2)
                   .sort((a,b)=>Math.abs(b.db||0)-Math.abs(a.db||0)).slice(0,30);
    sig.forEach(d=>out.cpgs.push({id:d.probe||d.id,db:+(d.db||0).toFixed(3),lp:+(d.lp||0).toFixed(2),gene:d.gene||null,hyper:(d.db||0)>0}));
  }
  const ld = window._liveData['lollipop'];
  const lmuts = ld?.muts||(Array.isArray(ld)?ld:null);
  if (lmuts) lmuts.filter(d=>(d.count||0)>=4).forEach(d=>out.mutations.push({gene:d.gene||'?',pos:d.pos,type:d.type,count:d.count}));
  const mv = window._liveData['metvolcano'];
  if (Array.isArray(mv)) {
    mv.filter(d=>Math.abs(d.fc||0)>=1&&(d.lp||0)>=2)
      .sort((a,b)=>(Math.abs(b.fc||0)*(b.lp||0))-(Math.abs(a.fc||0)*(a.lp||0))).slice(0,20)
      .forEach(d=>out.metabolites.push({name:d.name,fc:+(d.fc||0).toFixed(3)}));
  }
  return out;
}

// ── Progress step helper ──
export function _aiStep(n, done=false) {
  [1,2,3].forEach(i => {
    const el = document.getElementById('aip-'+i);
    if (!el) return;
    el.classList.remove('active','done');
    if (i < n || (i===n && done)) el.classList.add('done');
    else if (i===n) el.classList.add('active');
  });
}

// ── MAIN: Generate full AI report ──
export async function generateAIReport() {
  if (_aiRunning) return;

  const btn      = document.getElementById('ai-generate-btn');
  const progress = document.getElementById('ai-progress');
  const outWrap  = document.getElementById('ai-output-wrap');
  const artTitle = document.getElementById('ai-art-title');
  const artMeta  = document.getElementById('ai-art-meta');
  const artBody  = document.getElementById('ai-art-body');
  const refsDiv  = document.getElementById('ai-references');

  if (!btn||!progress||!outWrap||!artBody) {
    console.error('AI: DOM elements missing'); return;
  }

  _aiRunning = true;
  btn.disabled = true;
  btn.innerHTML = '<span>⟳</span> Analyzing…';
  progress.style.display = 'block';
  outWrap.style.display  = 'none';
  artBody.innerHTML = '';
  refsDiv.innerHTML = '';

  const features = _extractFeatures();

  try {
    const resp = await fetch('/api/ai/report', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({features})
    });

    if (!resp.ok) {
      const err = await resp.text();
      throw new Error(`Server error ${resp.status}: ${err}`);
    }

    const reader  = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let streamedHTML = '';
    let streaming = false;

    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, {stream:true});

      // Parse SSE events
      const parts = buffer.split('\n\n');
      buffer = parts.pop(); // keep incomplete

      for (const part of parts) {
        const lines = part.split('\n');
        let evtName = '', evtData = '';
        for (const line of lines) {
          if (line.startsWith('event: ')) evtName = line.slice(7).trim();
          if (line.startsWith('data: '))  evtData = line.slice(6).trim();
        }
        if (!evtName || !evtData) continue;

        let payload;
        try { payload = JSON.parse(evtData); } catch(e) { continue; }

        if (evtName === 'progress') {
          _aiStep(payload.step);
        }
        else if (evtName === 'pathways') {
          // nothing to show yet
        }
        else if (evtName === 'references') {
          // stored for rendering later
          window._aiRefs = payload.refs || [];
        }
        else if (evtName === 'stream_start') {
          streaming = true;
          _aiStep(3);
          outWrap.style.display = 'block';
          const today = new Date().toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
          const omics = Object.entries(features).filter(([,v])=>v.length>0).map(([k])=>k).join(', ')||'demo data';
          artTitle.textContent = _buildAIReportTitle();
          artMeta.textContent  = `OmicLens AI Report · ${today} · Datasets: ${omics} · Model: Claude (Anthropic)`;
          artBody.innerHTML    = '<span class="ai-cursor"></span>';
        }
        else if (evtName === 'delta') {
          streamedHTML += payload.text || '';
          artBody.innerHTML = streamedHTML + '<span class="ai-cursor"></span>';
          outWrap.scrollTop = outWrap.scrollHeight;
        }
        else if (evtName === 'done') {
          artBody.innerHTML = streamedHTML;
          _aiStep(3, true);
          // Render references
          const refs = window._aiRefs || [];
          if (refs.length) {
            refsDiv.innerHTML = '<div class="ai-ref-title">References</div>' +
              refs.map(r=>{
                const safeUrl  = Security.safeUrl(r.url || '#') || '#';
                const yearStr  = r.year ? ' (' + Security.esc(String(r.year)) + ')' : '';
                return `<div class="ai-ref-item">
                <span class="ai-ref-num">[${Security.esc(String(r.num || ''))}]</span>
                <span>${Security.esc(r.authors||'')} <a href="${Security.escAttr(safeUrl)}" target="_blank" rel="noopener noreferrer">${Security.esc(r.title||'Reference')}</a>. <em>${Security.esc(r.journal||'')}</em>${yearStr}</span>
              </div>`;
              }).join('');
          }
        }
        else if (evtName === 'error') {
          throw new Error(payload.error || 'Unknown server error');
        }
      }
    }

    btn.innerHTML = '<span>↺</span> Regenerate';

  } catch(err) {
    console.error('AI Report error:', err);
    if (outWrap) outWrap.style.display = 'block';
    if (artBody) artBody.innerHTML =
      `<div style="color:#ff5555;font-family:'DM Mono',monospace;font-size:11px;padding:12px;background:rgba(255,50,50,.06);border:1px solid rgba(255,50,50,.2);border-radius:6px;">
        <strong>⚠ Error:</strong> ${Security.esc(err.message)}
      </div>`;
    btn.innerHTML = '<span>↺</span> Retry';
  } finally {
    _aiRunning = false;
    btn.disabled = false;
    setTimeout(()=>{ const p=document.getElementById('ai-progress'); if(p) p.style.display='none'; }, 1500);
  }
}

// ──────────────────────────

export async function downloadReportHTML() {
  var btn = document.getElementById('export-html-btn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Building…'; }
  try {
    if (typeof window._buildExportFromDOM !== 'function') {
      throw new Error('Export builder not loaded');
    }
    var html = await window._buildExportFromDOM();
    var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    var url  = URL.createObjectURL(blob);
    var a    = document.createElement('a');
    a.href     = url;
    a.download = 'omiclens_report_' + new Date().toISOString().split('T')[0] + '.html';
    document.body.appendChild(a);
    a.click();
    setTimeout(function() { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
    notif('✓ Report HTML downloaded');
  } catch(e) {
    notif('⚠ Export failed: ' + (e.message || String(e)));
    console.error('HTML export error:', e);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '⬇ HTML'; }
  }
}