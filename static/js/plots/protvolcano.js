/**
 * OmicLens — plots/protvolcano.js
 * Plot renderer for protvolcano.
 *
 * Receives the host DOM container `box` (#plot-box) and renders the plot
 * inside it using D3. Reads parameters from the right panel via gc().
 * Reads data from state.data (set by core/ui-bootstrap render() before
 * calling this function) and falls back to demo data from ND when null.
 *
 * Dependencies (kept on window for now via boot.js bridge):
 *   - d3 (CDN)
 *   - state, userData (core/state.js)
 *   - gc, ax, randn, rnd, setStats, setLabels, fmtPos, fmtAxisLabel,
 *     fmtTick, hideTip, moveTip, showTip (core/utils.js)
 *   - META (core/meta.js)
 *   - ND (core/demo-data.js)
 *   - _broadcastGene, _registerLiveData, _liveData (ui/gene-inspector.js)
 *
 * Linking-back globals (still in legacy.js):
 *   - For any other global referenced by this plot, access via window.*
 */

import { state, userData } from '../core/state.js';
import {
  gc, ax, randn, rnd, setStats, setLabels, fmtPos, fmtAxisLabel,
  fmtTick, hideTip, moveTip, showTip,
} from '../core/utils.js';
import { META } from '../core/meta.js';
import { ND } from '../core/demo-data.js';
import {
  _broadcastGene, _registerLiveData, _liveData,
} from '../ui/gene-inspector.js';

// Color palette — reads current selection from window.PAL (proxied to state.PAL)
const P = () => (window.PALS || {})[state.PAL] || [];

// Security helper (still classic-script global)
const Security = (typeof window !== 'undefined' && window.Security) ||
                 { esc: (s) => String(s ?? ''), escAttr: (s) => String(s ?? '') };

