/**
 * OmicLens — plots/spatial_viewer.js
 * 10x Visium spatial transcriptomics viewer.
 * Owns the entire Visium ecosystem: file parsers, demo data generator,
 * spot rendering, gene expression overlay, cluster colouring.
 *
 * Functions exposed via boot bridge for HTML onclick attributes:
 *   spLoadFile, spProceed, spLoadDemo, spLoadFolder, spResetData,
 *   spSetMode, spRenderGene, spFilterGenes, spSelectGene, spRedraw
 */

import { state, userData } from '../core/state.js';
import { gc, setStats, setLabels, notif } from '../core/utils.js';
import { META } from '../core/meta.js';
import { ND } from '../core/demo-data.js';

const Security = (typeof window !== 'undefined' && window.Security) ||
                 { esc: (s) => String(s ?? ''), escAttr: (s) => String(s ?? '') };

// Initialize the Visium data store on window. Guarded for non-browser
// environments (Node tests) so module loading doesn't crash.
if (typeof window !== 'undefined') {
  window._visium = {
    spots:        null,   // [{barcode, x, y, in_tissue, row, col}]
    barcodes:     null,   // [barcode, ...]
    features:     null,   // [{id, name}]
    matrix:       null,   // Map<barcode_idx → Map<feat_idx → count>>
    image:        null,   // HTMLImageElement
    scalefactors: null,   // {spot_diameter_fullres, tissue_hires_scalef, ...}
    clusters:     null,   // Map<barcode → cluster_label> (from external CSV)
    loadedFiles:  {},     // {positions, matrix, barcodes, features, image, scalefactors}
  };
}

// ── MTX parser (sparse Matrix Market format) ──────────────────
function _parseMTX(text) {
  const lines = text.split('\n');
  // Skip comments
  let i = 0;
  while(i < lines.length && lines[i].startsWith('%')) i++;
  const [rows, cols, nnz] = lines[i++].trim().split(/\s+/).map(Number);
  const matrix = new Map(); // barcode_idx → Map<feat_idx → count>
  for(; i < lines.length; i++) {
    const l = lines[i].trim();
    if(!l) continue;
    const [feat, bc, val] = l.split(/\s+/).map(Number);
    const bcIdx = bc - 1; // MTX is 1-indexed
    const ftIdx = feat - 1;
    if(!matrix.has(bcIdx)) matrix.set(bcIdx, new Map());
    matrix.get(bcIdx).set(ftIdx, val);
  }
  return {rows, cols, nnz, matrix};
}

// ── TSV parser ─────────────────────────────────────────────────
function _parseTSV(text) {
  return text.trim().split('\n').map(l => l.split('\t').map(s=>s.trim()));
}

// ── tissue_positions.csv parser ────────────────────────────────
function _parsePositions(text) {
  const lines = text.trim().split('\n');
  // Handle both with/without header (Visium v1 vs v2)
  const hasHeader = lines[0].toLowerCase().includes('barcode') || lines[0].toLowerCase().includes('in_tissue');
  const dataLines = hasHeader ? lines.slice(1) : lines;
  return dataLines.map(l => {
    const parts = l.split(',').map(s => s.trim().replace(/^"|"$/g,''));
    // v2 format: barcode,in_tissue,array_row,array_col,pxl_row_in_fullres,pxl_col_in_fullres
    // v1 format: barcode,in_tissue,array_row,array_col,pxl_col_in_fullres,pxl_row_in_fullres (swapped!)
    return {
      barcode:  parts[0],
      in_tissue: parseInt(parts[1]),
      array_row: parseInt(parts[2]),
      array_col: parseInt(parts[3]),
      // pxl_row = y, pxl_col = x in image space
      pxl_row:  parseInt(parts[4]),
      pxl_col:  parseInt(parts[5]),
    };
  }).filter(s => !isNaN(s.pxl_row));
}

// ── Get expression vector for a gene ──────────────────────────
function _getGeneExpr(geneName) {
  const v = window._visium;
  if(!v.features || !v.matrix || !v.barcodes) return null;
  const featIdx = v.features.findIndex(f =>
    f.name.toLowerCase() === geneName.toLowerCase() ||
    f.id.toLowerCase()   === geneName.toLowerCase()
  );
  if(featIdx === -1) return null;
  const expr = new Map(); // barcode → count
  v.matrix.matrix.forEach((geneMap, bcIdx) => {
    const cnt = geneMap.get(featIdx) || 0;
    if(cnt > 0) {
      const bc = v.barcodes[bcIdx];
      expr.set(bc, cnt);
    }
  });
  return expr;
}

