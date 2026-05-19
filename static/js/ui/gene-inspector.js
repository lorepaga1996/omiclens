/**
 * OmicLens — ui/gene-inspector.js
 * Cross-omics linking engine + gene inspector panel.
 * See REFACTOR.md for architecture and coupling notes.
 */

import { state, userData } from '../core/state.js';
import { gc } from '../core/utils.js';
import { load } from '../core/ui-bootstrap.js';

const Security = (typeof window !== 'undefined' && window.Security) ||
                 { esc: (s) => String(s ?? ''), escAttr: (s) => String(s ?? '') };

// Per-plot data snapshots for live inspection (separate from report snapshots)
export const _liveData = {};     // plotKey → current data object (set on each render)
export const _isDemoData = {};   // plotKey → true if data came from demo generator, false if from CSV

// Gene omic config: what each layer shows and its accent color

// ── STATIC KNOWLEDGE BASE: gene → protein + metabolites ─────
// Sources: UniProt, HMDB, KEGG, literature (neurodegenerative focus)
export const _GENE_KB = {
  SNCA:    { protein:'α-Synuclein (SNCA)', uniprot:'P37840', mw:'14.5 kDa',
             metabolites:['Dopamine','L-DOPA','Serotonin','Glutathione','ATP','Ceramide'],
             pathway:'Dopaminergic synapse · Parkinson disease' },
  LRRK2:  { protein:'Leucine-rich repeat kinase 2', uniprot:'Q5S007', mw:'286.1 kDa',
             metabolites:['ATP','ADP','Rab8A','Rab10','Dopamine'],
             pathway:'LRRK2 signaling · Endosomal trafficking' },
  MAPT:   { protein:'Microtubule-associated protein tau', uniprot:'P10636', mw:'78.9 kDa',
             metabolites:['ATP','Tubulin','Phosphoserine','Arachidonic acid'],
             pathway:'Neurodegeneration · Tauopathy' },
  APP:    { protein:'Amyloid precursor protein', uniprot:'P05067', mw:'86.9 kDa',
             metabolites:['Amyloid-β42','Amyloid-β40','sAPPα','sAPPβ','AICD'],
             pathway:'Alzheimer disease · Amyloid processing' },
  PSEN1:  { protein:'Presenilin-1', uniprot:'P49768', mw:'52.7 kDa',
             metabolites:['Amyloid-β42','Amyloid-β40','Notch ICD'],
             pathway:'γ-Secretase complex · Notch signaling' },
  PSEN2:  { protein:'Presenilin-2', uniprot:'P49810', mw:'54.0 kDa',
             metabolites:['Amyloid-β42','Calcium'],
             pathway:'γ-Secretase complex · ER calcium homeostasis' },
  APOE:   { protein:'Apolipoprotein E', uniprot:'P02649', mw:'36.1 kDa',
             metabolites:['Cholesterol','Triglycerides','Phosphatidylcholine','LDL','HDL'],
             pathway:'Lipid metabolism · Amyloid clearance' },
  TREM2:  { protein:'Triggering receptor on myeloid cells 2', uniprot:'Q9NZC2', mw:'26.1 kDa',
             metabolites:['Phosphatidylserine','Cholesterol','Ceramide','IL-6','TNF-α'],
             pathway:'Microglial activation · Lipid phagocytosis' },
  GBA:    { protein:'Glucocerebrosidase (β-glucosidase)', uniprot:'P04062', mw:'59.7 kDa',
             metabolites:['Glucosylceramide','Ceramide','Glucosylsphingosine','Sphingosine'],
             pathway:'Sphingolipid metabolism · Lysosomal pathway' },
  PINK1:  { protein:'PTEN-induced kinase 1', uniprot:'Q9BXM7', mw:'62.8 kDa',
             metabolites:['ATP','ADP','Ubiquitin','VDAC1'],
             pathway:'Mitophagy · Mitochondrial quality control' },
  PARK2:  { protein:'Parkin (E3 ubiquitin ligase)', uniprot:'O60260', mw:'51.6 kDa',
             metabolites:['Ubiquitin','ATP','Misfolded proteins'],
             pathway:'Ubiquitin-proteasome · Mitophagy' },
  DJ1:    { protein:'Protein deglycase DJ-1', uniprot:'Q99497', mw:'19.9 kDa',
             metabolites:['Hydrogen peroxide','Glyoxal','Methylglyoxal','Glutathione'],
             pathway:'Oxidative stress response · Neuroprotection' },
  TDP43:  { protein:'TAR DNA-binding protein 43', uniprot:'Q13148', mw:'44.7 kDa',
             metabolites:['mRNA','snRNA','Stress granule components'],
             pathway:'RNA processing · ALS/FTD pathology' },
  FUS:    { protein:'RNA-binding protein FUS', uniprot:'P35637', mw:'53.4 kDa',
             metabolites:['mRNA','pre-mRNA','Stress granule components'],
             pathway:'RNA splicing · ALS pathology' },
  SOD1:   { protein:'Superoxide dismutase [Cu-Zn]', uniprot:'P00441', mw:'15.9 kDa',
             metabolites:['Superoxide','Hydrogen peroxide','Copper','Zinc'],
             pathway:'Oxidative stress · ALS pathology' },
  C9orf72:{ protein:'Guanine nucleotide exchange C9orf72', uniprot:'Q96LT7', mw:'54.1 kDa',
             metabolites:['G-quadruplex RNA','DPR proteins','Poly-GA','Poly-GR'],
             pathway:'Autophagy regulation · ALS/FTD' },
  HTT:    { protein:'Huntingtin', uniprot:'P42858', mw:'347.6 kDa',
             metabolites:['GABA','Dopamine','ATP','Huntingtin aggregates'],
             pathway:'Huntington disease · Striatal neurodegeneration' },
  BDNF:   { protein:'Brain-derived neurotrophic factor', uniprot:'P23560', mw:'27.8 kDa',
             metabolites:['Serotonin','Dopamine','Glutamate','cAMP','CREB'],
             pathway:'Neurotrophin signaling · Synaptic plasticity' },
  NTRK2:  { protein:'BDNF/NT-3 growth factor receptor (TrkB)', uniprot:'Q16620', mw:'92.0 kDa',
             metabolites:['BDNF','PI3P','cAMP','DAG'],
             pathway:'MAPK · PI3K-Akt · Neurotrophin signaling' },
  GDNF:   { protein:'Glial cell-derived neurotrophic factor', uniprot:'P39905', mw:'24.4 kDa',
             metabolites:['Dopamine','RET receptor','GFRA1'],
             pathway:'GDNF family signaling · Dopaminergic survival' },
  TNF:    { protein:'Tumor necrosis factor', uniprot:'P01375', mw:'25.6 kDa',
             metabolites:['NF-κB','IL-6','IL-1β','Ceramide','ROS'],
             pathway:'TNF signaling · Neuroinflammation' },
  IL1B:   { protein:'Interleukin-1β', uniprot:'P01584', mw:'30.7 kDa',
             metabolites:['Prostaglandin E2','IL-6','NF-κB','Caspase-1'],
             pathway:'Inflammasome · IL-1 signaling' },
  IL6:    { protein:'Interleukin-6', uniprot:'P05231', mw:'23.7 kDa',
             metabolites:['STAT3','JAK1','CRP','Hepcidin'],
             pathway:'JAK-STAT signaling · Acute phase response' },
  NLRP3:  { protein:'NACHT LRR PYD domain-containing 3', uniprot:'Q8WK57', mw:'118.2 kDa',
             metabolites:['Caspase-1','IL-1β','IL-18','Uric acid','ATP'],
             pathway:'Inflammasome activation · Pyroptosis' },
  BECN1:  { protein:'Beclin-1', uniprot:'Q14457', mw:'52.0 kDa',
             metabolites:['PI3P','LC3','Autophagosome'],
             pathway:'Autophagy initiation · PI3K-III complex' },
  ATG5:   { protein:'Autophagy protein 5', uniprot:'Q9H1Y0', mw:'32.3 kDa',
             metabolites:['LC3-II','Autophagosome','Ubiquitin'],
             pathway:'Autophagosome formation' },
  SQSTM1: { protein:'Sequestosome-1 (p62)', uniprot:'Q13501', mw:'47.7 kDa',
             metabolites:['Ubiquitin','LC3','NF-κB','Keap1'],
             pathway:'Selective autophagy · NRF2 signaling' },
  TH:     { protein:'Tyrosine hydroxylase', uniprot:'P07101', mw:'58.5 kDa',
             metabolites:['L-DOPA','Dopamine','L-Tyrosine','BH4','Norepinephrine'],
             pathway:'Catecholamine biosynthesis · Dopaminergic neurons' },
  DAT1:   { protein:'Dopamine transporter (SLC6A3)', uniprot:'Q01959', mw:'68.5 kDa',
             metabolites:['Dopamine','Amphetamine','Cocaine','Na+'],
             pathway:'Dopamine reuptake · Synaptic transmission' },
  DRD2:   { protein:'Dopamine receptor D2', uniprot:'P14416', mw:'50.6 kDa',
             metabolites:['Dopamine','cAMP','GABA','Adenosine'],
             pathway:'Dopaminergic signaling · G-protein coupled' },
  DRD1:   { protein:'Dopamine receptor D1', uniprot:'P21728', mw:'49.3 kDa',
             metabolites:['Dopamine','cAMP','PKA','DARPP-32'],
             pathway:'Dopaminergic signaling · Striatum' },
  COMT:   { protein:'Catechol-O-methyltransferase', uniprot:'P21964', mw:'30.0 kDa',
             metabolites:['Dopamine','3-Methoxytyramine','Epinephrine','SAM','SAH'],
             pathway:'Catecholamine degradation · Prefrontal cortex' },
  CHAT:   { protein:'Choline O-acetyltransferase', uniprot:'P28329', mw:'67.6 kDa',
             metabolites:['Acetylcholine','Choline','Acetyl-CoA'],
             pathway:'Cholinergic synapse · ACh biosynthesis' },
  ACHE:   { protein:'Acetylcholinesterase', uniprot:'P22303', mw:'67.8 kDa',
             metabolites:['Acetylcholine','Choline','Acetate'],
             pathway:'Cholinergic synapse · ACh hydrolysis' },
  SOD2:   { protein:'Superoxide dismutase [Mn] (MnSOD)', uniprot:'P04179', mw:'24.7 kDa',
             metabolites:['Superoxide','Hydrogen peroxide','Manganese'],
             pathway:'Mitochondrial ROS · Oxidative stress' },
  NFE2L2: { protein:'Nuclear factor erythroid 2-related factor 2 (NRF2)', uniprot:'Q16236', mw:'67.8 kDa',
             metabolites:['Glutathione','Heme oxygenase','NQO1','Keap1'],
             pathway:'Antioxidant response · ARE pathway' },
  VCP:    { protein:'Valosin-containing protein (p97/VCP)', uniprot:'P55072', mw:'97.2 kDa',
             metabolites:['ATP','Ubiquitin','ERAD substrates'],
             pathway:'Proteasomal degradation · ER-associated degradation' },
  ATXN2:  { protein:'Ataxin-2', uniprot:'Q99700', mw:'144.5 kDa',
             metabolites:['mRNA','Poly-Q aggregates','TDP-43'],
             pathway:'RNA metabolism · SCA2 · ALS modifier' },
  NOTCH3: { protein:'Neurogenic locus notch homolog 3', uniprot:'Q9UM47', mw:'244.6 kDa',
             metabolites:['Notch ICD','CADASIL aggregates','Jagged1'],
             pathway:'Notch signaling · Vascular smooth muscle' },
  IBA1:   { protein:'Ionized calcium-binding adapter molecule 1', uniprot:'P55008', mw:'16.7 kDa',
             metabolites:['Calcium','Actin','F-actin'],
             pathway:'Microglial activation · Phagocytosis' },
  P2RY12: { protein:'P2Y purinoceptor 12', uniprot:'Q9Y5Y9', mw:'38.5 kDa',
             metabolites:['ADP','ATP','cAMP'],
             pathway:'Microglial surveillance · Purinergic signaling' },
  TREM2:  { protein:'Triggering receptor on myeloid cells 2', uniprot:'Q9NZC2', mw:'26.1 kDa',
             metabolites:['Phosphatidylserine','Cholesterol','Ceramide','IL-6','TNF-α'],
             pathway:'Microglial activation · Lipid phagocytosis' },
  CASP3:  { protein:'Caspase-3', uniprot:'P42574', mw:'31.7 kDa',
             metabolites:['Cytochrome c','PARP','Apoptotic bodies'],
             pathway:'Apoptosis · Caspase cascade' },
  BCL2:   { protein:'Apoptosis regulator Bcl-2', uniprot:'P10415', mw:'26.2 kDa',
             metabolites:['Cytochrome c','Bax','BH3 proteins'],
             pathway:'Apoptosis regulation · Mitochondrial outer membrane' },
};