export function protvolcano(box){
  const W=520,H=460,m={t:28,r:110,b:46,l:54};
  const iw=W-m.l-m.r, ih=H-m.t-m.b;
  const fcC=gc('fc')||1, pC=gc('pv')||2, np=Math.round(gc('np')||300);

  // PTM type → color mapping
  const PTM_COL={Phospho:'#4d9fff',Ubiq:'#ff6b35',Acetyl:'#39ff14',Glyco:'#b44dff'};
  const PTM_SYM={Phospho:'●',Ubiq:'■',Acetyl:'▲',Glyco:'◆'};

  if(!state.data||!state.data[0]?.hasOwnProperty('fc')||state.data[0]?.ptms!==undefined&&!Array.isArray(state.data[0]?.ptms)){
    // Build from ND.PROTEINS, pad with background
    const ndP = ND.PROTEINS.map(p=>({
      id: p.id,
      fc: p.fc + randn()*0.14,
      lp: Math.min(p.lp + randn()*0.35, 18),
      ptms: p.ptms,       // keep structured PTM array
    }));
    const nBg = Math.max(0, np - ndP.length);
    const bg  = Array.from({length:nBg},(_,i)=>({
      id:`prot_${i}`, fc:randn()*0.75, lp:Math.abs(randn())*0.9, ptms:[],
    }));
    state.data = [...ndP, ...bg];
  }

  const sig  = d => Math.abs(d.fc) >= fcC && d.lp >= pC;
  const up   = state.data.filter(d=>sig(d)&&d.fc>0);
  const dn   = state.data.filter(d=>sig(d)&&d.fc<0);
  const ptmSig = state.data.filter(d=>sig(d)&&d.ptms&&d.ptms.length>0);
  setStats(state.data.length, up.length, dn.length, ptmSig.length);
  setLabels('Proteins','↑ Up','↓ Down','PTM sig.');

  const xM  = Math.max(Math.abs(d3.min(state.data,d=>d.fc)), Math.abs(d3.max(state.data,d=>d.fc)))*1.12;
  const xS  = d3.scaleLinear().domain([-xM,xM]).range([0,iw]);
  const yS  = d3.scaleLinear().domain([0,d3.max(state.data,d=>d.lp)*1.1]).range([ih,0]);
  const col = d => d.fc>=fcC&&d.lp>=pC?P()[1]:d.fc<=-fcC&&d.lp>=pC?P()[0]:'#2a3348';

  const svg = d3.select(box).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  const g   = svg.append('g').attr('transform',`translate(${m.l},${m.t})`);

  // threshold lines
  [fcC,-fcC].forEach(x=>g.append('line').attr('x1',xS(x)).attr('x2',xS(x)).attr('y1',0).attr('y2',ih).attr('stroke','#2a3348').attr('stroke-dasharray','4,3'));
  g.append('line').attr('x1',0).attr('x2',iw).attr('y1',yS(pC)).attr('y2',yS(pC)).attr('stroke','#2a3348').attr('stroke-dasharray','4,3');

  // label layer
  const labelLayerPV = g.append('g').attr('class','pinned-labels-pv');
  const pinnedPV = new Map();
  function _pvLabel(d){
    if(pinnedPV.has(d.id)){pinnedPV.get(d.id).remove();pinnedPV.delete(d.id);return;}
    const cx=xS(d.fc), cy=yS(d.lp);
    const anchor=d.fc>0?'start':'end', dx=d.fc>0?5:-5;
    const lbl=labelLayerPV.append('text').attr('x',cx+dx).attr('y',cy-5)
      .attr('text-anchor',anchor).attr('font-size','8px')
      .attr('font-family','DM Mono,monospace').attr('fill',col(d))
      .attr('opacity',0.95).attr('pointer-events','none').text(d.id);
    pinnedPV.set(d.id, lbl);
  }

  // ── Draw circles (background non-sig first) ──
  const nsPoints = state.data.filter(d=>!sig(d));
  const sigPoints= state.data.filter(d=>sig(d)&&(!d.ptms||!d.ptms.length));
  const ptmPoints= state.data.filter(d=>sig(d)&&d.ptms&&d.ptms.length>0);

  nsPoints.forEach(d=>{
    g.append('circle').attr('cx',xS(d.fc)).attr('cy',yS(d.lp)).attr('r',2.2)
      .attr('fill','#2a3348').attr('opacity',0.3).attr('cursor','pointer')
      .each(function(){this._linkedName=d.id;})
      .on('mouseover',e=>showTip(e,`<strong>${d.id}</strong>log₂FC: ${d.fc.toFixed(2)}<br>−log₁₀p: ${d.lp.toFixed(2)}`))
      .on('mousemove',moveTip).on('mouseout',hideTip)
      .on('click',e=>{e.stopPropagation();if(e.shiftKey)_pvLabel(d);else _broadcastGene(d.id,'protvolcano');});
  });

  sigPoints.forEach(d=>{
    g.append('circle').attr('cx',xS(d.fc)).attr('cy',yS(d.lp)).attr('r',3)
      .attr('fill',col(d)).attr('opacity',0.85).attr('cursor','pointer')
      .each(function(){this._linkedName=d.id;})
      .on('mouseover',function(e){
        showTip(e,`<strong>${d.id}</strong>log₂FC: ${d.fc.toFixed(2)}<br>−log₁₀p: ${d.lp.toFixed(2)}<br><span style="color:#ffe033;font-size:9px">🔗 click = link · shift+click = pin</span>`);
        if(!pinnedPV.has(d.id)) labelLayerPV.append('text').attr('class','hover-lbl-pv').attr('x',xS(d.fc)+(d.fc>0?5:-5)).attr('y',yS(d.lp)-5).attr('text-anchor',d.fc>0?'start':'end').attr('font-size','8px').attr('font-family','DM Mono,monospace').attr('fill',col(d)).attr('opacity',0.7).attr('pointer-events','none').text(d.id);
      })
      .on('mousemove',moveTip)
      .on('mouseout',function(){hideTip();labelLayerPV.selectAll('.hover-lbl-pv').remove();})
      .on('click',e=>{e.stopPropagation();if(e.shiftKey)_pvLabel(d);else _broadcastGene(d.id,'protvolcano');});
  });

  // ── PTM overlay: outer ring for each PTM type ──────────────────────────
  ptmPoints.forEach(d=>{
    const cx=xS(d.fc), cy=yS(d.lp);
    // Base circle
    g.append('circle').attr('cx',cx).attr('cy',cy).attr('r',3.5)
      .attr('fill',col(d)).attr('opacity',0.9).attr('cursor','pointer')
      .each(function(){this._linkedName=d.id;})
      .on('mouseover',function(e){
        const ptmList=(d.ptms||[]).map(p=>`<span style="color:${PTM_COL[p.type]||'#aaa'}">${PTM_SYM[p.type]||'?'} ${p.site}</span>`).join('  ');
        showTip(e,`<strong>${d.id}</strong>log₂FC: ${d.fc.toFixed(2)}<br>−log₁₀p: ${d.lp.toFixed(2)}<br>PTMs: ${ptmList||'—'}<br><span style="color:#ffe033;font-size:9px">🔗 click = link · shift+click = pin</span>`);
        if(!pinnedPV.has(d.id)) labelLayerPV.append('text').attr('class','hover-lbl-pv').attr('x',cx+(d.fc>0?5:-5)).attr('y',cy-5).attr('text-anchor',d.fc>0?'start':'end').attr('font-size','8px').attr('font-family','DM Mono,monospace').attr('fill',col(d)).attr('opacity',0.7).attr('pointer-events','none').text(d.id);
      })
      .on('mousemove',moveTip)
      .on('mouseout',function(){hideTip();labelLayerPV.selectAll('.hover-lbl-pv').remove();})
      .on('click',e=>{e.stopPropagation();if(e.shiftKey)_pvLabel(d);else _broadcastGene(d.id,'protvolcano');});

    // PTM rings — concentric arcs, one per unique PTM type
    const ptmTypes=[...new Set((d.ptms||[]).map(p=>p.type))];
    ptmTypes.forEach((type,ti)=>{
      const r = 5.5 + ti*3.2;
      const ptmCol = PTM_COL[type]||'#8a9ab8';
      g.append('circle').attr('cx',cx).attr('cy',cy).attr('r',r)
        .attr('fill','none').attr('stroke',ptmCol).attr('stroke-width',1.8)
        .attr('stroke-dasharray', type==='Ubiq'?'3,2':type==='Glyco'?'1,2':'none')
        .attr('opacity',0.75).attr('pointer-events','none');
    });
  });

  _registerLiveData('protvolcano', state.data);

  // ── Axes ──
  g.append('g').attr('transform',`translate(0,${ih})`).call(d3.axisBottom(xS).ticks(7)).call(ax);
  g.append('g').call(d3.axisLeft(yS).ticks(5)).call(ax);
  g.append('text').attr('x',iw/2).attr('y',ih+36).attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('log₂(Fold Change)');
  g.append('text').attr('x',-ih/2).attr('y',-40).attr('transform','rotate(-90)').attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('−log₁₀(p-value)');

  // ── Direction legend ──
  [['Up',P()[1]],['Down',P()[0]],['NS','#2a3348']].forEach(([l,c],i)=>{
    g.append('circle').attr('cx',iw+14).attr('cy',8+i*16).attr('r',4).attr('fill',c);
    g.append('text').attr('x',iw+22).attr('y',12+i*16).attr('fill','#7a8aaa').attr('font-size','9px').attr('font-family','DM Mono,monospace').text(l);
  });

  // ── PTM legend ──
  g.append('text').attr('x',iw+8).attr('y',70).attr('font-size','8px').attr('fill','#4a5878').attr('font-family','DM Mono,monospace').text('PTM rings:');
  Object.entries(PTM_COL).forEach(([type,col],i)=>{
    const ly=84+i*16;
    g.append('circle').attr('cx',iw+14).attr('cy',ly).attr('r',5).attr('fill','none').attr('stroke',col).attr('stroke-width',1.8)
      .attr('stroke-dasharray',type==='Ubiq'?'3,2':type==='Glyco'?'1,2':'none');
    g.append('text').attr('x',iw+24).attr('y',ly+4).attr('font-size','8px').attr('fill','#6a7a9a').attr('font-family','DM Mono,monospace').text(type);
  });
}