// ── Demo state.data generator (realistic Visium-like) ───────────────
function _genDemoVisium(nSpots=3000) {
  const spots = [];
  // Simulate a tissue section: hex grid with tissue mask (ellipse)
  let idx = 0;
  for(let row=0; row<64; row++) {
    for(let col=0; col<64; col++) {
      const x = col * 14 + (row%2)*7 + 20;
      const y = row * 12 + 20;
      // Elliptical tissue mask
      const nx = (col-32)/28, ny = (row-32)/26;
      const in_tissue = (nx*nx + ny*ny) < 1 ? 1 : 0;
      if(in_tissue || Math.random()<0.05) {
        spots.push({
          barcode:`AAACAATCTACTAGCA-${idx}`,
          in_tissue,
          array_row: row, array_col: col,
          pxl_row: y*4, pxl_col: x*4,
          // Synthetic cluster (simulate cortical layers)
          cluster: in_tissue ? (() => {
            const d = Math.sqrt(nx*nx + ny*ny);
            if(d < 0.25) return 'Deep WM';
            if(d < 0.45) return 'Layer VI';
            if(d < 0.60) return 'Layer V';
            if(d < 0.72) return 'Layer IV';
            if(d < 0.83) return 'Layer II/III';
            return 'Layer I';
          })() : 'Off-tissue',
          // Synthetic APOE expression (high in Layer V/VI)
          apoe_expr: in_tissue ? Math.max(0, randn()*0.8 + (
            (nx*nx+ny*ny) < 0.5 ? 3.2 : (nx*nx+ny*ny) < 0.7 ? 1.8 : 0.4
          )) : 0,
        });
        idx++;
      }
    }
  }
  return spots.slice(0, nSpots);
}

// ── CSS for Spatial UI ────────────────────────────────────────
if (typeof document !== 'undefined') (function injectSpatialCSS(){
  if(document.getElementById('spatial-css')) return;
  const s = document.createElement('style');
  s.id = 'spatial-css';
  s.textContent = `
#spatial-toolbar {
  display:flex; align-items:center; gap:8px; flex-wrap:wrap;
  padding:10px 14px; background:rgba(14,17,24,.95);
  border-bottom:1px solid var(--border); flex-shrink:0;
}
.sp-toggle {
  display:flex; background:var(--panel); border:1px solid var(--border2);
  border-radius:4px; overflow:hidden;
}
.sp-toggle-btn {
  padding:4px 12px; font-family:'DM Mono',monospace; font-size:10px;
  font-weight:600; cursor:pointer; border:none; color:var(--muted);
  background:transparent; letter-spacing:.5px; transition:all .15s;
}
.sp-toggle-btn.active { background:var(--accent); color:#000; }
.sp-gene-select {
  background:var(--panel); border:1px solid var(--border2); color:var(--text);
  font-family:'DM Mono',monospace; font-size:10px; padding:4px 8px;
  border-radius:4px; outline:none; max-width:160px;
}
.sp-gene-search {
  background:var(--panel); border:1px solid var(--border2); color:var(--text);
  font-family:'DM Mono',monospace; font-size:10px; padding:4px 8px;
  border-radius:4px; outline:none; width:140px;
}
.sp-gene-search:focus { border-color:var(--accent); }
#spatial-canvas-wrap {
  flex:1; position:relative; overflow:hidden; background:#07090f;
  display:flex; align-items:center; justify-content:center;
}
#spatial-bg-canvas { position:absolute; top:0; left:0; }
#spatial-svg-layer { position:absolute; top:0; left:0; overflow:visible; }
#spatial-colorbar {
  position:absolute; right:12px; top:50%; transform:translateY(-50%);
  display:flex; flex-direction:column; align-items:center; gap:3px;
  pointer-events:none;
}
.sp-cb-label { font-family:'DM Mono',monospace; font-size:8px; color:#5a6a8a; }
.sp-cb-rect { width:12px; height:120px; border-radius:6px; }
#spatial-legend {
  position:absolute; left:10px; top:10px;
  background:rgba(7,9,15,.82); border:1px solid rgba(255,255,255,.08);
  border-radius:6px; padding:8px 10px; pointer-events:none;
}
.sp-leg-item { display:flex; align-items:center; gap:6px; margin-bottom:4px; }
.sp-leg-dot { width:8px; height:8px; border-radius:50%; flex-shrink:0; }
.sp-leg-label { font-family:'DM Mono',monospace; font-size:8.5px; color:#7a8aaa; }
#spatial-file-drop {
  position:absolute; inset:0; display:flex; flex-direction:column;
  align-items:center; justify-content:center; gap:14px;
  background:rgba(7,9,15,.96);
}
.sp-drop-title { font-family:'Syne',sans-serif; font-size:15px; font-weight:700; color:#c8d3e8; }
.sp-drop-grid {
  display:grid; grid-template-columns:1fr 1fr; gap:8px; width:440px;
}
.sp-drop-file {
  display:flex; align-items:center; gap:8px; padding:8px 12px;
  background:rgba(255,255,255,.03); border:1px dashed var(--border2);
  border-radius:6px; cursor:pointer; transition:all .15s; position:relative;
}
.sp-drop-file:hover, .sp-drop-file.loaded { border-color:var(--accent); background:rgba(77,159,255,.06); }
.sp-drop-file.loaded { border-style:solid; }
.sp-drop-file input { position:absolute; inset:0; opacity:0; cursor:pointer; }
.sp-file-icon { font-size:18px; flex-shrink:0; }
.sp-file-label { font-family:'DM Mono',monospace; font-size:10px; color:var(--muted); line-height:1.35; }
.sp-file-label strong { display:block; color:var(--text); }
.sp-file-check { margin-left:auto; color:var(--green); font-size:13px; display:none; }
.sp-drop-file.loaded .sp-file-check { display:block; }
.sp-demo-btn {
  font-family:'DM Mono',monospace; font-size:11px; font-weight:600;
  padding:8px 24px; border-radius:5px; cursor:pointer;
  background:rgba(77,159,255,.08); border:1px solid rgba(77,159,255,.3);
  color:var(--accent); letter-spacing:.5px; transition:all .15s;
}
.sp-demo-btn:hover { background:rgba(77,159,255,.18); }
.sp-proceed-btn {
  font-family:'Syne',sans-serif; font-size:12px; font-weight:700;
  padding:9px 28px; border-radius:5px; cursor:pointer;
  background:var(--accent); border:none; color:#000; letter-spacing:.5px;
  transition:all .15s; display:none;
}
.sp-proceed-btn.visible { display:inline-block; }
.sp-proceed-btn:hover { background:#33ecff; }
  `;
  document.head.appendChild(s);
})();

