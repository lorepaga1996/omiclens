/**
 * OmicLens — plots/umap.js
 * Plot renderer for umap.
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

export function umap(box){
  const W=490,H=440,m={t:18,r:18,b:36,l:42};
  const iw=W-m.l-m.r,ih=H-m.t-m.b;
  const nc=gc('nc')||800,nk=gc('nk')||7,sp=gc('sp')||1.2;

  // Cell types and markers come from the shared _ND neurodegeneration dataset
  const CTS = ND.CELL_TYPES;
  const CT_MARKERS = ND.CT_MARKERS;

  // ── Build or use real state.data ──────────────────────────
  let geneList = [];
  if(!Array.isArray(state.data)||!state.data[0]?.hasOwnProperty('k')){
    // Use ND brain cell types and ND marker genes
    const ctList=ND.CELL_TYPES.slice(0,nk);
    const cens=ctList.map(()=>({x:randn()*4,y:randn()*4}));
    const allDemoGenes=[...new Set(Object.values(ND.CT_MARKERS).flat())];
    state.data=Array.from({length:nc},()=>{
      const k=Math.floor(rnd(0,ctList.length));
      const ctName=ctList[k];
      const ctMarkers=ND.CT_MARKERS[ctName]||['TREM2'];
      const _expr={};
      allDemoGenes.forEach(g=>{
        const ndG=ND.GENES.find(x=>x.id===g);
        const baseExpr=ndG?Math.abs(ndG.fc)*1.1:2.5;
        const isMarker=ctMarkers.includes(g);
        _expr[g]=isMarker ? Math.max(0,randn()*0.6+baseExpr) : Math.max(0,Math.random()<0.2?randn()*0.15+0.1:0);
      });
      return{k,x:cens[k].x+randn()*sp,y:cens[k].y+randn()*sp,r:rnd(1.5,3),_expr};
    });
    state.data._geneCols=allDemoGenes;
  }
  geneList = Array.isArray(state.data._geneCols) ? state.data._geneCols : [];

  // ── Cluster names ──────────────────────────────────
  const clusterKeys=[...new Set(state.data.map(d=>d.k))];
  const clusterNames={};
  state.data.forEach(d=>{
    if(!clusterNames[d.k])
      clusterNames[d.k]=typeof d.k==='string'?d.k:(CTS[d.k%CTS.length]||`C${+d.k+1}`);
  });
  const kToIdx=(k)=>clusterKeys.indexOf(k);

  setStats(state.data.length,clusterKeys.length,
    `[${d3.min(state.data,d=>d.x).toFixed(1)},${d3.max(state.data,d=>d.x).toFixed(1)}]`,
    `[${d3.min(state.data,d=>d.y).toFixed(1)},${d3.max(state.data,d=>d.y).toFixed(1)}]`);

  // ── Mode toggle UI ─────────────────────────────────
  // Single wrapper: toolbar on top, SVG below — no layout interference
  let activeGene=null;
  const umapWrapper=document.createElement('div');
  umapWrapper.style.cssText='display:inline-flex;flex-direction:column;align-items:flex-start;gap:0;position:relative;width:'+W+'px;';
  box.appendChild(umapWrapper);

  const toolbar=document.createElement('div');
  toolbar.style.cssText='display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-shrink:0;position:relative;width:100%;';

  const btnCluster=document.createElement('button');
  btnCluster.textContent='● Cluster';
  btnCluster.style.cssText='font-family:DM Mono,monospace;font-size:10px;padding:3px 10px;border-radius:4px;cursor:pointer;border:1px solid rgba(77,159,255,.4);background:rgba(77,159,255,.15);color:#4d9fff;transition:all .15s;';

  const btnGene=document.createElement('button');
  btnGene.textContent='◈ Gene expr';
  btnGene.style.cssText='font-family:DM Mono,monospace;font-size:10px;padding:3px 10px;border-radius:4px;cursor:pointer;border:1px solid rgba(255,255,255,.1);background:transparent;color:#4a5878;transition:all .15s;';

  const geneInput=document.createElement('input');
  geneInput.placeholder='type gene…';
  geneInput.style.cssText='font-family:DM Mono,monospace;font-size:10px;padding:3px 8px;background:#0a0e1a;border:1px solid rgba(255,190,0,.3);color:#ffe033;border-radius:4px;width:110px;outline:none;display:none;';

  const exprBadge=document.createElement('span');
  exprBadge.style.cssText='font-family:DM Mono,monospace;font-size:10px;color:#ffe033;display:none;margin-left:4px;';

  // dropdown: absolute inside wrapper, positioned below toolbar
  const geneSugg=document.createElement('div');
  geneSugg.style.cssText='position:absolute;top:28px;left:0;background:#0d1220;border:1px solid rgba(255,190,0,.3);border-radius:5px;z-index:200;max-height:140px;overflow-y:auto;width:160px;display:none;font-family:DM Mono,monospace;font-size:10px;';

  toolbar.appendChild(btnCluster);
  toolbar.appendChild(btnGene);
  toolbar.appendChild(geneInput);
  toolbar.appendChild(exprBadge);
  umapWrapper.appendChild(toolbar);
  umapWrapper.appendChild(geneSugg);

  // ── SVG — appended into wrapper, not box directly ──
  // Equal-unit scaling: same state.data-units per pixel on both axes
  const xExt=d3.extent(state.data,d=>d.x), yExt=d3.extent(state.data,d=>d.y);
  const xSpan=(xExt[1]-xExt[0])||1, ySpan=(yExt[1]-yExt[0])||1;
  const pad=Math.max(xSpan,ySpan)*0.06;
  const xMid=(xExt[0]+xExt[1])/2, yMid=(yExt[0]+yExt[1])/2;
  const unifiedSpan=Math.max(xSpan,ySpan)+pad*2;
  const xS=d3.scaleLinear().domain([xMid-unifiedSpan/2,xMid+unifiedSpan/2]).range([0,iw]);
  const yS=d3.scaleLinear().domain([yMid-unifiedSpan/2*(ih/iw),yMid+unifiedSpan/2*(ih/iw)]).range([ih,0]);
  const svg=d3.select(umapWrapper).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  const g=svg.append('g').attr('transform',`translate(${m.l},${m.t})`);

  // Color scales
  const exprColor=d3.scaleSequential(t=>{
    // dark grey → blue → yellow → red
    if(t<0.01) return '#1a1f2e';
    const stops=[[0,'#0a2a4a'],[0.25,'#1565c0'],[0.5,'#f57f17'],[0.75,'#e53935'],[1,'#ff1744']];
    let i=0; while(i<stops.length-2&&t>stops[i+1][0]) i++;
    const [t0,c0]=stops[i],[t1,c1]=stops[i+1];
    return d3.interpolateRgb(c0,c1)((t-t0)/(t1-t0));
  });

  // ── Circles ────────────────────────────────────────
  const circles=g.selectAll('circle.umap-pt').data(state.data).join('circle')
    .attr('class','umap-pt')
    .attr('cx',d=>xS(d.x)).attr('cy',d=>yS(d.y)).attr('r',d=>d.r||2.5)
    .attr('fill',d=>P()[kToIdx(d.k)%P().length])
    .attr('opacity',.75).attr('cursor','pointer')
    .each(function(d){ this._linkedName = activeGene||null; })
    .on('mouseover',(e,d)=>{
      const ct=clusterNames[d.k];
      let tip=`<strong>${ct}</strong>UMAP1: ${d.x.toFixed(2)} · UMAP2: ${d.y.toFixed(2)}`;
      if(activeGene&&d._expr){
        const v=(d._expr[activeGene]||0).toFixed(3);
        tip+=`<br>Gene: <strong style="color:#ffe033">${activeGene}</strong> expr: <strong style="color:#ffe033">${v}</strong>`;
      }
      tip+='<br><span style="color:#4a5878;font-size:9px">click = link gene · shift+click = link cluster</span>';
      showTip(e,tip);
    })
    .on('mousemove',moveTip).on('mouseout',hideTip)
    .on('click',(e,d)=>{
      e.stopPropagation();
      if(e.shiftKey){ _broadcastGene(clusterNames[d.k],'umap'); }
      else if(activeGene){ _broadcastGene(activeGene,'umap'); }
    });

  // ── Cluster centroid labels ────────────────────────
  const labelG=g.append('g').attr('pointer-events','none');
  function drawLabels(){
    labelG.selectAll('*').remove();
    d3.rollups(state.data,v=>({mx:d3.mean(v,d=>d.x),my:d3.mean(v,d=>d.y)}),d=>d.k).forEach(([k,{mx,my}])=>{
      labelG.append('text').attr('x',xS(mx)).attr('y',yS(my))
        .attr('text-anchor','middle').attr('dominant-baseline','middle')
        .attr('font-size','9px').attr('font-weight','bold')
        .attr('font-family','DM Mono,monospace').attr('fill','white').attr('opacity',.85)
        .text(clusterNames[k]);
    });
  }
  drawLabels();

  // ── Colorbar (shown in gene mode) ─────────────────
  const cbG=g.append('g').attr('class','umap-colorbar').attr('pointer-events','none').attr('display','none');
  const cbW=80,cbH=8,cbX=iw-cbW,cbY=ih+24;
  const cbDef=svg.append('defs').append('linearGradient').attr('id','umapGrad').attr('x1','0%').attr('x2','100%');
  [0,0.25,0.5,0.75,1].forEach(t=>cbDef.append('stop').attr('offset',`${t*100}%`).attr('stop-color',exprColor(t)));
  cbG.append('rect').attr('x',cbX).attr('y',cbY).attr('width',cbW).attr('height',cbH).attr('rx',2).attr('fill','url(#umapGrad)');
  cbG.append('text').attr('x',cbX).attr('y',cbY+cbH+9).attr('font-size','7px').attr('font-family','DM Mono,monospace').attr('fill','#4a5878').text('low');
  cbG.append('text').attr('x',cbX+cbW).attr('y',cbY+cbH+9).attr('text-anchor','end').attr('font-size','7px').attr('font-family','DM Mono,monospace').attr('fill','#4a5878').text('high');

  // ── Mode switch logic ──────────────────────────────
  function setMode(mode,gene){
    if(mode==='cluster'){
      activeGene=null;
      btnCluster.style.cssText='font-family:DM Mono,monospace;font-size:10px;padding:3px 10px;border-radius:4px;cursor:pointer;border:1px solid rgba(77,159,255,.4);background:rgba(77,159,255,.15);color:#4d9fff;transition:all .15s;';
      btnGene.style.cssText='font-family:DM Mono,monospace;font-size:10px;padding:3px 10px;border-radius:4px;cursor:pointer;border:1px solid rgba(255,255,255,.1);background:transparent;color:#4a5878;transition:all .15s;';
      geneInput.style.display='none';
      exprBadge.style.display='none';
      cbG.attr('display','none');
      labelG.attr('display','block');
      circles.attr('fill',d=>P()[kToIdx(d.k)%P().length]).attr('opacity',.75);
      circles.each(function(){ this._linkedName=null; });
    } else {
      activeGene=gene||geneInput.value.trim()||geneList[0]||'';
      btnGene.style.cssText='font-family:DM Mono,monospace;font-size:10px;padding:3px 10px;border-radius:4px;cursor:pointer;border:1px solid rgba(255,190,0,.4);background:rgba(255,190,0,.12);color:#ffe033;transition:all .15s;';
      btnCluster.style.cssText='font-family:DM Mono,monospace;font-size:10px;padding:3px 10px;border-radius:4px;cursor:pointer;border:1px solid rgba(255,255,255,.1);background:transparent;color:#4a5878;transition:all .15s;';
      geneInput.style.display='inline-block';
      if(activeGene) geneInput.value=activeGene;
      applyGeneColor(activeGene);
    }
  }

  function applyGeneColor(gene){
    if(!gene) return;
    activeGene=gene;
    circles.each(function(){ this._linkedName=gene; });
    const vals=state.data.map(d=>(d._expr&&d._expr[gene])||0);
    const maxV=d3.max(vals)||1;
    const hasData=maxV>0.01;
    if(!hasData){
      exprBadge.textContent=`${gene}: no state.data`;
      exprBadge.style.display='inline';
      cbG.attr('display','none');
      circles.attr('fill','#1e2535').attr('opacity',.4);
      return;
    }
    const pct=((vals.filter(v=>v>0.05).length/vals.length)*100).toFixed(1);
    exprBadge.textContent=`${gene} · ${pct}% cells`;
    exprBadge.style.display='inline';
    cbG.attr('display','block');
    labelG.attr('display','none');
    exprColor.domain([0,maxV]);
    circles
      .attr('fill',d=>{ const v=(d._expr&&d._expr[gene])||0; return exprColor(v/maxV); })
      .attr('opacity',d=>{ const v=(d._expr&&d._expr[gene])||0; return v>0.05?0.9:0.2; });
  }

  btnCluster.onclick=()=>setMode('cluster');
  btnGene.onclick=()=>setMode('gene');

  // Gene autocomplete
  geneInput.oninput=()=>{
    const q=geneInput.value.toLowerCase();
    const matches=geneList.filter(g=>g.toLowerCase().includes(q)).slice(0,8);
    if(!q||!matches.length){ geneSugg.style.display='none'; return; }
    geneSugg.innerHTML=matches.map(g=>`<div style="padding:5px 10px;cursor:pointer;color:#c8d3e8;transition:background .1s;" onmouseover="this.style.background='rgba(255,190,0,.1)'" onmouseout="this.style.background=''" onclick="this.parentNode.parentNode._pick('${g}')">${g.replace(new RegExp(q,'gi'),m=>`<span style="color:#ffe033">${m}</span>`)}</div>`).join('');
    geneSugg.style.display='block';
  };
  umapWrapper._pick=(g)=>{ geneInput.value=g; geneSugg.style.display='none'; applyGeneColor(g); };
  geneInput.onkeydown=(e)=>{ if(e.key==='Enter'){ geneSugg.style.display='none'; applyGeneColor(geneInput.value.trim()); } };
  document.addEventListener('click',()=>{ geneSugg.style.display='none'; },{once:false,capture:true});

  // ── Axes ──────────────────────────────────────────
  g.append('g').attr('transform',`translate(0,${ih})`).call(d3.axisBottom(xS).ticks(5)).call(ax);
  g.append('g').call(d3.axisLeft(yS).ticks(5)).call(ax);
  g.append('text').attr('x',iw/2).attr('y',ih+28).attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('UMAP 1');
  g.append('text').attr('x',-ih/2).attr('y',-30).attr('transform','rotate(-90)').attr('text-anchor','middle').attr('fill','#4a5878').attr('font-size','9px').attr('font-family','DM Mono,monospace').text('UMAP 2');

  // ── _broadcastGene hook ────────────────────────────
  box._umapHighlight=function(gene){
    if(!gene) return setMode('cluster');
    const g2=(gene||'').toUpperCase();
    const found=geneList.find(g=>g.toUpperCase()===g2);
    if(found){ setMode('gene',found); }
  };
  box._umapReset=function(){ setMode('cluster'); };

  _registerLiveData('umap', state.data);
}
