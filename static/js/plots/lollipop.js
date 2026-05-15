/**
 * OmicLens — plots/lollipop.js
 * Plot renderer for lollipop.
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

export function lollipop(box){
  const nm=gc('nm')||60, pl=gc('pl')||600;
  const W=640, H=320, m={t:22,r:18,b:72,l:46};
  const iw=W-m.l-m.r, ih=H-m.t-m.b;
  const DOMAIN_BAR_H=20, DOMAIN_BAR_Y=ih-DOMAIN_BAR_H;
  const mtypes=['Missense','Nonsense','Frameshift','Splice','InFrame'];
  const mcol={Missense:P()[0],Nonsense:P()[1],Frameshift:P()[2],Splice:P()[3],InFrame:P()[4]};

  // state.data can be: array (legacy demo) or {muts,doms} (from CSV)
  if(!state.data||(!Array.isArray(state.data)&&!state.data.muts)){
    // LRRK2 mutations — the most common PD kinase gene (2527 aa)
    const hotspots=[
      {pos:1441,count:12,type:'Missense',gene:'LRRK2'}, // R1441G/C
      {pos:1514,count: 8,type:'Missense',gene:'LRRK2'}, // R1514Q
      {pos:1906,count:18,type:'Missense',gene:'LRRK2'}, // Y1906C
      {pos:2019,count:31,type:'Missense',gene:'LRRK2'}, // G2019S — most common PD mutation
      {pos:2143,count: 9,type:'Missense',gene:'LRRK2'}, // I2143V
      {pos:2385,count: 7,type:'Missense',gene:'LRRK2'}, // G2385R
      {pos: 100,count: 4,type:'Splice',  gene:'LRRK2'},
      {pos: 993,count: 5,type:'Nonsense',gene:'LRRK2'},
    ];
    const bg=Array.from({length:nm-hotspots.length},()=>({
      pos:Math.floor(rnd(1,pl)),count:Math.floor(Math.abs(randn())*1.5)+1,
      type:mtypes[Math.floor(rnd(0,5))],gene:'LRRK2',
    }));
    const doms=[
      {s:1,   e:650,  n:'ARM'},
      {s:651, e:1300, n:'ANK'},
      {s:1301,e:1519, n:'LRR'},
      {s:1520,e:1848, n:'ROC-COR'},
      {s:1849,e:2142, n:'Kinase'},
      {s:2143,e:2527, n:'WD40'},
    ];
    state.data={muts:[...hotspots,...bg], doms};
  }
  // normalise: if state.data is still a plain array (old demo), wrap it
  if(Array.isArray(state.data)) state.data={muts:state.data, doms:[]};

  const {muts, doms} = state.data;
  const protLen = doms.length ? Math.max(pl, d3.max(doms,d=>d.e)||0) : pl;
  const hot=muts.filter(d=>d.count>=4);
  setStats(muts.length, hot.length, doms.length, d3.max(muts,d=>d.count));
  setLabels('Mutations','Hotspot (≥4)','Domains','Max freq');

  const xS=d3.scaleLinear().domain([1,protLen]).range([0,iw]);
  const yS=d3.scaleLinear().domain([0,d3.max(muts,d=>d.count)+1]).range([DOMAIN_BAR_Y-4,0]);

  const svg=d3.select(box).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  const g=svg.append('g').attr('transform',`translate(${m.l},${m.t})`);

  // ── Protein backbone ──
  g.append('rect').attr('x',0).attr('y',DOMAIN_BAR_Y).attr('width',iw).attr('height',DOMAIN_BAR_H)
    .attr('fill','#1a2235').attr('rx',4);
  g.append('line').attr('x1',0).attr('x2',iw)
    .attr('y1',DOMAIN_BAR_Y+DOMAIN_BAR_H/2).attr('y2',DOMAIN_BAR_Y+DOMAIN_BAR_H/2)
    .attr('stroke','#2a3a5a').attr('stroke-width',2);

  // ── Protein domains (from user state.data or empty) ──
  doms.forEach((d,i)=>{
    const col=P()[i%P().length];
    const x=xS(d.s), w=Math.max(xS(d.e)-xS(d.s),4);
    g.append('rect').attr('x',x).attr('y',DOMAIN_BAR_Y).attr('width',w).attr('height',DOMAIN_BAR_H)
      .attr('fill',col).attr('opacity',0.75).attr('rx',3)
      .on('mouseover',e=>showTip(e,`<strong>${d.n}</strong>aa ${d.s}–${d.e}<br>length: ${d.e-d.s} aa`))
      .on('mousemove',moveTip).on('mouseout',hideTip);
    // Label if wide enough
    if(w>28){
      g.append('text').attr('x',x+w/2).attr('y',DOMAIN_BAR_Y+DOMAIN_BAR_H/2+1)
        .attr('text-anchor','middle').attr('dominant-baseline','middle')
        .attr('font-size','8px').attr('font-family','DM Mono,monospace')
        .attr('fill','#fff').attr('font-weight','600')
        .attr('pointer-events','none')
        .text(w>50?d.n:d.n.substring(0,Math.floor(w/7)));
    }
  });
  if(doms.length===0){
    g.append('text').attr('x',iw/2).attr('y',DOMAIN_BAR_Y+DOMAIN_BAR_H/2+1)
      .attr('text-anchor','middle').attr('dominant-baseline','middle')
      .attr('font-size','8px').attr('font-family','DM Mono,monospace')
      .attr('fill','#3a4a6a').attr('font-style','italic')
      .text('no domains — add domain_name, domain_start, domain_end to CSV');
  }

  // ── Lollipops ──
  muts.forEach(d=>{
    const x=xS(d.pos), y=yS(d.count), yb=DOMAIN_BAR_Y;
    const col=mcol[d.type]||P()[0];
    const hasGene = !!(d.gene);
    g.append('line').attr('x1',x).attr('x2',x).attr('y1',yb).attr('y2',y)
      .attr('stroke',col).attr('stroke-width',1).attr('opacity',0.5);
    const circ = g.append('circle').attr('cx',x).attr('cy',y).attr('r',2.2+d.count*0.45)
      .attr('fill',col).attr('opacity',0.9)
      .attr('cursor', hasGene ? 'pointer' : 'default')
      .on('mouseover',e=>showTip(e,`<strong>${d.type}</strong>${d.gene?`<br>Gene: ${d.gene}`:''}<br>pos: ${d.pos} aa<br>count: ${d.count}${hasGene?'<br><span style="color:#ffe033;font-size:9px">🔗 click to link</span>':''}`))
      .on('mousemove',moveTip).on('mouseout',hideTip);
    if (hasGene) {
      circ.node()._linkedName = d.gene;
      circ.on('click',(e)=>{ e.stopPropagation(); _broadcastGene(d.gene,'lollipop'); });
    }
  });
  _registerLiveData('lollipop', state.data);

  // ── Y axis ──
  g.append('g').call(d3.axisLeft(yS).ticks(4)).call(ax);
  g.append('text').attr('x',-ih/2).attr('y',-34).attr('transform','rotate(-90)')
    .attr('text-anchor','middle').attr('fill','#4a5878')
    .attr('font-size','9px').attr('font-family','DM Mono,monospace').text('Count');

  // ── X axis with position ticks ──
  const xAxis=d3.axisBottom(xS)
    .ticks(Math.min(12, Math.floor(protLen/50)))
    .tickFormat(d=>`${d}`);
  g.append('g').attr('transform',`translate(0,${DOMAIN_BAR_Y+DOMAIN_BAR_H})`)
    .call(xAxis)
    .call(ax2=>{
      ax2.select('.domain').attr('stroke','#2a3a5a');
      ax2.selectAll('.tick line').attr('stroke','#2a3a5a').attr('y2',4);
      ax2.selectAll('.tick text')
        .attr('fill','#5a6a8a').attr('font-size','8px')
        .attr('font-family','DM Mono,monospace').attr('dy','1.2em');
    });
  g.append('text').attr('x',iw/2).attr('y',DOMAIN_BAR_Y+DOMAIN_BAR_H+32)
    .attr('text-anchor','middle').attr('fill','#4a5878')
    .attr('font-size','9px').attr('font-family','DM Mono,monospace').text('Position (aa)');

  // ── Legend (mutation types) ──
  const usedTypes=[...new Set(muts.map(d=>d.type))];
  usedTypes.forEach((t,i)=>{
    const lx=i*(iw/Math.max(usedTypes.length,1));
    g.append('circle').attr('cx',lx+5).attr('cy',DOMAIN_BAR_Y+DOMAIN_BAR_H+50).attr('r',5).attr('fill',mcol[t]||P()[i]);
    g.append('text').attr('x',lx+14).attr('y',DOMAIN_BAR_Y+DOMAIN_BAR_H+54)
      .attr('fill','#7a8aaa').attr('font-size','8px').attr('font-family','DM Mono,monospace').text(t);
  });
}
