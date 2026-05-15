/**
 * OmicLens — core/meta.js
 * Per-plot configuration: title, description, right-panel stat labels,
 * parameter controls, upload description, and CSV column mapping fields.
 *
 * This is the single source of truth for plot metadata.
 *
 * Schema:
 *   META[key] = {
 *     title:       string,
 *     desc:        string,
 *     labels:      [string, string, string, string],   // 4 stat labels
 *     ctrls:       Array<Ctrl>,   // parameter controls
 *     uploadDesc:  string,        // shown in upload modal
 *     colFields:   Array<ColField> // CSV column mapping
 *   }
 *
 *   Ctrl = {
 *     id:    string,                     // becomes input id `c_${id}`
 *     l:     string,                     // label
 *     type?: 'text' | 'select' | undefined (= slider),
 *     min?, max?, step?, def,            // slider params + default value
 *     hint?: string,                     // placeholder (text type)
 *     opts?: string[],                   // options (select type)
 *   }
 *
 *   ColField = {
 *     id:        string,    // becomes select id `colmap_${id}`
 *     label:     string,    // user-facing label
 *     hint:      string,    // helper text under select
 *     optional?: boolean    // adds yellow "linking" badge, allowed empty
 *   }
 */

export const META = {
  manhattan: {
    title: 'Manhattan Plot',
    desc:  'Genome-wide association study',
    labels: ['SNPs', 'Sig. SNPs', 'Chromosomes', 'Top −log₁₀p'],
    ctrls: [
      { id: 'sig', l: 'Significance threshold (−log₁₀p)', min: 5, max: 10, step: 0.5, def: 7.3 },
      { id: 'pts', l: 'N SNPs (×1000)',                   min: 10, max: 80, step: 5,   def: 35 },
      { id: 'ps',  l: 'Point size',                       min: 1,  max: 5,  step: 0.5, def: 2 },
    ],
    uploadDesc: 'CSV columns: chromosome, position, p-value (or −log10p) — bp/kb/Mb auto-detected',
    colFields: [
      { id: 'chr',  label: 'Chromosome',          hint: 'e.g. CHR, chromosome, chr' },
      { id: 'pos',  label: 'Genomic position',    hint: 'e.g. POS, position, bp, Mb' },
      { id: 'pval', label: 'p-value or −log10p',  hint: 'e.g. P, pvalue, neg_log_p' },
      { id: 'gene', label: 'Gene annotation',     hint: 'e.g. gene, GENE, nearest_gene, symbol', optional: true },
    ],
  },

  volcano: {
    title: 'Volcano Plot',
    desc:  'Differential expression: log₂FC vs −log₁₀p',
    labels: ['Genes', 'Up', 'Down', 'NS'],
    ctrls: [
      { id: 'fc', l: 'log₂FC cutoff',   min: 0.5, max: 3, step: 0.25, def: 1 },
      { id: 'pv', l: '−log₁₀p cutoff',   min: 1,   max: 5, step: 0.25, def: 2 },
      { id: 'ng', l: 'N genes',          min: 200, max: 1500, step: 100, def: 700 },
    ],
    uploadDesc: 'CSV columns: gene_id, log2FoldChange, adjusted p-value',
    colFields: [
      { id: 'geneid', label: 'Gene ID',           hint: 'e.g. gene, id, symbol' },
      { id: 'fc',     label: 'log2 Fold Change',  hint: 'e.g. log2FC, LFC, foldchange' },
      { id: 'pval',   label: 'p-value (adj)',     hint: 'e.g. padj, pvalue, FDR' },
    ],
  },

  heatmap: {
    title: 'Expression Heatmap',
    desc:  'Clustered gene expression matrix with hierarchical clustering',
    labels: ['Genes', 'Samples', 'Max z-score', 'Min z-score'],
    ctrls: [],
    uploadDesc: 'CSV with header row: first col = gene, others = samples. Each row = one gene with expression values.',
    colFields: [
      { id: 'gene', label: 'Column gene/feature', hint: 'e.g. Gene, ID, gene_id' },
    ],
  },

  umap: {
    title: 'UMAP Embedding',
    desc:  'Single-cell RNA-seq: dimensionality reduction · gene linking',
    labels: ['Cells', 'Clusters', 'Range dim1', 'Range dim2'],
    ctrls: [
      { id: 'nc', l: 'N cells',  min: 200, max: 1800, step: 100,  def: 800 },
      { id: 'nk', l: 'N cluster', min: 3,   max: 12,   step: 1,    def: 7 },
      { id: 'sp', l: 'Spread',    min: 0.5, max: 3,    step: 0.25, def: 1.2 },
    ],
    uploadDesc: 'CSV: UMAP_1, UMAP_2, cluster — then one column per gene (wide matrix). One cell per row, one gene per column.',
    colFields: [
      { id: 'x',       label: 'UMAP 1',             hint: 'e.g. UMAP_1, umap1, X' },
      { id: 'y',       label: 'UMAP 2',             hint: 'e.g. UMAP_2, umap2, Y' },
      { id: 'cluster', label: 'Cluster / Cell type', hint: 'e.g. cluster, cell_type, label' },
    ],
  },

  lollipop: {
    title: 'Lollipop Plot',
    desc:  'Somatic mutations on protein domains',
    labels: ['Mutations', 'Hotspot', 'Domains', 'Max freq'],
    ctrls: [
      { id: 'nm', l: 'N mutations',        min: 20,  max: 150,  step: 10, def: 60 },
      { id: 'pl', l: 'Protein length (aa)', min: 200, max: 1200, step: 50, def: 600 },
    ],
    uploadDesc: 'CSV columns: position (aa), mutation type, count, and optionally domain_name, domain_start, domain_end for protein domains.',
    colFields: [
      { id: 'pos',    label: 'Position (aa)',        hint: 'e.g. position, aa_pos, POS' },
      { id: 'type',   label: 'Mutation type',        hint: 'e.g. type, mut_type, variant' },
      { id: 'count',  label: 'Frequency / Count',    hint: 'e.g. count, freq, n' },
      { id: 'gene',   label: 'Gene name',            hint: 'e.g. gene, GENE, symbol — for cross-omics linking', optional: true },
      { id: 'domain', label: 'Domain name (opt.)',   hint: 'e.g. domain, domain_name — leave empty if not present' },
      { id: 'dstart', label: 'Domain start (opt.)',  hint: 'e.g. domain_start, dom_start' },
      { id: 'dend',   label: 'Domain end (opt.)',    hint: 'e.g. domain_end, dom_end' },
    ],
  },

  rainfall: {
    title: 'Rainfall Plot',
    desc:  'Inter-mutation distance — detects kataegis',
    labels: ['Mutations', 'Chr', 'Min IMD', 'Kataegis?'],
    ctrls: [
      { id: 'nm', l: 'N mutations', min: 100, max: 1000, step: 50, def: 400 },
    ],
    uploadDesc: 'CSV columns: genomic position, mutation type (e.g. C>T)',
    colFields: [
      { id: 'pos',  label: 'Genomic position',  hint: 'e.g. POS, position, start' },
      { id: 'type', label: 'SNV type (e.g. C>T)', hint: 'e.g. mutation_type, ref_alt, type' },
    ],
  },

  metvolcano: {
    title: 'Metabolite Volcano',
    desc:  'Differential metabolites: log₂FC vs −log₁₀p with VIP score',
    labels: ['Metabolites', 'Up', 'Down', 'VIP>1'],
    ctrls: [
      { id: 'nm', l: 'N metabolites',         min: 50, max: 500, step: 50, def: 200 },
      { id: 'fc', l: '|log₂FC| cutoff (×0.5)', min: 1,  max: 6,   step: 1,  def: 2 },
      { id: 'pv', l: '−log₁₀p cutoff',         min: 1,  max: 5,   step: 1,  def: 2 },
    ],
    uploadDesc: 'CSV: metabolite_name, log2FC, pvalue (or padj), optional vip_score',
    colFields: [
      { id: 'name', label: 'Metabolite name',    hint: 'e.g. metabolite, name, compound' },
      { id: 'fc',   label: 'log2 Fold Change',   hint: 'e.g. log2FC, LFC' },
      { id: 'pval', label: 'p-value',            hint: 'e.g. pvalue, padj' },
      { id: 'vip',  label: 'VIP score (opt.)',   hint: 'e.g. vip, VIP — from PLS-DA' },
      { id: 'gene', label: 'Gene (opt.)',        hint: 'e.g. gene, symbol — for cross-omics linking', optional: true },
    ],
  },

  protein3d: {
    title: 'Protein 3D Viewer',
    desc:  '3D protein structure with pLDDT (AlphaFold), secondary, chain and mutation coloring',
    labels: ['Residues', 'Chains', 'Mean pLDDT', 'Low conf. regions'],
    ctrls: [],
    uploadDesc: 'Upload a .pdb file or enter a UniProt accession (e.g. P37840) to load the AlphaFold model.',
    colFields: [],
  },

  protvolcano: {
    title: 'Protein Volcano',
    desc:  'Proteomics · PTM',
    labels: ['Proteins', 'Up', 'Down', 'PTM sites'],
    ctrls: [
      { id: 'fc', l: '|log₂FC| cutoff', min: 0.5, max: 3,   step: 0.25, def: 1 },
      { id: 'pv', l: '−log₁₀p cutoff',   min: 1,   max: 5,   step: 0.25, def: 2 },
      { id: 'np', l: 'N proteins',       min: 50,  max: 800, step: 50,   def: 300 },
    ],
    uploadDesc: 'CSV: protein_id, log2FC, pvalue — optional: ptm_site, ptm_type (Phospho/Ubiq/Acetyl/Glyco)',
    colFields: [
      { id: 'geneid',   label: 'Protein / Gene ID',  hint: 'e.g. gene, protein, id, symbol' },
      { id: 'fc',       label: 'log2 Fold Change',   hint: 'e.g. log2FC, LFC, foldchange' },
      { id: 'pval',     label: 'p-value (adj)',      hint: 'e.g. padj, pvalue, FDR' },
      { id: 'ptmsite',  label: 'PTM site (opt.)',    hint: 'e.g. pS129, uK48 — one per row', optional: true },
      { id: 'ptmtype',  label: 'PTM type (opt.)',    hint: 'e.g. Phospho, Ubiq, Acetyl, Glyco', optional: true },
    ],
  },

  ppi: {
    title: 'PPI Network',
    desc:  'Protein Interactions',
    labels: ['Nodes', 'Edges', 'Clusters', 'Hub score'],
    ctrls: [
      { id: 'score',  l: 'Min STRING score (×0.1)',    min: 3, max: 9, step: 1, def: 6 },
      { id: 'layout', l: 'Layout (0=force 1=radial)',  min: 0, max: 1, step: 1, def: 0 },
    ],
    uploadDesc: 'CSV: protein_a, protein_b, score (0-1), type (physical/functional/co-expression)',
    colFields: [
      { id: 'a',     label: 'Protein A',    hint: 'e.g. protein_a, gene_a, source' },
      { id: 'b',     label: 'Protein B',    hint: 'e.g. protein_b, gene_b, target' },
      { id: 'score', label: 'Score',        hint: 'e.g. score, confidence, weight — 0 to 1' },
      { id: 'type',  label: 'Type (opt.)',  hint: 'e.g. type: physical/functional/co-expression', optional: true },
    ],
  },

  upset: {
    title: 'UpSet Plot — Multiomics',
    desc:  'Intersections among significant features across omic layers: SNP, CpG, DEG',
    labels: ['Total sets', 'Intersections', 'SNP-only', '3-layer overlap'],
    ctrls: [
      { id: 'nsnp',  l: 'N SNP sig demo', min: 20, max: 300, step: 10, def: 80 },
      { id: 'ncpg',  l: 'N CpG sig demo', min: 20, max: 300, step: 10, def: 120 },
      { id: 'ndeg',  l: 'N DEG sig demo', min: 10, max: 200, step: 10, def: 60 },
      { id: 'novlp', l: '% overlap demo', min: 0,  max: 50,  step: 5,  def: 20 },
    ],
    uploadDesc: 'CSV columns: feature_id, layer (snp|methylation|expression) — one row per significant feature.',
    colFields: [
      { id: 'id',    label: 'Feature ID',  hint: 'e.g. rsID, CpG probe ID, gene symbol' },
      { id: 'layer', label: 'Omic layer',  hint: 'snp | methylation | expression' },
    ],
  },

  multicircos: {
    title: 'Multi-Omics Circos',
    desc:  'Genomic · epigenomic (methylation) · transcriptomic integration',
    labels: ['Chr', 'SNP sig', 'CpG sig', 'DEG sig'],
    ctrls: [
      { id: 'nc',    l: 'N cromosomi',               min: 3,  max: 22,  step: 1, def: 12 },
      { id: 'nsnp',  l: 'N SNPs demo',               min: 20, max: 200, step: 10, def: 80 },
      { id: 'ncpg',  l: 'N siti CpG demo',           min: 20, max: 200, step: 10, def: 100 },
      { id: 'nexp',  l: 'N genes (demo)',            min: 10, max: 80,  step: 5,  def: 40 },
      { id: 'psig',  l: 'p-value cutoff (FDR/padj)', min: 1,  max: 10,  step: 1,  def: 5 },
      { id: 'dbeta', l: '|Δβ| min CpG (×0.1)',       min: 1,  max: 5,   step: 1,  def: 2 },
      { id: 'fcmin', l: '|log₂FC| min espressione',  min: 0,  max: 10,  step: 1,  def: 5 },
    ],
    uploadDesc: 'CSV columns: chr, pos, layer (snp|methylation|expression), value, pvalue',
    colFields: [
      { id: 'chr',    label: 'Chromosome',          hint: 'e.g. chr, CHR, chromosome' },
      { id: 'pos',    label: 'Genomic position',    hint: 'e.g. pos, POS, position' },
      { id: 'layer',  label: 'Omic layer',          hint: 'snp | methylation | expression' },
      { id: 'value',  label: 'Value',               hint: 'SNP: −log10p  |  CpG: beta 0–1  |  Expr: log2FC' },
      { id: 'pvalue', label: 'p-value (opt.)',      hint: 'e.g. pvalue, padj, FDR' },
    ],
  },

  cpgvolcano: {
    title: 'CpG Volcano',
    desc:  'Differentially methylated CpG sites: Δβ vs −log₁₀p',
    labels: ['CpG', 'Hypermethylated', 'Hypomethylated', 'Non sig.'],
    ctrls: [
      { id: 'nc', l: 'N CpG',               min: 100, max: 1000, step: 100, def: 500 },
      { id: 'db', l: '|Δβ| cutoff (×0.05)', min: 1,   max: 6,    step: 1,   def: 4 },
      { id: 'pv', l: '−log₁₀p cutoff',       min: 1,   max: 5,    step: 1,   def: 2 },
    ],
    uploadDesc: 'CSV: probe_id, delta_beta, pvalue (or padj) — e.g. from limma/minfi/champ',
    colFields: [
      { id: 'probe', label: 'Probe ID',                   hint: 'e.g. probe_id, CpG, ID' },
      { id: 'db',    label: 'Δβ (methylation difference)', hint: 'e.g. delta_beta, deltaBeta, diff' },
      { id: 'pval',  label: 'p-value',                    hint: 'e.g. pvalue, padj, P.Value' },
      { id: 'gene',  label: 'Gene annotation',            hint: 'e.g. gene, UCSC_RefGene_Name, gene_symbol', optional: true },
    ],
  },

  chromhmm: {
    title: 'ChromHMM Track',
    desc:  'Chromatin state segmentation — 15 epigenomic states · RefSeq genes from UCSC',
    labels: ['Segments', 'Cell types', 'Active TSS', 'Enhancers'],
    ctrls: [
      { id: 'ns', l: 'Cell types (demo)', min: 1, max: 6, step: 1, def: 3 },
    ],
    uploadDesc: 'CSV columns: chrom, chromStart, chromEnd, state (1-15 or mnemonic), cellType (optional). Coordinates auto-detected (bp/kb/Mb).',
    colFields: [
      { id: 'chrom', label: 'Chromosome',      hint: 'e.g. chrom, chr' },
      { id: 'start', label: 'Start',           hint: 'e.g. chromStart, start' },
      { id: 'end',   label: 'End',             hint: 'e.g. chromEnd, end' },
      { id: 'state', label: 'State (1-15)',    hint: 'e.g. state, chromState' },
      { id: 'cell',  label: 'Cell type (opt.)', hint: 'e.g. cellType, sample', optional: true },
    ],
  },

  spatial_viewer: {
    title: 'Spatial Transcriptomics Viewer',
    desc:  '10x Visium: H&E background · gene expression · cluster map — upload matrix.mtx, tissue_positions.csv, image',
    labels: ['Spots', 'Genes', 'Clusters', 'In-tissue'],
    ctrls: [
      { id: 'sp_pt', l: 'Spot size', min: 2, max: 14, step: 1, def: 6 },
    ],
    uploadDesc: 'Upload 10x Visium files: tissue_positions.csv (required), matrix.mtx + barcodes.tsv + features.tsv (expression), tissue_hires_image.png (H&E), scalefactors_json.json',
    colFields: [],
  },

  spatial_morph: {
    title: 'AI Morpho Annotator',
    desc:  'Claude analyzes spatial cell distributions and annotates tissue regions — unique AI-powered morphological analysis',
    labels: ['Regions', 'Hotspots', 'Cell types', 'AI Status'],
    ctrls: [],
    uploadDesc: 'Load Visium data first via Spatial Viewer, then run AI annotation here.',
    colFields: [],
  },

  chipseq: {
    title: 'ChIP-seq / ATAC-seq Tracks',
    desc:  'Peak signal tracks',
    labels: ['Peak tracks', 'N peaks', 'Max signal', 'Region (kb)'],
    ctrls: [
      { id: 'nt', l: 'N tracks',             min: 2,  max: 6,   step: 1,  def: 5 },
      { id: 'np', l: 'N peaks per track',    min: 10, max: 60,  step: 5,  def: 30 },
      { id: 'rl', l: 'Region length (kb)',   min: 20, max: 200, step: 10, def: 80 },
    ],
    uploadDesc: 'CSV columns: track_name, start, end, signal',
    colFields: [
      { id: 'track',  label: 'Track / Sample name', hint: 'e.g. track, sample, mark' },
      { id: 'start',  label: 'Start',               hint: 'e.g. start, peak_start, chromStart' },
      { id: 'end',    label: 'End',                 hint: 'e.g. end, peak_end, chromEnd' },
      { id: 'signal', label: 'Signal score',        hint: 'e.g. signal, score, enrichment' },
    ],
  },
};
