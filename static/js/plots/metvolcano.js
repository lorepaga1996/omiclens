/**
 * OmicLens — plots/metvolcano.js
 * Plot renderer for metvolcano.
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

export function metvolcano(box){
  const W=520,H=460,m={t:28,r:80,b:46,l:54};
  const iw=W-m.l-m.r, ih=H-m.t-m.b;
  const nm=Math.round(gc('nm')||200);
  const fcCut=(gc('fc')||2)*0.5, pvCut=gc('pv')||2;

  if(!state.data||!state.data[0]?.fc){
    const ndM=ND.METABOLITES.map(m=>({name:m.name,fc:m.fc+randn()*0.12,lp:m.lp+randn()*0.3,vip:Math.max(0,m.vip+randn()*0.1)}));
    const nBg=Math.max(0,nm-ndM.length);
    const bg=Array.from({length:nBg},(_,i)=>({name:`met_${i}`,fc:randn()*0.7,lp:Math.abs(randn())*0.9,vip:rnd(0,0.8)}));
    state.data=[...ndM,...bg];
  }

  const sig=d=>Math.abs(d.fc)>=fcCut && d.lp>=pvCut;
  const up=state.data.filter(d=>sig(d)&&d.fc>0), dn=state.data.filter(d=>sig(d)&&d.fc<0);
  const vipSig=state.data.filter(d=>d.vip>=1);
  setStats(state.data.length, up.length, dn.length, vipSig.length);
  setLabels('Metaboliti','↑ Up','↓ Down','VIP ≥ 1');

  const xExt=d3.extent(state.data,d=>d.fc); const xPad=0.5;
  const xS=d3.scaleLinear().domain([xExt[0]-xPad,xExt[1]+xPad]).range([0,iw]);
  const yS=d3.scaleLinear().domain([0,d3.max(state.data,d=>d.lp)*1.05]).range([ih,0]);

  const svg=d3.select(box).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  const g=svg.append('g').attr('transform',`translate(${m.l},${m.t})`);

  // threshold lines
  [-fcCut,fcCut].forEach(v=>{
    g.append('line').attr('x1',xS(v)).attr('x2',xS(v)).attr('y1',0).attr('y2',ih)
      .attr('stroke','#2a3a5a').attr('stroke-width',1).attr('stroke-dasharray','4,5');
  });
  g.append('line').attr('x1',0).attr('x2',iw).attr('y1',yS(pvCut)).attr('y2',yS(pvCut))
    .attr('stroke','#2a3a5a').attr('stroke-width',1).attr('stroke-dasharray','4,5');

  // label layer for metvolcano
  const labelLayerMV = g.append('g').attr('class','pinned-labels-mv');
  const pinnedMV = new Map();
  function _metLabel(d){
    const cx=xS(d.fc), cy=yS(d.lp);
    const anchor=d.fc>0?'start':'end', dx=d.fc>0?5:-5;
    const col=sig(d)?(d.fc>0?P()[1]:P()[0]):'#c8d8f0';
    if(pinnedMV.has(d.name)){ pinnedMV.get(d.name).remove(); pinnedMV.delete(d.name); return; }
    const lbl=labelLayerMV.append('text').attr('x',cx+dx).attr('y',cy-5)
      .attr('text-anchor',anchor).attr('font-size','8px')
      .attr('font-family','DM Mono,monospace').attr('fill',col)
      .attr('opacity',0.95).attr('pointer-events','none').text(d.name);
    pinnedMV.set(d.name, lbl);
  }

  // points
  state.data.forEach(d=>{
    const isSig=sig(d);
    const col=isSig?(d.fc>0?P()[1]:P()[0]):'#2a3a5a';
    const r=d.vip>=1?4.5:2.8;
    const circ = g.append('circle').attr('cx',xS(d.fc)).attr('cy',yS(d.lp)).attr('r',r)
      .attr('fill',col).attr('opacity',isSig?0.88:0.35)
      .attr('stroke',d.vip>=1?'#fff':'none').attr('stroke-width',0.5)
      .attr('cursor','pointer')
      .on('mouseover',function(e){
        showTip(e,`<strong>${d.name}</strong>log₂FC: ${d.fc.toFixed(2)}<br>−log₁₀p: ${d.lp.toFixed(2)}<br>VIP: ${d.vip.toFixed(2)}<br><span style="color:#ffe033;font-size:9px">🔗 click = link · shift+click = pin label</span>`);
        if(!pinnedMV.has(d.name)){
          labelLayerMV.append('text').attr('class','hover-lbl-mv')
            .attr('x',xS(d.fc)+(d.fc>0?5:-5)).attr('y',yS(d.lp)-5)
            .attr('text-anchor',d.fc>0?'start':'end').attr('font-size','8px')
            .attr('font-family','DM Mono,monospace').attr('fill',col)
            .attr('opacity',0.7).attr('pointer-events','none').text(d.name);
        }
      })
      .on('mousemove',moveTip)
      .on('mouseout',function(){ hideTip(); labelLayerMV.selectAll('.hover-lbl-mv').remove(); })
      .on('click',(e)=>{
        e.stopPropagation();
        if(e.shiftKey){ _metLabel(d); }
        else { _broadcastGene(d.name,'metvolcano'); }
      });
    circ.node()._linkedName = d.name;      // match by metabolite name
    if (d.gene) circ.node()._linkedGene = d.gene.toLowerCase();  // match by gene too
  });
  _registerLiveData('metvolcano', state.data);



  // axes
  g.append('g').attr('transform',`translate(0,${ih})`).call(d3.axisBottom(xS).ticks(7))
    .call(a=>{a.select('.domain').attr('stroke','#1e2d4a');a.selectAll('text').attr('fill','#5a6a8a').attr('font-size','9px').attr('font-family','DM Mono,monospace');a.selectAll('.tick line').attr('stroke','#1e2d4a');});
  g.append('g').call(d3.axisLeft(yS).ticks(5))
    .call(a=>{a.select('.domain').attr('stroke','#1e2d4a');a.selectAll('text').attr('fill','#5a6a8a').attr('font-size','9px').attr('font-family','DM Mono,monospace');a.selectAll('.tick line').attr('stroke','#1e2d4a');});
  g.append('text').attr('x',iw/2).attr('y',ih+36).attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('log₂(Fold Change)');
  g.append('text').attr('x',-ih/2).attr('y',-42).attr('transform','rotate(-90)').attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('−log₁₀(p-value)');

  // Zoom/pan
  const _metZoom = d3.zoom().scaleExtent([1, 30])
    .on('zoom', ev => g.attr('transform', `translate(${m.l + ev.transform.x},${m.t + ev.transform.y}) scale(${ev.transform.k})`));
  svg.call(_metZoom).on('dblclick.zoom', () => svg.transition().duration(400).call(_metZoom.transform, d3.zoomIdentity));
  // legend top-right outside plot
  [[P()[1],'Up'],[P()[0],'Down'],['#888','VIP'],['#2a3a5a','NS']].forEach(([c,l],i)=>{
    g.append('circle').attr('cx',iw+14).attr('cy',8+i*18).attr('r',5).attr('fill',c).attr('opacity',0.9);
    g.append('text').attr('x',iw+23).attr('y',12+i*18).attr('font-size','9px').attr('fill','#7a8aaa').attr('font-family','DM Mono,monospace').text(l);
  });
}