// Lookup function: returns KB entry for a gene (case-insensitive)
export function _kbLookup(gene) {
  const key = Object.keys(_GENE_KB).find(k => k.toLowerCase() === gene.toLowerCase());
  return key ? _GENE_KB[key] : null;
}

export const _GI_LAYERS = [
  { key:'manhattan',  label:'Genomics', sublabel:'GWAS', omic:'Genomics',         icon:'🏙️', color:'#ffbe00',
    find: (gene, d) => {
      if (!d?.snps) return null;
      const hits = d.snps.filter(s => s.gene && s.gene.toLowerCase() === gene.toLowerCase());
      if (!hits.length) return null;
      const top = hits.sort((a,b)=>b.lp-a.lp)[0];
      const sigThr = gc('sig') || 7.3;
      const pval = Math.pow(10, -top.lp);
      const pStr = pval < 0.001 ? pval.toExponential(2) : pval.toFixed(4);
      return { found: true, status: `${hits.length} SNP${hits.length>1?'s':''}`,
        detail: `${hits.length>1?'top hit: ':''}CHR${top.chr}:${Math.round(top.pos*1e6)}<br>p = ${pStr}`, sig: top.lp >= sigThr };
    }
  },
  { key:'lollipop',   label:'Genomics', sublabel:'Mutations', omic:'Genomics',     icon:'🍭', color:'#b44dff',
    find: (gene, d) => {
      const muts = d?.muts || (Array.isArray(d) ? d : null);
      if (!muts) return null;
      const hits = muts.filter(m => m.gene && m.gene.toLowerCase() === gene.toLowerCase());
      if (!hits.length) return null;
      const total = hits.reduce((a,b)=>a+(b.count||1),0);
      return { found: true, status: `${hits.length} mutation${hits.length>1?'s':''}`,
        detail: `total count ${total} · types: ${[...new Set(hits.map(m=>m.type))].join(', ')}` };
    }
  },
  { key:'cpgvolcano', label:'Epigenomics', sublabel:'DNA Methylation', omic:'Epigenomics', icon:'🌊', color:'#00d4ff',
    find: (gene, d) => {
      if (!Array.isArray(d)) return null;
      const hits = d.filter(r => r.gene && r.gene.toLowerCase() === gene.toLowerCase());
      if (!hits.length) return null;
      const top = hits.sort((a,b) => b.lp - a.lp)[0];
      const dbThr = (gc('db') || 4) * 0.05;
      const pvThrCpg = gc('pv') || 2;
      const pval = Math.pow(10, -top.lp);
      const pStr = pval < 0.001 ? pval.toExponential(2) : pval.toFixed(4);
      return { found: true,
        status: `${hits.length} CpG site${hits.length>1?'s':''}`,
        detail: `${hits.length>1?`top hit: ${top.probe||'n/a'}<br>`:''}Δβ = ${top.db!=null?top.db.toFixed(3):'n/a'} · p = ${pStr}`, sig: top.lp >= pvThrCpg && Math.abs(top.db||0) >= dbThr };
    }
  },
  { key:'volcano',    label:'Transcriptomics', sublabel:'DEG Volcano', omic:'Transcriptomics', icon:'🌋', color:'#39ff14',
    find: (gene, d) => {
      if (!Array.isArray(d)) return null;
      const hit = d.find(r => (r.id||'').toLowerCase() === gene.toLowerCase());
      if (!hit) return null;
      const fcThrVol = gc('fc') || 1;
      const pvThrVol = gc('pv') || 2;
      const pval = Math.pow(10, -hit.lp);
      const pStr = pval < 0.001 ? pval.toExponential(2) : pval.toFixed(4);
      return { found: true,
        status: hit.fc > 0 ? '↑ Upregulated' : '↓ Downregulated',
        detail: `log₂FC = ${hit.fc!=null?hit.fc.toFixed(2):'n/a'} · p = ${pStr}`, sig: hit.lp >= pvThrVol && Math.abs(hit.fc||0) >= fcThrVol };
    }
  },
  { key:'heatmap',    label:'Transcriptomics', sublabel:'Hierarchical Clustering', omic:'Transcriptomics', icon:'🔥', color:'#ff4d6d',
    find: (gene, d) => {
      if (!d?.genes) return null;
      const idx = d.genes.findIndex(g => g.toLowerCase() === gene.toLowerCase());
      if (idx < 0) return null;
      const row = d.matrix[idx];
      const mean = row ? (row.reduce((a,b)=>a+b,0)/row.length) : 0;
      const absM = Math.abs(mean);
      return { found: true, status: 'In matrix', detail: `mean z = ${mean.toFixed(2)}`, sig: absM >= 1.0 };
    }
  },
  { key:'umap', label:'Transcriptomics', sublabel:'scRNA-seq · UMAP', omic:'Transcriptomics', icon:'🔮', color:'#c084fc',
    find: (gene, d) => {
      if (!Array.isArray(d)) return null;
      const gl = gene.toLowerCase();
      // support both wide-matrix format (_expr) and legacy single-gene format
      const gKey = (d._geneCols||[]).find(g=>g.toLowerCase()===gl);
      const expressing = gKey
        ? d.filter(r => r._expr && (r._expr[gKey]||0) > 0.05)
        : d.filter(r => r.gene && r.gene.toLowerCase() === gl && (r.expr||0) > 0);
      if (!expressing.length) return { found: false };
      const clusterCounts = {};
      expressing.forEach(r => { const k = String(r.k); clusterCounts[k] = (clusterCounts[k]||0)+1; });
      const topEntry = Object.entries(clusterCounts).sort((a,b)=>b[1]-a[1])[0];
      const topName = isNaN(+topEntry[0]) ? topEntry[0] : `C${+topEntry[0]+1}`;
      const pct = ((expressing.length / d.length)*100).toFixed(1);
      const vals = gKey
        ? expressing.map(r=>r._expr[gKey])
        : expressing.map(r=>r.expr||0);
      const meanExpr = (vals.reduce((s,v)=>s+v,0)/vals.length).toFixed(2);
      return {
        found: true,
        status: `${expressing.length} cells (${pct}%)`,
        detail: `top cluster: ${topName} · n=${topEntry[1]}<br>mean expr = ${meanExpr}`,
        sig: expressing.length > d.length * 0.03,
        _geneToHighlight: gene,
      };
    }
  },
  { key:'protein3d',  label:'Proteomics', sublabel:'Structure', omic:'Proteomics',        icon:'🔬', color:'#4d9fff',
    find: (gene, d) => {
      const kb = _kbLookup(gene);
      if (!kb) return null;
      return { found: true, status: kb.protein,
        detail: `UniProt: ${kb.uniprot} · ${kb.mw}` };
    }
  },
  { key:'protvolcano', label:'Proteomics', sublabel:'Protein Volcano · PTM', omic:'Proteomics', icon:'🌪️', color:'#a78bfa',
    find: (gene, d) => {
      if (!Array.isArray(d)) return null;
      const hit = d.find(r => (r.id||'').toLowerCase() === gene.toLowerCase());
      if (!hit) return null;
      const fcThr = gc('fc') || 1;
      const pvThr = gc('pv') || 2;
      const pval = Math.pow(10, -hit.lp);
      const pStr = pval < 0.001 ? pval.toExponential(2) : pval.toFixed(4);
      const ptmStr = (hit.ptms||[]).length
        ? `<br>PTMs: ${hit.ptms.map(p=>p.site).join(', ')}`
        : '';
      return {
        found: true,
        status: hit.fc > 0 ? '↑ Upregulated' : '↓ Downregulated',
        detail: `log₂FC = ${hit.fc.toFixed(2)} · p = ${pStr}${ptmStr}`,
        sig: hit.lp >= pvThr && Math.abs(hit.fc||0) >= fcThr,
      };
    }
  },
  { key:'ppi', label:'Proteomics', sublabel:'PPI Network', omic:'Proteomics', icon:'🕸️', color:'#f0abfc',
    find: (gene, d) => {
      if (!Array.isArray(d)) return null;
      const gl = gene.toLowerCase();
      const edges = d.filter(e => e.a?.toLowerCase()===gl || e.b?.toLowerCase()===gl);
      if (!edges.length) return null;
      const partners = [...new Set(edges.map(e => e.a.toLowerCase()===gl ? e.b : e.a))];
      const maxScore = d3.max(edges, e=>e.score)||0;
      return {
        found: true,
        status: `${edges.length} interaction${edges.length!==1?'s':''}`,
        detail: `partners: ${partners.slice(0,4).join(', ')}${partners.length>4?'…':''}<br>max score = ${maxScore.toFixed(2)}`,
        sig: edges.length >= 3,
      };
    }
  },
  { key:'metvolcano', label:'Metabolomics', sublabel:'Differential Metabolite', omic:'Metabolomics', icon:'🦋', color:'#ff6b35',
    find: (gene, d) => {
      if (!Array.isArray(d)) return null;
      const fcThrMet = (gc('fc')||2)*0.5;
      const pvThrMet = gc('pv')||2;
      // Match by gene column OR by metabolite name matching gene
      const hits = d.filter(r =>
        (r.gene||'').toLowerCase() === gene.toLowerCase() ||
        (r.name||'').toLowerCase() === gene.toLowerCase()
      );
      if (!hits.length) return null;
      const sigHits = hits.filter(r => Math.abs(r.fc||0) >= fcThrMet && (r.lp||0) >= pvThrMet);
      const top = [...hits].sort((a,b) => Math.abs(b.fc||0) - Math.abs(a.fc||0))[0];
      const names = [...new Set(sigHits.map(r=>r.name))].slice(0,3).join(' · ');
      const pval = Math.pow(10, -(top.lp||0));
      const pStr = pval < 0.001 ? pval.toExponential(2) : pval.toFixed(4);
      return {
        found: true,
        status: `${sigHits.length} significant metabolite${sigHits.length!==1?'s':''}`,
        detail: sigHits.length
          ? `${names}${sigHits.length>3?'…':''}<br>top |FC| = ${Math.abs(top.fc).toFixed(2)} · p = ${pStr}`
          : `top |FC| = ${Math.abs(top.fc).toFixed(2)} · p = ${pStr}`,
        sig: sigHits.length > 0
      };
    }
  },
  { key:'spatial_viewer', label:'Spatial', sublabel:'Visium · Gene expression', omic:'Spatial', icon:'🗺️', color:'#00eeff',
    find: (gene, d) => {
      if (!d?.spots) return null;
      const v = window._visium;

      // Search 1: cluster label match
      const clusterHits = d.spots.filter(s =>
        s.cluster && s.cluster.toLowerCase().includes(gene.toLowerCase())
      );

      // Search 2: gene in expression matrix
      let exprHits = 0, maxExpr = 0, meanExpr = 0;
      if (v.features && v.matrix) {
        const featIdx = v.features.findIndex(f =>
          f.name.toLowerCase() === gene.toLowerCase() ||
          f.id.toLowerCase()   === gene.toLowerCase()
        );
        if (featIdx >= 0 && v.barcodes) {
          const exprVals = [];
          v.matrix.matrix.forEach((geneMap, bcIdx) => {
            const cnt = geneMap.get(featIdx) || 0;
            if (cnt > 0) { exprHits++; exprVals.push(cnt); }
          });
          if (exprVals.length) {
            maxExpr  = Math.max(...exprVals);
            meanExpr = exprVals.reduce((a,b)=>a+b,0) / exprVals.length;
          }
        }
      }

      // Search 3: _geneExpr in demo spots
      if (!exprHits && d.spots[0]?._geneExpr) {
        const exprVals = d.spots
          .map(s => s._geneExpr?.[gene] || 0)
          .filter(v => v > 0.05);
        exprHits  = exprVals.length;
        maxExpr   = exprHits ? Math.max(...exprVals) : 0;
        meanExpr  = exprHits ? exprVals.reduce((a,b)=>a+b,0)/exprVals.length : 0;
      }

      const totalSpots = d.spots.filter(s=>s.in_tissue!==0).length;

      if (exprHits > 0) {
        const pct = ((exprHits / totalSpots)*100).toFixed(1);
        return {
          found: true,
          status: `${exprHits} spots express ${gene}`,
          detail: `${pct}% in-tissue spots · max=${maxExpr.toFixed(1)} · mean=${meanExpr.toFixed(2)}`,
          sig: exprHits > totalSpots * 0.05,
          _geneToVisualize: gene,
        };
      }
      if (clusterHits.length > 0) {
        return {
          found: true,
          status: `Cluster: "${clusterHits[0].cluster}"`,
          detail: `${clusterHits.length} spots in matching cluster`,
          sig: false,
        };
      }
      return null;
    }
  },
];