// ── MAIN SPATIAL VIEWER ───────────────────────────────────────
export function spatial_viewer(box) {
  const ptSize = gc('sp_pt') || 6;

  // ── If UI already built and state.data loaded, just redraw with new ptSize ──
  if (box.querySelector('#spatial-toolbar') && window._visium.spots) {
    spRedraw();
    return;
  }

  box.style.cssText = 'display:flex;flex-direction:column;width:100%;height:620px;overflow:hidden;';

  // ── Toolbar ──────────────────────────────────────────────────
  const toolbar = document.createElement('div');
  toolbar.id = 'spatial-toolbar';
  toolbar.innerHTML = `
    <div class="sp-toggle" id="sp-mode-toggle">
      <button class="sp-toggle-btn" state.data-mode="cluster" onclick="spSetMode('cluster')">Clusters</button>
      <button class="sp-toggle-btn" state.data-mode="gene"    onclick="spSetMode('gene')">Gene Expr</button>
    </div>
    <div id="sp-gene-ctrl" style="display:none;gap:6px;align-items:center;">
      <input class="sp-gene-search" id="sp-gene-input" placeholder="Search gene…" oninput="spFilterGenes(this.value)" onkeydown="if(event.key==='Enter')spSelectGene()"/>
      <select class="sp-gene-select" id="sp-gene-select" onchange="spRenderGene(this.value)" size="1">
        <option value="">— select gene —</option>
      </select>
    </div>
    <label style="font-family:'DM Mono',monospace;font-size:10px;color:var(--muted);display:flex;align-items:center;gap:5px;">
      <input type="checkbox" id="sp-tissue-only" onchange="spRedraw()" checked style="accent-color:var(--accent)"> In-tissue only
    </label>
    <label style="font-family:'DM Mono',monospace;font-size:10px;color:var(--muted);display:flex;align-items:center;gap:5px;">
      <input type="checkbox" id="sp-show-he" onchange="spRedraw()" checked style="accent-color:var(--accent)"> H&E background
    </label>
    <span id="sp-status" style="font-family:'DM Mono',monospace;font-size:9px;color:var(--muted);margin-left:auto;"></span>
    <button class="btn" style="font-size:10px;padding:4px 10px;" onclick="spResetData()">↺ Reset</button>`;
  box.appendChild(toolbar);

  // ── Canvas wrap ───────────────────────────────────────────────
  const wrap = document.createElement('div');
  wrap.id = 'spatial-canvas-wrap';
  box.appendChild(wrap);

  // BG canvas for H&E image
  const bgCanvas = document.createElement('canvas');
  bgCanvas.id = 'spatial-bg-canvas';
  wrap.appendChild(bgCanvas);

  // SVG layer for spots
  const svgLayer = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svgLayer.id = 'spatial-svg-layer';
  wrap.appendChild(svgLayer);

  // Colorbar (gene mode)
  const colorbar = document.createElement('div');
  colorbar.id = 'spatial-colorbar';
  colorbar.style.display = 'none';
  colorbar.innerHTML = `
    <span class="sp-cb-label" id="sp-cb-max">High</span>
    <canvas class="sp-cb-rect" id="sp-cb-canvas" width="12" height="120"></canvas>
    <span class="sp-cb-label" id="sp-cb-min">0</span>
    <span class="sp-cb-label" id="sp-cb-gene" style="margin-top:4px;color:var(--accent)"></span>`;
  wrap.appendChild(colorbar);

  // Legend (cluster mode)
  const legend = document.createElement('div');
  legend.id = 'spatial-legend';
  wrap.appendChild(legend);

  // ── File drop zone (shown when no state.data) ──────────────────────
  const dropZone = document.createElement('div');
  dropZone.id = 'spatial-file-drop';
  dropZone.innerHTML = `
    <div class="sp-drop-title">🔬 Load Visium Data</div>
    <div style="font-family:'DM Mono',monospace;font-size:10px;color:var(--muted);margin-top:-8px;">Select your Space Ranger output folder — or load files individually below</div>
    <div style="position:relative;display:inline-block;margin-bottom:8px;">
      <input type="file" id="spf-folder" webkitdirectory directory multiple
        style="position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;"
        onchange="spLoadFolder(this.files)">
      <button class="sp-demo-btn" style="background:rgba(77,159,255,.14);border-color:rgba(77,159,255,.5);pointer-events:none;">
        📁 Load Folder (Space Ranger output)
      </button>
    </div>
    <div style="font-family:'DM Mono',monospace;font-size:9px;color:var(--muted);margin-top:-4px;margin-bottom:6px;opacity:.6;">— or load individual files —</div>
    <div class="sp-drop-grid">
      <div class="sp-drop-file" id="spf-pos" title="Required">
        <input type="file" accept=".csv,.tsv,.txt" onchange="spLoadFile('positions',this.files[0])">
        <span class="sp-file-icon">📍</span>
        <div class="sp-file-label"><strong>tissue_positions.csv</strong>Spot coordinates (required)</div>
        <span class="sp-file-check">✓</span>
      </div>
      <div class="sp-drop-file" id="spf-img" title="Recommended">
        <input type="file" accept=".png,.jpg,.jpeg,.tif,.tiff" onchange="spLoadFile('image',this.files[0])">
        <span class="sp-file-icon">🖼️</span>
        <div class="sp-file-label"><strong>tissue_hires_image.png</strong>H&E background (recommended)</div>
        <span class="sp-file-check">✓</span>
      </div>
      <div class="sp-drop-file" id="spf-mtx" title="For gene expression">
        <input type="file" accept=".mtx,.txt" onchange="spLoadFile('matrix',this.files[0])">
        <span class="sp-file-icon">🧮</span>
        <div class="sp-file-label"><strong>matrix.mtx</strong>Expression matrix (MEX format)</div>
        <span class="sp-file-check">✓</span>
      </div>
      <div class="sp-drop-file" id="spf-bc" title="For gene expression">
        <input type="file" accept=".tsv,.txt,.gz" onchange="spLoadFile('barcodes',this.files[0])">
        <span class="sp-file-icon">🏷️</span>
        <div class="sp-file-label"><strong>barcodes.tsv</strong>Barcode list</div>
        <span class="sp-file-check">✓</span>
      </div>
      <div class="sp-drop-file" id="spf-feat" title="For gene expression">
        <input type="file" accept=".tsv,.txt,.gz" onchange="spLoadFile('features',this.files[0])">
        <span class="sp-file-icon">🧬</span>
        <div class="sp-file-label"><strong>features.tsv</strong>Gene list</div>
        <span class="sp-file-check">✓</span>
      </div>
      <div class="sp-drop-file" id="spf-sf" title="Optional">
        <input type="file" accept=".json" onchange="spLoadFile('scalefactors',this.files[0])">
        <span class="sp-file-icon">⚖️</span>
        <div class="sp-file-label"><strong>scalefactors_json.json</strong>Scale factors (optional)</div>
        <span class="sp-file-check">✓</span>
      </div>
    </div>
    <div style="display:flex;gap:12px;margin-top:4px;">
      <button class="sp-demo-btn" onclick="spLoadDemo()">▶ Load Demo Data (Cortex)</button>
      <button class="sp-proceed-btn" id="sp-proceed-btn" onclick="spProceed()">Visualize →</button>
    </div>`;
  wrap.appendChild(dropZone);

  // If state.data already loaded, render immediately and restore state
  if(window._visium.spots) {
    dropZone.style.display = 'none';
    // Restore mode toggle visual state
    document.querySelectorAll('.sp-toggle-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.mode === _spMode);
    });
    // Restore gene ctrl visibility
    const gc2 = document.getElementById('sp-gene-ctrl');
    if(gc2) gc2.style.display = _spMode === 'gene' ? 'flex' : 'none';
    // Restore gene select value
    if(_spCurrentGene) {
      const sel = document.getElementById('sp-gene-select');
      if(sel) { sel.value = _spCurrentGene; }
    }
    spRedraw();
  }
}

