// Plot renderers extracted to plots/<name>.js (Step 4)
/**
 * OmicLens — js/legacy.js
 * TEMPORARY file holding the un-refactored portion of the original
 * monolithic index.html. Loaded as a CLASSIC script (not a module) by
 * boot.js, so that it can keep using implicit globals like `cur`, `PAL`,
 * `data`, `userData`, `META`, `d3`, etc. without being rewritten.
 *
 * What's still in here (to be extracted in later refactor steps):
 *   - 18 plot renderers: manhattan, volcano, upset, multicircos,
 *     heatmap, umap, lollipop, rainfall, chromhmm, chipseq, cpgvolcano,
 *     metvolcano, protvolcano, ppi, protein3d, integration (MOFA/DIABLO),
 *     spatial_viewer, spatial_morph
 *   - Upload modal DOM logic (openUpload, closeUpload, handleFile, applyData)
 *   - Controls builder (buildCtrls, buildPals)
 *   - Render loop (load, render, debounce)
 *   - Inter-plot linking system
 *   - Gene Inspector / Gene Search UI
 *   - AI Report flow, plot-chat, export engine
 *   - Session persistence glue
 *
 * boot.js guarantees these globals exist before this script runs:
 *   PAL, PALS, cur, data, userData, META, P, uid, parsedCSV,
 *   showTip, moveTip, hideTip, rnd, randn, ax, setStats, setLabels,
 *   gc, notif, getNum, getStr, fmtPos, fmtAxisLabel, fmtTick,
 *   _detectPosUnit, _toPosBp, _ND, adaptDataForPlot,
 *   _authHeaders, _handleAuthError, _omicAuthToken
 */

// ── MANHATTAN ─────────────────────────────────────────

// ── VOLCANO ───────────────────────────────────────────

// ── PATHWAY ENRICHMENT BUBBLE PLOT ──────────────────────


// ── PCA / PCoA SCORE PLOT ────────────────────────────


// ── VOLCANO METABOLITI ───────────────────────────────

// ── UPSET PLOT ───────────────────────────────────────
// Classic UpSet layout:
//   - Left: horizontal set-size bars (one per omics layer)
//   - Center bottom: dot matrix showing which sets participate in each intersection
//   - Center top: vertical bar chart of intersection sizes
// Sets: SNP sig · CpG sig (methylation) · DEG sig (expression)

// ── PROTEIN VOLCANO + PTM OVERLAY ────────────────────────────────────────

// ── PPI NETWORK ───────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════
// INTEGRATION — MOFA+ & DIABLO panel
// Renders entirely as HTML inside box (no SVG/canvas needed at load)
// ══════════════════════════════════════════════════════════════════



// ── PROTEIN 3D VIEWER ────────────────────────────────
// Uses NGL.js (WebGL). Features:
//   - Load by PDB ID (RCSB) or UniProt ID (AlphaFold DB)
//   - Upload local .pdb file
//   - Coloring: pLDDT, chain, secondary structure, hydrophobicity, bfactor
//   - Representations: cartoon, surface, licorice, ball+stick, spacefill
//   - pLDDT per-residue profile chart (D3, Cα B-factor)
// pLDDT palette (official AlphaFold):
//   ≥90 → #0053d6  70–89 → #65cbf3  50–69 → #ffdb13  <50 → #ff7d45






// ── UMAP ─────────────────────────────────────────────

// ── VIOLIN ────────────────────────────────────────────


// ── LOLLIPOP ─────────────────────────────────────────

// ── RAINFALL ─────────────────────────────────────────


// ── LOLLIPOP ─────────────────────────────────────────


// ── CpG VOLCANO (Epigenomics) ────────────────────────

// ── CHROMHMM ──────────────────────────────────────────





// ── CHIP-SEQ / ATAC-SEQ — Professional IGV/pyGenomeTracks style ──

function notif(msg){const n=document.getElementById('notif');n.textContent=msg;n.classList.add('show');setTimeout(()=>n.classList.remove('show'),2500)}

// ══════════════════════════════════════════════════════
// ── INTER-PLOT LINKING SYSTEM ──────────────────────────
// Stores: linked features (gene/metabolite names) highlighted across plots
// When user clicks a point, its name is broadcast to all other plots
// ══════════════════════════════════════════════════════
const _linkStore = {
  genes: new Set(),    // gene names highlighted
  mets:  new Set(),    // metabolite names
  snps:  new Set(),    // rsIDs or positions
};
// report-modal block extracted to ui/report-modal.js (Step 3d)

// report-modal block extracted to ui/report-modal.js (Step 3d)



// ══════════════════════════════════════════════════════
// ── CROSS-OMICS LINKING ENGINE ────────────────────────
// Broadcast a gene name from any plot → inspect all omics
// ══════════════════════════════════════════════════════

// gene-inspector code extracted to ui/gene-inspector.js (Step 3c)



// gene-search code extracted to ui/gene-search.js (Step 3b)

