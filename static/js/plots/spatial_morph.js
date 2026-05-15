/**
 * OmicLens — plots/spatial_morph.js
 * AI-powered morphological annotation of Visium spatial data.
 * Runs Claude on cell-type spatial distributions to identify tissue regions.
 *
 * Coupling:
 *   - Reads Visium data from window._visium (set by plots/spatial_viewer.js)
 *   - Calls window._buildAIReportTitle (still in legacy.js — small helper)
 */

import { state } from '../core/state.js';
import { setStats, setLabels, notif } from '../core/utils.js';
import { authHeaders, handleAuthError } from '../core/api.js';

const Security = (typeof window !== 'undefined' && window.Security) ||
                 { esc: (s) => String(s ?? ''), escAttr: (s) => String(s ?? '') };

export function spatial_morph(box) {
  box.style.cssText = 'display:flex;flex-direction:column;width:100%;padding:0;';

  const v = window._visium;
  const hasData = !!(v.spots?.length);

  box.innerHTML = `
    <div style="display:flex;gap:0;flex:1;min-height:0;">

      <!-- Left: mini map -->
      <div style="flex:1;min-width:0;position:relative;background:#07090f;" id="sp-morph-map"></div>

      <!-- Right: AI panel -->
      <div style="width:260px;flex-shrink:0;padding:16px;display:flex;flex-direction:column;gap:12px;border-left:1px solid var(--border);overflow-y:auto;">

        <div style="font-family:'Syne',sans-serif;font-size:13px;font-weight:700;color:#c8d3e8;display:flex;align-items:center;gap:8px;">
          🧠 AI Morpho Annotator
          <span style="font-size:8px;padding:2px 6px;border-radius:3px;background:rgba(180,77,255,.12);border:1px solid rgba(180,77,255,.3);color:#b44dff;font-family:'DM Mono',monospace;letter-spacing:1px;">UNIQUE</span>
        </div>

        <div style="font-size:9.5px;color:#4a5878;font-family:'DM Mono',monospace;line-height:1.6;">
          ${hasData
            ? `<span style="color:var(--green)">✓ ${v.spots.filter(s=>s.in_tissue!==0).length} spots loaded</span>`
            : '<span style="color:var(--yellow)">⚠ Load state.data in Visium Viewer first, or use demo below.</span>'}
        </div>

        ${!hasData ? `<button class="sp-demo-btn" style="font-size:10px;padding:6px 12px;" onclick="spLoadDemo();spatial_morph(document.getElementById('plot-box'))">Load Demo Data</button>` : ''}

        <div style="font-family:'DM Mono',monospace;font-size:9px;color:#3a4a6a;text-transform:uppercase;letter-spacing:1px;">Tissue context (optional)</div>
        <textarea id="sp-morph-ctx" rows="2" placeholder="e.g. mouse cortex, 10x Visium, AD model…"
          style="background:#0a0f1a;border:1px solid #1e2d4a;color:#c8d3e8;padding:6px 8px;border-radius:4px;font-family:'DM Mono',monospace;font-size:10px;resize:none;outline:none;width:100%;box-sizing:border-box;"></textarea>

        <button id="sp-morph-btn" onclick="runMorphAnnotation()"
          style="display:flex;align-items:center;justify-content:center;gap:7px;background:linear-gradient(135deg,rgba(180,77,255,.18),rgba(77,159,255,.12));border:1px solid rgba(180,77,255,.4);color:#c8a8ff;font-family:'DM Mono',monospace;font-size:11px;font-weight:600;padding:10px;border-radius:5px;cursor:pointer;letter-spacing:.5px;width:100%;">
          <span style="font-size:14px;">✦</span> Annotate Tissue Regions
        </button>

        <div style="font-family:'DM Mono',monospace;font-size:9px;color:#3a4a6a;text-transform:uppercase;letter-spacing:1px;border-top:1px solid var(--border);padding-top:10px;">AI Output</div>
        <div id="sp-morph-output"
          style="flex:1;overflow-y:auto;font-family:'Georgia',serif;font-size:11.5px;line-height:1.8;color:#9aaac0;min-height:180px;max-height:320px;scrollbar-width:thin;scrollbar-color:#1e2535 transparent;">
          <span style="color:#2a3a58;font-family:'DM Mono',monospace;font-size:9px;">Output will appear here after analysis…</span>
        </div>
      </div>
    </div>`;

  // Draw mini map
  setTimeout(() => {
    const mapEl = document.getElementById('sp-morph-map');
    if(!mapEl) return;
    const spots = v.spots?.filter(s=>s.in_tissue!==0) || _genDemoVisium(1000);
    if(!v.spots) { window._visium.spots = _genDemoVisium(2000); }
    _drawMorphMinimap(mapEl, spots);
    window._spatialMorphSpots = spots;
    setStats(spots.length, [...new Set(spots.map(s=>s.cluster||'?'))].length, '—', '—');
    setLabels('Spots','Regions','AI Status','—');
  }, 50);
}