// Source color by plot key
export const _SRC_COLOR = {
  volcano:'#39ff14', heatmap:'#ff4d6d', cpgvolcano:'#00d4ff',
  manhattan:'#ffbe00', lollipop:'#b44dff', metvolcano:'#ff6b35',
  protein3d:'#4d9fff', spatial_viewer:'#00eeff', umap:'#c084fc', protvolcano:'#a78bfa', ppi:'#f0abfc',
  search: '#b44dff', ai: '#b44dff'
};
export const _SRC_LABEL = {
  volcano:'DEG Volcano', heatmap:'Heatmap', cpgvolcano:'CpG Volcano',
  manhattan:'Manhattan', lollipop:'Mutations', metvolcano:'Met. Volcano',
  protein3d:'Protein 3D', spatial_viewer:'Spatial', umap:'UMAP scRNA', protvolcano:'Protein Volcano', ppi:'PPI Network',
  search: 'Search', ai: 'AI'
};

export let _currentLinkedGene = null;

export function _broadcastGene(geneName, sourcePlot) {
  if (state.cur === 'protein3d' && !window._pendingProteinGene) window._pendingProteinGene = geneName;
  _currentLinkedGene = geneName;

  // 1 — Clear previous highlights across ALL SVG elements
  document.querySelectorAll('circle.linked-gene, rect.linked-gene').forEach(el => {
    el.classList.remove('linked-gene');
  });

  // 2 — Highlight in CURRENT plot (the one that was clicked)
  const geneL = geneName.toLowerCase();
  document.querySelectorAll('#plot-box circle, #plot-box rect').forEach(el => {
    const byName = el._linkedName && el._linkedName.toLowerCase() === geneL;
    const byGene = el._linkedGene && el._linkedGene === geneL;
    if (byName || byGene) {
      el.classList.add('linked-gene');
    }
  });

  // 3 — If UMAP is active (state.cur) OR umap panel is mounted, trigger gene expression overlay
  const plotBox = document.getElementById('plot-box');
  if (plotBox._umapHighlight) plotBox._umapHighlight(geneName);

  // 4 — Open inspector panel
  _openGeneInspector(geneName, sourcePlot);
}

