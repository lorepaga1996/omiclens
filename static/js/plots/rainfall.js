/**
 * OmicLens — plots/rainfall.js
 * Plot renderer for rainfall.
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

export function rainfall(box){
  const W=640,H=360,m={t:18,r:18,b:86,l:62};
  const iw=W-m.l-m.r,ih=H-m.t-m.b;
  const nm=gc('nm')||400;
  const mtypes=['C>A','C>G','C>T','T>A','T>C','T>G'];
  const mcol=Object.fromEntries(mtypes.map((t,i)=>[t,P()[i%P().length]]));
  if(!state.data||!state.data.muts){
    const muts=[];let prev=0;
    for(let i=0;i<nm;i++){const j=Math.random()<.05?rnd(1,50000):Math.abs(randn())*500000+10000;prev+=j;muts.push({pos:prev,imd:j,t:mtypes[Math.floor(rnd(0,6))]});}
    // kataegis cluster
    let kp=muts[Math.floor(nm*.42)].pos;
    for(let i=0;i<14;i++){kp+=Math.floor(rnd(100,800));muts.push({pos:kp,imd:Math.floor(rnd(100,800)),t:'C>T'});}
    muts.sort((a,b)=>a.pos-b.pos);
    state.data={muts};
  }
  const {muts}=state.data;
  const minI=d3.min(muts,m=>m.imd);

  // ── Kataegis detection: Alexandrov 2013 / Katdetectr standard ──
  // A locus is kataegis if: ≥6 consecutive mutations with mean IMD ≤ 1000 bp
  // We use a sliding window over consecutive mutations
  const KAT_MIN_N = 6;
  const KAT_MAX_IMD = 1000;
  const katLoci = [];
  let wi = 0;
  while(wi < muts.length){
    // try to extend a window starting at wi
    let wj = wi + KAT_MIN_N - 1;
    if(wj >= muts.length){ break; }
    const windowMuts = muts.slice(wi, wj+1);
    const meanIMD = d3.mean(windowMuts, m=>m.imd);
    if(meanIMD <= KAT_MAX_IMD){
      // extend as long as mean IMD stays ≤ threshold
      while(wj+1 < muts.length){
        const ext = muts.slice(wi, wj+2);
        if(d3.mean(ext, m=>m.imd) <= KAT_MAX_IMD) wj++;
        else break;
      }
      katLoci.push({start:wi, end:wj, muts:muts.slice(wi,wj+1)});
      wi = wj + 1; // skip past this locus
    } else {
      wi++;
    }
  }
  // Mark kataegis mutations
  muts.forEach(m=>m.kat=false);
  katLoci.forEach(locus=>locus.muts.forEach(m=>m.kat=true));

  setStats(muts.length, katLoci.length, katLoci.length>0?'YES ⚡':'no', minI.toFixed(0));
  setLabels('Total mutations','Kataegis loci','Kataegis','Min IMD (bp)');

  const xS=d3.scaleLinear().domain([0,muts[muts.length-1].pos]).range([0,iw]);
  const yS=d3.scaleLog().domain([Math.max(1,minI),d3.max(muts,m=>m.imd)]).range([ih,0]);
  const svg=d3.select(box).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  const g=svg.append('g').attr('transform',`translate(${m.l},${m.t})`);

  // Draw kataegis locus rectangles
  katLoci.forEach(locus=>{
    const x1=xS(locus.muts[0].pos), x2=xS(locus.muts[locus.muts.length-1].pos);
    const lw=Math.max(x2-x1, 8);
    g.append('rect').attr('x',x1-3).attr('y',0).attr('width',lw+6).attr('height',ih)
      .attr('fill','rgba(255,190,0,.06)').attr('stroke','rgba(255,190,0,.3)')
      .attr('stroke-width',1).attr('rx',3);
    g.append('text').attr('x',x1+lw/2).attr('y',-5)
      .attr('text-anchor','middle').attr('font-size','8px')
      .attr('font-family','DM Mono,monospace').attr('fill','#ffbe00')
      .text(`⚡ kataegis (n=${locus.muts.length}, IMD≤${KAT_MAX_IMD}bp)`);
  });
  g.selectAll('circle').data(muts).join('circle')
    .attr('cx',d=>xS(d.pos)).attr('cy',d=>yS(Math.max(1,d.imd))).attr('r',d=>d.imd<1000?3.2:1.8)
    .attr('fill',d=>mcol[d.t]).attr('opacity',d=>d.imd<1000?1:.5)
    .on('mouseover',(e,d)=>showTip(e,`<strong>${d.t}</strong>pos: ${fmtPos(d.pos,_rSpan)}<br>IMD: ${d.imd.toLocaleString()} bp`)).on('mousemove',moveTip).on('mouseout',hideTip);
  const _rSpan = muts[muts.length-1].pos;
  g.append('g').attr('transform',`translate(0,${ih})`).call(d3.axisBottom(xS).ticks(5).tickFormat(fmtTick(_rSpan))).call(ax);
  g.append('text').attr('x',iw/2).attr('y',ih+34).attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('Genomic position');
  g.append('g').call(d3.axisLeft(yS).ticks(4,'.0e')).call(ax);
  g.append('text').attr('x',-ih/2).attr('y',-50).attr('transform','rotate(-90)').attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('IMD (log bp)');
  mtypes.forEach((t,i)=>{g.append('circle').attr('cx',i*68+6).attr('cy',ih+64).attr('r',4).attr('fill',mcol[t]);g.append('text').attr('x',i*68+14).attr('y',ih+68).attr('fill','#7a8aaa').attr('font-size','8px').attr('font-family','DM Mono,monospace').text(t);});
}