function _drawMorphMinimap(container, spots) {
  const W = container.clientWidth || 340, H = 480;
  const m = {t:24,r:12,b:30,l:40};
  const iw=W-m.l-m.r, ih=H-m.t-m.b;

  const xExt=d3.extent(spots,s=>s.pxl_col||s.x||0);
  const yExt=d3.extent(spots,s=>s.pxl_row||s.y||0);
  const xS=d3.scaleLinear().domain(xExt).range([0,iw]);
  const yS=d3.scaleLinear().domain(yExt).range([0,ih]);

  const clusters=[...new Set(spots.map(s=>s.cluster||'?'))].sort();
  const colMap={};
  clusters.forEach((c,i)=>colMap[c]=P()[i%P().length]);

  const svg=d3.select(container).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  svg.append('rect').attr('x',m.l).attr('y',m.t).attr('width',iw).attr('height',ih).attr('fill','#07090f').attr('rx',3);
  const g=svg.append('g').attr('transform',`translate(${m.l},${m.t})`);

  // Density hull per cluster
  clusters.forEach(c=>{
    const pts=spots.filter(s=>(s.cluster||'?')===c).map(s=>[xS(s.pxl_col||s.x||0),yS(s.pxl_row||s.y||0)]);
    if(pts.length<4) return;
    try{const hull=d3.polygonHull(pts);if(hull)g.append('path').attr('d','M'+hull.map(p=>p.join(',')).join('L')+'Z').attr('fill',colMap[c]).attr('opacity',0.08).attr('stroke',colMap[c]).attr('stroke-width',1).attr('stroke-opacity',0.25).attr('stroke-dasharray','3,3');}catch(e){}
  });

  g.selectAll('circle').data(spots).join('circle')
    .attr('cx',s=>xS(s.pxl_col||s.x||0)).attr('cy',s=>yS(s.pxl_row||s.y||0))
    .attr('r',2.2).attr('fill',s=>colMap[s.cluster||'?']).attr('opacity',0.75);

  // Cluster centroids labels
  clusters.forEach(c=>{
    const pts=spots.filter(s=>(s.cluster||'?')===c);
    if(!pts.length) return;
    const cx=d3.mean(pts,s=>xS(s.pxl_col||s.x||0)), cy=d3.mean(pts,s=>yS(s.pxl_row||s.y||0));
    g.append('text').attr('x',cx).attr('y',cy).attr('text-anchor','middle').attr('dominant-baseline','middle').attr('font-size','8px').attr('font-family','DM Mono,monospace').attr('font-weight','700').attr('fill',colMap[c]).attr('stroke','#07090f').attr('stroke-width',2.5).attr('paint-order','stroke').text((c||'?').substring(0,10));
  });
  g.append('text').attr('x',iw/2).attr('y',-10).attr('text-anchor','middle').attr('fill','#5a6a8a').attr('font-size','9px').attr('font-family','Syne,sans-serif').attr('font-weight','700').text('Spatial Map');
}