export function _openGeneInspector(gene, sourcePlot) {
  const panel = document.getElementById('gene-inspector');
  const nameEl = document.getElementById('gi-gene-name');
  const srcTag = document.getElementById('gi-source-tag');
  const subtitle = document.getElementById('gi-subtitle');
  const body = document.getElementById('gi-body');

  nameEl.textContent = gene;

  // Source tag
  const srcColor = _SRC_COLOR[sourcePlot] || 'var(--accent)';
  srcTag.textContent = _SRC_LABEL[sourcePlot] || sourcePlot;
  srcTag.style.color = srcColor;
  srcTag.style.borderColor = srcColor;
  srcTag.style.display = 'inline';

  // Build cards
  body.innerHTML = '';
  const kb = _kbLookup(gene);

  // Build two card lists: live (real CSV) and demo
  function makeCard(layer, isDemo) {
    const liveD = _liveData[layer.key];
    const result = liveD ? layer.find(gene, liveD) : null;
    const found = !!(result && result.found);
    const hasData = !!(userData && userData[layer.key]);
    const isKBOmic = kb && layer.omic === 'Proteomics';
    let kbExtra = '';
    if (kb && layer.omic === 'Proteomics') {
      kbExtra = `<div class="gi-card-kb"><span class="gi-kb-label">protein</span>${Security.esc(kb.protein)}</div>
                 <div class="gi-card-kb"><span class="gi-kb-label">MW</span>${Security.esc(kb.mw)}</div>
                 <div class="gi-card-kb"><span class="gi-kb-label">UniProt</span><a href="https://www.uniprot.org/uniprot/${Security.escAttr(kb.uniprot)}" target="_blank" style="color:var(--accent);text-decoration:none">${Security.esc(kb.uniprot)}</a></div>`;
    }
    const isSig = !!(result?.sig);
    const card = document.createElement('div');
    card.className = 'gi-card' + (found ? ' found' : '') + (isSig ? ' sig' : '') + (isDemo ? ' demo-card' : '');
    card.style.setProperty('--card-accent', found ? layer.color : '#1a2235');
    card.innerHTML = `
      <div class="gi-card-head">
        <div>
          <div class="gi-card-omic">${Security.esc(layer.label)}</div>
          <div class="gi-card-sublabel">${Security.esc(layer.sublabel||'')}</div>
        </div>
        <span class="gi-card-star">sig</span>
      </div>
      <div class="gi-card-scroll">
        ${hasData || isKBOmic ? `<div class="gi-card-status">${found ? Security.esc(result.status) : (hasData ? '— not found' : '')}</div>` : `<span class="gi-card-icon">${Security.esc(layer.icon)}</span>`}
        ${found ? `<div class="gi-card-detail">${Security.esc(result.detail)}</div>` : ''}
        ${kbExtra}
      </div>
      ${(found || isKBOmic) && !isDemo ? `<div class="gi-card-goto">→ open plot</div>` : ''}
    `;
    const canNav = (found || isKBOmic) && !isDemo;
    if (canNav) {
      card.classList.add('found');
      card.style.setProperty('--card-accent', layer.color);
      card.style.cursor = 'pointer';
      card.title = 'Go to ' + layer.label;
      card.addEventListener('click', () => {
        if (layer.key === 'protein3d') window._pendingProteinGene = gene;
        if (layer.key === 'spatial_viewer') window._spPendingGene = gene;
        if (layer.key === 'umap') window._umapPendingGene = gene;
        load(layer.key);
        setTimeout(() => {
          if (layer.key === 'spatial_viewer' && window._spPendingGene) {
            (typeof window.spSetMode === 'function' ? window.spSetMode('gene') : null);
            const sel = document.getElementById('sp-gene-select');
            if (sel) {
              const opt = [...sel.options].find(o => o.value.toLowerCase() === window._spPendingGene.toLowerCase());
              if (opt) { sel.value = opt.value; (typeof window.spRenderGene === 'function' ? window.spRenderGene(opt.value) : null); }
              else { (typeof window.spRenderGene === 'function' ? window.spRenderGene(window._spPendingGene) : null); }
            }
            window._spPendingGene = null;
          } else if (layer.key === 'umap' && window._umapPendingGene) {
            const box = document.getElementById('plot-box');
            if (box._umapHighlight) box._umapHighlight(window._umapPendingGene);
            window._umapPendingGene = null;
          } else {
            _broadcastGene(gene, layer.key);
          }
        }, 350);
      });
    }
    return { card, found, isKBOmic };
  }

  // Partition layers into live vs demo
  const liveLayers  = _GI_LAYERS.filter(l => _liveData[l.key] && !_isDemoData[l.key]);
  const demoLayers  = _GI_LAYERS.filter(l => _liveData[l.key] &&  _isDemoData[l.key]);
  const kbProteomics = kb && !_GI_LAYERS.find(l=>l.omic==='Proteomics'&&_liveData[l.key]&&!_isDemoData[l.key]);

  let liveFoundCount = 0;
  liveLayers.forEach(layer => {
    const { card, found, isKBOmic } = makeCard(layer, false);
    if (found || isKBOmic) liveFoundCount++;
    body.appendChild(card);
  });
  // KB proteomics card if no live proteomics layer
  if (kb && kbProteomics) {
    const kbLayer = _GI_LAYERS.find(l=>l.omic==='Proteomics');
    if (kbLayer) {
      const { card } = makeCard(kbLayer, false);
      body.appendChild(card);
    }
  }

  // Demo section — collapsible
  if (demoLayers.length > 0) {
    const demoFound = demoLayers.filter(l => { const d=_liveData[l.key]; return d && l.find(gene,d)?.found; });
    const divider = document.createElement('div');
    divider.className = 'gi-demo-divider';
    divider.innerHTML = `<span>Demo simulation · ${demoFound.length} match${demoFound.length!==1?'es':''}</span><span class="gi-demo-toggle">▾</span>`;
    body.appendChild(divider);

    const demoWrap = document.createElement('div');
    demoWrap.style.cssText = 'display:contents';
    demoLayers.forEach(layer => {
      // only show demo cards with a hit
      const liveD = _liveData[layer.key];
      const result = liveD ? layer.find(gene, liveD) : null;
      if (!result?.found) return;
      const { card } = makeCard(layer, true);
      demoWrap.appendChild(card);
    });
    body.appendChild(demoWrap);

    // collapsed by default — toggle on click
    let demoOpen = false;
    demoWrap.style.display = 'none';
    divider.addEventListener('click', () => {
      demoOpen = !demoOpen;
      demoWrap.style.display = demoOpen ? 'contents' : 'none';
      divider.classList.toggle('open', demoOpen);
    });
  }

  // Subtitle counts only live data
  const liveOmics = new Set(liveLayers.map(l=>l.omic||l.label));
  const foundLiveOmics = new Set(
    liveLayers.filter(l=>{ const d=_liveData[l.key]; return d && l.find(gene,d)?.found; }).map(l=>l.omic||l.label)
  );
  if (kb) { liveOmics.add('Proteomics'); foundLiveOmics.add('Proteomics'); }
  if (liveOmics.size === 0) {
    subtitle.textContent = 'no live data loaded — showing demo simulation';
  } else {
    subtitle.textContent = `found in ${foundLiveOmics.size} of ${liveOmics.size} live omic layer${liveOmics.size!==1?'s':''}`;
  }

  panel.classList.add('open');
  // push canvas up so graph stays visible
  const panelH = panel.offsetHeight || Math.min(window.innerHeight * 0.42, 320);
  const canvasWrap = document.querySelector('.canvas-wrap');
  if (state.cur === 'protein3d') {
    // For protein3d, add margin-top to the plot-box to shift it up
    const plotBox = document.getElementById('plot-box');
    plotBox.style.marginTop = '0';
    canvasWrap.style.paddingBottom = (panelH + 28) + 'px';
    // Also shrink viewer height so it doesn't get hidden
    const viewerEl = document.querySelector('[id^="nglvp-"]');
    if (viewerEl) {
      const newH = Math.max(280, 480 - panelH);
      viewerEl.style.height = newH + 'px';
      const panelEl = viewerEl.nextElementSibling;
      if (panelEl) panelEl.style.height = newH + 'px';
      if (window._nglStage) window._nglStage.handleResize();
    }
  } else {
    canvasWrap.style.paddingBottom = (panelH + 28) + 'px';
  }
}

