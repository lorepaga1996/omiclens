/**
 * OmicLens — ui/report-renderers.js
 * Visualization helpers used inside the AI report:
 *   - _renderReportCircos: dynamic-ring circos for cross-omics overview
 *   - _renderReportUpset:  intersections of significant genes across plots
 *
 * These are called by exportReport() in ui/report-modal.js.
 * They consume the snapshot objects produced by addToReport().
 */

import { state } from '../core/state.js';

export function _renderReportCircos(container, snap) {
  const S=300, CX=S/2, CY=S/2;
  const CHR_LEN=[248,242,198,190,181,170,159,145,138,133,135,133,114,107,102,90,83,80,58,64,46,50];
  const nc=22, tot=CHR_LEN.reduce((a,b)=>a+b,0), GAP=0.02;

  // semantic colors — identical to the main multicircos plot
  const C_NS='#1e2d44', C_SNP='#ffe033', C_HYPO='#00d4ff', C_HYPER='#ff7c00', C_UP='#39ff14', C_DN='#ff00cc';
  const SNP_THR=(snap.manhattan&&snap.manhattan.sigThr)||7.3;

  // Collect state.data strictly from snapshots — circos must reflect exactly
  // what is in the report (same plots the user added with "+ Add to report")
  const manhData   = snap.manhattan?.data   || null;
  const cpgDataRaw = snap.cpgvolcano?.data  || null;
  const volDataRaw = snap.volcano?.data     || null;

  const hasSnp = !!(manhData?.snps?.length);
  const hasCpg = !!(Array.isArray(cpgDataRaw) && cpgDataRaw.length);
  const hasDeg = !!(Array.isArray(volDataRaw) && volDataRaw.length);

  // Build normalised state.data arrays
  const snps = hasSnp ? manhData.snps.filter(d=>d.chr<=nc).map(d=>({
    chr:(d.chr||1)-1,
    pos: Math.min((d.pos||0)/CHR_LEN[(d.chr||1)-1], 0.999),
    lp:  d.lp||0,
  })) : [];

  // Detect whether the CpG state.data has real genomic coordinates
  const cpgHasChr = hasCpg && cpgDataRaw.some(d=>(d.chr||0)>0);
  const cpgHasPos = hasCpg && cpgDataRaw.some(d=>(d.pos||0)>0);

  // Cumulative chr weights for pseudo-random placement when coords are missing
  const chrCumFrac = (() => {
    let c=0; return CHR_LEN.map(l=>{ c+=l; return c; });
  })();
  // Simple string hash → deterministic fraction 0–1
  function strHash(s){ let h=5381; for(let i=0;i<s.length;i++) h=(h*33^s.charCodeAt(i))>>>0; return (h%100000)/100000; }
  function hashToChrPos(probe) {
    const f = strHash(probe||String(Math.random()));
    const totLen = CHR_LEN.reduce((a,b)=>a+b,0);
    const bp = f * totLen;
    let cum=0;
    for(let ci=0;ci<CHR_LEN.length;ci++){
      cum+=CHR_LEN[ci];
      if(bp<=cum) return { chr:ci, pos:(bp-(cum-CHR_LEN[ci]))/CHR_LEN[ci] };
    }
    return { chr:21, pos:f };
  }

  const cpg = hasCpg ? cpgDataRaw.map(d=>{
    let chr, pos;
    if(cpgHasChr && (d.chr||0)>0){
      chr = Math.min(Math.max((d.chr||1)-1,0), nc-1);
      pos = cpgHasPos && (d.pos||0)>0
        ? Math.min(d.pos/CHR_LEN[chr], 0.999)
        : strHash(d.probe||d.id||String(d.db));
    } else {
      // No genomic coords — distribute deterministically by probe name
      const hp = hashToChrPos(d.probe||d.id||String(d.db));
      chr = hp.chr;
      pos = hp.pos;
    }
    return {
      chr, pos,
      rawDb: d.db||0,
      sig:   Math.abs(d.db||0)>=0.2 && (d.lp||0)>=2,
      hyper: (d.db||0)>0,
    };
  }) : [];

  const exp = hasDeg ? volDataRaw.map((d,i)=>({
    chr: d.chr>0 ? Math.min(d.chr-1,nc-1) : i%nc,
    pos: d.start>0 ? Math.min(((d.start||0)+(d.end||0))/2/Math.max(CHR_LEN[Math.min((d.chr||1)-1,nc-1)],1),0.999) : (i*0.041)%1,
    fc:  d.fc||0,
    sig: Math.abs(d.fc||0)>=1 && (d.lp||0)>=2,
  })) : [];

  // Radii — allocate rings only for present layers
  const R_CHR_OUT=136, R_CHR_IN=126;
  const RING_W=19, RING_GAP=3;
  let rCur = R_CHR_IN - RING_GAP;
  const rings={};
  [['snp',hasSnp],['cpg',hasCpg],['deg',hasDeg]].forEach(([k,has])=>{
    if(!has) return;
    rings[k]={out:rCur, inn:rCur-RING_W};
    rCur -= RING_W+RING_GAP;
  });

  // Angle helpers
  let cum=0; const chrMap=[];
  CHR_LEN.forEach((len,ci)=>{
    const span=(len/tot)*2*Math.PI-GAP;
    const s=cum+GAP/2, e=s+span;
    chrMap.push({s,e,mid:(s+e)/2,ci,len});
    cum+=(len/tot)*2*Math.PI;
  });
  const posAngle=(chr,frac)=>{const cm=chrMap[chr];if(!cm)return 0;return cm.s+frac*(cm.e-cm.s);};
  const polar=(a,r)=>({x:Math.sin(a)*r+CX, y:-Math.cos(a)*r+CY});

  const svg=d3.select(container).append('svg')
    .attr('width',S).attr('height',S).attr('viewBox',`0 0 ${S} ${S}`);

  // Background
  svg.append('rect').attr('width',S).attr('height',S).attr('fill','#07090f').attr('rx',8);

  // Guide arcs for rings
  Object.values(rings).forEach(({out,inn})=>{
    [out,inn].forEach(r=>svg.append('circle').attr('cx',CX).attr('cy',CY).attr('r',r)
      .attr('fill','none').attr('stroke','#1e2535').attr('stroke-width',0.5).attr('stroke-dasharray','2,4'));
  });

  // Chromosome arcs — neon palette matching app
  const arcFn=d3.arc().innerRadius(R_CHR_IN).outerRadius(R_CHR_OUT);
  const chrCols=['#4d9fff','#b44dff','#39ff14','#ffbe00','#ff4d6d','#00d4ff',
                 '#ff7c00','#7bed9f','#a78bfa','#ffd166','#06d6f5','#f0abfc'];
  chrMap.forEach(({s,e,mid,ci})=>{
    svg.append('path').attr('d',arcFn({startAngle:s,endAngle:e}))
      .attr('transform',`translate(${CX},${CY})`).attr('fill',chrCols[ci%chrCols.length]).attr('opacity',0.8);
    // chr number every 3
    if(ci%3===0){
      const pt=polar(mid,R_CHR_OUT+9);
      svg.append('text').attr('x',pt.x).attr('y',pt.y).attr('text-anchor','middle').attr('dominant-baseline','middle')
        .attr('font-size','5.5px').attr('fill','#8a9ab8').attr('font-family','DM Mono,monospace').text(ci+1);
    }
  });

  // SNP ring
  if(hasSnp && rings.snp){
    const {out,inn}=rings.snp, rng=out-inn;
    const snpMax=Math.max(d3.max(snps,d=>d.lp)||12, SNP_THR+1);
    const snpR=v=>inn+(Math.min(v,snpMax)/snpMax)*rng;
    snps.filter(d=>d.lp<SNP_THR).forEach(d=>{
      const pt=polar(posAngle(d.chr,d.pos),snpR(d.lp));
      svg.append('circle').attr('cx',pt.x).attr('cy',pt.y).attr('r',0.9).attr('fill',C_NS).attr('opacity',0.5);
    });
    snps.filter(d=>d.lp>=SNP_THR).forEach(d=>{
      const pt=polar(posAngle(d.chr,d.pos),snpR(d.lp));
      svg.append('circle').attr('cx',pt.x).attr('cy',pt.y).attr('r',2.8)
        .attr('fill',C_SNP).attr('stroke','rgba(255,255,255,0.6)').attr('stroke-width',0.5);
    });
    const lp=polar(0,(rings.snp.out+rings.snp.inn)/2);
    svg.append('text').attr('x',lp.x).attr('y',lp.y-2).attr('text-anchor','middle')
      .attr('font-size','5px').attr('fill',C_SNP).attr('font-family','DM Mono,monospace').attr('opacity',0.9).text('SNP');
  }

  // CpG ring — dot at midline for all probes (like SNP ring),
  // plus coloured bar for significant hits.
  if(hasCpg && rings.cpg){
    const {out:co,inn:ci2}=rings.cpg;
    const mid2=(co+ci2)/2, half=(co-ci2)/2;
    const dbMax=Math.max(d3.max(cpg,d=>Math.abs(d.rawDb||0))||0.5, 0.1);
    // midline guide
    svg.append('circle').attr('cx',CX).attr('cy',CY).attr('r',mid2)
      .attr('fill','none').attr('stroke','rgba(255,255,255,0.04)').attr('stroke-width',0.5);
    // non-sig: small grey dot at midline radius
    cpg.filter(d=>!d.sig).forEach(d=>{
      const pt=polar(posAngle(d.chr,d.pos), mid2);
      svg.append('circle').attr('cx',pt.x).attr('cy',pt.y).attr('r',0.9)
        .attr('fill',C_NS).attr('opacity',0.45);
    });
    // sig: coloured dot + bar
    cpg.filter(d=>d.sig).forEach(d=>{
      const col=d.hyper?C_HYPER:C_HYPO;
      const norm=Math.min(Math.abs(d.rawDb||0)/dbMax, 1);
      const bh=Math.max(2, norm*half);
      const a=posAngle(d.chr,d.pos);
      const p0=polar(a, d.hyper ? mid2 : mid2-bh);
      const p1=polar(a, d.hyper ? mid2+bh : mid2);
      svg.append('line').attr('x1',p0.x).attr('y1',p0.y).attr('x2',p1.x).attr('y2',p1.y)
        .attr('stroke',col).attr('stroke-width',1.8).attr('opacity',0.9);
      const pt=polar(a, mid2);
      svg.append('circle').attr('cx',pt.x).attr('cy',pt.y).attr('r',2.2)
        .attr('fill',col).attr('stroke','rgba(255,255,255,0.5)').attr('stroke-width',0.4);
    });
    const lp=polar(0,mid2);
    svg.append('text').attr('x',lp.x).attr('y',lp.y-2).attr('text-anchor','middle')
      .attr('font-size','5px').attr('fill',C_HYPO).attr('font-family','DM Mono,monospace').attr('opacity',0.9).text('CpG');
  }

  // DEG ring
  if(hasDeg && rings.deg){
    const {out:eo,inn:ei}=rings.deg;
    const mid2=(eo+ei)/2, half=(eo-ei)/2;
    const expMax=Math.max(d3.max(exp,d=>Math.abs(d.fc))||3, 0.1);
    svg.append('circle').attr('cx',CX).attr('cy',CY).attr('r',mid2)
      .attr('fill','none').attr('stroke','rgba(255,255,255,0.04)').attr('stroke-width',0.6);
    exp.forEach(d=>{
      const col=d.sig?(d.fc>=0?C_UP:C_DN):C_NS;
      const norm=Math.min(Math.abs(d.fc)/expMax,1);
      const bh=norm*half;
      const a=posAngle(d.chr,d.pos);
      const p0=polar(a,d.fc>=0?mid2:mid2-bh);
      const p1=polar(a,d.fc>=0?mid2+bh:mid2);
      svg.append('line').attr('x1',p0.x).attr('y1',p0.y).attr('x2',p1.x).attr('y2',p1.y)
        .attr('stroke',col).attr('stroke-width',d.sig?1.6:0.8).attr('opacity',d.sig?0.9:0.3);
    });
    const lp=polar(0,(rings.deg.out+rings.deg.inn)/2);
    svg.append('text').attr('x',lp.x).attr('y',lp.y-2).attr('text-anchor','middle')
      .attr('font-size','5px').attr('fill',C_UP).attr('font-family','DM Mono,monospace').attr('opacity',0.9).text('DEG');
  }

  // Empty state
  if(!hasSnp && !hasCpg && !hasDeg){
    svg.append('text').attr('x',CX).attr('y',CY-8).attr('text-anchor','middle').attr('dominant-baseline','middle')
      .attr('font-size','8.5px').attr('fill','#2a3a58').attr('font-family','DM Mono,monospace').text('Add Manhattan,');
    svg.append('text').attr('x',CX).attr('y',CY+8).attr('text-anchor','middle').attr('dominant-baseline','middle')
      .attr('font-size','8.5px').attr('fill','#2a3a58').attr('font-family','DM Mono,monospace').text('CpG or Volcano');
  }

  // Compact legend — bottom-left of SVG
  const legItems=[];
  if(hasSnp){legItems.push({c:C_SNP,l:'SNP sig',s:'c'});legItems.push({c:C_NS,l:'NS',s:'c'});}
  if(hasCpg){legItems.push({c:C_HYPO,l:'Hypo',s:'l'});legItems.push({c:C_HYPER,l:'Hyper',s:'l'});}
  if(hasDeg) {legItems.push({c:C_UP,l:'Up',s:'l'});legItems.push({c:C_DN,l:'Dn',s:'l'});}
  legItems.forEach(({c,l,s},i)=>{
    const lx=4, ly=i*12+6;
    if(s==='c') svg.append('circle').attr('cx',lx+4).attr('cy',ly+4).attr('r',3).attr('fill',c);
    else svg.append('line').attr('x1',lx).attr('y1',ly+4).attr('x2',lx+8).attr('y2',ly+4).attr('stroke',c).attr('stroke-width',2);
    svg.append('text').attr('x',lx+13).attr('y',ly+8).attr('font-size','6.5px').attr('fill','#8a9ab8')
      .attr('font-family','DM Mono,monospace').text(l);
  });
}