// ── AI Morpho Annotation ────────────────────────────────────
export let _morphRunning = false;
export async function runMorphAnnotation() {
  if(_morphRunning) return;
  const btn=document.getElementById('sp-morph-btn');
  const out=document.getElementById('sp-morph-output');
  const ctx=document.getElementById('sp-morph-ctx');
  if(!btn||!out) return;
  _morphRunning=true;
  btn.disabled=true;
  btn.innerHTML='<span>⟳</span> Analyzing spatial patterns…';
  out.innerHTML='<span class="ai-cursor"></span>';

  const spots = window._spatialMorphSpots || window._visium.spots || [];
  const clusters=[...new Set(spots.map(s=>s.cluster||`C${s.array_row%6}`))].sort();
  const userCtx=ctx?.value?.trim()||'';

  const clusterStats=clusters.map(c=>{
    const pts=spots.filter(s=>(s.cluster||`C${s.array_row%6}`)===c);
    const xs=pts.map(s=>s.pxl_col||s.x||0), ys=pts.map(s=>s.pxl_row||s.y||0);
    const exprVals=pts.map(s=>s.apoe_expr||0).filter(v=>v>0);
    return `Cluster "${c}": n=${pts.length} (${((pts.length/spots.length)*100).toFixed(1)}%), centroid=(${Math.round(d3.mean(xs))},${Math.round(d3.mean(ys))}), spread=(${Math.round(d3.max(xs)-d3.min(xs))},${Math.round(d3.max(ys)-d3.min(ys))}), meanExpr=${exprVals.length?d3.mean(exprVals).toFixed(3):'n/a'}`;
  }).join('\n');

  const prompt=`You are a spatial transcriptomics expert and neuroanatomist. Analyze the following Visium spatial cluster state.data and provide a morphological annotation.\n${userCtx?`Context: ${userCtx}`:'Infer tissue type from spatial patterns.'}\n\nSPATIAL CLUSTER DATA (${spots.length} spots):\n${clusterStats}\n\nProvide annotation using EXACTLY this HTML:\n\n<div class="ai-section-head">Tissue Architecture</div>\n<p>Overall organization and likely anatomical structure.</p>\n\n<div class="ai-section-head">Region Annotations</div>\n<p>For each cluster: proposed anatomical identity based on position, size, and expression. Use neuroanatomical terminology (cortical layers, white matter, hippocampal fields, glial populations, etc.).</p>\n\n<div class="ai-section-head">Spatial Gradients & Boundaries</div>\n<p>Expression gradients, laminar patterns, sharp boundaries suggesting functional zonation.</p>\n\n<div class="ai-section-head">Confidence & Validation</div>\n<p>Confidence level (Low/Medium/High) and recommended marker genes or IHC staining to confirm annotations.</p>\n\nRules: specific neuroanatomical terminology, base all inferences on the cluster statistics provided.`;

  try{
    const resp=await fetch('/api/ai/plot',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({plot:'AI Morphological Annotator',context:prompt})});
    if(!resp.ok) throw new Error(`Server ${resp.status}`);
    const reader=resp.body.getReader(),decoder=new TextDecoder();
    let buffer='',html='';
    while(true){
      const {done,value}=await reader.read(); if(done) break;
      buffer+=decoder.decode(value,{stream:true});
      const parts=buffer.split('\n\n'); buffer=parts.pop();
      for(const part of parts){
        let evtName='',evtData='';
        for(const line of part.split('\n')){
          if(line.startsWith('event: ')) evtName=line.slice(7).trim();
          if(line.startsWith('data: '))  evtData=line.slice(6).trim();
        }
        if(!evtName||!evtData) continue;
        try{const p=JSON.parse(evtData);if(evtName==='delta'){html+=p.text||'';out.innerHTML=html+'<span class="ai-cursor"></span>';out.scrollTop=out.scrollHeight;}if(evtName==='done')out.innerHTML=html;}catch(e){}
      }
    }
    if(!html) out.innerHTML='<p style="color:#4a5878;font-size:10px">No response.</p>';
    setStats(spots.length,clusters.length,'✓ Done','High');
  }catch(err){
    out.innerHTML=`<div style="color:#ff5555;font-family:'DM Mono',monospace;font-size:10px;padding:8px;">⚠ ${Security.esc(err.message)}</div>`;
  }finally{
    _morphRunning=false; btn.disabled=false;
    btn.innerHTML='<span style="font-size:14px">↺</span> Re-annotate';
  }
}



