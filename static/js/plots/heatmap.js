/**
 * OmicLens — plots/heatmap.js
 * Plot renderer for heatmap.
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

export function heatmap(box){
  // ── Params ──────────────────────────────────────────
  const palName = gc('pal') || 'rdbu';

  // ── Demo state.data ───────────────────────────────────────
  if(!state.data?.genes||!state.data?.matrix){
    const topG=[...ND.GENES].sort((a,b)=>Math.abs(b.fc)-Math.abs(a.fc)).slice(0,30);
    const dGenes=topG.map(g=>g.id);
    const dSamps=ND.SAMPLES;
    const mat=topG.map(g=>dSamps.map((_,si)=>{
      const isAD=si<6;
      return (isAD?g.fc:-g.fc*0.6)+randn()*0.4;
    }));
    state.data={genes:dGenes,samps:dSamps,matrix:mat};
  }

  const {genes, samps, matrix} = state.data;
  const NG = genes.length, NS = samps.length;

  // ── Hierarchical clustering (single-linkage) ─────────
  function euclidDist(a,b){ return Math.sqrt(a.reduce((s,v,i)=>(s+(v-b[i])**2),0)); }
  function clusterLeaves(n){ return n.left ? [...clusterLeaves(n.left),...clusterLeaves(n.right)] : [n.idx]; }
  function hclust(vecs){
    let clusters = vecs.map((v,i)=>({idx:i, vec:v}));
    while(clusters.length > 1){
      let best={d:Infinity,i:0,j:1};
      for(let i=0;i<clusters.length;i++)
        for(let j=i+1;j<clusters.length;j++){
          const li=clusterLeaves(clusters[i]), lj=clusterLeaves(clusters[j]);
          const d=d3.min(li.flatMap(a=>lj.map(b=>euclidDist(vecs[a],vecs[b]))));
          if(d<best.d) best={d,i,j};
        }
      const merged={left:clusters[best.i],right:clusters[best.j],
                    vec:clusters[best.i].vec.map((v,k)=>(v+clusters[best.j].vec[k])/2),d:best.d};
      clusters.splice(best.j,1); clusters.splice(best.i,1,merged);
    }
    return clusters[0];
  }

  // cluster rows (genes) and cols (samples) — only if small enough
  let geneOrder = d3.range(NG);
  let sampOrder = d3.range(NS);
  let geneTree = null, sampTree = null;

  if(NG <= 200 && NS <= 80){
    geneTree = hclust(matrix);
    geneOrder = clusterLeaves(geneTree);
    const matT = d3.range(NS).map(si=>d3.range(NG).map(gi=>matrix[gi][si]));
    sampTree = hclust(matT);
    sampOrder = clusterLeaves(sampTree);
  }

  // reordered state.data
  const ordGenes = geneOrder.map(i=>genes[i]);
  const ordSamps = sampOrder.map(i=>samps[i]);
  const ordMatrix = geneOrder.map(gi=>sampOrder.map(si=>matrix[gi][si]));

  // ── Z-score normalise each row (gene) ──────────────────
  // Standard in genomics heatmaps: centres each gene around 0,
  // making high-expression vs low-expression visible regardless
  // of the absolute scale of the input state.data.
  const zMatrix = ordMatrix.map(row => {
    const mu  = d3.mean(row);
    const sd  = d3.deviation(row) || 1e-9;
    return row.map(v => (v - mu) / sd);
  });

  // ── Robust color scale ───────────────────────────────
  // Use 2nd/98th percentile so outliers don't crush the range.
  const flat = zMatrix.flat().filter(isFinite).sort(d3.ascending);
  const p02  = flat[Math.floor(flat.length * 0.02)] ?? flat[0];
  const p98  = flat[Math.ceil (flat.length * 0.98)] ?? flat[flat.length-1];
  const absMax = Math.max(Math.abs(p02), Math.abs(p98)) || 1;

  // Clamp + normalise to [0,1] for interpolator (0=cold, 0.5=mid, 1=hot)
  const norm = v => Math.max(0, Math.min(1, (Math.max(-absMax, Math.min(absMax, v)) + absMax) / (2 * absMax)));

  // Palette colours taken directly from the active sidebar palette
  const [COL_LOW, COL_MID, COL_HIGH] = (() => {
    const pal = P();          // current palette colours
    // For diverging heatmap: use first colour = down/cold,
    // white/black = mid, second colour = up/hot
    const low  = pal[0];                    // e.g. red in neon
    const high = pal[1];                    // e.g. blue in neon
    const mid  = '#0a0f1a';                 // dark neutral centre
    return [low, mid, high];
  })();

  // Interpolate: low → mid → high
  function colorFn(v) {
    const t = norm(v);
    if (t <= 0.5) {
      // low → mid
      const tt = t / 0.5;
      return d3.interpolateRgb(COL_LOW, COL_MID)(tt);
    } else {
      // mid → high
      const tt = (t - 0.5) / 0.5;
      return d3.interpolateRgb(COL_MID, COL_HIGH)(tt);
    }
  }

  // Stats show raw value range (before z-score)
  const rawFlat = ordMatrix.flat().filter(isFinite);
  const vmin = d3.min(rawFlat), vmax = d3.max(rawFlat);
  setStats(NG, NS, vmax.toFixed(2), vmin.toFixed(2));

  // ── Layout ──────────────────────────────────────────
  const TREE_H   = geneTree  ? 60 : 0;   // top dendrogram (samples)
  const TREE_W   = sampTree  ? 60 : 0;   // left dendrogram (genes)
  const LABEL_W  = Math.min(90, d3.max(ordGenes, g=>g.length) * 6 + 8);
  const LABEL_H  = 80;   // sample labels (rotated)
  const LEGEND_W = 18;
  const LEGEND_H = 100;
  const PAD       = {t:16, r:LEGEND_W+36, b:16, l:16};

  // cell sizes — fill available space, min 8px
  const BOX_W = 680; // target total SVG width
  const availW = BOX_W - PAD.l - PAD.r - TREE_W - LABEL_W;
  const CW = Math.max(8, Math.floor(availW / NS));

  const availH_approx = Math.max(NS * 12, NG * 10);
  const CH = Math.max(8, Math.floor(availH_approx / NG));

  const heatW = CW * NS;
  const heatH = CH * NG;

  const SVG_W = PAD.l + TREE_W + LABEL_W + heatW + PAD.r;
  const SVG_H = PAD.t + TREE_H + LABEL_H + heatH + PAD.b + LEGEND_H + 12;

  const svg = d3.select(box).append('svg')
    .attr('width', SVG_W).attr('height', SVG_H)
    .attr('viewBox', `0 0 ${SVG_W} ${SVG_H}`);

  const heatX = PAD.l + TREE_W + LABEL_W;
  const heatY = PAD.t + TREE_H + LABEL_H;

  // ── Draw dendrograms ────────────────────────────────
  function drawDendrogram(tree, order, isRow){
    if(!tree) return;
    const n = order.length;
    // assign x positions to leaves (0..n-1 in cluster order)
    const posMap = {};
    order.forEach((idx,rank)=>{ posMap[idx]=rank; });

    function layout(node, depth){
      if(node.idx !== undefined) return {x: posMap[node.idx] + 0.5, y: 0, children:[]};
      const L = layout(node.left,  depth+1);
      const R = layout(node.right, depth+1);
      const x = (L.x + R.x) / 2;
      const y = node.d;
      return {x, y, left:L, right:R};
    }
    const root = layout(tree, 0);
    const maxD = root.y || 1;

    if(!isRow){
      // top dendrogram: x = sample index, y = depth
      const xScale = v => heatX + v * CW;
      const yScale = d => PAD.t + TREE_H - (d / maxD) * (TREE_H - 4);
      function draw(node){
        if(!node.left) return;
        const lx=xScale(node.left.x), rx=xScale(node.right.x);
        const ly=yScale(node.left.y), ry=yScale(node.right.y), my=yScale(node.y);
        const g2 = svg.append('g');
        g2.append('line').attr('x1',lx).attr('y1',ly).attr('x2',lx).attr('y2',my).attr('stroke','#2a3a5a').attr('stroke-width',0.8);
        g2.append('line').attr('x1',rx).attr('y1',ry).attr('x2',rx).attr('y2',my).attr('stroke','#2a3a5a').attr('stroke-width',0.8);
        g2.append('line').attr('x1',lx).attr('y1',my).attr('x2',rx).attr('y2',my).attr('stroke','#2a3a5a').attr('stroke-width',0.8);
        draw(node.left); draw(node.right);
      }
      draw(root);
    } else {
      // left dendrogram: y = gene index, x = depth
      const yScale = v => heatY + v * CH;
      const xScale = d => PAD.l + TREE_W - (d / maxD) * (TREE_W - 4);
      function draw(node){
        if(!node.left) return;
        const lx=xScale(node.left.y), rx=xScale(node.right.y);
        const ly=yScale(node.left.x), ry=yScale(node.right.x), mx=xScale(node.y);
        svg.append('line').attr('x1',lx).attr('y1',ly).attr('x2',mx).attr('y2',ly).attr('stroke','#2a3a5a').attr('stroke-width',0.8);
        svg.append('line').attr('x1',rx).attr('y1',ry).attr('x2',mx).attr('y2',ry).attr('stroke','#2a3a5a').attr('stroke-width',0.8);
        svg.append('line').attr('x1',mx).attr('y1',ly).attr('x2',mx).attr('y2',ry).attr('stroke','#2a3a5a').attr('stroke-width',0.8);
        draw(node.left); draw(node.right);
      }
      draw(root);
    }
  }

  drawDendrogram(sampTree, sampOrder, false);
  drawDendrogram(geneTree, geneOrder, true);

  // ── Heatmap cells ───────────────────────────────────
  const cellG = svg.append('g');
  zMatrix.forEach((row,gi)=>row.forEach((zVal,si)=>{
    const rawVal = ordMatrix[gi][si];
    const cell = cellG.append('rect')
      .attr('x', heatX + si*CW).attr('y', heatY + gi*CH)
      .attr('width', CW-0.5).attr('height', CH-0.5)
      .attr('fill', colorFn(zVal)).attr('rx', 0).attr('cursor','pointer')
      .on('mouseover', e=>showTip(e,`<strong>${ordGenes[gi]}</strong><br>${ordSamps[si]}<br>value: ${rawVal.toFixed(2)}<br>z-score: ${zVal.toFixed(2)}<br><span style="color:#ffe033;font-size:9px">🔗 click to link</span>`))
      .on('mousemove', moveTip).on('mouseout', hideTip)
      .on('click', e=>{ e.stopPropagation(); _broadcastGene(ordGenes[gi],'heatmap'); });
    cell.node()._linkedName = ordGenes[gi];
  }));

  // ── Gene labels (rows) ───────────────────────────────
  if(CH >= 7){
    ordGenes.forEach((gn,gi)=>{
      svg.append('text')
        .attr('x', heatX - 5).attr('y', heatY + gi*CH + CH/2)
        .attr('text-anchor','end').attr('dominant-baseline','middle')
        .attr('font-size', Math.min(10, CH*0.78)+'px')
        .attr('font-family','DM Mono,monospace').attr('fill','#6a7a9a')
        .text(gn);
    });
  }

  // ── Sample labels (cols, rotated) ───────────────────
  if(CW >= 6){
    ordSamps.forEach((sn,si)=>{
      svg.append('text')
        .attr('transform',`translate(${heatX + si*CW + CW/2},${heatY - 5}) rotate(-55)`)
        .attr('text-anchor','start').attr('dominant-baseline','middle')
        .attr('font-size', Math.min(10, CW*0.9)+'px')
        .attr('font-family','DM Mono,monospace').attr('fill','#6a7a9a')
        .text(sn);
    });
  }

  // ── Color legend ────────────────────────────────────
  const lgX = heatX + heatW + 16;
  const lgY = heatY;
  const lgH = Math.min(LEGEND_H, heatH);
  const lgW = 12;
  const lgSteps = 60;
  const stepH = lgH / lgSteps;

  for(let i=0;i<lgSteps;i++){
    const v = absMax - (i/lgSteps)*(2*absMax);  // +absMax → 0 → -absMax
    svg.append('rect')
      .attr('x', lgX).attr('y', lgY + i*stepH)
      .attr('width', lgW).attr('height', stepH+0.5)
      .attr('fill', colorFn(v));
  }
  svg.append('rect').attr('x',lgX).attr('y',lgY).attr('width',lgW).attr('height',lgH)
    .attr('fill','none').attr('stroke','#2a3a5a').attr('stroke-width',0.5);

  // Legend labels show z-score range
  [[absMax,'top'],[0,'mid'],[-absMax,'bot']].forEach(([v,pos])=>{
    const ty = pos==='top'?lgY : pos==='mid'?lgY+lgH/2 : lgY+lgH;
    const label = pos==='mid' ? '0' : (v > 0 ? '+' : '') + v.toFixed(1);
    svg.append('text').attr('x',lgX+lgW+4).attr('y',ty)
      .attr('dominant-baseline','middle').attr('font-size','9px')
      .attr('font-family','DM Mono,monospace').attr('fill','#6a7a9a')
      .text(label);
  });
  svg.append('text').attr('x',lgX+lgW/2).attr('y',lgY-8)
    .attr('text-anchor','middle').attr('font-size','8px')
    .attr('font-family','DM Mono,monospace').attr('fill','#4a5878')
    .text('z-score');

  _registerLiveData('heatmap', state.data);
}
