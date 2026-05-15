/**
 * OmicLens — plots/manhattan.js
 * Plot renderer for manhattan.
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

export function manhattan(box){
  const W=640,H=290,m={t:18,r:18,b:46,l:46};
  const iw=W-m.l-m.r,ih=H-m.t-m.b;
  const sig=gc('sig')||7.3,ps=gc('ps')||2,nk=(gc('pts')||35)*1000;
  const chrL=[249,243,198,191,182,171,160,146,138,134,135,133,114,107,102,90,83,80,59,63,48,51];
  const tot=chrL.reduce((a,b)=>a+b,0);
  if(!state.data){
    const snps=[];let cum=0;
    const ndSorted=[...ND.GENES].sort((a,b)=>a.chr-b.chr||a.pos-b.pos);
    let ndIdx=0;
    chrL.forEach((len,ci)=>{
      const n=Math.round(nk*len/tot);
      for(let i=0;i<n;i++){
        if(ndIdx<ndSorted.length&&ndSorted[ndIdx].chr===ci+1){
          const g=ndSorted[ndIdx++];
          snps.push({chr:ci+1,pos:g.pos,cumPos:cum+g.pos,lp:g.lp+randn()*0.3,gene:g.id});
        } else {
          let lp=Math.abs(randn())*1.0;
          if(Math.random()<.0005) lp=rnd(sig-.5,sig+1);
          snps.push({chr:ci+1,pos:rnd(0,len),cumPos:cum+rnd(0,len),lp});
        }
      }
      cum+=len;
    });
    state.data={snps,tot};
  }
  const {snps}=state.data;
  const sigS=snps.filter(s=>s.lp>=sig);
  const _snpCount = snps.length < 10000 ? snps.length.toLocaleString() : (snps.length/1000).toFixed(1)+'k';
  const _chrCount = new Set(snps.map(s=>s.chr)).size;
  setStats(_snpCount,sigS.length,_chrCount,d3.max(snps,s=>s.lp).toFixed(1));
  const xS=d3.scaleLinear().domain([0,state.data.tot]).range([0,iw]);
  const yS=d3.scaleLinear().domain([0,d3.max(snps,s=>s.lp)*1.12]).range([ih,0]);
  const svg=d3.select(box).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`).style('flex-shrink','0');
  const g=svg.append('g').attr('transform',`translate(${m.l},${m.t})`);
  let cum2=0;
  chrL.forEach((len,ci)=>{
    g.append('rect').attr('x',xS(cum2)).attr('y',0).attr('width',xS(cum2+len)-xS(cum2)).attr('height',ih).attr('fill',ci%2?'transparent':'rgba(255,255,255,.02)');
    cum2+=len;
  });
  g.append('line').attr('x1',0).attr('x2',iw).attr('y1',yS(sig)).attr('y2',yS(sig)).attr('stroke',P()[1]).attr('stroke-dasharray','4,3').attr('opacity',.8);
  g.append('line').attr('x1',0).attr('x2',iw).attr('y1',yS(5)).attr('y2',yS(5)).attr('stroke',P()[3]).attr('stroke-dasharray','4,3').attr('opacity',.5);
  // label layer for manhattan
  const labelLayerMH = g.append('g').attr('class','pinned-labels-mh');
  const pinnedMH = new Map();
  function _manhLabel(d){
    const key = d.gene || `${d.chr}:${d.pos.toFixed(2)}`;
    const cx=xS(d.cumPos), cy=yS(d.lp);
    if(pinnedMH.has(key)){ pinnedMH.get(key).remove(); pinnedMH.delete(key); return; }
    const lbl=labelLayerMH.append('text').attr('x',cx+3).attr('y',cy-5)
      .attr('text-anchor','start').attr('font-size','8px')
      .attr('font-family','DM Mono,monospace').attr('fill',P()[1])
      .attr('opacity',0.95).attr('pointer-events','none').text(key);
    pinnedMH.set(key, lbl);
  }
  g.selectAll('circle').data(snps).join('circle')
    .attr('cx',d=>xS(d.cumPos)).attr('cy',d=>yS(d.lp))
    .attr('r',d=>d.lp>=sig?ps*1.9:ps)
    .attr('fill',d=>d.lp>=sig?P()[1]:P()[d.chr%2]).attr('opacity',d=>d.lp>=sig?1:.6)
    .attr('cursor','pointer')
    .each(function(d){ if(d.gene) this._linkedName = d.gene; })
    .on('mouseover',function(e,d){
      const key = d.gene || `CHR${d.chr}:${d.pos.toFixed(2)}Mb`;
      showTip(e,`<strong>${d.gene||`CHR${d.chr}:${d.pos.toFixed(2)}Mb`}</strong>${d.gene?`<br>CHR${d.chr} · ${d.pos.toFixed(2)} Mb`:''}<br>−log₁₀p: ${d.lp.toFixed(3)}<br>p = ${Math.pow(10,-d.lp)<0.001?Math.pow(10,-d.lp).toExponential(2):Math.pow(10,-d.lp).toFixed(4)}<br><span style="color:#ffe033;font-size:9px">${d.gene?'🔗 click = link · ':''}shift+click = pin label</span>`);
      if(!pinnedMH.has(d.gene || `${d.chr}:${d.pos.toFixed(2)}`)){
        labelLayerMH.append('text').attr('class','hover-lbl-mh')
          .attr('x',xS(d.cumPos)+3).attr('y',yS(d.lp)-5)
          .attr('text-anchor','start').attr('font-size','8px')
          .attr('font-family','DM Mono,monospace').attr('fill',P()[1])
          .attr('opacity',0.7).attr('pointer-events','none').text(key);
      }
    })
    .on('mousemove',moveTip)
    .on('mouseout',function(){ hideTip(); labelLayerMH.selectAll('.hover-lbl-mh').remove(); })
    .on('click',(e,d)=>{
      e.stopPropagation();
      if(e.shiftKey){ _manhLabel(d); }
      else if(d.gene){ _broadcastGene(d.gene,'manhattan'); }
    });
  _registerLiveData('manhattan', state.data);
  let cumT=0;
  const ticks=chrL.map((len,ci)=>{const mid=cumT+len/2;cumT+=len;return{x:mid,label:ci+1}});
  g.append('g').attr('transform',`translate(0,${ih})`).call(d3.axisBottom(xS).tickValues(ticks.filter((_,i)=>i%2===0).map(t=>t.x)).tickFormat((_,i)=>ticks.filter((_,j)=>j%2===0)[i].label)).call(ax);
  g.append('g').call(d3.axisLeft(yS).ticks(5)).call(ax);
  g.append('text').attr('x',-ih/2).attr('y',-34).attr('transform','rotate(-90)').attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('−log₁₀(p-value)');
  // Zoom/pan: scroll to zoom, drag to pan, double-click to reset
  const _mhZoom = d3.zoom().scaleExtent([1, 50])
    .translateExtent([[0, -m.t], [W, H]])
    .on('zoom', ev => g.attr('transform', `translate(${m.l + ev.transform.x},${m.t + ev.transform.y}) scale(${ev.transform.k})`));
  svg.call(_mhZoom).on('dblclick.zoom', () => svg.transition().duration(400).call(_mhZoom.transform, d3.zoomIdentity));
  svg.append('text').attr('x', W-m.r).attr('y', m.t-4).attr('text-anchor','end')
    .attr('font-size','7px').attr('fill','#2a3a58').attr('font-family','DM Mono,monospace')
    .attr('class','zoom-hint').text('scroll=zoom · drag=pan · dblclick=reset');
}