// ── AI Morpho Annotator in right panel ───────────────────────
export function _buildMorphRPanel() {
  const panel = document.getElementById('ai-morph-rpanel');
  if(!panel || panel.dataset.built) return;
  panel.dataset.built = '1';
  panel.innerHTML = `
    <div style="font-size:9px;color:#4a5878;font-family:'DM Mono',monospace;line-height:1.5;margin-bottom:8px;">
      Claude analyzes spatial cell distributions and annotates tissue regions automatically.
    </div>
    <textarea id="sp-morph-ctx-r" rows="2" placeholder="Context: e.g. mouse cortex, AD model…"
      style="width:100%;background:#0a0f1a;border:1px solid #1e2d4a;color:#c8d3e8;padding:5px 7px;
             border-radius:4px;font-family:'DM Mono',monospace;font-size:10px;resize:none;
             outline:none;box-sizing:border-box;margin-bottom:6px;"></textarea>
    <button id="sp-morph-btn-r" onclick="runMorphAnnotationR()"
      style="width:100%;display:flex;align-items:center;justify-content:center;gap:6px;
             background:linear-gradient(135deg,rgba(180,77,255,.15),rgba(77,159,255,.1));
             border:1px solid rgba(180,77,255,.35);color:#c8a8ff;
             font-family:'DM Mono',monospace;font-size:10px;font-weight:600;
             padding:8px;border-radius:4px;cursor:pointer;letter-spacing:.5px;margin-bottom:8px;">
      <span>✦</span> Annotate Tissue
    </button>
    <div id="sp-morph-out-r"
      style="font-family:'Georgia',serif;font-size:11px;line-height:1.75;color:#9aaac0;
             max-height:260px;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#1e2535 transparent;
             display:none;"></div>`;
}