// ── File loaders ───────────────────────────────────────────────
export function spLoadFile(type, file) {
  if(!file) return;
  const reader = new FileReader();

  if(type === 'image') {
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        window._visium.image = img;
        window._visium.loadedFiles.image = true;
        spMarkLoaded('img');
        spCheckProceed();
        notif('✓ H&E image loaded');
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
    return;
  }

  reader.onload = e => {
    const text = e.target.result;
    try {
      switch(type) {
        case 'positions':
          window._visium.spots = _parsePositions(text);
          window._visium.loadedFiles.positions = true;
          spMarkLoaded('pos');
          notif(`✓ ${window._visium.spots.length} spots loaded`);
          break;
        case 'matrix':
          window._visium.matrix = _parseMTX(text);
          window._visium.loadedFiles.matrix = true;
          spMarkLoaded('mtx');
          notif(`✓ Matrix: ${window._visium.matrix.rows} features × ${window._visium.matrix.cols} barcodes`);
          break;
        case 'barcodes':
          window._visium.barcodes = text.trim().split('\n').map(l=>l.split('\t')[0].trim());
          window._visium.loadedFiles.barcodes = true;
          spMarkLoaded('bc');
          notif(`✓ ${window._visium.barcodes.length} barcodes`);
          break;
        case 'features':
          window._visium.features = _parseTSV(text).map(r=>({id:r[0]||'',name:r[1]||r[0]||''}));
          window._visium.loadedFiles.features = true;
          spMarkLoaded('feat');
          notif(`✓ ${window._visium.features.length} genes`);
          spPopulateGeneList();
          break;
        case 'scalefactors':
          window._visium.scalefactors = JSON.parse(text);
          window._visium.loadedFiles.scalefactors = true;
          spMarkLoaded('sf');
          notif('✓ Scale factors loaded');
          break;
      }
      spCheckProceed();
    } catch(err) {
      notif(`⚠ Error loading ${type}: ${err.message}`);
      console.error(err);
    }
  };
  reader.readAsText(file);
}

