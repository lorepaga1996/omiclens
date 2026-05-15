/**
 * OmicLens — plots/multicircos.js
 * Plot renderer for multicircos.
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

export function multicircos(box){
  const W=540, H=540, CX=W/2, CY=H/2;
  const nc    = Math.round(gc('nc')  ||12);
  const nsnp  = Math.round(gc('nsnp')||80);
  const ncpg  = Math.round(gc('ncpg')||100);
  const nexp  = Math.round(gc('nexp')||40);
  const pCut  = (gc('psig') ||5)*0.01;   // FDR/p-value cutoff
  const dBeta = (gc('dbeta')||2)*0.1;    // |Δβ| min — default 0.2 (literature standard)
  const fcMin = (gc('fcmin')||5)*0.2;    // |log₂FC| min — default 1.0 (2× change)

  // semantic colors — fixed, never change with palette
  const C_NS        = '#2a3550';   // not significant: dark slate
  const C_SNP_SIG   = '#ffe033';   // sig SNP: yellow
  const C_CPG_HYPO  = '#00d4ff';   // sig hypomethyl: cyan
  const C_CPG_HYPER = '#ff7c00';   // sig hypermethyl: orange
  const C_EXP_UP    = '#39ff14';   // sig up-regulated: neon green
  const C_EXP_DN    = '#ff00cc';   // sig down-regulated: magenta
  const SNP_THR     = 7.3;         // −log10(5e-8)

  const CHR_LEN=[248,242,198,190,181,170,159,145,138,133,135,133,114,107,102,90,83,80,58,64,46,50];
  const usedLen=CHR_LEN.slice(0,nc);
  const tot=usedLen.reduce((a,b)=>a+b,0);
  const GAP=0.022;

  // radii
  const R_CHR_OUT=230, R_CHR_IN=212;
  const R_SNP_OUT=207, R_SNP_IN=178;
  const R_CPG_OUT=173, R_CPG_IN=150;
  const R_EXP_OUT=145, R_EXP_IN=118;

  // ── Pull from sibling plots if no dedicated CSV uploaded ──────
  // If manhattan / volcano / cpgvolcano have real state.data loaded,
  // use it — so the circos reflects what the user is actually analysing.
  if (!state.data) {
    const mh  = _liveData['manhattan'];
    const vol = _liveData['volcano'];
    const cpgD= _liveData['cpgvolcano'];

    const hasRealMh  = mh  && !_isDemoData['manhattan']   && Array.isArray(mh.snps)  && mh.snps.length;
    const hasRealVol = vol && !_isDemoData['volcano']      && Array.isArray(vol)       && vol.length;
    const hasRealCpg = cpgD&& !_isDemoData['cpgvolcano']  && Array.isArray(cpgD)      && cpgD.length;

    if (hasRealMh || hasRealVol || hasRealCpg) {
      // Build circos state.data from live sibling plots
      const snps = hasRealMh ? mh.snps.map(d => ({
        chr: (d.chr||1)-1,
        pos: Math.min((d.pos||0)/((CHR_LEN[(d.chr||1)-1])||200), 0.999),
        lp:  d.lp||0,
        pvalue: d.pvalue||null,
      })) : [];

      const cpg = hasRealCpg ? cpgD.map(d => ({
        chr: Math.min(Math.max((d.chr||1)-1, 0), nc-1),
        pos: Math.min((d.pos||0)/((CHR_LEN[Math.max((d.chr||1)-1,0)])||200), 0.999),
        beta: d.db!=null ? 0.5+(d.db/2) : (d.beta||0.5),
        pvalue: d.pvalue||d.p||null,
      })) : [];

      const exp = hasRealVol ? vol.map(d => ({
        chr: Math.floor(Math.random()*nc),  // volcano has no chr — distribute evenly
        pos: Math.random(),
        fc: d.fc||0,
        pvalue: d.pvalue||d.p||null,
      })) : [];

      state.data = { snps, cpg, exp };
    }
  }

  if(!state.data){
    // demo: assign pvalue randomly, correlated with effect size
    const snps=Array.from({length:nsnp},()=>{
      const lp=Math.abs(randn())*2+(Math.random()<0.06?rnd(4,10):0);
      return{chr:Math.floor(rnd(0,nc)),pos:Math.random(),lp,pvalue:Math.pow(10,-lp)};
    });
    const cpg=Array.from({length:ncpg},()=>{
      const beta=Math.random()<0.5?rnd(0.04,0.28):rnd(0.72,0.96);
      const sig=Math.random()<0.5;
      return{chr:Math.floor(rnd(0,nc)),pos:Math.random(),beta,pvalue:sig?rnd(0.0001,0.03):rnd(0.06,0.6)};
    });
    const exp=Array.from({length:nexp},()=>{
      const fc=randn()*1.2+(Math.random()<0.2?rnd(2,5)*(Math.random()<0.5?1:-1):0);
      const sig=Math.abs(fc)>1.5&&Math.random()<0.6;
      return{chr:Math.floor(rnd(0,nc)),pos:Math.random(),fc,pvalue:sig?rnd(0.0001,0.04):rnd(0.06,0.7)};
    });
    state.data={snps,cpg,exp};
  }

  // significance helpers
  // SNP: sig if lp >= SNP_THR OR (pvalue present and < pCut)
  const snpSig=d=>(d.pvalue!=null?d.pvalue<pCut:d.lp>=SNP_THR);
  // CpG: sig if pvalue < pCut AND |beta-0.5| >= dBeta
  const cpgSig=d=>d.pvalue!=null?(d.pvalue<pCut&&Math.abs(d.beta-0.5)>=dBeta):(Math.abs(d.beta-0.5)>=dBeta);
  const cpgHyper=d=>d.beta>0.5;
  // Expr: sig if pvalue < pCut (or |fc|>1.5 if no pvalue)
  const expSig=d=>(d.pvalue!=null?d.pvalue<pCut:true)&&Math.abs(d.fc)>=fcMin;
  const expUp=d=>d.fc>=0;

  const nSnpSig=(state.data.snps||[]).filter(snpSig).length;
  const nCpgSig=(state.data.cpg||[]).filter(cpgSig).length;
  const nExpSig=(state.data.exp||[]).filter(expSig).length;
  setStats(nc, nSnpSig+'/'+(state.data.snps||[]).length, nCpgSig+'/'+(state.data.cpg||[]).length, nExpSig+'/'+(state.data.exp||[]).length);
  setLabels('Cromosomi','SNP sig/tot','CpG sig/tot','DEG sig/tot');

  // angle map
  let cum=0;
  const chrMap=[];
  usedLen.forEach((len,ci)=>{
    const span=(len/tot)*2*Math.PI-GAP;
    const s=cum+GAP/2, e=s+span;
    chrMap.push({s,e,mid:(s+e)/2,ci,len});
    cum+=(len/tot)*2*Math.PI;
  });
  const posAngle=(chr,frac)=>{if(!chrMap[chr])return 0;const{s,e}=chrMap[chr];return s+frac*(e-s);};
  const polar=(a,r)=>({x:Math.sin(a)*r,y:-Math.cos(a)*r});

  const svg=d3.select(box).append('svg').attr('width',W).attr('height',H).attr('viewBox',`0 0 ${W} ${H}`);
  const g=svg.append('g').attr('transform',`translate(${CX},${CY})`);

  // ring guides
  [R_SNP_OUT,R_SNP_IN,R_CPG_OUT,R_CPG_IN,R_EXP_OUT,R_EXP_IN].forEach(r=>{
    g.append('circle').attr('r',r).attr('fill','none')
      .attr('stroke','#1e2535').attr('stroke-width',0.5).attr('stroke-dasharray','2,5');
  });

  // ── Ring 1: Chromosomes ──
  chrMap.forEach(({s,e,mid,ci})=>{
    const arc=d3.arc().innerRadius(R_CHR_IN).outerRadius(R_CHR_OUT).startAngle(s).endAngle(e);
    g.append('path').attr('d',arc()).attr('fill',P()[ci%P().length]).attr('opacity',0.80)
      .on('mouseover',ev=>showTip(ev,`<strong>CHR${ci+1}</strong>${usedLen[ci]} Mb`))
      .on('mousemove',moveTip).on('mouseout',hideTip);
    const lp=polar(mid,R_CHR_OUT+12);
    g.append('text').attr('x',lp.x).attr('y',lp.y)
      .attr('text-anchor','middle').attr('dominant-baseline','middle')
      .attr('font-size','7.5px').attr('font-weight','600')
      .attr('font-family','DM Mono,monospace').attr('fill','#9aaac8').text(ci+1);
  });

  // ── Ring 2: SNP — non-sig grey, sig yellow ──
  const snpRng=R_SNP_OUT-R_SNP_IN;
  const snpMax=Math.max(d3.max(state.data.snps||[],d=>d.lp)||10, SNP_THR+1);
  const snpR=v=>R_SNP_IN+(Math.min(v,snpMax)/snpMax)*snpRng;
  // draw non-sig first (behind)
  (state.data.snps||[]).filter(d=>d.chr<nc&&!snpSig(d)).forEach(d=>{
    const pt=polar(posAngle(d.chr,d.pos),snpR(d.lp));
    g.append('circle').attr('cx',pt.x).attr('cy',pt.y).attr('r',1.3)
      .attr('fill',C_NS).attr('opacity',0.65)
      .on('mouseover',ev=>showTip(ev,`<strong>SNP ns · CHR${d.chr+1}</strong>−log₁₀p: ${d.lp.toFixed(2)}${d.pvalue!=null?'<br>p: '+d.pvalue.toExponential(2):''}`))
      .on('mousemove',moveTip).on('mouseout',hideTip);
  });
  // sig on top
  (state.data.snps||[]).filter(d=>d.chr<nc&&snpSig(d)).forEach(d=>{
    const pt=polar(posAngle(d.chr,d.pos),snpR(d.lp));
    g.append('circle').attr('cx',pt.x).attr('cy',pt.y).attr('r',3.2)
      .attr('fill',C_SNP_SIG).attr('stroke','#fff').attr('stroke-width',0.6).attr('opacity',1)
      .on('mouseover',ev=>showTip(ev,`<strong>★ SNP sig · CHR${d.chr+1}</strong>−log₁₀p: ${d.lp.toFixed(2)}${d.pvalue!=null?'<br>p: '+d.pvalue.toExponential(2):''}`))
      .on('mousemove',moveTip).on('mouseout',hideTip);
  });

  // ── Ring 3: CpG — ns grey, hypo-sig cyan, hyper-sig orange ──
  const cpgRng=R_CPG_OUT-R_CPG_IN;
  (state.data.cpg||[]).filter(d=>d.chr<nc).forEach(d=>{
    const sig=cpgSig(d);
    const col=sig?(cpgHyper(d)?C_CPG_HYPER:C_CPG_HYPO):C_NS;
    const barH=d.beta*cpgRng;
    const a=posAngle(d.chr,d.pos);
    const p0=polar(a,R_CPG_IN), p1=polar(a,R_CPG_IN+barH);
    g.append('line')
      .attr('x1',p0.x).attr('y1',p0.y).attr('x2',p1.x).attr('y2',p1.y)
      .attr('stroke',col).attr('stroke-width',sig?1.6:1.0).attr('opacity',sig?0.9:0.4)
      .on('mouseover',ev=>showTip(ev,`<strong>${sig?(cpgHyper(d)?'Hyper':'Hypo')+'methyl. sig':'CpG ns'} · CHR${d.chr+1}</strong>β: ${d.beta.toFixed(3)}${d.pvalue!=null?'<br>p: '+d.pvalue.toExponential(2):''}`))
      .on('mousemove',moveTip).on('mouseout',hideTip);
  });

  // ── Ring 4: Expression — ns grey, up-sig green, down-sig magenta ──
  const expMid=(R_EXP_OUT+R_EXP_IN)/2;
  const expHalf=(R_EXP_OUT-R_EXP_IN)/2;
  const expMax=Math.max(d3.max(state.data.exp||[],d=>Math.abs(d.fc))||3,0.1);
  g.append('circle').attr('r',expMid).attr('fill','none')
    .attr('stroke','rgba(255,255,255,0.07)').attr('stroke-width',0.8);
  (state.data.exp||[]).filter(d=>d.chr<nc).forEach(d=>{
    const sig=expSig(d), up=expUp(d);
    const col=sig?(up?C_EXP_UP:C_EXP_DN):C_NS;
    const norm=Math.min(Math.abs(d.fc)/expMax,1);
    const barH=norm*expHalf;
    const a=posAngle(d.chr,d.pos);
    const p0=polar(a,up?expMid:expMid-barH);
    const p1=polar(a,up?expMid+barH:expMid);
    g.append('line')
      .attr('x1',p0.x).attr('y1',p0.y).attr('x2',p1.x).attr('y2',p1.y)
      .attr('stroke',col).attr('stroke-width',sig?1.7:1.0).attr('opacity',sig?0.9:0.35)
      .on('mouseover',ev=>showTip(ev,`<strong>${sig?(up?'▲ Up':'▼ Down')+' sig':'Gene ns'} · CHR${d.chr+1}</strong>log₂FC: ${d.fc.toFixed(2)}${d.pvalue!=null?'<br>p: '+d.pvalue.toExponential(2):''}`))
      .on('mousemove',moveTip).on('mouseout',hideTip);
  });

  // ── Legend ──
  const legItems=[
    {col:C_NS,       label:'Non significant',                                shape:'c', r:3},
    {col:C_SNP_SIG,  label:`SNP sig. (p<5×10⁻⁸)`,                          shape:'c', r:4},
    {col:C_CPG_HYPO, label:`CpG hypomethyl. sig. (p<${pCut} & |Δβ|≥${dBeta.toFixed(1)})`,shape:'l'},
    {col:C_CPG_HYPER,label:`CpG hypermethyl. sig. (p<${pCut} & |Δβ|≥${dBeta.toFixed(1)})`,shape:'l'},
    {col:C_EXP_UP,   label:`Up sig. (p<${pCut} & log₂FC≥${fcMin.toFixed(1)})`,            shape:'l'},
    {col:C_EXP_DN,   label:`Down sig. (p<${pCut} & log₂FC≤-${fcMin.toFixed(1)})`,         shape:'l'},
  ];
  const lx=-CX+10, ly=CY-legItems.length*14-4;
  legItems.forEach((item,i)=>{
    const y=ly+i*14;
    if(item.shape==='c'){
      g.append('circle').attr('cx',lx+5).attr('cy',y+1).attr('r',item.r||3.5)
        .attr('fill',item.col).attr('stroke',item.col===C_SNP_SIG?'#fff':'none').attr('stroke-width',0.5);
    } else {
      g.append('line').attr('x1',lx).attr('x2',lx+12).attr('y1',y+1).attr('y2',y+1)
        .attr('stroke',item.col).attr('stroke-width',2.5);
    }
    g.append('text').attr('x',lx+16).attr('y',y+5)
      .attr('font-size','8px').attr('font-family','DM Mono,monospace')
      .attr('fill','#8a9ab8').text(item.label);
  });

  // ── Ring labels in last gap ──
  const lastChr=chrMap[chrMap.length-1];
  const gapA=lastChr.e+GAP*0.5;
  [{r:(R_CHR_OUT+R_CHR_IN)/2,label:'Chr'},{r:(R_SNP_OUT+R_SNP_IN)/2,label:'SNP'},
   {r:(R_CPG_OUT+R_CPG_IN)/2,label:'Methyl.'},{r:(R_EXP_OUT+R_EXP_IN)/2,label:'Expr.'}]
  .forEach(({r,label})=>{
    const lp=polar(gapA,r);
    g.append('text').attr('x',lp.x+3).attr('y',lp.y)
      .attr('dominant-baseline','middle').attr('font-size','7px')
      .attr('font-family','DM Mono,monospace').attr('fill','#3a4a6a').text(label);
  });
}