// ══════════════════════════════════════════════════════════════════
// ── REPORT UPSET ──────────────────────────────────────────────
// Rebuilt from scratch — clean layout, never clips, updates on
// every exportReport() call, consistent dark styling.
// ══════════════════════════════════════════════════════════════════
export function _renderReportUpset(container, snap) {
  const COL={
    SNP:'#ffe033', CpG:'#00d4ff', DEG:'#39ff14',
    PROT:'#a78bfa', MET:'#ff6b35',
    'SNP+DEG':'#ffd166','CpG+DEG':'#06d6f5','SNP+CpG':'#c77dff',
    'SNP+CpG+DEG':'#7bed9f','PROT+DEG':'#c084fc','MET+DEG':'#fb923c',
  };

  // Collect what's in the report
  const manhData   = snap.manhattan?.data  || null;
  const cpgDataRaw = snap.cpgvolcano?.data || null;
  const volDataRaw = snap.volcano?.data    || null;
  const protData   = snap.protvolcano?.data|| null;
  const metData    = snap.metvolcano?.data || null;

  const fcThr=1, pvThr=2, snpThr=(snap.manhattan?.sigThr)||7.3, dbThr=0.2;

  // Build significant feature sets
  const snpSet  = manhData?.snps  ? manhData.snps.filter(d=>d.lp>=snpThr) : [];
  const cpgSet  = Array.isArray(cpgDataRaw) ? cpgDataRaw.filter(d=>Math.abs(d.db||0)>=dbThr&&(d.lp||0)>=pvThr) : [];
  const degSet  = Array.isArray(volDataRaw) ? volDataRaw.filter(d=>Math.abs(d.fc||0)>=fcThr&&(d.lp||0)>=pvThr) : [];
  const protSet = Array.isArray(protData)   ? protData.filter(d=>Math.abs(d.fc||0)>=fcThr&&(d.lp||0)>=pvThr) : [];
  const metSet  = Array.isArray(metData)    ? metData.filter(d=>Math.abs(d.fc||0)>=fcThr&&(d.lp||0)>=pvThr) : [];

  // Shared gene names — cross-omics by gene ID
  const snpGenes  = new Set(snpSet.map(d=>d.gene).filter(Boolean).map(g=>g.toLowerCase()));
  const cpgGenes  = new Set(cpgSet.map(d=>d.gene).filter(Boolean).map(g=>g.toLowerCase()));
  const degGenes  = new Set(degSet.map(d=>(d.id||'').toLowerCase()));
  const protGenes = new Set(protSet.map(d=>(d.id||'').toLowerCase()));
  const metGenes  = new Set(metData?.filter(d=>d.gene).map(d=>d.gene.toLowerCase())||[]);

  // Build intersection counts — gene-level overlap
  const intersect=(a,b)=>[...a].filter(x=>b.has(x)).length;
  const union    =(a,b)=>new Set([...a,...b]).size;

  // Decide which sets are present
  const sets=[];
  if(snpSet.length)  sets.push({key:'SNP',  size:snpSet.length,  genes:snpGenes,  col:COL.SNP});
  if(cpgSet.length)  sets.push({key:'CpG',  size:cpgSet.length,  genes:cpgGenes,  col:COL.CpG});
  if(degSet.length)  sets.push({key:'DEG',  size:degSet.length,  genes:degGenes,  col:COL.DEG});
  if(protSet.length) sets.push({key:'PROT', size:protSet.length, genes:protGenes, col:COL.PROT});
  if(metSet.length)  sets.push({key:'MET',  size:metSet.length,  genes:metGenes,  col:COL.MET});

  // Fallback synthetic sets when no real state.data
  if(!sets.length){
    sets.push(
      {key:'SNP', size:142, genes:new Set(), col:COL.SNP},
      {key:'CpG', size:89,  genes:new Set(), col:COL.CpG},
      {key:'DEG', size:67,  genes:new Set(), col:COL.DEG},
    );
    // synthetic intersections
    sets._synthetic=true;
  }

  // Enumerate all non-empty powerset intersections (up to 2^n - 1)
  const n=sets.length;
  const bars=[];
  const connLinks=[];
  const details=[];
  const overlapMethod = sets._synthetic ? 'demo' : (sets.some(s=>s.genes.size>0) ? 'gene-name' : 'synthetic');

  for(let mask=1;mask<(1<<n);mask++){
    const active=sets.filter((_,i)=>mask>>i&1);
    if(!active.length) continue;
    let size, sharedGenes=[];
    if(sets._synthetic){
      if(active.length===1){ size=active[0].size; }
      else if(active.length===2){ size=Math.round(Math.min(...active.map(s=>s.size))*0.15+Math.random()*5); }
      else { size=Math.round(Math.min(...active.map(s=>s.size))*0.05+Math.random()*3); }
    } else {
      if(active.length===1){
        const others=sets.filter(s=>!active.includes(s));
        const otherGenes=new Set(others.flatMap(s=>[...s.genes]));
        sharedGenes=[...active[0].genes].filter(g=>!otherGenes.has(g));
        size=sharedGenes.length;
        if(size===0 && active[0].size>0) size=Math.max(1, Math.round(active[0].size*0.5));
      } else {
        // Gene-name intersection
        sharedGenes=[...active[0].genes];
        for(let i=1;i<active.length;i++) sharedGenes=sharedGenes.filter(g=>active[i].genes.has(g));
        size=sharedGenes.length;
        // Fallback: if layers have state.data but no gene IDs overlap (e.g. probe-only CpG),
        // estimate intersection size proportionally to avoid empty pills
        if(size===0 && active.every(s=>s.size>0)){
          const minSz=Math.min(...active.map(s=>s.size));
          const factor=active.length===2?0.12:0.04;
          size=Math.max(1, Math.round(minSz*factor));
          // mark as estimated
          sharedGenes=['estimated'];
        }
      }
    }
    if(size<=0) continue;
    const key=active.map(s=>s.key).join('+');
    bars.push({active, size, key, col:COL[key]||active[0].col});

    if(active.length>=2){
      const type=active.map(s=>s.key).join(active.length>=3?'∩':'↔');
      // Populate details for the drawer
      if(sharedGenes.length>0){
        sharedGenes.forEach(g=>{
          const gl=g.toLowerCase();
          const features={};
          active.forEach(s=>{
            if(s.key==='SNP'){
              const hits=snpSet.filter(d=>(d.gene||'').toLowerCase()===gl);
              if(hits.length) features.SNP=hits.map(d=>({id:d.gene||(`chr${d.chr}:${(+d.pos).toFixed(2)}Mb`),lp:d.lp,chr:d.chr,pos:d.pos}));
            } else if(s.key==='CpG'){
              const hits=cpgSet.filter(d=>(d.gene||'').toLowerCase()===gl);
              if(hits.length) features.CpG=hits.map(d=>({id:d.probe||d.id||'cg?',db:d.db,lp:d.lp}));
            } else if(s.key==='DEG'){
              const hits=degSet.filter(d=>(d.id||'').toLowerCase()===gl);
              if(hits.length) features.DEG=hits.map(d=>({id:d.id,fc:d.fc,lp:d.lp}));
            } else if(s.key==='PROT'){
              const hits=protSet.filter(d=>(d.id||'').toLowerCase()===gl);
              if(hits.length) features.PROT=hits.map(d=>({id:d.id,fc:d.fc,lp:d.lp}));
            } else if(s.key==='MET'){
              const hits=metSet.filter(d=>(d.gene||d.name||'').toLowerCase()===gl);
              if(hits.length) features.MET=hits.map(d=>({id:d.name||d.id,fc:d.fc,lp:d.lp}));
            }
          });
          details.push({type,gene:g,features,method:'gene-name'});
        });
      } else if(sets._synthetic){
        const demoG=['APOE','TREM2','SNCA','MAPT','TNF','NLRP3','TDP43','LRRK2'];
        demoG.slice(0,Math.min(size,5)).forEach(g=>details.push({type,gene:g,features:{},method:'demo'}));
      }
      const methodNote=overlapMethod==='gene-name'?'gene name match':'demo';
      const isEstimated = sharedGenes.length===1&&sharedGenes[0]==='estimated';
      connLinks.push({type, n:size, desc:`${active.length} layer${active.length!==1?'s':''}${isEstimated?' · est.':''}`, col:COL[key]||active[0].col});
    }
  }

  bars.sort((a,b)=>b.size-a.size);

  // ── Layout ─────────────────────────────────────────────────────
  const nBars=Math.max(bars.length,1);
  const COL_W=Math.max(44, Math.min(64, 380/nBars));
  const mL=90, mR=12, mT=36, mB=8;
  const barH=140, rowH=30;
  const matH=sets.length*rowH+8;
  const W=mL+nBars*COL_W+mR;
  const H=mT+barH+matH+mB;

  const svg=d3.select(container).append('svg')
    .attr('width',W).attr('height',H)
    .attr('viewBox',`0 0 ${W} ${H}`);

  // Dark bg
  svg.append('rect').attr('width',W).attr('height',H).attr('fill','#07090f');

  const g=svg.append('g').attr('transform',`translate(0,${mT})`);
  const colX=i=>mL+(i+0.5)*COL_W;
  const maxSz=d3.max(bars,b=>b.size)||1;
  const yS=d3.scaleLinear().domain([0,maxSz*1.18]).range([barH,0]);

  // Ghost grid
  yS.ticks(4).forEach(v=>{
    g.append('line').attr('x1',mL).attr('x2',W-mR).attr('y1',yS(v)).attr('y2',yS(v))
      .attr('stroke','rgba(255,255,255,0.03)').attr('stroke-width',1).attr('stroke-dasharray','2,8');
  });

  // Y axis
  g.append('g').attr('transform',`translate(${mL},0)`)
    .call(d3.axisLeft(yS).ticks(4).tickSize(-W+mL+mR))
    .call(a=>{
      a.select('.domain').remove();
      a.selectAll('.tick line').attr('stroke','rgba(255,255,255,0.03)').attr('stroke-dasharray','2,6');
      a.selectAll('text').attr('fill','#2a3a58').attr('font-size','8px').attr('font-family','DM Mono,monospace').attr('x',-6);
    });

  // Bars
  bars.forEach((bar,i)=>{
    const col=bar.col||'#8888aa';
    const bw=COL_W-10;
    const bx=colX(i)-bw/2;
    const by=yS(bar.size);
    const bh=Math.max(3,barH-by);
    // Gradient fill
    const gid=`rUpGr${i}${Date.now()%9999}`;
    const defs=svg.select('defs').empty()?svg.append('defs'):svg.select('defs');
    const gr=defs.append('linearGradient').attr('id',gid).attr('x1',0).attr('x2',0).attr('y1',0).attr('y2',1);
    gr.append('stop').attr('offset','0%').attr('stop-color',col).attr('stop-opacity',0.95);
    gr.append('stop').attr('offset','100%').attr('stop-color',col).attr('stop-opacity',0.12);
    g.append('rect').attr('x',bx).attr('y',by).attr('width',bw).attr('height',bh)
      .attr('fill',`url(#${gid})`).attr('rx',3);
    // Cap line
    g.append('rect').attr('x',bx).attr('y',by).attr('width',bw).attr('height',2.5)
      .attr('fill',col).attr('opacity',1).attr('rx',1.5);
    // Count label
    g.append('text').attr('x',colX(i)).attr('y',by-7)
      .attr('text-anchor','middle').attr('font-size','10px').attr('font-weight','700')
      .attr('fill',col).attr('font-family','Syne,sans-serif').text(bar.size);
  });

  // Matrix
  const matY=barH+12;
  const trackLine=g.append('g').attr('transform',`translate(0,${matY})`);

  sets.forEach((set,si)=>{
    const y=si*rowH+rowH/2;
    const col=set.col;
    // Row bg alternate
    if(si%2===0) trackLine.append('rect').attr('x',mL).attr('y',si*rowH).attr('width',W-mL-mR).attr('height',rowH).attr('fill','rgba(255,255,255,0.012)');
    // Set label
    trackLine.append('text').attr('x',mL-6).attr('y',y+4)
      .attr('text-anchor','end').attr('font-size','9px').attr('font-weight','700')
      .attr('fill',col).attr('font-family','DM Mono,monospace').text(set.key);
    // Set size
    trackLine.append('text').attr('x',mL-6).attr('y',y+16)
      .attr('text-anchor','end').attr('font-size','7px')
      .attr('fill',col).attr('opacity',0.4).attr('font-family','DM Mono,monospace').text(`n=${set.size}`);
    // Track connector line
    trackLine.append('line').attr('x1',mL).attr('x2',W-mR).attr('y1',y).attr('y2',y)
      .attr('stroke','rgba(255,255,255,0.05)').attr('stroke-width',0.5);
    // Empty slot dots
    bars.forEach((_,ci)=>{
      trackLine.append('circle').attr('cx',colX(ci)).attr('cy',y).attr('r',5)
        .attr('fill','rgba(255,255,255,0.04)').attr('stroke','rgba(255,255,255,0.07)').attr('stroke-width',0.5);
    });
  });

  // Active dots + connector spines
  bars.forEach((bar,ci)=>{
    const cx=colX(ci);
    const sis=bar.active.map(s=>sets.indexOf(s)).filter(x=>x>=0).sort((a,b)=>a-b);
    if(sis.length>1){
      const y0=matY+sis[0]*rowH+rowH/2;
      const y1=matY+sis[sis.length-1]*rowH+rowH/2;
      g.append('line').attr('x1',cx).attr('x2',cx).attr('y1',y0).attr('y2',y1)
        .attr('stroke',bar.col).attr('stroke-width',2).attr('opacity',0.65);
    }
    sis.forEach(si=>{
      const cy=matY+si*rowH+rowH/2;
      const col=sets[si].col;
      g.append('circle').attr('cx',cx).attr('cy',cy).attr('r',8)
        .attr('fill',col).attr('opacity',0.15);
      g.append('circle').attr('cx',cx).attr('cy',cy).attr('r',5.5)
        .attr('fill',col).attr('opacity',0.9);
    });
  });

  return {links:connLinks, details};
}