export function spMarkLoaded(id) {
  const el = document.getElementById(`spf-${id}`);
  if(el) el.classList.add('loaded');
}

export function spCheckProceed() {
  const btn = document.getElementById('sp-proceed-btn');
  if(btn && window._visium.loadedFiles.positions) btn.classList.add('visible');
}

export function spProceed() {
  const drop = document.getElementById('spatial-file-drop');
  if(drop) drop.style.display = 'none';
  spRedraw();
}

export function spResetData() {
  window._visium = {spots:null,barcodes:null,features:null,matrix:null,image:null,scalefactors:null,clusters:null,loadedFiles:{}};
  const drop = document.getElementById('spatial-file-drop');
  if(drop) { drop.style.display='flex'; document.querySelectorAll('.sp-drop-file').forEach(el=>el.classList.remove('loaded')); }
  const svg = document.getElementById('spatial-svg-layer');
  if(svg) d3.select(svg).selectAll('*').remove();
  const bg = document.getElementById('spatial-bg-canvas');
  if(bg) { const c=bg.getContext('2d'); c.clearRect(0,0,bg.width,bg.height); }
}

// ── Load entire Space Ranger folder ─────────────────────────────
export function spLoadFolder(files) {
  if (!files || !files.length) return;

  // Map filename patterns to loader types
  const FILE_MAP = [
    { pattern: /tissue_positions/i,      type: 'positions'    },
    { pattern: /matrix\.mtx/i,           type: 'matrix'       },
    { pattern: /barcodes\.tsv/i,         type: 'barcodes'     },
    { pattern: /features\.tsv/i,         type: 'features'     },
    { pattern: /genes\.tsv/i,            type: 'features'     },
    { pattern: /scalefactors/i,          type: 'scalefactors' },
    { pattern: /tissue_hires_image/i,    type: 'image'        },
    { pattern: /tissue_lowres_image/i,   type: 'image'        },
    { pattern: /clusters?\.csv/i,        type: 'clusters'     },
  ];

  let matched = 0;
  const promises = [];
  Array.from(files).forEach(file => {
    const name = file.name;
    const match = FILE_MAP.find(m => m.pattern.test(name));
    if (match) {
      matched++;
      spLoadFile(match.type, file);
    }
  });

  if (matched === 0) {
    notif('⚠ No Visium files recognised in this folder');
  } else {
    notif(`✓ Found ${matched} Visium file${matched>1?'s':''} — loading…`);
  }
}

