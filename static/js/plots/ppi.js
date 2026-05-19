/**
 * OmicLens — plots/ppi.js
 * Plot renderer for ppi.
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

export function ppi(box){
  const W=580, H=480;
  const scoreMin = (gc('score')||6)*0.1;
  const useRadial= (gc('layout')||0) >= 1;

  if(!state.data||!state.data[0]?.a){
    state.data = ND.PPI_EDGES.map(e=>({
      a:e.a, b:e.b, score:e.score+randn()*0.03, type:e.type,
    })).filter(e=>e.score>=scoreMin);
  }

  const edges = state.data.filter(e=>e.score>=scoreMin);
  // Build node set
  const nodeMap = new Map();
  edges.forEach(e=>{
    [e.a,e.b].forEach(id=>{
      if(!nodeMap.has(id)) nodeMap.set(id,{id,degree:0,totalScore:0});
      nodeMap.get(id).degree++;
      nodeMap.get(id).totalScore+=e.score;
    });
  });
  const nodes = [...nodeMap.values()];

  // Hub score = degree * mean score
  nodes.forEach(n=>{ n.hubScore = n.degree*(n.totalScore/n.degree); });
  const maxHub = d3.max(nodes,n=>n.hubScore)||1;

  // Cluster assignment via greedy community (Louvain-lite: neighbor majority vote)
  const CLUSTER_COLS = ['#ffbe00','#4d9fff','#39ff14','#ff4d6d','#b44dff','#00d4ff','#ff6b35','#c084fc'];
  const nbr = {};
  nodes.forEach(n=>nbr[n.id]=new Set());
  edges.forEach(e=>{nbr[e.a].add(e.b);nbr[e.b].add(e.a);});
  // Seed clusters by highest-degree nodes
  const sorted = [...nodes].sort((a,b)=>b.degree-a.degree);
  const clusterOf = {};
  let nc = 0;
  sorted.forEach(n=>{
    if(clusterOf[n.id]!==undefined) return;
    clusterOf[n.id] = nc;
    nbr[n.id].forEach(nb=>{if(clusterOf[nb]===undefined) clusterOf[nb]=nc;});
    nc++;
    if(nc>=CLUSTER_COLS.length) nc=0;
  });
  nodes.forEach(n=>{ n.cluster=clusterOf[n.id]||0; n.color=CLUSTER_COLS[n.cluster%CLUSTER_COLS.length]; });

  // Check if this node is an ND gene with protein abundance state.data
  const ndProt = new Map(ND.PROTEINS.map(p=>[p.id,p]));

  setStats(nodes.length, edges.length, new Set(Object.values(clusterOf)).size, sorted[0]?.id||'—');
  setLabels('Nodes','Edges','Communities','Top hub');

  const svg = d3.select(box).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  const g   = svg.append('g');

  // ── Force simulation ──────────────────────────────────────────────────
  const cx=W/2, cy=H/2;
  nodes.forEach(n=>{
    if(useRadial){
      const angle = (n.cluster/CLUSTER_COLS.length)*2*Math.PI + randn()*0.4;
      const r = 140 + randn()*40;
      n.x = cx + Math.cos(angle)*r;
      n.y = cy + Math.sin(angle)*r;
    } else {
      n.x = cx + randn()*120;
      n.y = cy + randn()*80;
    }
  });

  // Build ONE shared link array — simulation mutates source/target in-place
  // so linkSel and forceLink MUST reference the same objects
  const linkData = edges.map(e=>({source:e.a, target:e.b, score:e.score, type:e.type}));

  const edgeType_stroke = {physical:'#4d9fff', functional:'#b44dff', 'co-expression':'#39ff14'};
  const linkSel = g.append('g').selectAll('line')
    .data(linkData)
    .join('line')
    .attr('stroke',d=>edgeType_stroke[d.type]||'#4d9fff')
    .attr('stroke-width',d=>Math.max(1, d.score*3))
    .attr('stroke-opacity',d=>0.5+d.score*0.4)
    .attr('stroke-dasharray',d=>d.type==='co-expression'?'4,3':'none');

  const sim = d3.forceSimulation(nodes)
    .force('link', d3.forceLink(linkData)
      .id(d=>d.id).distance(d=>Math.round(70*(1-d.score)+25)).strength(0.7))
    .force('charge', d3.forceManyBody().strength(-200))
    .force('center', d3.forceCenter(cx,cy).strength(0.1))
    .force('collide', d3.forceCollide().radius(d=>10+d.degree*1.5))
    .alphaDecay(0.03);

  // Draw nodes
  const nodeRadius = n => 4 + (n.hubScore/maxHub)*10;
  const nodeSel = g.append('g').selectAll('g.ppi-node')
    .data(nodes).join('g').attr('class','ppi-node').attr('cursor','pointer')
    .each(function(n){this._linkedName=n.id;})
    .call(d3.drag()
      .on('start',(event,n)=>{ if(!event.active) sim.alphaTarget(0.2).restart(); n.fx=n.x; n.fy=n.y; })
      .on('drag', (event,n)=>{ n.fx=event.x; n.fy=event.y; })
      .on('end',  (event,n)=>{ if(!event.active) sim.alphaTarget(0); n.fx=null; n.fy=null; }));

  // Node glow for proteins with PTMs
  nodeSel.filter(n=>ndProt.has(n.id)&&ndProt.get(n.id).ptms.length>0)
    .append('circle').attr('r',n=>nodeRadius(n)+4)
    .attr('fill','none').attr('stroke','#ffe033').attr('stroke-width',1)
    .attr('stroke-dasharray','2,2').attr('opacity',0.5).attr('pointer-events','none');

  // Node body — colored by FC direction if protein state.data available
  nodeSel.append('circle')
    .attr('r',nodeRadius)
    .attr('fill',n=>{
      const p=ndProt.get(n.id);
      if(!p) return n.color;
      return p.fc>0?P()[1]:P()[0];
    })
    .attr('stroke',n=>ndProt.has(n.id)?'rgba(255,255,255,0.5)':'rgba(255,255,255,0.2)')
    .attr('stroke-width',0.8)
    .attr('opacity',0.88)
    .on('mouseover',function(e,n){
      const p=ndProt.get(n.id);
      const ptmStr=p?.ptms?.length?`<br>PTMs: ${p.ptms.map(pt=>`<span style="color:#ffe033">${pt.site}</span>`).join(', ')}`:'';
      const fcStr=p?`<br>log₂FC: ${p.fc.toFixed(2)}  −log₁₀p: ${p.lp.toFixed(1)}`:'';
      showTip(e,`<strong>${n.id}</strong><br>Degree: ${n.degree} · Hub: ${n.hubScore.toFixed(2)}${fcStr}${ptmStr}<br><span style="color:#ffe033;font-size:9px">🔗 click to link</span>`);
      // highlight connected edges
      linkSel.attr('stroke-opacity',d=>(d.source.id===n.id||d.target.id===n.id)?0.95:0.08);
    })
    .on('mousemove',moveTip)
    .on('mouseout',function(){hideTip(); linkSel.attr('stroke-opacity',d=>0.35+d.score*0.45);})
    .on('click',(e,n)=>{e.stopPropagation();_broadcastGene(n.id,'ppi');});

  // Node labels (only for high-degree nodes or on hover)
  nodeSel.append('text')
    .attr('text-anchor','middle').attr('dominant-baseline','middle')
    .attr('font-size',n=>n.degree>=4?'8px':'7px')
    .attr('font-family','DM Mono,monospace')
    .attr('fill','white').attr('opacity',n=>n.degree>=3?0.9:0.5)
    .attr('pointer-events','none').attr('dy',-1)
    .text(n=>n.id);

  // Tick
  sim.on('tick',()=>{
    // clamp to SVG bounds
    nodes.forEach(n=>{
      const r=nodeRadius(n);
      n.x=Math.max(r+4, Math.min(W-r-4, n.x));
      n.y=Math.max(r+4, Math.min(H-r-4, n.y));
    });
    linkSel
      .attr('x1',d=>d.source.x).attr('y1',d=>d.source.y)
      .attr('x2',d=>d.target.x).attr('y2',d=>d.target.y);
    nodeSel.attr('transform',n=>`translate(${n.x},${n.y})`);
  });

  // ── Edge type legend ──────────────────────────────────────────────────
  const legX=8, legY=H-68;
  [['physical','Physical','none'],['functional','Functional','none'],['co-expression','Co-expression','3,3']].forEach(([type,label,dash],i)=>{
    const ly=legY+i*20;
    g.append('line').attr('x1',legX).attr('y1',ly+5).attr('x2',legX+22).attr('y2',ly+5)
      .attr('stroke',edgeType_stroke[type]).attr('stroke-width',2)
      .attr('stroke-dasharray',dash).attr('stroke-opacity',0.8);
    g.append('text').attr('x',legX+26).attr('y',ly+9)
      .attr('font-size','8px').attr('font-family','DM Mono,monospace').attr('fill','#4a5878').text(label);
  });
  // PTM glow legend
  g.append('circle').attr('cx',legX+8).attr('cy',legY-14).attr('r',6).attr('fill','none').attr('stroke','#ffe033').attr('stroke-width',1).attr('stroke-dasharray','2,2').attr('opacity',0.7);
  g.append('text').attr('x',legX+20).attr('y',legY-10).attr('font-size','8px').attr('font-family','DM Mono,monospace').attr('fill','#4a5878').text('Has PTM');

  _registerLiveData('ppi', state.data);
}
