/**
 * OmicLens — plots/chromhmm.js
 * Plot renderer for chromhmm.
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

async function _fetchRefSeqGenes(chrom,gStart,gEnd,geneG,xS,geneY,trackH,loadingTxt){
  const TRACKS=['ncbiRefSeqCurated','ncbiRefSeq','refGene'];
  let items=[];
  for(const track of TRACKS){
    try{
      const url=`https://api.genome.ucsc.edu/getData/track?genome=hg38&track=${track}&chrom=${chrom}&start=${gStart}&end=${gEnd}&maxItemsOutput=80`;
      const resp=await fetch(url,{signal:AbortSignal.timeout(10000)});
      if(!resp.ok) continue;
      const json=await resp.json();
      items=json[track]||json.ncbiRefSeqCurated||json.ncbiRefSeq||json.refGene||json.data||[];
      if(items.length) break;
    }catch(e){continue;}
  }
  if(!items.length){
    loadingTxt.text('UCSC unavailable — placeholder shown').attr('fill','#ff5555a0').attr('font-size','8px');
    _drawFallbackGenes(geneG,xS,geneY,gStart,gEnd);
    return;
  }
  loadingTxt.remove();
  const byName={};
  items.forEach(gn=>{const nm=gn.name2||gn.geneName||gn.name||'?';if(!byName[nm]||(gn.txEnd-gn.txStart)>(byName[nm].txEnd-byName[nm].txStart))byName[nm]=gn;});
  const genes=Object.values(byName).sort((a,b)=>a.txStart-b.txStart);
  const rowEnds=[];
  genes.forEach(gn=>{
    const px1=xS(gn.txStart),px2=xS(gn.txEnd);
    let r=0;for(;r<rowEnds.length;r++){if(px1>rowEnds[r]+6){rowEnds[r]=px2;break;}}
    if(r===rowEnds.length)rowEnds.push(px2);
    gn._row=r;
  });
  const rowH=Math.min(16,Math.max(12,(trackH-8)/Math.max(rowEnds.length,1)));
  genes.forEach(gn=>{
    const x1=xS(gn.txStart),x2=xS(gn.txEnd),mid=(x1+x2)/2;
    const ry=geneY+gn._row*rowH+2, dir=gn.strand==='+'?1:-1;
    const isPC=!(gn.name||'').startsWith('NR_'), col=isPC?'#4cc9f0':'#f72585';
    if(x2-x1>16){geneG.append('text').attr('x',Math.max(x1+2,Math.min(mid,x2-2))).attr('y',ry).attr('text-anchor','middle').attr('font-size','7px').attr('font-family','DM Mono,monospace').attr('font-style','italic').attr('fill',col).attr('opacity',0.85).text((gn.name2||gn.geneName||gn.name||'').substring(0,10));}
    geneG.append('line').attr('x1',x1).attr('x2',x2).attr('y1',ry+7).attr('y2',ry+7).attr('stroke',col).attr('stroke-width',1).attr('opacity',0.4);
    for(let px=x1+10;px<x2-4;px+=16){const dx=dir*3;geneG.append('polyline').attr('points',`${px},${ry+3} ${px+dx},${ry+7} ${px},${ry+11}`).attr('fill','none').attr('stroke',col).attr('stroke-width',0.8).attr('opacity',0.4);}
    const exS=(gn.exonStarts||'').split(',').filter(Boolean).map(Number);
    const exE=(gn.exonEnds||'').split(',').filter(Boolean).map(Number);
    const cdsS=gn.cdsStart??gn.txStart,cdsE=gn.cdsEnd??gn.txEnd;
    exS.forEach((es,ei)=>{
      const ee=exE[ei];if(ee===undefined)return;
      const ex1=xS(es),ex2=xS(ee),ew=Math.max(1.5,ex2-ex1),isCDS=ee>cdsS&&es<cdsE;
      geneG.append('rect').attr('x',ex1).attr('y',ry+(isCDS?2:4)).attr('width',ew).attr('height',isCDS?9:5).attr('fill',col).attr('rx',1).attr('opacity',isCDS?0.85:0.38)
        .on('mouseover',e=>showTip(e,`<strong>${gn.name2||gn.name}</strong><br>${gn.strand} · ${isPC?'mRNA':'ncRNA'}<br>Exon ${ei+1}/${exS.length}<br>${es.toLocaleString()}–${ee.toLocaleString()}`)).on('mousemove',moveTip).on('mouseout',hideTip);
    });
  });
  // RefSeq genes loaded silently
}

function _drawFallbackGenes(geneG,xS,geneY,gStart,gEnd){
  const span=gEnd-gStart;
  [[0.05,0.28,'GENE_A',1],[0.33,0.55,'GENE_B',-1],[0.60,0.78,'GENE_C',1],[0.82,0.96,'GENE_D',1]].forEach(([s,e,nm,dir])=>{
    const x1=xS(gStart+s*span),x2=xS(gStart+e*span),mid=(x1+x2)/2;
    geneG.append('line').attr('x1',x1).attr('x2',x2).attr('y1',geneY+11).attr('y2',geneY+11).attr('stroke','#3a5a8a').attr('stroke-width',1).attr('opacity',0.5);
    for(let px=x1+10;px<x2-6;px+=16){const dx=dir*3;geneG.append('polyline').attr('points',`${px},${geneY+7} ${px+dx},${geneY+11} ${px},${geneY+15}`).attr('fill','none').attr('stroke','#3a5a8a').attr('stroke-width',0.8).attr('opacity',0.4);}
    [[0.1,0.22],[0.42,0.58],[0.75,0.90]].forEach(([es,ee])=>{geneG.append('rect').attr('x',x1+(x2-x1)*es).attr('y',geneY+6).attr('width',Math.max(2,(x2-x1)*(ee-es))).attr('height',9).attr('fill','#4cc9f0').attr('rx',1).attr('opacity',0.6);});
    geneG.append('text').attr('x',mid).attr('y',geneY+3).attr('text-anchor','middle').attr('font-size','7.5px').attr('font-family','DM Mono,monospace').attr('font-style','italic').attr('fill','#5a8ab0').text(nm);
  });
}

export function chromhmm(box){
  const ns = Math.round(gc('ns')||3);
  const coordStr = (gc('chrom_coord')||'chr17:7500000-8000000').replace(/,/g,'').replace(/\s/g,'');
  const cm = coordStr.match(/^(chr[\w]+):(\d+)-(\d+)$/i);
  const chrom  = cm ? cm[1] : 'chr17';
  const gStart = cm ? parseInt(cm[2]) : 7500000;
  const gEnd   = cm ? parseInt(cm[3]) : 8000000;
  const rl     = (gEnd - gStart) / 1000;

  const STATES=[
    {id:1, mn:'TssA',     label:'Active TSS',           col:'#ff0000',grp:'Active'},
    {id:2, mn:'TssAFlnk', label:'Flanking Active TSS',  col:'#ff4500',grp:'Active'},
    {id:3, mn:'TxFlnk',   label:'Transcr. at gene 5/3', col:'#32cd32',grp:'Transcribed'},
    {id:4, mn:'Tx',       label:'Strong transcription', col:'#008000',grp:'Transcribed'},
    {id:5, mn:'TxWk',     label:'Weak transcription',   col:'#006400',grp:'Transcribed'},
    {id:6, mn:'EnhG',     label:'Genic enhancers',      col:'#c2e105',grp:'Enhancer'},
    {id:7, mn:'Enh',      label:'Enhancers',            col:'#ffff00',grp:'Enhancer'},
    {id:8, mn:'ZNF/Rpts', label:'ZNF genes & repeats',  col:'#66cdaa',grp:'Other'},
    {id:9, mn:'Het',      label:'Heterochromatin',       col:'#8a91d0',grp:'Repressed'},
    {id:10,mn:'TssBiv',   label:'Bivalent/Poised TSS',  col:'#cd5c5c',grp:'Bivalent'},
    {id:11,mn:'BivFlnk',  label:'Flanking Bivalent TSS',col:'#e9967a',grp:'Bivalent'},
    {id:12,mn:'EnhBiv',   label:'Bivalent enhancer',    col:'#bdb76b',grp:'Bivalent'},
    {id:13,mn:'ReprPC',   label:'Repressed PolyComb',   col:'#808080',grp:'Repressed'},
    {id:14,mn:'ReprPCWk', label:'Weak Repressed PC',    col:'#c0c0c0',grp:'Repressed'},
    {id:15,mn:'Quies',    label:'Quiescent/Low',        col:'#f0f0f0',grp:'Quiescent'},
  ];

  const DEMO_CELLS=['GM12878','H1-hESC','K562','HepG2','HUVEC','IMR90'];
  const TRANS={1:[1,2,3,7,10],2:[1,2,3,6,7],3:[3,4,5,6],4:[4,5,3],5:[4,5,8,14],6:[6,7,3,4],7:[7,6,11,12,14],8:[8,9,5],9:[9,13,14,15],10:[10,11,1,2],11:[11,10,7,12],12:[12,11,7,13],13:[13,14,9,15],14:[14,13,15],15:[15,14,9]};

  let tracks, cellTypes, dataStart, dataEnd, dataChrom;
  if(state.data && state.data.tracks){
    tracks    = state.data.tracks;
    cellTypes = state.data.cellTypes || tracks.map((_,i)=>`Sample${i+1}`);
    dataStart = state.data.gDataStart ?? gStart;
    dataEnd   = state.data.gDataEnd   ?? gEnd;
    dataChrom = state.data.chrom      || chrom;   // use chromosome from the CSV
  } else {
    cellTypes = DEMO_CELLS.slice(0,ns);
    tracks = cellTypes.map(()=>{
      const segs=[]; let pos=0,state=Math.floor(Math.random()*15)+1;
      while(pos<rl){const len=Math.round(Math.abs(randn())*10+2)*2;segs.push({pos,end:Math.min(pos+len,rl),state});pos+=len;const next=TRANS[state];state=next[Math.floor(Math.random()*next.length)];}
      return segs;
    });
    dataStart = gStart;
    dataEnd   = gEnd;
    dataChrom = chrom;
  }

  const nTracks=tracks.length, TRACK_H=24, GAP=3, GENE_H=58, LEG_W=188;
  const PLOT_W=360, m={t:8,r:12,b:20,l:90};
  // H is at least tall enough for 6 tracks + full 15-state legend (313px)
  const minH = m.t + Math.max((TRACK_H+GAP)*6 + GENE_H + 44, 285) + m.b;
  const W=m.l+PLOT_W+24+LEG_W+m.r, H=Math.max(minH, m.t+(TRACK_H+GAP)*nTracks+GENE_H+44+m.b), iw=PLOT_W;

  const allSegs=tracks.flat();
  setStats(nTracks,allSegs.length,allSegs.filter(s=>s.state<=2).length,allSegs.filter(s=>s.state===6||s.state===7).length);
  setLabels('Cell types','Segments','Active TSS','Enhancers');

  const isDemo=!(state.data&&state.data.tracks);
  const xS=isDemo?d3.scaleLinear().domain([0,rl]).range([0,iw]):d3.scaleLinear().domain([dataStart,dataEnd]).range([0,iw]);

  const svg=d3.select(box).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  const g=svg.append('g').attr('transform',`translate(${m.l},${m.t})`);

  // ── Tracks ───────────────────────────────────────────────────
  tracks.forEach((segs,ti)=>{
    const ty=ti*(TRACK_H+GAP);
    g.append('text').attr('x',-8).attr('y',ty+TRACK_H/2+1).attr('text-anchor','end').attr('dominant-baseline','middle')
      .attr('font-size','9px').attr('font-family','DM Mono,monospace').attr('fill','#8a9ab8').attr('font-weight','600')
      .text((cellTypes[ti]||`S${ti+1}`).substring(0,11));
    g.append('rect').attr('x',0).attr('y',ty).attr('width',iw).attr('height',TRACK_H).attr('fill','rgba(255,255,255,.012)');
    segs.forEach(seg=>{
      const st=STATES[seg.state-1]||STATES[14];
      const sx=xS(isDemo?seg.pos:(seg.start??seg.pos)), ex=xS(isDemo?seg.end:(seg.end??seg.pos+1));
      const w=Math.max(1,ex-sx), isQ=st.col==='#f0f0f0';
      g.append('rect').attr('x',sx).attr('y',ty).attr('width',w).attr('height',TRACK_H)
        .attr('fill',isQ?'rgba(200,200,200,0.05)':st.col).attr('opacity',isQ?0.05:0.92)
        .on('mouseover',e=>showTip(e,`<strong>${st.mn}</strong> · ${st.label}<br>Cell: ${cellTypes[ti]}<br>Group: ${st.grp}`))
        .on('mousemove',moveTip).on('mouseout',hideTip);
    });
    g.append('rect').attr('x',0).attr('y',ty).attr('width',iw).attr('height',TRACK_H)
      .attr('fill','none').attr('stroke','#1a2535').attr('stroke-width',0.5);
  });

  // ── RefSeq gene track ────────────────────────────────────────
  const geneY=nTracks*(TRACK_H+GAP)+10;
  g.append('text').attr('x',-18).attr('y',geneY+10).attr('text-anchor','end')
    .attr('font-size','8.5px').attr('font-family','DM Mono,monospace').attr('fill','#4a5878').text('RefSeq');
  const geneG=g.append('g');
  const loadTxt=geneG.append('text').attr('x',iw/2).attr('y',geneY+20).attr('text-anchor','middle')
    .attr('font-size','9px').attr('font-family','DM Mono,monospace').attr('fill','#3a4a6a').text('⟳ Loading genes…');
  // Use coordinates from loaded state.data (dataChrom/Start/End), fallback to UI param
  _fetchRefSeqGenes(dataChrom, dataStart, dataEnd, geneG, xS, geneY, GENE_H, loadTxt);

  // ── X axis ───────────────────────────────────────────────────
  const axisY=geneY+GENE_H+14;
  const _cSpan = isDemo ? rl*1000 : (dataEnd - dataStart);
  const _cTick = isDemo ? (d=>`${d}kb`) : fmtTick(_cSpan);
  g.append('g').attr('transform',`translate(0,${axisY})`)
    .call(d3.axisBottom(xS).ticks(6).tickFormat(_cTick))
    .call(a=>{a.select('.domain').attr('stroke','#1e2d4a');a.selectAll('text').attr('fill','#4a5878').attr('font-size','8px').attr('font-family','DM Mono,monospace');a.selectAll('.tick line').attr('stroke','#1e2d4a');});
  g.append('text').attr('x',iw/2).attr('y',axisY+30).attr('text-anchor','middle')
    .attr('font-size','8px').attr('font-family','DM Mono,monospace').attr('fill','#3a4a6a')
    .text('Genomic position');

  // ── Legend ────────────────────────────────────────────────────
  const legX=iw+26;
  const GROUPS=['Active','Transcribed','Enhancer','Bivalent','Repressed','Quiescent','Other'];
  const grpColors={Active:'#ff4500',Transcribed:'#008000',Enhancer:'#d4c000',Bivalent:'#cd5c5c',Repressed:'#808080',Quiescent:'#555',Other:'#66cdaa'};
  let ly=0;
  GROUPS.forEach(grp=>{
    const states=STATES.filter(s=>s.grp===grp);
    if(!states.length) return;
    g.append('text').attr('x',legX).attr('y',ly+8).attr('font-size','7px').attr('font-family','DM Mono,monospace').attr('font-weight','700').attr('fill',grpColors[grp]||'#5a6a8a').text(grp.toUpperCase());
    ly+=11;
    states.forEach(st=>{
      const isQ=st.col==='#f0f0f0';
      g.append('rect').attr('x',legX).attr('y',ly).attr('width',10).attr('height',8).attr('fill',isQ?'transparent':st.col).attr('rx',1).attr('stroke',isQ?'#3a4a6a':st.col).attr('stroke-width',isQ?1:0);
      g.append('text').attr('x',legX+14).attr('y',ly+7).attr('font-size','7.5px').attr('font-family','DM Mono,monospace').attr('fill','#6a7a9a').text(`${st.mn} · ${st.label.substring(0,18)}`);
      ly+=12;
    });
    ly+=4;
  });
}