export let _morphRunningR = false;
export async function runMorphAnnotationR() {
  if(_morphRunningR) return;
  const btn = document.getElementById('sp-morph-btn-r');
  const out  = document.getElementById('sp-morph-out-r');
  const ctx  = document.getElementById('sp-morph-ctx-r');
  if(!btn||!out) return;
  _morphRunningR = true;
  btn.disabled = true;
  btn.innerHTML = '<span>⟳</span> Analyzing…';
  out.style.display = 'block';
  out.innerHTML = '<span class="ai-cursor"></span>';

  const v = window._visium;
  const spots = v?.spots?.filter(s=>s.in_tissue!==0) || window._spatialMorphSpots || [];
  const clusters = [...new Set(spots.map(s=>s.cluster||`C${s.array_row%6}`))].sort();
  const userCtx = ctx?.value?.trim() || '';

  const stats = clusters.map(c=>{
    const pts = spots.filter(s=>(s.cluster||`C${s.array_row%6}`)===c);
    const xs=pts.map(s=>s.pxl_col||0), ys=pts.map(s=>s.pxl_row||0);
    const expr=pts.map(s=>s.apoe_expr||0).filter(v=>v>0);
    return `"${c}": n=${pts.length}(${((pts.length/spots.length)*100).toFixed(1)}%), centroid=(${Math.round(d3.mean(xs))},${Math.round(d3.mean(ys))}), spread=(${Math.round(d3.max(xs)-d3.min(xs))},${Math.round(d3.max(ys)-d3.min(ys))}), meanExpr=${expr.length?d3.mean(expr).toFixed(2):'n/a'}`;
  }).join('\n');

  const prompt = `You are a spatial transcriptomics expert. Analyze these Visium cluster statistics and annotate tissue regions.${userCtx?'\nContext: '+userCtx:''}\n\nSPATIAL DATA (${spots.length} spots):\n${stats}\n\nUse EXACTLY this HTML:\n<div class="ai-section-head">Tissue Architecture</div>\n<p>Overall tissue structure inferred from spatial patterns.</p>\n<div class="ai-section-head">Region Annotations</div>\n<p>For each cluster: anatomical identity, neuroanatomical terminology.</p>\n<div class="ai-section-head">Gradients & Boundaries</div>\n<p>Expression gradients and functional zonation.</p>\n<div class="ai-section-head">Confidence</div>\n<p>Confidence level and suggested validation markers.</p>`;

  try {
    const resp = await fetch('/api/ai/plot',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({plot:'AI Morphological Annotator',context:prompt})});
    if(!resp.ok) throw new Error(`Server ${resp.status}`);
    const reader=resp.body.getReader(),decoder=new TextDecoder();
    let buffer='',html='';
    while(true){
      const {done,value}=await reader.read(); if(done) break;
      buffer+=decoder.decode(value,{stream:true});
      const parts=buffer.split('\n\n'); buffer=parts.pop();
      for(const part of parts){
        let evtName='',evtData='';
        for(const line of part.split('\n')){
          if(line.startsWith('event: ')) evtName=line.slice(7).trim();
          if(line.startsWith('data: '))  evtData=line.slice(6).trim();
        }
        if(!evtName||!evtData) continue;
        try{const p=JSON.parse(evtData);
          if(evtName==='delta'){html+=p.text||'';out.innerHTML=html+'<span class="ai-cursor"></span>';out.scrollTop=out.scrollHeight;}
          if(evtName==='done') out.innerHTML=html;
        }catch(e){}
      }
    }
    if(!html) out.innerHTML='<p style="color:#4a5878;font-size:10px">No response.</p>';
  } catch(err) {
    out.innerHTML=`<div style="color:#ff5555;font-family:'DM Mono',monospace;font-size:10px;">⚠ ${Security.esc(err.message)}</div>`;
  } finally {
    _morphRunningR=false; btn.disabled=false;
    btn.innerHTML='<span>↺</span> Re-annotate';
  }
}

// ══════════════════════════════════════════════════════


// ── DYNAMIC AI REPORT TITLE ───────────────────────────
// Builds a context-aware title from whatever state.data is loaded,
// replacing the hardcoded neurodegeneration copy.
// ══════════════════════════════════════════════════════
function _buildAIReportTitle() {
  const liveKeys = Object.keys(userData).filter(k => userData[k]);
  const geneNames = [];
  const vol = _liveData['volcano'];
  if (Array.isArray(vol)) {
    const top = [...vol].sort((a,b)=>(b.lp||0)-(a.lp||0)).slice(0,3).map(d=>d.id).filter(Boolean);
    geneNames.push(...top);
  }
  const mh = _liveData['manhattan'];
  if (mh && mh.snps) {
    const top = [...mh.snps].sort((a,b)=>(b.lp||0)-(a.lp||0)).slice(0,2).map(d=>d.gene).filter(Boolean);
    geneNames.push(...top);
  }
  const layerMap = {
    manhattan:'GWAS', lollipop:'Mutations', rainfall:'Kataegis',
    chromhmm:'Epigenomics', chipseq:'ChIP-seq', cpgvolcano:'Methylation',
    volcano:'Transcriptomics', heatmap:'Expression', umap:'scRNA-seq',
    protein3d:'Proteomics', protvolcano:'Proteomics', ppi:'PPI',
    metvolcano:'Metabolomics', spatial_viewer:'Spatial',
  };
  const activeLayers = liveKeys.map(k => layerMap[k]).filter(Boolean);
  const layerStr = activeLayers.length > 0
    ? [...new Set(activeLayers)].join(' · ')
    : 'Multi-Omics';
  const geneStr = geneNames.length > 0
    ? ' — ' + [...new Set(geneNames)].slice(0,4).join(', ')
    : '';
  return layerStr + ' Analysis' + geneStr;
}