export function closeGeneInspector() {
  document.getElementById('gene-inspector').classList.remove('open');
  document.querySelector('.canvas-wrap').style.paddingBottom = '28px';
  // Restore protein3d viewer height if needed
  const viewerEl = document.querySelector('[id^="nglvp-"]');
  if (viewerEl) {
    viewerEl.style.height = '480px';
    const panelEl = viewerEl.nextElementSibling;
    if (panelEl) panelEl.style.height = '480px';
    if (window._nglStage) setTimeout(() => window._nglStage && window._nglStage.handleResize(), 50);
  }
  // Clear highlights
  document.querySelectorAll('circle.linked-gene, rect.linked-gene').forEach(el => {
    el.classList.remove('linked-gene');
  });
  // Reset UMAP expression overlay if active
  if (state.cur === 'umap') {
    const box = document.getElementById('plot-box');
    if (box._umapReset) box._umapReset();
  }
  _currentLinkedGene = null;
}

export function toggleGeneInspector() {
  const panel = document.getElementById('gene-inspector');
  if (panel.classList.contains('open') && !_currentLinkedGene) {
    panel.classList.remove('open');
  }
}

// Called at end of each plot render to register live data
export function _registerLiveData(plotKey, d, isDemo) {
  _liveData[plotKey] = d;
  // isDemo = true when called from the demo generator (no CSV loaded)
  _isDemoData[plotKey] = isDemo !== false ? !userData[plotKey] : false;
  // Re-run inspector if this plot was already open and gene is linked
  if (_currentLinkedGene) {
    _openGeneInspector(_currentLinkedGene, plotKey);
  }
  // If gene search modal is open and showing a result, refresh cards
  if (window._gsCurrentGene) window._gsRunSearch(window._gsCurrentGene);
}