function openIntegration() {
  const modal = document.getElementById('integration-modal');
  if (!modal) return;
  modal.classList.add('show');
  const box = document.getElementById('int-panel-box');
  if (box) integration(box);
}

function closeIntegration() {
  const modal = document.getElementById('integration-modal');
  if (modal) modal.classList.remove('show');
}

// gene-search code extracted to ui/gene-search.js (Step 3b)

// gene-search code extracted to ui/gene-search.js (Step 3b)

// ══════════════════════════════════════════════════════
// ── MULTIOMICS LINK DETECTION ─────────────────────────
// Detects which genes/metabolites appear in multiple omics plots
// ══════════════════════════════════════════════════════
// report-modal block extracted to ui/report-modal.js (Step 3d)

// ══════════════════════════════════════════════════════
// ── EXPORT REPORT ─────────────────────────────────────
// ══════════════════════════════════════════════════════
// report-modal block extracted to ui/report-modal.js (Step 3d)


// ══════════════════════════════════════════════════════════════════
// ── REPORT CIRCOS ──────────────────────────────────────────────
// Rebuilt from scratch — dynamic rings, correct data mapping,
// style matches the main multicircos plot.
// ══════════════════════════════════════════════════════════════════
function _renderReportCircos(container, snap) {
  const S=300, CX=S/2, CY=S/2;
  const CHR_LEN=[248,242,198,190,181,170,159,145,138,133,135,133,114,107,102,90,83,80,58,64,46,50];
  const nc=22, tot=CHR_LEN.reduce((a,b)=>a+b,0), GAP=0.02;

  // semantic colors — identical to the main multicircos plot
  const C_NS='#1e2d44', C_SNP='#ffe033', C_HYPO='#00d4ff', C_HYPER='#ff7c00', C_UP='#39ff14', C_DN='#ff00cc';
  const SNP_THR=(snap.manhattan&&snap.manhattan.sigThr)||7.3;

  // Collect data strictly from snapshots — circos must reflect exactly
  // what is in the report (same plots the user added with "+ Add to report")
  const manhData   = snap.manhattan?.data   || null;
  const cpgDataRaw = snap.cpgvolcano?.data  || null;
  const volDataRaw = snap.volcano?.data     || null;

  const hasSnp = !!(manhData?.snps?.length);
  const hasCpg = !!(Array.isArray(cpgDataRaw) && cpgDataRaw.length);
  const hasDeg = !!(Array.isArray(volDataRaw) && volDataRaw.length);

  // Build normalised data arrays
  const snps = hasSnp ? manhData.snps.filter(d=>d.chr<=nc).map(d=>({
    chr:(d.chr||1)-1,
    pos: Math.min((d.pos||0)/CHR_LEN[(d.chr||1)-1], 0.999),
    lp:  d.lp||0,
  })) : [];

  // Detect whether the CpG data has real genomic coordinates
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
function _renderReportUpset(container, snap) {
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

  // Fallback synthetic sets when no real data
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
        // Fallback: if layers have data but no gene IDs overlap (e.g. probe-only CpG),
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

function printReport() {
  window.print();
}

function _downloadSvgAsPng(svgEl, filename) {
  if (!svgEl) return;
  const w = parseInt(svgEl.getAttribute('width'))||400;
  const h = parseInt(svgEl.getAttribute('height'))||400;
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = w*scale; canvas.height = h*scale;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#07090f';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  const svgStr = new XMLSerializer().serializeToString(svgEl);
  const blob = new Blob([svgStr],{type:'image/svg+xml;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    ctx.scale(scale,scale);
    ctx.drawImage(img,0,0);
    const a = document.createElement('a');
    a.download = (filename||'bioviz') + '.png';
    a.href = canvas.toDataURL('image/png');
    a.click();
    URL.revokeObjectURL(url);
    notif('✓ PNG exported');
  };
  img.src = url;
}

function xsvg() {
  const s = document.querySelector('#plot-box svg');
  if (!s) return;

  // Clone the SVG
  const clone = s.cloneNode(true);

  // Ensure required attributes
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  if (!clone.getAttribute('width'))  clone.setAttribute('width',  s.getBoundingClientRect().width);
  if (!clone.getAttribute('height')) clone.setAttribute('height', s.getBoundingClientRect().height);

  // Resolve CSS custom properties by reading from :root computed style
  const rootStyle = getComputedStyle(document.documentElement);
  const vars = {
    '--bg':      rootStyle.getPropertyValue('--bg').trim()      || '#07090f',
    '--surface': rootStyle.getPropertyValue('--surface').trim() || '#0e1118',
    '--panel':   rootStyle.getPropertyValue('--panel').trim()   || '#131720',
    '--border':  rootStyle.getPropertyValue('--border').trim()  || '#1e2535',
    '--border2': rootStyle.getPropertyValue('--border2').trim() || '#2a3348',
    '--text':    rootStyle.getPropertyValue('--text').trim()    || '#c8d3e8',
    '--muted':   rootStyle.getPropertyValue('--muted').trim()   || '#4a5878',
    '--accent':  rootStyle.getPropertyValue('--accent').trim()  || '#4d9fff',
    '--red':     rootStyle.getPropertyValue('--red').trim()     || '#ff4d6d',
    '--green':   rootStyle.getPropertyValue('--green').trim()   || '#39ff14',
    '--yellow':  rootStyle.getPropertyValue('--yellow').trim()  || '#ffbe00',
    '--purple':  rootStyle.getPropertyValue('--purple').trim()  || '#b44dff',
  };

  // Walk all elements and resolve var() in every attribute and style
  function resolveVars(str) {
    if (!str || str.indexOf('var(') < 0) return str;
    return str.replace(/var\(\s*(--[\w-]+)\s*(?:,[^)]+)?\)/g, function(_, name) {
      return vars[name] || '';
    });
  }

  const all = [clone].concat(Array.from(clone.querySelectorAll('*')));
  all.forEach(function(el) {
    // Resolve style attribute
    const style = el.getAttribute('style');
    if (style) el.setAttribute('style', resolveVars(style));

    // Resolve presentation attributes
    ['fill', 'stroke', 'color', 'stop-color'].forEach(function(attr) {
      const val = el.getAttribute(attr);
      if (val) el.setAttribute(attr, resolveVars(val));
    });
  });

  // Inject a <style> block with: dark background + font fallbacks
  const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  styleEl.textContent = [
    'svg { background: ' + vars['--bg'] + '; }',
    'text { font-family: "DM Mono", "Courier New", monospace; }',
    '.domain, .tick line { stroke: ' + vars['--border'] + '; }',
    '.tick text { fill: ' + vars['--muted'] + '; font-size: 9px; }',
  ].join(' ');
  clone.insertBefore(styleEl, clone.firstChild);

  // Remove zoom hint from exported SVG
  clone.querySelectorAll('.zoom-hint').forEach(function(el) { el.remove(); });

  // Serialize and download
  const svgStr = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'omiclens_' + cur + '_' + new Date().toISOString().split('T')[0] + '.svg';
  document.body.appendChild(a);
  a.click();
  setTimeout(function() { document.body.removeChild(a); URL.revokeObjectURL(a.href); }, 500);
  notif('✓ SVG exported');
}
function xpng(){
  const s=document.querySelector('#plot-box svg');
  if(!s)return;
  const clone=s.cloneNode(true);
  clone.querySelectorAll('.zoom-hint').forEach(function(el){el.remove();});
  const w=parseInt(s.getAttribute('width')),h=parseInt(s.getAttribute('height'));
  const c=document.createElement('canvas');c.width=w*2;c.height=h*2;
  const ctx=c.getContext('2d');ctx.fillStyle='#131720';ctx.fillRect(0,0,c.width,c.height);
  const img=new Image();
  img.onload=()=>{ctx.scale(2,2);ctx.drawImage(img,0,0);const a=document.createElement('a');a.download=`bioviz_${cur}.png`;a.href=c.toDataURL('image/png');a.click();notif('✓ PNG @2× exported');};
  img.src=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml;charset=utf-8'}));
}

// ── CSV export of significant data ───────────────────────────────
function xcsv() {
  const d = data;
  if (!d) { notif('⚠ No data loaded'); return; }
  let rows = [], headers = [];

  switch(cur) {
    case 'manhattan': {
      const sigThr = parseFloat(document.getElementById('c_sig')?.value) || 7.3;
      const sig = (d.snps||[]).filter(s => s.lp >= sigThr);
      if (!sig.length) { notif('No significant SNPs at current threshold'); return; }
      headers = ['chr','pos_Mb','neg_log10_p','gene'];
      rows = sig.map(s => [s.chr, s.pos.toFixed(4), s.lp.toFixed(3), s.gene||'']);
      break;
    }
    case 'volcano': {
      const fcThr = parseFloat(document.getElementById('c_fc')?.value) || 1;
      const pvThr = parseFloat(document.getElementById('c_pv')?.value) || 2;
      const sig = (Array.isArray(d)?d:[]).filter(s => Math.abs(s.fc||0) >= fcThr && (s.lp||0) >= pvThr);
      if (!sig.length) { notif('No significant DEGs at current thresholds'); return; }
      headers = ['gene','log2FC','neg_log10_p','direction'];
      rows = sig.map(s => [s.id, (s.fc||0).toFixed(3), (s.lp||0).toFixed(3), s.fc>0?'UP':'DOWN']);
      break;
    }
    case 'metvolcano': {
      const fcThr = (parseFloat(document.getElementById('c_fc')?.value)||2)*0.5;
      const pvThr = parseFloat(document.getElementById('c_pv')?.value)||2;
      const sig = (Array.isArray(d)?d:[]).filter(s => Math.abs(s.fc||0) >= fcThr && (s.lp||0) >= pvThr);
      if (!sig.length) { notif('No significant metabolites at current thresholds'); return; }
      headers = ['metabolite','log2FC','neg_log10_p','vip','gene'];
      rows = sig.map(s => [s.name, (s.fc||0).toFixed(3), (s.lp||0).toFixed(3), (s.vip||0).toFixed(2), s.gene||'']);
      break;
    }
    case 'cpgvolcano': {
      const dbThr = (parseFloat(document.getElementById('c_db')?.value)||4)*0.05;
      const pvThr = parseFloat(document.getElementById('c_pv')?.value)||2;
      const sig = (Array.isArray(d)?d:[]).filter(s => Math.abs(s.db||0) >= dbThr && (s.lp||0) >= pvThr);
      if (!sig.length) { notif('No significant CpG sites at current thresholds'); return; }
      headers = ['probe','delta_beta','neg_log10_p','direction','gene'];
      rows = sig.map(s => [s.probe||'', (s.db||0).toFixed(4), (s.lp||0).toFixed(3),
        (s.db||0)>0?'Hyper':'Hypo', s.gene||'']);
      break;
    }
    case 'protvolcano': {
      const fcThr = parseFloat(document.getElementById('c_fc')?.value)||1;
      const pvThr = parseFloat(document.getElementById('c_pv')?.value)||2;
      const sig = (Array.isArray(d)?d:[]).filter(s => Math.abs(s.fc||0) >= fcThr && (s.lp||0) >= pvThr);
      if (!sig.length) { notif('No significant proteins at current thresholds'); return; }
      headers = ['protein','log2FC','neg_log10_p','direction'];
      rows = sig.map(s => [s.id, (s.fc||0).toFixed(3), (s.lp||0).toFixed(3), s.fc>0?'UP':'DOWN']);
      break;
    }
    case 'heatmap': {
      if (!d.genes || !d.matrix) { notif('No heatmap data'); return; }
      headers = ['gene', ...(d.samples||d.matrix[0]?.map((_,i)=>`S${i+1}`)||[])];
      rows = d.genes.map((g,i) => [g, ...(d.matrix[i]||[]).map(v=>v.toFixed(3))]);
      break;
    }
    default:
      notif('CSV export not available for this plot type');
      return;
  }

  // Build CSV string
  const csv = [headers, ...rows]
    .map(r => r.map(v => {
      const s = String(v);
      return s.includes(',') || s.includes('"') || s.includes('\n') ? '"' + s.replace(/"/g,'""') + '"' : s;
    }).join(','))
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `omiclens_${cur}_sig_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a); a.click();
  setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(a.href); }, 500);
  notif('✓ CSV exported (' + rows.length + ' rows)');
}

// ── DRAG AND DROP ────────────────────────────────────
const dz=document.getElementById('drop-zone');
dz.addEventListener('dragover',e=>{e.preventDefault();dz.classList.add('drag');});
dz.addEventListener('dragleave',()=>dz.classList.remove('drag'));
dz.addEventListener('drop',e=>{e.preventDefault();dz.classList.remove('drag');const f=e.dataTransfer.files[0];if(f)handleFile(f);});

// sidebar / DOM-overrides / boot moved to ui/sidebar.js (Step 3e)

// ══════════════════════════════════════════════════════
// ── AI INTERPRETATION ENGINE ──────────────────────────
// Extracts biological context from current plot and
// calls Anthropic API for expert interpretation
// ══════════════════════════════════════════════════════




function deleteCurrentData() {
  if (!userData[cur]) return;
  delete userData[cur];
  delete _liveData[cur];
  delete _isDemoData[cur];
  delete _plotSnapshots[cur];
  data = null; // must be null BEFORE render() so plot falls through to demo branch
  // remove has-data dot from sidebar button
  const btn = [...document.querySelectorAll('.plot-btn')].find(b => b.getAttribute('onclick') && b.getAttribute('onclick').includes("'" + cur + "'"));
  if (btn) btn.classList.remove('has-data');
  _updateDataStatus();
  // wipe box immediately so user sees instant feedback
  const box = document.getElementById('plot-box');
  box.innerHTML = '';
  box.classList.remove('ani');
  void box.offsetWidth;
  box.classList.add('ani');
  // call the plot function directly — bypasses the userData check in render()
  try {
    ({manhattan,volcano,upset,multicircos,heatmap,umap,lollipop,rainfall,chromhmm,chipseq,metvolcano,cpgvolcano,spatial_viewer,spatial_morph,protvolcano,ppi}[cur])(box);
  } catch(e) { console.error(e); }
  notify('Demo data restored');
}




// ══════════════════════════════════════════════════════════════
// ── AI ENGINE v2 — uses /api/ai/report and /api/ai/plot ───────
// ══════════════════════════════════════════════════════════════

// report-modal block extracted to ui/report-modal.js (Step 3d)


// ── INIT ─────────────────────────────────────────────

// ══════════════════════════════════════════════════════════════
// ── SPATIAL TRANSCRIPTOMICS — 10x Visium Engine ───────────────
// Supports: matrix.mtx · barcodes.tsv · features.tsv
//           tissue_positions.csv · tissue_hires_image.png
//           scalefactors_json.json
// ══════════════════════════════════════════════════════════════

// Global Visium data store

// ── CSS for Spatial UI ────────────────────────────────────────
(function injectSpatialCSS(){
  if(document.getElementById('spatial-css')) return;
  const s = document.createElement('style');
  s.id = 'spatial-css';
  s.textContent = `
#spatial-toolbar {
  display:flex; align-items:center; gap:8px; flex-wrap:wrap;
  padding:10px 14px; background:rgba(14,17,24,.95);
  border-bottom:1px solid var(--border); flex-shrink:0;
}
.sp-toggle {
  display:flex; background:var(--panel); border:1px solid var(--border2);
  border-radius:4px; overflow:hidden;
}
.sp-toggle-btn {
  padding:4px 12px; font-family:'DM Mono',monospace; font-size:10px;
  font-weight:600; cursor:pointer; border:none; color:var(--muted);
  background:transparent; letter-spacing:.5px; transition:all .15s;
}
.sp-toggle-btn.active { background:var(--accent); color:#000; }
.sp-gene-select {
  background:var(--panel); border:1px solid var(--border2); color:var(--text);
  font-family:'DM Mono',monospace; font-size:10px; padding:4px 8px;
  border-radius:4px; outline:none; max-width:160px;
}
.sp-gene-search {
  background:var(--panel); border:1px solid var(--border2); color:var(--text);
  font-family:'DM Mono',monospace; font-size:10px; padding:4px 8px;
  border-radius:4px; outline:none; width:140px;
}
.sp-gene-search:focus { border-color:var(--accent); }
#spatial-canvas-wrap {
  flex:1; position:relative; overflow:hidden; background:#07090f;
  display:flex; align-items:center; justify-content:center;
}
#spatial-bg-canvas { position:absolute; top:0; left:0; }
#spatial-svg-layer { position:absolute; top:0; left:0; overflow:visible; }
#spatial-colorbar {
  position:absolute; right:12px; top:50%; transform:translateY(-50%);
  display:flex; flex-direction:column; align-items:center; gap:3px;
  pointer-events:none;
}
.sp-cb-label { font-family:'DM Mono',monospace; font-size:8px; color:#5a6a8a; }
.sp-cb-rect { width:12px; height:120px; border-radius:6px; }
#spatial-legend {
  position:absolute; left:10px; top:10px;
  background:rgba(7,9,15,.82); border:1px solid rgba(255,255,255,.08);
  border-radius:6px; padding:8px 10px; pointer-events:none;
}
.sp-leg-item { display:flex; align-items:center; gap:6px; margin-bottom:4px; }
.sp-leg-dot { width:8px; height:8px; border-radius:50%; flex-shrink:0; }
.sp-leg-label { font-family:'DM Mono',monospace; font-size:8.5px; color:#7a8aaa; }
#spatial-file-drop {
  position:absolute; inset:0; display:flex; flex-direction:column;
  align-items:center; justify-content:center; gap:14px;
  background:rgba(7,9,15,.96);
}
.sp-drop-title { font-family:'Syne',sans-serif; font-size:15px; font-weight:700; color:#c8d3e8; }
.sp-drop-grid {
  display:grid; grid-template-columns:1fr 1fr; gap:8px; width:440px;
}
.sp-drop-file {
  display:flex; align-items:center; gap:8px; padding:8px 12px;
  background:rgba(255,255,255,.03); border:1px dashed var(--border2);
  border-radius:6px; cursor:pointer; transition:all .15s; position:relative;
}
.sp-drop-file:hover, .sp-drop-file.loaded { border-color:var(--accent); background:rgba(77,159,255,.06); }
.sp-drop-file.loaded { border-style:solid; }
.sp-drop-file input { position:absolute; inset:0; opacity:0; cursor:pointer; }
.sp-file-icon { font-size:18px; flex-shrink:0; }
.sp-file-label { font-family:'DM Mono',monospace; font-size:10px; color:var(--muted); line-height:1.35; }
.sp-file-label strong { display:block; color:var(--text); }
.sp-file-check { margin-left:auto; color:var(--green); font-size:13px; display:none; }
.sp-drop-file.loaded .sp-file-check { display:block; }
.sp-demo-btn {
  font-family:'DM Mono',monospace; font-size:11px; font-weight:600;
  padding:8px 24px; border-radius:5px; cursor:pointer;
  background:rgba(77,159,255,.08); border:1px solid rgba(77,159,255,.3);
  color:var(--accent); letter-spacing:.5px; transition:all .15s;
}
.sp-demo-btn:hover { background:rgba(77,159,255,.18); }
.sp-proceed-btn {
  font-family:'Syne',sans-serif; font-size:12px; font-weight:700;
  padding:9px 28px; border-radius:5px; cursor:pointer;
  background:var(--accent); border:none; color:#000; letter-spacing:.5px;
  transition:all .15s; display:none;
}
.sp-proceed-btn.visible { display:inline-block; }
.sp-proceed-btn:hover { background:#33ecff; }
  `;
  document.head.appendChild(s);
})();

// ── MAIN SPATIAL VIEWER ───────────────────────────────────────

// ── File loaders ───────────────────────────────────────────────

// ── AI MORPHO ANNOTATOR ───────────────────────────────────────

// ══════════════════════════════════════════════════════
// ── SESSION PERSISTENCE ───────────────────────────────
// ══════════════════════════════════════════════════════
async function _sessionSave() {
  for (const [key, ud] of Object.entries(userData)) {
    if (ud) await Session.saveUserData(key, ud);
  }
  await Session.saveAppState({ cur, PAL });
  await Session.saveSnapshots(_plotSnapshots);
}

async function _sessionRestore() {
  try {
    const saved = await Session.loadAllUserData();
    let anyRestored = false;
    for (const [key, ud] of Object.entries(saved)) {
      if (ud && ud.raw) {
        userData[key] = ud;
        anyRestored = true;
        const btn = [...document.querySelectorAll('.plot-btn')]
          .find(b => b.getAttribute('onclick') && b.getAttribute('onclick').includes("'" + key + "'"));
        if (btn) btn.classList.add('has-data');
      }
    }
    const state = await Session.loadAppState();
    const validPlots = {manhattan:1,volcano:1,heatmap:1,umap:1,lollipop:1,rainfall:1,
      chromhmm:1,chipseq:1,cpgvolcano:1,protein3d:1,protvolcano:1,
      ppi:1,metvolcano:1,upset:1,spatial_viewer:1};
    if (state) {
      if (state.PAL && PALS[state.PAL]) PAL = state.PAL;
      if (state.cur && validPlots[state.cur]) {
        cur = state.cur;
        const meta = META[cur];
        if (meta) {
          document.getElementById('ptitle').textContent = meta.title;
          document.getElementById('pdesc').textContent  = meta.desc;
        }
        const matchBtn = [...document.querySelectorAll('.plot-btn')]
          .find(b => b.getAttribute('onclick') && b.getAttribute('onclick').includes("'" + cur + "'"));
        if (matchBtn) {
          document.querySelectorAll('.plot-btn').forEach(b => b.classList.remove('active'));
          matchBtn.classList.add('active');
        }
      }
    }
    const snaps = await Session.loadSnapshots();
    for (const [k, v] of Object.entries(snaps)) _plotSnapshots[k] = v;
    _updateReportBadge();
    buildCtrls(cur); buildPals(); render(); updateDataBadge();
    if (anyRestored) notif('✓ Session restored');
  } catch(e) {
    console.warn('[OmicLens] Session restore failed:', e);
    buildCtrls(cur); buildPals(); render(); updateDataBadge();
  }
}

// Patch applyData / clearData to auto-save
const _origApplyData = applyData;
window.applyData = async function() { _origApplyData(); await _sessionSave(); };
const _origClearData = clearData;
window.clearData = async function() {
  const key = cur; _origClearData(); await Session.deleteUserData(key); await _sessionSave();
};
const _origBuildPals = buildPals;
window.buildPals = function() { _origBuildPals(); Session.saveAppState({ cur, PAL }).catch(() => {}); };

// sidebar / DOM-overrides / boot moved to ui/sidebar.js (Step 3e)

// sidebar / DOM-overrides / boot moved to ui/sidebar.js (Step 3e)

// sidebar / DOM-overrides / boot moved to ui/sidebar.js (Step 3e)

// sidebar / DOM-overrides / boot moved to ui/sidebar.js (Step 3e)






// ══════════════════════════════════════════════════════════════
// ── FIX 2: DOMAIN SELECTOR
// ══════════════════════════════════════════════════════════════
window._omicDomain      = localStorage.getItem('omiclens_domain')       || 'neurodegeneration';
window._omicDomainLabel = localStorage.getItem('omiclens_domain_label') || 'Neurodegeneration';

(async function _initDomainSelector() {
  try {
    const r = await fetch('/api/domains');
    if (!r.ok) return;
    const { domains, default: def } = await r.json();
    const sel = document.getElementById('domain-selector');
    if (!sel) return;
    domains.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = d.label;
      if (d.id === (window._omicDomain || def)) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', () => {
      const chosen = domains.find(d => d.id === sel.value);
      window._omicDomain      = sel.value;
      window._omicDomainLabel = chosen ? chosen.label : sel.value;
      localStorage.setItem('omiclens_domain',       sel.value);
      localStorage.setItem('omiclens_domain_label', window._omicDomainLabel);
      notif('Domain: ' + window._omicDomainLabel);
    });
  } catch(e) {}
})();

// ══════════════════════════════════════════════════════════════
// ── FIX 3: AUTH TOKEN HELPER
// ══════════════════════════════════════════════════════════════
window._omicAuthToken = sessionStorage.getItem('omiclens_token') || '';

function _authHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (window._omicAuthToken) h['X-OmicLens-Token'] = window._omicAuthToken;
  return h;
}

window._handleAuthError = function() {
  const t = prompt('This OmicLens instance requires an access token:');
  if (t) {
    window._omicAuthToken = t.trim();
    sessionStorage.setItem('omiclens_token', window._omicAuthToken);
    notif('Token saved. Retry your request.');
  }
};

// ══════════════════════════════════════════════════════════════
// ── FIX 2+3: Patch existing AI calls to send domain + auth
// ══════════════════════════════════════════════════════════════
// Wrap generateAIReport to inject domain into the fetch body
const _origGenerateAIReport = generateAIReport;
generateAIReport = async function() {
  // Patch fetch temporarily to inject domain + auth headers
  const _origFetch = window.fetch;
  window.fetch = function(url, opts) {
    if (url === '/api/ai/report' && opts && opts.body) {
      try {
        const body = JSON.parse(opts.body);
        body.domain = window._omicDomain || 'neurodegeneration';
        opts.body = JSON.stringify(body);
        opts.headers = _authHeaders();
      } catch(e) {}
    }
    return _origFetch.apply(this, arguments);
  };
  try {
    await _origGenerateAIReport.apply(this, arguments);
  } finally {
    window.fetch = _origFetch;
  }
};

// Wrap interpretPlot to inject domain + auth
const _origInterpretPlot = interpretPlot;
interpretPlot = async function() {
  const _origFetch = window.fetch;
  window.fetch = function(url, opts) {
    if (url === '/api/ai/plot' && opts && opts.body) {
      try {
        const body = JSON.parse(opts.body);
        body.domain = window._omicDomain || 'neurodegeneration';
        opts.body = JSON.stringify(body);
        opts.headers = _authHeaders();
      } catch(e) {}
    }
    return _origFetch.apply(this, arguments);
  };
  try {
    await _origInterpretPlot.apply(this, arguments);
  } finally {
    window.fetch = _origFetch;
  }
};

// ══════════════════════════════════════════════════════════════
// ── FIX 5: MOFA/DIABLO DISCLAIMER in integration modal
// ══════════════════════════════════════════════════════════════
// Inject disclaimer banners after the integration modal renders.
// We hook openIntegration() to add the banners once the modal is shown.
const _origOpenIntegration = openIntegration;
openIntegration = function() {
  _origOpenIntegration.apply(this, arguments);
  setTimeout(() => {
    const mofaTitle = document.querySelector('#integration-inner [style*="MOFA+"]');
    const diabloTitle = document.querySelector('#integration-inner [style*="DIABLO"]');
    const disclaimerCSS = 'font-size:9px;color:#3a4a6a;background:rgba(77,159,255,.06);border:1px solid rgba(77,159,255,.18);border-radius:6px;padding:6px 8px;margin-bottom:12px;line-height:1.4;font-family:\'DM Mono\',monospace;';
    if (mofaTitle && !mofaTitle.parentNode.querySelector('.mofa-disclaimer')) {
      const d = document.createElement('div');
      d.className = 'mofa-disclaimer';
      d.style.cssText = disclaimerCSS;
      d.innerHTML = '⚠ Pure-NumPy approximation of MOFA+ (Argelaguet et al. 2018). Results may differ from <code>mofapy2</code>.';
      mofaTitle.insertAdjacentElement('afterend', d);
    }
    if (diabloTitle && !diabloTitle.parentNode.querySelector('.diablo-disclaimer')) {
      const d = document.createElement('div');
      d.className = 'diablo-disclaimer';
      d.style.cssText = disclaimerCSS.replace('77,159,255', '0,212,120');
      d.innerHTML = '⚠ Pure-NumPy approximation of DIABLO (Singh et al. 2019). Results may differ from <code>mixOmics</code>.';
      diabloTitle.insertAdjacentElement('afterend', d);
    }
  }, 200);
};

// ══════════════════════════════════════════════════════════════
// ── FEATURE 3: PLOT CHAT — contextual multi-turn chat
// ══════════════════════════════════════════════════════════════

// ══════════════════════════════════════════════════════════════════
// ── EXPORT ENGINE v3
// Philosophy: capture the report-inner DOM exactly as rendered.
// Strip only UI chrome (buttons, selectors, progress bars).
// Replace SVG thumbnails with pre-captured PNGs for fidelity.
// Inline main.css so the exported file is fully self-contained.
// ══════════════════════════════════════════════════════════════════

// ── Fetch main.css and return its text (cached after first call) ──
var _cachedCSS = null;
async function _fetchCSS() {
  if (_cachedCSS) return _cachedCSS;
  try {
    var r = await fetch('/css/main.css');
    _cachedCSS = await r.text();
  } catch(e) {
    _cachedCSS = '';
  }
  return _cachedCSS;
}

// ── Build the export HTML from what's currently in the DOM ────────
async function _buildExportFromDOM() {
  // 1. Make sure the report modal content is populated
  await exportReport(true);   // populates report-inner, closes modal silently

  // 2. Grab the report-inner element
  var inner = document.getElementById('report-inner');
  if (!inner) throw new Error('report-inner not found');

  // 3. Deep clone
  var clone = inner.cloneNode(true);

  // 4. Strip interactive / UI-only elements from the clone
  var toRemove = [
    // Close (✕) button at top
    'button[onclick*="classList.remove"]',
    // Zoom hint labels on plots
    '.zoom-hint',
    // Export buttons footer
    '#export-html-btn',
    // The entire footer div that contains the export buttons
    'div[style*="justify-content:flex-end"]',
    // Domain selector row
    '#domain-selector',
    'label[style*="text-transform:uppercase"]',
    'div[style*="margin-bottom:10px"]',   // the domain label+select wrapper
    // Generate Analysis button
    '#ai-generate-btn',
    // Progress steps (hidden but in DOM)
    '#ai-progress',
    // Remove buttons on plot cards
    'button[onclick*="_plotSnapshots"]',
    // The action buttons row in ai-report-actions
    '.ai-report-actions',
  ];
  toRemove.forEach(function(sel) {
    clone.querySelectorAll(sel).forEach(function(el) { el.remove(); });
  });

  // 5. Replace SVG thumbnails with pre-captured PNGs
  // The report-body contains report-plot-card divs with an SVG in the first child
  var snap = _plotSnapshots;
  clone.querySelectorAll('.report-plot-card').forEach(function(card) {
    // Find the SVG wrapper (first child of card)
    var svgWrap = card.querySelector('div[style*="width:240px"]') ||
                  card.querySelector('svg')?.parentElement;
    if (!svgWrap) return;

    // Find which snapshot this card belongs to by matching title text
    var titleEl = card.querySelector('[style*="font-family:\'Syne\'"]') ||
                  card.querySelector('[style*="font-weight:700"]');
    var title = titleEl ? titleEl.textContent.trim() : '';
    var matchSnap = Object.values(snap).find(function(s) {
      return s.title === title && !s._isIntegration;
    });

    if (matchSnap && matchSnap.png && matchSnap.png.length > 100) {
      // Replace the SVG wrapper with a full-width PNG image
      var img = document.createElement('img');
      img.src = matchSnap.png;
      img.style.cssText = 'width:100%;height:auto;display:block;border-radius:6px;';
      img.alt = title;
      svgWrap.replaceWith(img);
    }
  });

  // 6. Make ai-output-wrap always visible (it may be display:none if AI not run)
  var aiWrap = clone.querySelector('#ai-output-wrap');
  if (aiWrap) aiWrap.style.display = 'block';

  // 7. Get the inner HTML of the clone
  var bodyHTML = clone.innerHTML;

  // 8. Fetch the app CSS
  var css = await _fetchCSS();

  // 9. Add print-specific CSS
  var printCSS = [
    '@media print {',
    '  body { background: #07090f !important; }',
    '  .report-plot-card { page-break-inside: avoid; }',
    '  .report-section { page-break-inside: avoid; }',
    '  #ai-report-section { page-break-before: auto; }',
    '  button { display: none !important; }',
    '  select { display: none !important; }',
    '  label { display: none !important; }',
    '  #ai-progress { display: none !important; }',
    '  @page { margin: 1.5cm; }',
    '}',
    // Ensure dark background renders in print
    '* { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }',
  ].join('\n');

  // 10. Assemble full HTML document
  var html = [
    '<!DOCTYPE html>',
    '<html lang="en" style="background:#07090f">',
    '<head>',
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    '<title>OmicLens Report</title>',
    '<link rel="preconnect" href="https://fonts.googleapis.com">',
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
    '<link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@300;400;500&family=Syne:wght@600;700;800&family=Space+Grotesk:wght@300;400;700&display=swap" rel="stylesheet">',
    '<style>',
    css,
    printCSS,
    '/* Render the report-inner as a standalone page */',
    'html, body { min-height: 100vh; display: flex; align-items: flex-start; justify-content: center; padding: 32px; }',
    '#report-inner { position: relative; width: 100%; max-width: 980px; }',
    '</style>',
    '</head>',
    '<body>',
    '<div id="report-inner">',
    bodyHTML,
    '</div>',
    '</body>',
    '</html>',
  ].join('\n');

  return html;
}

// ── Download as .html file ────────────────────────────────────────
// report-modal block extracted to ui/report-modal.js (Step 3d)


// ── Patch exportReport to support silent mode ─────────────────────
const _origExportReport = exportReport;
exportReport = async function(silent) {
  await _origExportReport.apply(this, arguments);
  if (silent === true) {
    document.getElementById('report-modal').classList.remove('show');
  }
};



