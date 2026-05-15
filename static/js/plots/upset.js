/**
 * OmicLens — plots/upset.js
 * Plot renderer for upset.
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

export function upset(box){
  const W=580, H=480;
  const nsnp  = Math.round(gc('nsnp')||80);
  const ncpg  = Math.round(gc('ncpg')||120);
  const ndeg  = Math.round(gc('ndeg')||60);
  const novlp = (gc('novlp')||20)/100; // overlap fraction

  // set colors — fixed semantic palette
  const SET_COLORS = {snp:'#ffe033', cpg:'#00d4ff', deg:'#39ff14'};
  const SET_LABELS = {snp:'SNP sig.', cpg:'CpG sig.', deg:'DEG sig.'};
  const SETS = ['snp','cpg','deg'];

  if(!state.data){
    // generate demo: three pools with controlled overlap
    const mkIds = (prefix,n)=>Array.from({length:n},(_,i)=>`${prefix}_${i}`);
    const snpAll = mkIds('rs',nsnp), cpgAll = mkIds('cg',ncpg), degAll = mkIds('g',ndeg);
    // shared elements between sets
    const nSC = Math.round(Math.min(nsnp,ncpg)*novlp*0.5);
    const nSD = Math.round(Math.min(nsnp,ndeg)*novlp*0.4);
    const nCD = Math.round(Math.min(ncpg,ndeg)*novlp*0.6);
    const nSCD= Math.round(Math.min(nsnp,ncpg,ndeg)*novlp*0.2);
    const shared_sc = snpAll.slice(0,nSC).map((_,i)=>`shared_sc_${i}`);
    const shared_sd = snpAll.slice(nSC,nSC+nSD).map((_,i)=>`shared_sd_${i}`);
    const shared_cd = cpgAll.slice(0,nCD).map((_,i)=>`shared_cd_${i}`);
    const shared_scd= Array.from({length:nSCD},(_,i)=>`shared_scd_${i}`);
    const snp=[...snpAll,...shared_sc,...shared_sd,...shared_scd];
    const cpg=[...cpgAll,...shared_sc,...shared_cd,...shared_scd];
    const deg=[...degAll,...shared_sd,...shared_cd,...shared_scd];
    state.data={snp:[...new Set(snp)], cpg:[...new Set(cpg)], deg:[...new Set(deg)]};
  }

  // ── Compute all 7 non-empty intersections of 3 sets ──
  const snpS=new Set(state.data.snp), cpgS=new Set(state.data.cpg), degS=new Set(state.data.deg);
  const allIds=new Set([...snpS,...cpgS,...degS]);
  // membership per element
  const membership={};
  allIds.forEach(id=>{
    membership[id]=[snpS.has(id)?1:0, cpgS.has(id)?1:0, degS.has(id)?1:0];
  });
  // enumerate all 7 intersection combos (exclude 000)
  const combos=[
    [1,0,0],[0,1,0],[0,0,1],
    [1,1,0],[1,0,1],[0,1,1],
    [1,1,1]
  ];
  const intersections = combos.map(mask=>{
    const count=[...allIds].filter(id=>{
      const m=membership[id];
      return mask.every((v,i)=>v===m[i]);
    }).length;
    return{mask, count};
  }).filter(d=>d.count>0).sort((a,b)=>b.count-a.count);

  const setSizes={snp:snpS.size, cpg:cpgS.size, deg:degS.size};

  // update stats panel
  const triple=intersections.find(d=>d.mask.every(v=>v===1));
  const onlySnp=intersections.find(d=>d.mask[0]===1&&d.mask[1]===0&&d.mask[2]===0);
  setStats(SETS.length, intersections.length, onlySnp?onlySnp.count:0, triple?triple.count:0);
  setLabels('Sets', 'Intersections', 'SNP only', '3-layer overlap');

  // ── Layout constants ──
  const MARGIN={top:30, right:20, bottom:10, left:20};
  const SET_BAR_W = 110;   // left panel width
  const DOT_AREA_H = 120;  // bottom matrix area height
  const BAR_AREA_H = H - MARGIN.top - MARGIN.bottom - DOT_AREA_H - 20;
  const MAIN_W = W - MARGIN.left - MARGIN.right - SET_BAR_W - 10;
  const nCols = intersections.length;
  const colW = Math.max(32, Math.min(52, MAIN_W / nCols));
  const totalMainW = colW * nCols;

  const svg = d3.select(box).append('svg')
    .attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  const g = svg.append('g').attr('transform',`translate(${MARGIN.left},${MARGIN.top})`);

  // ── 1. Top intersection bar chart ──
  const maxCount = d3.max(intersections, d=>d.count)||1;
  const yBar = d3.scaleLinear().domain([0,maxCount]).range([BAR_AREA_H,0]);
  const barG = g.append('g').attr('transform',`translate(${SET_BAR_W+10},0)`);

  // y-axis
  barG.append('g').call(d3.axisLeft(yBar).ticks(4).tickSize(-totalMainW))
    .call(ax=>{
      ax.select('.domain').remove();
      ax.selectAll('.tick line').attr('stroke','#1e2a40').attr('stroke-dasharray','3,4');
      ax.selectAll('.tick text').attr('fill','#5a6a8a').attr('font-size','9px').attr('font-family','DM Mono,monospace');
    });

  // y label
  barG.append('text').attr('x',-BAR_AREA_H/2).attr('y',-28)
    .attr('transform','rotate(-90)').attr('text-anchor','middle')
    .attr('font-size','9px').attr('fill','#5a6a8a').attr('font-family','DM Mono,monospace')
    .text('Intersection size');

  intersections.forEach((d,i)=>{
    const x = i*colW + colW/2;
    const barH = BAR_AREA_H - yBar(d.count);
    // determine bar color: single-set → set color; multi-set → accent
    let barCol = '#4d9fff';
    const activeSets = SETS.filter((_,si)=>d.mask[si]===1);
    if(activeSets.length===1) barCol = SET_COLORS[activeSets[0]];

    barG.append('rect')
      .attr('x', x - colW*0.3).attr('y', yBar(d.count))
      .attr('width', colW*0.6).attr('height', barH)
      .attr('fill', barCol).attr('rx', 3).attr('opacity', 0.85)
      .on('mouseover', ev=>{
        const names=activeSets.map(s=>SET_LABELS[s]).join(' ∩ ');
        showTip(ev,`<strong>${names}</strong><br>n = ${d.count.toLocaleString()}`);
      })
      .on('mousemove',moveTip).on('mouseout',hideTip);

    // count label
    barG.append('text').attr('x',x).attr('y',yBar(d.count)-4)
      .attr('text-anchor','middle').attr('font-size','8px')
      .attr('font-family','DM Mono,monospace').attr('fill','#8a9ab8')
      .text(d.count);
  });

  // ── 2. Dot matrix (bottom) ──
  const matG = barG.append('g').attr('transform',`translate(0,${BAR_AREA_H+20})`);
  const rowH = DOT_AREA_H / SETS.length;

  SETS.forEach((set,si)=>{
    const y = si*rowH + rowH/2;
    // set label (left)
    matG.append('text').attr('x',-8).attr('y',y)
      .attr('text-anchor','end').attr('dominant-baseline','middle')
      .attr('font-size','10px').attr('font-family','DM Mono,monospace')
      .attr('fill',SET_COLORS[set]).text(SET_LABELS[set]);

    // connector track line
    matG.append('line')
      .attr('x1',0).attr('x2',totalMainW)
      .attr('y1',y).attr('y2',y)
      .attr('stroke','#1a2235').attr('stroke-width',1);

    intersections.forEach((d,ci)=>{
      const x = ci*colW + colW/2;
      const active = d.mask[si]===1;
      matG.append('circle')
        .attr('cx',x).attr('cy',y).attr('r', active?7:5)
        .attr('fill', active ? SET_COLORS[set] : '#1a2540')
        .attr('stroke', active ? '#fff' : '#2a3550')
        .attr('stroke-width', active ? 0.5 : 0.3)
        .attr('opacity', active ? 1 : 0.4);
    });

    // draw vertical connector lines between active dots in each col
    intersections.forEach((d,ci)=>{
      const active=SETS.map((_,si2)=>d.mask[si2]===1);
      if(!active[si]) return;
      const x=ci*colW+colW/2;
      const firstActive=active.findIndex(v=>v);
      const lastActive=active.map((v,i)=>v?i:-1).filter(v=>v>=0).slice(-1)[0];
      if(si===firstActive && lastActive>firstActive){
        matG.append('line')
          .attr('x1',x).attr('x2',x)
          .attr('y1',firstActive*rowH+rowH/2)
          .attr('y2',lastActive*rowH+rowH/2)
          .attr('stroke','#4d9fff').attr('stroke-width',2.5).attr('opacity',0.7);
      }
    });
  });

  // ── 3. Left set-size bar chart ──
  const maxSetSize = Math.max(...Object.values(setSizes));
  const xSet = d3.scaleLinear().domain([0,maxSetSize]).range([SET_BAR_W,0]);
  const setBarG = g.append('g').attr('transform',`translate(0,${BAR_AREA_H+20})`);

  SETS.forEach((set,si)=>{
    const y = si*rowH;
    const bw = xSet(0) - xSet(setSizes[set]);
    setBarG.append('rect')
      .attr('x', SET_BAR_W - bw).attr('y', y+rowH*0.2)
      .attr('width', bw).attr('height', rowH*0.6)
      .attr('fill', SET_COLORS[set]).attr('rx',3).attr('opacity',0.75)
      .on('mouseover',ev=>showTip(ev,`<strong>${SET_LABELS[set]}</strong><br>n = ${setSizes[set].toLocaleString()}`))
      .on('mousemove',moveTip).on('mouseout',hideTip);

    setBarG.append('text')
      .attr('x', SET_BAR_W-bw-4).attr('y',y+rowH/2)
      .attr('text-anchor','end').attr('dominant-baseline','middle')
      .attr('font-size','8px').attr('font-family','DM Mono,monospace')
      .attr('fill','#8a9ab8').text(setSizes[set]);
  });

  // x-axis for set-size bar
  setBarG.append('g').attr('transform',`translate(0,${DOT_AREA_H})`)
    .call(d3.axisBottom(xSet).ticks(3).tickSize(3))
    .call(ax=>{
      ax.select('.domain').attr('stroke','#2a3550');
      ax.selectAll('.tick line').attr('stroke','#2a3550');
      ax.selectAll('.tick text').attr('fill','#5a6a8a').attr('font-size','8px').attr('font-family','DM Mono,monospace');
    });

  setBarG.append('text').attr('x',SET_BAR_W/2).attr('y',DOT_AREA_H+22)
    .attr('text-anchor','middle').attr('font-size','9px')
    .attr('fill','#5a6a8a').attr('font-family','DM Mono,monospace').text('Set size');

  // ── 4. Title ──
  g.append('text').attr('x',SET_BAR_W+totalMainW/2+10).attr('y',-14)
    .attr('text-anchor','middle').attr('font-size','11px').attr('font-weight','600')
    .attr('font-family','Syne,sans-serif').attr('fill','#c8d8f0')
    .text('UpSet — Significant features per omic layer');
}
