/**
 * OmicLens — plots/volcano.js
 * Plot renderer for volcano.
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

export function volcano(box){
  const W=500,H=420,m={t:18,r:70,b:46,l:52};
  const iw=W-m.l-m.r,ih=H-m.t-m.b;
  const fcC=gc('fc')||1,pC=gc('pv')||2,ng=gc('ng')||700;
  if(!state.data){
    const ndG=ND.GENES.map(g=>({id:g.id,fc:g.fc+randn()*0.15,lp:Math.min(g.lp+randn()*0.4,16)}));
    const nBg=Math.max(0,ng-ndG.length);
    const bg=Array.from({length:nBg},(_,i)=>({id:`bg_${i}`,fc:randn()*0.9,lp:Math.abs(randn())*0.8}));
    state.data=[...ndG,...bg];
  }
  const up=state.data.filter(d=>d.fc>=fcC&&d.lp>=pC),dn=state.data.filter(d=>d.fc<=-fcC&&d.lp>=pC),ns=state.data.filter(d=>Math.abs(d.fc)<fcC||d.lp<pC);
  setStats(state.data.length,up.length,dn.length,ns.length);
  const xM=Math.max(Math.abs(d3.min(state.data,d=>d.fc)),Math.abs(d3.max(state.data,d=>d.fc)))*1.12;
  const xS=d3.scaleLinear().domain([-xM,xM]).range([0,iw]);
  const yS=d3.scaleLinear().domain([0,d3.max(state.data,d=>d.lp)*1.1]).range([ih,0]);
  const col=d=>d.fc>=fcC&&d.lp>=pC?P()[1]:d.fc<=-fcC&&d.lp>=pC?P()[0]:'#2a3348';
  const svg=d3.select(box).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  const g=svg.append('g').attr('transform',`translate(${m.l},${m.t})`);
  [fcC,-fcC].forEach(x=>g.append('line').attr('x1',xS(x)).attr('x2',xS(x)).attr('y1',0).attr('y2',ih).attr('stroke','#2a3348').attr('stroke-dasharray','4,3'));
  g.append('line').attr('x1',0).attr('x2',iw).attr('y1',yS(pC)).attr('y2',yS(pC)).attr('stroke','#2a3348').attr('stroke-dasharray','4,3');
  // label layer (pinned labels go here, above circles)
  const labelLayerV = g.append('g').attr('class','pinned-labels');
  const pinnedV = new Map(); // id → label element
  function _volcanoLabel(d, cx, cy){
    if(pinnedV.has(d.id)){ pinnedV.get(d.id).remove(); pinnedV.delete(d.id); return; }
    const anchor = d.fc > 0 ? 'start' : 'end';
    const dx = d.fc > 0 ? 5 : -5;
    const lbl = labelLayerV.append('text')
      .attr('x', cx + dx).attr('y', cy - 5)
      .attr('text-anchor', anchor).attr('font-size','8px')
      .attr('font-family','DM Mono,monospace').attr('fill', col(d))
      .attr('opacity', 0.95).attr('pointer-events','none')
      .text(d.id);
    pinnedV.set(d.id, lbl);
  }
  g.selectAll('circle').data(state.data).join('circle')
    .attr('cx',d=>xS(d.fc)).attr('cy',d=>yS(d.lp)).attr('r',2.5).attr('fill',col)
    .attr('opacity',d=>Math.abs(d.fc)>fcC&&d.lp>pC?.9:.35)
    .attr('cursor','pointer')
    .each(function(d){ this._linkedName = d.id; })
    .on('mouseover',function(e,d){
      showTip(e,`<strong>${d.id}</strong>log₂FC: ${d.fc.toFixed(3)}<br>−log₁₀p: ${d.lp.toFixed(3)}<br><span style="color:#ffe033;font-size:9px">🔗 click = link · shift+click = pin label</span>`);
      if(!pinnedV.has(d.id)){
        const cx=xS(d.fc), cy=yS(d.lp);
        const hover = labelLayerV.append('text').attr('class','hover-lbl-v')
          .attr('x',cx+(d.fc>0?5:-5)).attr('y',cy-5)
          .attr('text-anchor',d.fc>0?'start':'end').attr('font-size','8px')
          .attr('font-family','DM Mono,monospace').attr('fill',col(d))
          .attr('opacity',0.7).attr('pointer-events','none').text(d.id);
      }
    })
    .on('mousemove',moveTip)
    .on('mouseout',function(){ hideTip(); labelLayerV.selectAll('.hover-lbl-v').remove(); })
    .on('click',(e,d)=>{
      e.stopPropagation();
      if(e.shiftKey){ _volcanoLabel(d, xS(d.fc), yS(d.lp)); }
      else { _broadcastGene(d.id,'volcano'); }
    });
  _registerLiveData('volcano', state.data);
  g.append('g').attr('transform',`translate(0,${ih})`).call(d3.axisBottom(xS).ticks(7)).call(ax);
  g.append('g').call(d3.axisLeft(yS).ticks(5)).call(ax);
  g.append('text').attr('x',iw/2).attr('y',ih+36).attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('log₂(Fold Change)');
  g.append('text').attr('x',-ih/2).attr('y',-40).attr('transform','rotate(-90)').attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('−log₁₀(p-value)');
  [['Up',P()[1]],['Down',P()[0]],['NS','#2a3348']].forEach(([l,c],i)=>{
    g.append('circle').attr('cx',iw+14).attr('cy',8+i*16).attr('r',4).attr('fill',c);
    g.append('text').attr('x',iw+22).attr('y',12+i*16).attr('fill','#7a8aaa').attr('font-size','9px').attr('font-family','DM Mono,monospace').text(l);
  });
  // Zoom/pan
  const _volZoom = d3.zoom().scaleExtent([1, 30])
    .on('zoom', ev => g.attr('transform', `translate(${m.l + ev.transform.x},${m.t + ev.transform.y}) scale(${ev.transform.k})`));
  svg.call(_volZoom).on('dblclick.zoom', () => svg.transition().duration(400).call(_volZoom.transform, d3.zoomIdentity));
  svg.append('text').attr('x', W-m.r+50).attr('y', m.t-4).attr('text-anchor','end')
    .attr('font-size','7px').attr('fill','#2a3a58').attr('font-family','DM Mono,monospace')
    .attr('class','zoom-hint').text('scroll=zoom · dblclick=reset');
}