// ── Load demo state.data (synthetic cortex) ─────────────────────────────
export function spLoadDemo() {
  window._visium.spots = _genDemoVisium(3000);
  window._visium.loadedFiles.positions = true;
  // Synthetic features
  window._visium.features = [
    {id:'ENSG00000130203',name:'APOE'},{id:'ENSG00000186868',name:'MAPT'},
    {id:'ENSG00000136717',name:'BIN1'},{id:'ENSG00000109099',name:'PMP22'},
    {id:'ENSG00000142192',name:'APP'},{id:'ENSG00000049768',name:'FOXP3'},
    {id:'ENSG00000171885',name:'AQP4'},{id:'ENSG00000130164',name:'LDLR'},
    {id:'ENSG00000197971',name:'MBP'},{id:'ENSG00000197956',name:'S100B'},
  ];
  window._visium.barcodes = window._visium.spots.map(s=>s.barcode);
  // Build synthetic matrix from demo apoe_expr
  const matrix = new Map();
  window._visium.spots.forEach((s,bi) => {
    if(s.apoe_expr > 0) {
      matrix.set(bi, new Map([[0, Math.round(s.apoe_expr*10)]])); // APOE = feat 0
    }
  });
  window._visium.matrix = {rows:10, cols:window._visium.spots.length, nnz:0, matrix};
  spPopulateGeneList();
  document.getElementById('sp-proceed-btn')?.classList.add('visible');
  notif('✓ Demo cortex state.data loaded — click Visualize');
}

// ── Gene selector ──────────────────────────────────────────────
export function spPopulateGeneList() {
  const sel = document.getElementById('sp-gene-select');
  if(!sel || !window._visium.features) return;
  const genes = window._visium.features;
  sel.innerHTML = '<option value="">— select gene —</option>' +
    genes.slice(0,500).map(f=>`<option value="${Security.escAttr(f.name)}">${Security.esc(f.name)}</option>`).join('');
}

export function spFilterGenes(q) {
  const sel = document.getElementById('sp-gene-select');
  if(!sel || !window._visium.features) return;
  const filt = q ? window._visium.features.filter(f=>f.name.toLowerCase().startsWith(q.toLowerCase())) : window._visium.features;
  sel.innerHTML = '<option value="">— select gene —</option>' +
    filt.slice(0,200).map(f=>`<option value="${Security.escAttr(f.name)}">${Security.esc(f.name)}</option>`).join('');
}

export function spSelectGene() {
  const sel = document.getElementById('sp-gene-select');
  if(sel?.value) spRenderGene(sel.value);
}

// ── Mode toggle ────────────────────────────────────────────────
export let _spMode = 'cluster';
export let _spCurrentGene = null;  // tracks the currently displayed gene

export function spSetMode(mode) {
  _spMode = mode;
  document.querySelectorAll('.sp-toggle-btn').forEach(b=>b.classList.toggle('active', b.dataset.mode===mode));
  const geneCtrl = document.getElementById('sp-gene-ctrl');
  if(geneCtrl) geneCtrl.style.display = mode==='gene' ? 'flex' : 'none';
  if(mode !== 'gene') _spCurrentGene = null;
  spRedraw();
}

export function spRenderGene(geneName) {
  if(!geneName) return;
  _spMode = 'gene';
  _spCurrentGene = geneName;  // save current gene
  spRedraw(geneName);
}

