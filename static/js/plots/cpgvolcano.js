/**
 * OmicLens — plots/cpgvolcano.js
 * Plot renderer for cpgvolcano.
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

export function cpgvolcano(box){
  const W=520,H=460,m={t:28,r:100,b:46,l:54};
  const iw=W-m.l-m.r, ih=H-m.t-m.b;
  const nc=Math.round(gc('nc')||500);
  const dbCut=(gc('db')||4)*0.05, pvCut=gc('pv')||2;

  if(!state.data||!state.data[0]?.db){
    const ndP=ND.GENES.map(g=>({
      probe:`cg${String(Math.floor(Math.random()*99999999)).padStart(8,'0')}`,
      gene:g.id, db:g.cpgDb+randn()*0.03, lp:g.cpgLp+randn()*0.3,
    }));
    const nBg=Math.max(0,nc-ndP.length);
    const bg=Array.from({length:nBg},()=>({
      probe:`cg${String(Math.floor(Math.random()*99999999)).padStart(8,'0')}`,
      db:randn()*0.08, lp:Math.abs(randn())*1.0,
    }));
    state.data=[...ndP,...bg];
  }

  const sig  = d => Math.abs(d.db)>=dbCut && d.lp>=pvCut;
  const hyper= state.data.filter(d=>sig(d)&&d.db>0);
  const hypo = state.data.filter(d=>sig(d)&&d.db<0);
  setStats(state.data.length, hyper.length, hypo.length, state.data.filter(sig).length);
  setLabels('Total CpGs','↑ Hyper','↓ Hypo','Sig. total');

  const xExt=d3.extent(state.data,d=>d.db); const xPad=0.04;
  const xS=d3.scaleLinear().domain([xExt[0]-xPad,xExt[1]+xPad]).range([0,iw]);
  const yS=d3.scaleLinear().domain([0,d3.max(state.data,d=>d.lp)*1.05]).range([ih,0]);

  const svg=d3.select(box).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  const g=svg.append('g').attr('transform',`translate(${m.l},${m.t})`);

  // threshold lines
  [-dbCut,dbCut].forEach(v=>{
    g.append('line').attr('x1',xS(v)).attr('x2',xS(v)).attr('y1',0).attr('y2',ih)
      .attr('stroke','#2a3a5a').attr('stroke-width',1).attr('stroke-dasharray','4,5');
  });
  g.append('line').attr('x1',0).attr('x2',iw).attr('y1',yS(pvCut)).attr('y2',yS(pvCut))
    .attr('stroke','#2a3a5a').attr('stroke-width',1).attr('stroke-dasharray','4,5');

  // label layer for cpgvolcano
  const labelLayerCPG = g.append('g').attr('class','pinned-labels-cpg');
  const pinnedCPG = new Map();
  function _cpgLabel(d){
    const labelKey = d.gene || d.probe;
    const cx=xS(d.db), cy=yS(d.lp);
    const anchor=d.db>0?'start':'end', dx=d.db>0?5:-5;
    const col=sig(d)?(d.db>0?P()[0]:P()[1]):'#7a8aaa';
    if(pinnedCPG.has(labelKey)){ pinnedCPG.get(labelKey).remove(); pinnedCPG.delete(labelKey); return; }
    const lbl=labelLayerCPG.append('text').attr('x',cx+dx).attr('y',cy-5)
      .attr('text-anchor',anchor).attr('font-size','8px')
      .attr('font-family','DM Mono,monospace').attr('fill',col)
      .attr('opacity',0.95).attr('pointer-events','none').text(labelKey);
    pinnedCPG.set(labelKey, lbl);
  }

  // points
  state.data.forEach(d=>{
    const isSig=sig(d);
    const col=isSig?(d.db>0?P()[0]:P()[1]):'#2a3a5a';
    const hasGene = !!(d.gene);
    const labelKey = d.gene || d.probe;
    const circle = g.append('circle').attr('cx',xS(d.db)).attr('cy',yS(d.lp)).attr('r',isSig?3:1.8)
      .attr('fill',col).attr('opacity',isSig?0.85:0.3)
      .attr('cursor', 'pointer')
      .on('mouseover',function(e){
        showTip(e,`<strong>${d.probe}</strong>${d.gene?`<br>Gene: ${d.gene}`:''}<br>Δβ: ${d.db.toFixed(3)}<br>−log₁₀p: ${d.lp.toFixed(2)}<br><span style="color:#ffe033;font-size:9px">${hasGene?'🔗 click = link · ':''}shift+click = pin label</span>`);
        if(!pinnedCPG.has(labelKey)){
          labelLayerCPG.append('text').attr('class','hover-lbl-cpg')
            .attr('x',xS(d.db)+(d.db>0?5:-5)).attr('y',yS(d.lp)-5)
            .attr('text-anchor',d.db>0?'start':'end').attr('font-size','8px')
            .attr('font-family','DM Mono,monospace').attr('fill',col)
            .attr('opacity',0.7).attr('pointer-events','none').text(labelKey);
        }
      })
      .on('mousemove',moveTip)
      .on('mouseout',function(){ hideTip(); labelLayerCPG.selectAll('.hover-lbl-cpg').remove(); })
      .on('click',(e)=>{
        e.stopPropagation();
        if(e.shiftKey){ _cpgLabel(d); }
        else if(hasGene){ _broadcastGene(d.gene,'cpgvolcano'); }
      });
    if (hasGene) {
      circle.node()._linkedName = d.gene;
    }
  });
  _registerLiveData('cpgvolcano', state.data);

  // axes
  g.append('g').attr('transform',`translate(0,${ih})`).call(d3.axisBottom(xS).ticks(7))
    .call(a=>{a.select('.domain').attr('stroke','#1e2d4a');a.selectAll('text').attr('fill','#5a6a8a').attr('font-size','9px').attr('font-family','DM Mono,monospace');a.selectAll('.tick line').attr('stroke','#1e2d4a');});
  g.append('g').call(d3.axisLeft(yS).ticks(5))
    .call(a=>{a.select('.domain').attr('stroke','#1e2d4a');a.selectAll('text').attr('fill','#5a6a8a').attr('font-size','9px').attr('font-family','DM Mono,monospace');a.selectAll('.tick line').attr('stroke','#1e2d4a');});
  g.append('text').attr('x',iw/2).attr('y',ih+36).attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('Δβ');
  g.append('text').attr('x',-ih/2).attr('y',-42).attr('transform','rotate(-90)').attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('−log₁₀(p-value)');

  // legend top-right outside plot
  [[P()[0],'HyperMeth'],[P()[1],'HypoMeth'],['#3a4a6a','NS']].forEach(([c,l],i)=>{
    g.append('circle').attr('cx',iw+14).attr('cy',8+i*18).attr('r',5).attr('fill',c).attr('opacity',0.9);
    g.append('text').attr('x',iw+23).attr('y',12+i*18).attr('font-size','9px').attr('fill','#7a8aaa').attr('font-family','DM Mono,monospace').text(l);
  });
  // Zoom/pan
  const _cpgZoom = d3.zoom().scaleExtent([1, 30])
    .on('zoom', ev => g.attr('transform', `translate(${m.l + ev.transform.x},${m.t + ev.transform.y}) scale(${ev.transform.k})`));
  svg.call(_cpgZoom).on('dblclick.zoom', () => svg.transition().duration(400).call(_cpgZoom.transform, d3.zoomIdentity));
  svg.append('text').attr('x', W-4).attr('y', m.t-4).attr('text-anchor','end')
    .attr('font-size','7px').attr('fill','#2a3a58').attr('font-family','DM Mono,monospace')
    .attr('class','zoom-hint').text('scroll=zoom · dblclick=reset');
}
