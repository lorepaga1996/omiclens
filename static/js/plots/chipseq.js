/**
 * OmicLens — plots/chipseq.js
 * Plot renderer for chipseq.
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

export function chipseq(box){
  const nt = Math.round(gc('nt')||5);
  let rl = gc('rl')||80;
  let _span = rl * 1000; // updated after auto-fit below

  const mkDefs = () => {
    const pal = P();
    return [
      {name:'H3K27ac', col:pal[0], broad:false, ymax:80,  desc:'Active enhancers/promoters'},
      {name:'H3K4me3', col:pal[1], broad:false, ymax:120, desc:'Active TSS'},
      {name:'ATAC-seq',col:pal[2], broad:false, ymax:200, desc:'Open chromatin'},
      {name:'CTCF',    col:pal[3], broad:false, ymax:60,  desc:'Insulator / loop anchor'},
      {name:'H3K27me3',col:pal[4], broad:true,  ymax:30,  desc:'Polycomb repression'},
      {name:'H3K4me1', col:pal[5]||pal[0], broad:false, ymax:50, desc:'Primed enhancers'},
    ];
  };

  let tracks = [];
  if(Array.isArray(state.data) && state.data.length){
    const DEFS = mkDefs();
    tracks = state.data.slice(0,8).map((td,i)=>{
      const def = DEFS.find(d=>d.name.toLowerCase()===(td.name||'').toLowerCase())
                  || {name:td.name||`Track${i+1}`, col:P()[i%P().length], broad:false, ymax:100, desc:''};
      const peaks = (td.peaks||[]).map(p=>({
        pos:+(p.pos||p.start||0), end:+(p.end||0),
        h: Math.min(1,Math.max(0,+(p.height||p.h||p.signal||0.5)))
      })).filter(p=>p.end>p.pos && isFinite(p.h));
      return {def, peaks};
    });
    // Auto-fit rl to actual state.data range so peaks never overflow
    const allEnds = tracks.flatMap(t=>t.peaks.map(p=>p.end)).filter(v=>isFinite(v)&&v>0);
    if(allEnds.length){ rl = Math.ceil(Math.max(...allEnds) * 1.04); _span = rl * 1000; }
  } else {
    const DEFS = mkDefs();
    const TSS = [rl*.14, rl*.38, rl*.61, rl*.82];
    const ENH = [rnd(.08,.30)*rl, rnd(.32,.50)*rl, rnd(.52,.72)*rl, rnd(.74,.92)*rl];
    const probs = {
      'H3K27ac':{tss:.80,enh:.65,bg:.08},'H3K4me3':{tss:.92,enh:.08,bg:.04},
      'ATAC-seq':{tss:.95,enh:.50,bg:.06},'CTCF':{tss:.25,enh:.18,bg:.10},
      'H3K27me3':{tss:.03,enh:.04,bg:.35},'H3K4me1':{tss:.30,enh:.75,bg:.06},
    };
    DEFS.slice(0,nt).forEach(def=>{
      const p = probs[def.name]||{tss:.5,enh:.3,bg:.1};
      const peaks = [];
      TSS.forEach(l=>{ if(Math.random()<p.tss){ const w=def.broad?rnd(3,9):rnd(.3,1.4); peaks.push({pos:l-w/2,end:l+w/2,h:rnd(.55,1),tss:true}); }});
      ENH.forEach(l=>{ if(Math.random()<p.enh){ const w=def.broad?rnd(6,14):rnd(.5,2.5); peaks.push({pos:l-w/2,end:l+w/2,h:rnd(.3,.8)}); }});
      for(let i=0;i<6;i++){ if(Math.random()<p.bg){ const pos=rnd(2,rl-2),w=def.broad?rnd(4,12):rnd(.3,1); peaks.push({pos,end:Math.min(pos+w,rl),h:rnd(.04,.22)}); }}
      tracks.push({def, peaks: peaks.filter(pk=>pk.pos>=0&&pk.end<=rl)});
    });
  }

  if(!tracks.length){
    d3.select(box).append('div').style('padding','24px').style('font-family','DM Mono,monospace').style('font-size','11px').style('color','#4a5878').text('No tracks to display.');
    return;
  }

  const TH=50, PH=6, GAP=5, ROW=TH+PH+GAP;
  const ml=110, mr=20, mt=12, mb=38;
  const W=660, iw=W-ml-mr, H=mt+ROW*tracks.length+mb;
  const xS=d3.scaleLinear().domain([0,rl]).range([0,iw]);

  setStats(tracks.length,tracks.reduce((s,t)=>s+t.peaks.length,0),tracks.reduce((s,t)=>s+t.peaks.filter(p=>p.h>.25).length,0),`${rl}kb`);
  setLabels('Tracks','Total peaks','Sig. peaks','Region');

  const svg=d3.select(box).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  const root=svg.append('g').attr('transform',`translate(${ml},${mt})`);
  const defs=svg.append('defs');

  tracks.forEach(({def,peaks},ti)=>{
    const ty=ti*ROW;
    const tg=root.append('g').attr('transform',`translate(0,${ty})`);

    const clipId=`chclip_${ti}_${uid()}`;
    defs.append('clipPath').attr('id',clipId).append('rect').attr('width',iw).attr('height',TH);

    const gId=`chgrad_${ti}_${uid()}`;
    const grd=defs.append('linearGradient').attr('id',gId).attr('x1',0).attr('x2',0).attr('y1',0).attr('y2',1);
    grd.append('stop').attr('offset','0%').attr('stop-color',def.col).attr('stop-opacity',.75);
    grd.append('stop').attr('offset','100%').attr('stop-color',def.col).attr('stop-opacity',.04);

    tg.append('rect').attr('width',iw).attr('height',TH).attr('fill','rgba(255,255,255,.018)').attr('rx',2);

    const BINS=300, raw=new Float32Array(BINS);
    peaks.forEach(pk=>{
      const b0=Math.max(0,Math.floor(pk.pos/rl*BINS)-8);
      const b1=Math.min(BINS,Math.ceil(pk.end/rl*BINS)+8);
      const cm=(Math.floor(pk.pos/rl*BINS)+Math.ceil(pk.end/rl*BINS))/2;
      const sg=Math.max(1,(Math.ceil(pk.end/rl*BINS)-Math.floor(pk.pos/rl*BINS))/2.5);
      for(let b=b0;b<b1;b++) raw[b]=Math.max(raw[b],pk.h*Math.exp(-.5*((b-cm)/sg)**2));
    });
    const sm=new Float32Array(BINS);
    for(let b=0;b<BINS;b++){let s=0,c=0;for(let d=-3;d<=3;d++){const nb=b+d;if(nb>=0&&nb<BINS){s+=raw[nb];c++;}}sm[b]=c>0?s/c:0;}

    const yS=d3.scaleLinear().domain([0,1]).range([TH,0]);
    const pts=[];
    for(let b=0;b<BINS;b++) pts.push({x:b/BINS*rl, y:isFinite(sm[b])?sm[b]:0});

    const areaFn=d3.area().x(d=>xS(d.x)).y0(TH).y1(d=>yS(d.y)).curve(d3.curveBasis);
    const lineFn=d3.line().x(d=>xS(d.x)).y(d=>yS(d.y)).curve(d3.curveBasis);

    tg.append('path').datum(pts).attr('d',areaFn(pts)).attr('fill',`url(#${gId})`).attr('clip-path',`url(#${clipId})`);
    tg.append('path').datum(pts).attr('d',lineFn(pts)).attr('fill','none').attr('stroke',def.col).attr('stroke-width',1.4).attr('opacity',.9).attr('clip-path',`url(#${clipId})`);
    tg.append('rect').attr('width',iw).attr('height',TH).attr('fill','none').attr('stroke','#1a2535').attr('stroke-width',.5);

    const pkClipId=`pkclip_${ti}_${uid()}`;
    defs.append('clipPath').attr('id',pkClipId).append('rect').attr('width',iw).attr('height',PH+2);
    const pkG=tg.append('g').attr('transform',`translate(0,${TH+1})`).attr('clip-path',`url(#${pkClipId})`);
    peaks.filter(p=>p.h>.12).forEach(p=>{
      const px=xS(p.pos),pw=Math.max(def.broad?3:1.5,xS(p.end)-xS(p.pos));
      pkG.append('rect').attr('x',px).attr('y',0).attr('width',pw).attr('height',PH-1)
        .attr('fill',def.col).attr('opacity',p.tss?.94:.55).attr('rx',def.broad?2:1)
        .on('mouseover',e=>showTip(e,
          `<strong>${def.name}</strong><br>`+
          `${fmtPos(p.pos*1000,_span)}–${fmtPos(p.end*1000,_span)}<br>`+
          `${(p.h*(def.ymax||100)).toFixed(0)} RPGM`+
          (p.tss?`<br><span style="color:#ffbe00">▲ TSS-proximal</span>`:'')+
          `<br><span style="color:#4a5878;font-size:9px">${def.desc}</span>`))
        .on('mousemove',moveTip).on('mouseout',hideTip);
    });

    tg.append('text').attr('x',-8).attr('y',TH/2-5).attr('text-anchor','end').attr('dominant-baseline','middle').attr('font-size','10px').attr('font-family','DM Mono,monospace').attr('fill',def.col).attr('font-weight','700').text(def.name);
    tg.append('text').attr('x',-8).attr('y',TH/2+8).attr('text-anchor','end').attr('font-size','7px').attr('font-family','DM Mono,monospace').attr('fill','#3a4a6a').text(def.broad?'broad':'narrow');
    tg.append('line').attr('x1',0).attr('x2',0).attr('y1',0).attr('y2',TH).attr('stroke','#2a3a5a').attr('stroke-width',1);
    tg.append('text').attr('x',-62).attr('y',7).attr('font-size','7px').attr('font-family','DM Mono,monospace').attr('fill','#3a4a6a').text(def.ymax||100);
    tg.append('text').attr('x',-62).attr('y',TH).attr('font-size','7px').attr('font-family','DM Mono,monospace').attr('fill','#3a4a6a').text('0');
    tg.append('text').attr('transform',`translate(-100,${TH/2})rotate(-90)`).attr('text-anchor','middle').attr('font-size','6.5px').attr('font-family','DM Mono,monospace').attr('fill','#2a3a5a').text('RPGM');
  });

  const axY=tracks.length*ROW;
  root.append('g').attr('transform',`translate(0,${axY})`).call(d3.axisBottom(xS).ticks(8).tickFormat(d=>`${d}kb`)).call(a=>{a.select('.domain').attr('stroke','#1e2d4a');a.selectAll('text').attr('fill','#4a5878').attr('font-size','8px').attr('font-family','DM Mono,monospace');a.selectAll('.tick line').attr('stroke','#1e2d4a');});
  root.append('text').attr('x',iw/2).attr('y',axY+28).attr('text-anchor','middle').attr('font-size','8.5px').attr('font-family','DM Mono,monospace').attr('fill','#3a4a6a').text('Genomic position');
}