// ── Main draw function ─────────────────────────────────────────
export function spRedraw(geneName) {
  // Restore current gene if called without argument (e.g. from parameter slider)
  if(!geneName && _spMode === 'gene' && _spCurrentGene) {
    geneName = _spCurrentGene;
  }
  const v = window._visium;
  if(!v.spots) return;

  const wrap  = document.getElementById('spatial-canvas-wrap');
  const bgCvs = document.getElementById('spatial-bg-canvas');
  const svgEl = document.getElementById('spatial-svg-layer');
  const legend= document.getElementById('spatial-legend');
  const cbar  = document.getElementById('spatial-colorbar');
  if(!wrap||!bgCvs||!svgEl) return;

  const W = wrap.clientWidth  || 600;
  const H = wrap.clientHeight || 580;
  bgCvs.width  = W; bgCvs.height = H;
  svgEl.setAttribute('width',  W);
  svgEl.setAttribute('height', H);
  d3.select(svgEl).selectAll('*').remove();

  const tissueOnly = document.getElementById('sp-tissue-only')?.checked ?? true;
  const showHE     = document.getElementById('sp-show-he')?.checked ?? true;

  let spots = tissueOnly ? v.spots.filter(s=>s.in_tissue===1) : v.spots;
  if(!spots.length) return;

  // Scale: map pixel coords to canvas
  const pxlX = spots.map(s=>s.pxl_col), pxlY = spots.map(s=>s.pxl_row);
  const imgW  = v.image?.naturalWidth  || (d3.max(pxlX)+50);
  const imgH  = v.image?.naturalHeight || (d3.max(pxlY)+50);

  // Scale factor: fit image in canvas with padding
  const pad = 20;
  const scale = Math.min((W-pad*2)/imgW, (H-pad*2)/imgH);
  const offX  = (W - imgW*scale)/2;
  const offY  = (H - imgH*scale)/2;
  const toCanX = px => px*scale + offX;
  const toCanY = py => py*scale + offY;

  // ── Draw H&E background ──────────────────────────────────────
  const ctx = bgCvs.getContext('2d');
  ctx.clearRect(0,0,W,H);
  ctx.fillStyle = '#07090f';
  ctx.fillRect(0,0,W,H);
  if(showHE && v.image) {
    ctx.globalAlpha = 0.72;
    ctx.drawImage(v.image, offX, offY, imgW*scale, imgH*scale);
    ctx.globalAlpha = 1;
  }

  // ── Color mapping ─────────────────────────────────────────────
  const ptSize = parseFloat(document.getElementById('c_sp_pt')?.value) || 6;

  const svgG = d3.select(svgEl).append('g');

  if(_spMode === 'cluster') {
    // Cluster mode
    const clusterKey = s => s.cluster || `C${s.array_row%6}`;
    const allClusters = [...new Set(spots.map(clusterKey))].sort();
    const colMap = {};
    allClusters.forEach((c,i) => colMap[c] = P()[i % P().length]);

    svgG.selectAll('circle').data(spots).join('circle')
      .attr('cx', s=>toCanX(s.pxl_col))
      .attr('cy', s=>toCanY(s.pxl_row))
      .attr('r',  ptSize)
      .attr('fill', s=>colMap[clusterKey(s)])
      .attr('opacity', showHE ? 0.75 : 0.88)
      .attr('stroke', showHE ? 'none' : 'rgba(255,255,255,.1)')
      .attr('stroke-width', 0.4)
      .each(function(s){ this._linkedName = clusterKey(s); })
      .on('mouseover', (e,s)=>showTip(e,`<strong>${clusterKey(s)}</strong><br>Barcode: ${s.barcode}<br>Array: (${s.array_row}, ${s.array_col})<br><span style="color:#ffe033;font-size:9px">🔗 click to link cluster</span>`))
      .on('mousemove', moveTip).on('mouseout', hideTip)
      .on('click', (e,s)=>{ e.stopPropagation(); _broadcastGene(clusterKey(s), 'spatial_viewer'); });

    // Legend
    if(legend) {
      legend.style.display = 'block';
      legend.innerHTML = allClusters.slice(0,10).map(c=>`
        <div class="sp-leg-item">
          <div class="sp-leg-dot" style="background:${colMap[c]}"></div>
          <span class="sp-leg-label">${c}</span>
        </div>`).join('');
    }
    if(cbar) cbar.style.display = 'none';

    setStats(spots.length, allClusters.length, spots.filter(s=>s.in_tissue===1).length, v.features?.length||0);
    setLabels('In-tissue spots','Clusters','In-tissue','Genes');

  } else {
    // Gene expression mode
    // Resolve gene to display — no APOE hardcoded fallback
    const geneId = geneName
      || _spCurrentGene
      || document.getElementById('sp-gene-select')?.value
      || (window._visium.features?.[0]?.name ?? null);
    if (!geneId) {
      // No gene selected yet — show prompt
      if(legend) legend.style.display = 'none';
      if(cbar)   cbar.style.display   = 'none';
      const svgPrompt = d3.select(svgEl).append('text')
        .attr('x', W/2).attr('y', H/2)
        .attr('text-anchor','middle').attr('fill','#4a5878')
        .attr('font-family','DM Mono,monospace').attr('font-size','12px')
        .text('← Search or select a gene to display expression');
      // Still draw grey spots
      svgG.selectAll('circle').data(spots).join('circle')
        .attr('cx', s=>toCanX(s.pxl_col)).attr('cy', s=>toCanY(s.pxl_row))
        .attr('r', ptSize).attr('fill','#1e2d4a').attr('opacity', 0.5);
      return;
    }
    let exprMap;

    if(v.matrix && v.barcodes) {
      exprMap = _getGeneExpr(geneId) || new Map();
    } else {
      // Use demo apoe_expr
      exprMap = new Map(spots.map(s=>[s.barcode, s.apoe_expr||0]));
    }

    const exprVals = spots.map(s=>exprMap.get(s.barcode)||0);
    const maxExpr  = d3.max(exprVals) || 1;

    // Color: 0 = dark, max = bright yellow (plasma-like)
    const exprColor = t => {
      if(t <= 0) return '#0d1520';
      const stops = ['#0d1520','#2a1560','#7b2d8b','#d44f99','#ffbe00'];
      const n = stops.length-1;
      const i = Math.min(Math.floor(t*n), n-1);
      return d3.interpolateRgb(stops[i], stops[i+1])(t*n - i);
    };

    svgG.selectAll('circle').data(spots).join('circle')
      .attr('cx', s=>toCanX(s.pxl_col))
      .attr('cy', s=>toCanY(s.pxl_row))
      .attr('r',  s=>{
        const t = (exprMap.get(s.barcode)||0)/maxExpr;
        return ptSize + t * ptSize * 0.5;
      })
      .attr('fill', s=>exprColor((exprMap.get(s.barcode)||0)/maxExpr))
      .attr('opacity', s=>{
        const t=(exprMap.get(s.barcode)||0)/maxExpr;
        return showHE ? 0.62+t*0.3 : 0.8+t*0.18;
      })
      .each(function(s){ this._linkedName = geneId; })
      .on('mouseover', (e,s)=>showTip(e,`<strong>${geneId}</strong><br>Barcode: ${s.barcode}<br>Count: ${(exprMap.get(s.barcode)||0).toFixed(2)}<br>Array: (${s.array_row},${s.array_col})<br><span style="color:#ffe033;font-size:9px">🔗 click to link gene</span>`))
      .on('mousemove', moveTip).on('mouseout', hideTip)
      .on('click', (e,s)=>{ e.stopPropagation(); _broadcastGene(geneId, 'spatial_viewer'); });

    // Colorbar
    if(cbar) {
      cbar.style.display = 'flex';
      const cbCvs = document.getElementById('sp-cb-canvas');
      if(cbCvs) {
        const cc = cbCvs.getContext('2d');
        for(let y=0;y<120;y++) {
          cc.fillStyle = exprColor(1-y/120);
          cc.fillRect(0,y,12,1);
        }
      }
      document.getElementById('sp-cb-max').textContent = maxExpr.toFixed(1);
      document.getElementById('sp-cb-min').textContent  = '0';
      document.getElementById('sp-cb-gene').textContent = geneId;
    }
    if(legend) legend.style.display = 'none';

    const expr_nonzero = exprVals.filter(v=>v>0).length;
    setStats(spots.length, expr_nonzero, maxExpr.toFixed(2), geneId);
    setLabels('In-tissue spots','Expr. spots','Max count','Gene');
  }

  // Status
  const st = document.getElementById('sp-status');
  if(st) st.textContent = `${spots.length} spots · ${v.features?.length||0} genes`;

  // Register for gene inspector
  _registerLiveData('spatial_viewer', {
    spots,
    mode: _spMode,
    currentGene: (typeof geneId !== 'undefined') ? geneId : null,
  });
}