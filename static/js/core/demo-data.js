/**
 * OmicLens — core/demo-data.js
 * Synthetic neurodegeneration dataset used when the user hasn't uploaded
 * their own CSV. Shared across all 18 plots so that clicking a gene in one
 * plot can find it in any other (cross-omics linking even in demo mode).
 *
 * ALL data here is synthetic / curated for realism; not real patient data.
 * Values are tuned so that classic ND genes (APOE, MAPT, SNCA, TREM2, …)
 * show prominently in each omic layer.
 *
 * Export shape:
 *   { GENES, METABOLITES, PATHWAYS, CELL_TYPES, CT_MARKERS,
 *     SAMPLES, PROTEINS, PPI_EDGES }
 */

const GENES = [
  { id: 'APOE',    chr: 19, pos: 44.9,  fc:  3.21, lp: 14.2, cpgDb:  0.38, cpgLp: 11.4 },
  { id: 'APP',     chr: 21, pos: 26.2,  fc:  2.14, lp:  9.8, cpgDb:  0.29, cpgLp:  8.1 },
  { id: 'PSEN1',   chr: 14, pos: 73.6,  fc:  1.87, lp:  8.3, cpgDb:  0.22, cpgLp:  6.4 },
  { id: 'PSEN2',   chr:  1, pos: 226.9, fc:  1.54, lp:  7.1, cpgDb:  0.18, cpgLp:  5.2 },
  { id: 'TREM2',   chr:  6, pos: 41.1,  fc:  2.76, lp: 12.1, cpgDb:  0.31, cpgLp:  9.7 },
  { id: 'CLU',     chr:  8, pos: 27.5,  fc: -1.93, lp:  8.9, cpgDb: -0.26, cpgLp:  7.3 },
  { id: 'BIN1',    chr:  2, pos: 127.1, fc: -1.42, lp:  6.8, cpgDb: -0.19, cpgLp:  5.1 },
  { id: 'CR1',     chr:  1, pos: 207.6, fc: -1.61, lp:  7.4, cpgDb: -0.21, cpgLp:  5.8 },
  { id: 'SNCA',    chr:  4, pos: 89.7,  fc:  2.43, lp: 11.3, cpgDb:  0.34, cpgLp: 10.2 },
  { id: 'LRRK2',   chr: 12, pos: 40.2,  fc:  1.98, lp:  9.1, cpgDb:  0.27, cpgLp:  7.8 },
  { id: 'PINK1',   chr:  1, pos: 20.9,  fc: -1.74, lp:  7.8, cpgDb: -0.23, cpgLp:  6.1 },
  { id: 'PARK7',   chr:  1, pos: 7.9,   fc: -1.38, lp:  6.2, cpgDb: -0.17, cpgLp:  4.8 },
  { id: 'GBA',     chr:  1, pos: 155.2, fc:  1.66, lp:  7.6, cpgDb:  0.24, cpgLp:  6.5 },
  { id: 'UCHL1',   chr:  4, pos: 41.2,  fc: -1.52, lp:  6.9, cpgDb: -0.20, cpgLp:  5.4 },
  { id: 'SOD1',    chr: 21, pos: 31.7,  fc:  1.83, lp:  8.4, cpgDb:  0.25, cpgLp:  7.1 },
  { id: 'TDP43',   chr:  1, pos: 11.0,  fc:  2.07, lp:  9.4, cpgDb:  0.28, cpgLp:  8.3 },
  { id: 'FUS',     chr: 16, pos: 31.1,  fc:  1.71, lp:  7.9, cpgDb:  0.23, cpgLp:  6.7 },
  { id: 'C9orf72', chr:  9, pos: 27.5,  fc:  2.34, lp: 10.8, cpgDb:  0.33, cpgLp:  9.4 },
  { id: 'HTT',     chr:  4, pos: 3.1,   fc:  1.59, lp:  7.3, cpgDb:  0.22, cpgLp:  6.0 },
  { id: 'ATXN2',   chr: 12, pos: 111.4, fc: -1.47, lp:  6.6, cpgDb: -0.19, cpgLp:  4.9 },
  { id: 'NLRP3',   chr:  1, pos: 247.4, fc:  2.88, lp: 13.1, cpgDb:  0.36, cpgLp: 10.8 },
  { id: 'TNF',     chr:  6, pos: 31.6,  fc:  3.04, lp: 13.7, cpgDb:  0.41, cpgLp: 12.1 },
  { id: 'IL1B',    chr:  2, pos: 113.0, fc:  2.62, lp: 11.9, cpgDb:  0.35, cpgLp: 10.1 },
  { id: 'IL6',     chr:  7, pos: 22.7,  fc:  2.41, lp: 11.1, cpgDb:  0.32, cpgLp:  9.3 },
  { id: 'CX3CR1',  chr:  3, pos: 39.3,  fc: -1.85, lp:  8.6, cpgDb: -0.24, cpgLp:  6.8 },
  { id: 'P2RY12',  chr:  3, pos: 151.1, fc: -1.63, lp:  7.5, cpgDb: -0.21, cpgLp:  5.9 },
  { id: 'BECN1',   chr: 17, pos: 35.0,  fc: -1.78, lp:  8.2, cpgDb: -0.23, cpgLp:  6.3 },
  { id: 'SQSTM1',  chr:  5, pos: 179.8, fc:  1.92, lp:  8.8, cpgDb:  0.26, cpgLp:  7.4 },
  { id: 'VCP',     chr:  9, pos: 35.1,  fc:  1.69, lp:  7.7, cpgDb:  0.22, cpgLp:  6.1 },
  { id: 'SOD2',    chr:  6, pos: 160.0, fc: -1.56, lp:  7.1, cpgDb: -0.20, cpgLp:  5.5 },
  { id: 'NFE2L2',  chr:  2, pos: 177.2, fc: -1.43, lp:  6.5, cpgDb: -0.18, cpgLp:  4.7 },
  { id: 'MAPT',    chr: 17, pos: 46.0,  fc:  2.19, lp: 10.1, cpgDb:  0.30, cpgLp:  8.7 },
  { id: 'DRD2',    chr: 11, pos: 113.3, fc: -1.81, lp:  8.3, cpgDb: -0.24, cpgLp:  6.5 },
  { id: 'GRIN2A',  chr: 16, pos: 9.5,   fc: -1.67, lp:  7.6, cpgDb: -0.22, cpgLp:  5.9 },
  { id: 'BDNF',    chr: 11, pos: 27.7,  fc: -2.03, lp:  9.3, cpgDb: -0.27, cpgLp:  7.7 },
  { id: 'NRXN1',   chr:  2, pos: 50.0,  fc: -1.49, lp:  6.8, cpgDb: -0.19, cpgLp:  5.2 },
  { id: 'CLDN5',   chr: 22, pos: 19.5,  fc: -1.72, lp:  7.9, cpgDb: -0.23, cpgLp:  6.2 },
  { id: 'MMP9',    chr: 20, pos: 46.0,  fc:  2.55, lp: 11.7, cpgDb:  0.34, cpgLp:  9.9 },
  { id: 'ABCA7',   chr: 19, pos: 1.0,   fc:  1.38, lp:  6.3, cpgDb:  0.17, cpgLp:  4.6 },
  { id: 'MS4A6A',  chr: 11, pos: 59.9,  fc: -1.33, lp:  6.1, cpgDb: -0.16, cpgLp:  4.4 },
];

const METABOLITES = [
  { name: 'Lactate',         fc:  2.31, lp: 10.4, vip: 2.1 },
  { name: 'Succinate',       fc:  1.87, lp:  8.6, vip: 1.8 },
  { name: 'Glutamate',       fc:  2.54, lp: 11.8, vip: 2.4 },
  { name: 'GABA',            fc: -1.93, lp:  8.9, vip: 1.9 },
  { name: 'Acetylcholine',   fc: -2.17, lp:  9.7, vip: 2.2 },
  { name: 'Dopamine',        fc: -2.84, lp: 12.8, vip: 2.6 },
  { name: 'Serotonin',       fc: -1.76, lp:  8.1, vip: 1.7 },
  { name: 'Tryptophan',      fc: -1.54, lp:  7.2, vip: 1.5 },
  { name: 'Kynurenine',      fc:  2.09, lp:  9.3, vip: 1.9 },
  { name: 'Ceramide',        fc:  2.43, lp: 11.1, vip: 2.3 },
  { name: 'Sphingosine',     fc:  1.98, lp:  9.0, vip: 1.8 },
  { name: 'Cholesterol',     fc:  1.71, lp:  7.8, vip: 1.6 },
  { name: 'Acetate',         fc:  1.42, lp:  6.5, vip: 1.3 },
  { name: 'Citrate',         fc: -1.38, lp:  6.3, vip: 1.2 },
  { name: 'ATP',             fc: -2.28, lp: 10.5, vip: 2.2 },
  { name: 'NAD+',            fc: -1.87, lp:  8.5, vip: 1.8 },
  { name: 'Glutathione',     fc: -2.01, lp:  9.2, vip: 1.9 },
  { name: 'ROS',             fc:  2.67, lp: 12.3, vip: 2.5 },
  { name: 'Homocysteine',    fc:  1.94, lp:  8.9, vip: 1.9 },
  { name: 'Beta-Amyloid',    fc:  3.12, lp: 14.1, vip: 2.8 },
  { name: 'Tau-peptide',     fc:  2.88, lp: 13.2, vip: 2.7 },
  { name: 'Alpha-Synuclein', fc:  2.61, lp: 11.9, vip: 2.4 },
  { name: 'Choline',         fc: -1.47, lp:  6.7, vip: 1.4 },
  { name: 'Ceramide-C18',    fc:  1.82, lp:  8.3, vip: 1.7 },
  { name: 'Kynurenic acid',  fc:  1.63, lp:  7.4, vip: 1.5 },
];

const PATHWAYS = [
  { name: 'Neuroinflammation',         pval: 1.2e-12, count: 24, es: 4.1 },
  { name: 'Amyloid processing',        pval: 3.4e-11, count: 18, es: 3.8 },
  { name: 'Tau phosphorylation',       pval: 2.1e-10, count: 15, es: 3.5 },
  { name: 'Autophagy',                 pval: 8.7e-10, count: 21, es: 3.3 },
  { name: 'Mitochondrial dysfunction', pval: 1.9e-9,  count: 27, es: 3.7 },
  { name: 'Oxidative stress',          pval: 4.3e-9,  count: 19, es: 3.1 },
  { name: 'Dopaminergic synapse',      pval: 7.6e-9,  count: 14, es: 2.9 },
  { name: 'Glutamate excitotoxicity',  pval: 1.4e-8,  count: 16, es: 2.8 },
  { name: 'Complement cascade',        pval: 2.8e-8,  count: 12, es: 2.6 },
  { name: 'Lysosomal pathway',         pval: 5.1e-8,  count: 20, es: 2.7 },
  { name: 'Protein aggregation',       pval: 9.3e-8,  count: 17, es: 2.5 },
  { name: 'Synaptic vesicle cycle',    pval: 2.1e-7,  count: 22, es: 2.4 },
  { name: 'NF-kB signaling',           pval: 4.7e-7,  count: 13, es: 2.2 },
  { name: 'mTOR signaling',            pval: 8.9e-7,  count: 15, es: 2.1 },
  { name: 'Blood-brain barrier',       pval: 1.6e-6,  count: 11, es: 2.0 },
  { name: 'Calcium signaling',         pval: 3.2e-6,  count: 18, es: 1.9 },
  { name: 'Apoptosis',                 pval: 5.8e-6,  count: 14, es: 1.8 },
  { name: 'Ubiquitin-proteasome',      pval: 1.1e-5,  count: 16, es: 1.7 },
  { name: 'Cholesterol metabolism',    pval: 2.4e-5,  count: 10, es: 1.6 },
  { name: 'Ceramide signaling',        pval: 4.8e-5,  count:  9, es: 1.5 },
  { name: 'Endolysosomal trafficking', pval: 8.6e-5,  count: 12, es: 1.4 },
  { name: 'Notch signaling',           pval: 1.9e-4,  count:  8, es: 1.3 },
  { name: 'Wnt signaling',             pval: 3.7e-4,  count: 10, es: 1.2 },
  { name: 'PPAR signaling',            pval: 6.4e-4,  count:  7, es: 1.1 },
  { name: 'ABC transporters',          pval: 1.1e-3,  count:  6, es: 1.0 },
];

const CELL_TYPES = [
  'Excitatory_Neuron', 'Inhibitory_Neuron', 'Astrocyte',
  'Microglia', 'Oligodendrocyte', 'OPC', 'Endothelial', 'Pericyte',
];

const CT_MARKERS = {
  Excitatory_Neuron: ['NRXN1', 'GRIN2A', 'BDNF', 'MAPT', 'SNCA'],
  Inhibitory_Neuron: ['GRIN2A', 'BDNF', 'DRD2', 'PARK7', 'UCHL1'],
  Astrocyte:         ['CLDN5', 'BECN1', 'NFE2L2', 'SOD2', 'MMP9'],
  Microglia:         ['TREM2', 'CX3CR1', 'P2RY12', 'NLRP3', 'TNF', 'IL1B', 'IL6'],
  Oligodendrocyte:   ['CLU', 'VCP', 'SQSTM1', 'NFE2L2'],
  OPC:               ['CLU', 'BIN1', 'ABCA7'],
  Endothelial:       ['CLDN5', 'MMP9', 'IL6'],
  Pericyte:          ['MAPT', 'VCP', 'SOD2'],
};

const SAMPLES = ['AD_01', 'AD_02', 'AD_03', 'AD_04', 'AD_05', 'AD_06', 'CTR_01', 'CTR_02', 'CTR_03', 'CTR_04'];

// ── Proteomics: protein abundance (AD vs CTR, LFQ-like) ──
// fc = log2FC protein level, lp = -log10 p-value
// ptms = array of known PTM sites with biological relevance
const PROTEINS = [
  { id: 'APOE',   fc:  3.18, lp: 13.8, ptms: [ { pos: 112, type: 'Phospho', site: 'pS112',  effect: 'up' }, { pos: 158, type: 'Phospho', site: 'pT158',  effect: 'up' } ] },
  { id: 'APP',    fc:  2.08, lp:  9.4, ptms: [ { pos: 695, type: 'Phospho', site: 'pY695',  effect: 'up' }, { pos: 668, type: 'Phospho', site: 'pT668',  effect: 'up' } ] },
  { id: 'MAPT',   fc:  2.24, lp: 10.3, ptms: [ { pos: 181, type: 'Phospho', site: 'pT181',  effect: 'up' }, { pos: 231, type: 'Phospho', site: 'pS231',  effect: 'up' }, { pos: 396, type: 'Phospho', site: 'pS396', effect: 'up' }, { pos: 404, type: 'Phospho', site: 'pS404', effect: 'up' } ] },
  { id: 'SNCA',   fc:  2.51, lp: 11.6, ptms: [ { pos: 129, type: 'Phospho', site: 'pS129',  effect: 'up' }, { pos:  87, type: 'Ubiq',    site: 'uK87',   effect: 'up' } ] },
  { id: 'LRRK2',  fc:  1.94, lp:  8.8, ptms: [ { pos: 935, type: 'Phospho', site: 'pS935',  effect: 'up' }, { pos: 1292, type: 'Phospho', site: 'pS1292', effect: 'up' } ] },
  { id: 'TREM2',  fc:  2.71, lp: 11.9, ptms: [ { pos:  40, type: 'Glyco',   site: 'gN40',   effect: 'up' } ] },
  { id: 'PSEN1',  fc:  1.81, lp:  8.0, ptms: [ { pos: 353, type: 'Phospho', site: 'pY353',  effect: 'up' } ] },
  { id: 'TNF',    fc:  3.01, lp: 13.4, ptms: [ { pos:  23, type: 'Ubiq',    site: 'uK23',   effect: 'up' } ] },
  { id: 'NLRP3',  fc:  2.84, lp: 12.8, ptms: [ { pos: 828, type: 'Phospho', site: 'pS828',  effect: 'up' }, { pos: 194, type: 'Ubiq',    site: 'uK194',  effect: 'up' } ] },
  { id: 'IL1B',   fc:  2.58, lp: 11.5, ptms: [ { pos: 133, type: 'Phospho', site: 'pT133',  effect: 'up' } ] },
  { id: 'CLU',    fc: -1.89, lp:  8.6, ptms: [] },
  { id: 'BECN1',  fc: -1.74, lp:  7.9, ptms: [ { pos: 295, type: 'Phospho', site: 'pS295',  effect: 'up' } ] },
  { id: 'SQSTM1', fc:  1.88, lp:  8.5, ptms: [ { pos: 403, type: 'Phospho', site: 'pS403',  effect: 'up' }, { pos: 420, type: 'Ubiq',    site: 'uK420',  effect: 'up' } ] },
  { id: 'VCP',    fc:  1.65, lp:  7.5, ptms: [ { pos: 784, type: 'Phospho', site: 'pY784',  effect: 'up' } ] },
  { id: 'PINK1',  fc: -1.71, lp:  7.6, ptms: [ { pos: 228, type: 'Phospho', site: 'pS228',  effect: 'dn' } ] },
  { id: 'SOD1',   fc:  1.79, lp:  8.2, ptms: [ { pos:  72, type: 'Acetyl',  site: 'aK72',   effect: 'up' } ] },
  { id: 'TDP43',  fc:  2.04, lp:  9.2, ptms: [ { pos: 409, type: 'Phospho', site: 'pS409',  effect: 'up' }, { pos: 410, type: 'Phospho', site: 'pS410',  effect: 'up' }, { pos: 379, type: 'Ubiq', site: 'uK379', effect: 'up' } ] },
  { id: 'FUS',    fc:  1.68, lp:  7.7, ptms: [ { pos: 521, type: 'Phospho', site: 'pS521',  effect: 'up' } ] },
  { id: 'BDNF',   fc: -2.01, lp:  9.1, ptms: [] },
  { id: 'DRD2',   fc: -1.78, lp:  8.1, ptms: [ { pos: 321, type: 'Phospho', site: 'pT321',  effect: 'dn' } ] },
  { id: 'MMP9',   fc:  2.52, lp: 11.4, ptms: [ { pos:  93, type: 'Glyco',   site: 'gN93',   effect: 'up' } ] },
  { id: 'NFE2L2', fc: -1.41, lp:  6.4, ptms: [ { pos:  40, type: 'Phospho', site: 'pS40',   effect: 'dn' } ] },
  { id: 'SOD2',   fc: -1.53, lp:  6.8, ptms: [ { pos:  68, type: 'Acetyl',  site: 'aK68',   effect: 'dn' } ] },
  { id: 'HTT',    fc:  1.56, lp:  7.1, ptms: [ { pos: 421, type: 'Phospho', site: 'pS421',  effect: 'up' }, { pos: 432, type: 'Ubiq',    site: 'uK432',  effect: 'up' } ] },
  { id: 'GBA',    fc:  1.63, lp:  7.4, ptms: [ { pos: 370, type: 'Glyco',   site: 'gN370',  effect: 'up' } ] },
  // background proteins (no major PTMs known)
  { id: 'BIN1',   fc: -1.39, lp:  6.1, ptms: [] },
  { id: 'CR1',    fc: -1.58, lp:  7.0, ptms: [] },
  { id: 'ABCA7',  fc:  1.35, lp:  6.0, ptms: [] },
  { id: 'GRIN2A', fc: -1.64, lp:  7.4, ptms: [] },
  { id: 'NRXN1',  fc: -1.46, lp:  6.6, ptms: [] },
];

// ── PPI network edges (STRING-like, curated for ND) ──────
// score = 0-1 combined confidence
const PPI_EDGES = [
  // Amyloid / secretase complex
  { a: 'APP',    b: 'PSEN1',  score: 0.97, type: 'physical' },
  { a: 'APP',    b: 'PSEN2',  score: 0.91, type: 'physical' },
  { a: 'APP',    b: 'APOE',   score: 0.88, type: 'functional' },
  { a: 'APOE',   b: 'TREM2',  score: 0.84, type: 'functional' },
  { a: 'APOE',   b: 'CLU',    score: 0.76, type: 'functional' },
  // Tau / cytoskeleton
  { a: 'MAPT',   b: 'APP',    score: 0.79, type: 'functional' },
  { a: 'MAPT',   b: 'LRRK2',  score: 0.72, type: 'functional' },
  { a: 'MAPT',   b: 'SQSTM1', score: 0.71, type: 'functional' },
  { a: 'MAPT',   b: 'VCP',    score: 0.68, type: 'physical' },
  // Alpha-synuclein cluster
  { a: 'SNCA',   b: 'LRRK2',  score: 0.93, type: 'functional' },
  { a: 'SNCA',   b: 'PINK1',  score: 0.88, type: 'functional' },
  { a: 'SNCA',   b: 'PARK7',  score: 0.81, type: 'functional' },
  { a: 'SNCA',   b: 'SQSTM1', score: 0.74, type: 'physical' },
  { a: 'SNCA',   b: 'MAPT',   score: 0.69, type: 'functional' },
  { a: 'LRRK2',  b: 'PINK1',  score: 0.82, type: 'functional' },
  { a: 'LRRK2',  b: 'VCP',    score: 0.71, type: 'physical' },
  // Neuroinflammation cluster
  { a: 'TREM2',  b: 'NLRP3',  score: 0.85, type: 'functional' },
  { a: 'TREM2',  b: 'CX3CR1', score: 0.80, type: 'functional' },
  { a: 'TREM2',  b: 'P2RY12', score: 0.77, type: 'co-expression' },
  { a: 'TNF',    b: 'IL1B',   score: 0.94, type: 'co-expression' },
  { a: 'TNF',    b: 'NLRP3',  score: 0.89, type: 'functional' },
  { a: 'IL1B',   b: 'NLRP3',  score: 0.91, type: 'physical' },
  { a: 'NLRP3',  b: 'SQSTM1', score: 0.73, type: 'functional' },
  // Autophagy / UPS cluster
  { a: 'BECN1',  b: 'SQSTM1', score: 0.82, type: 'physical' },
  { a: 'BECN1',  b: 'VCP',    score: 0.79, type: 'functional' },
  { a: 'VCP',    b: 'SQSTM1', score: 0.86, type: 'physical' },
  { a: 'VCP',    b: 'TDP43',  score: 0.88, type: 'physical' },
  { a: 'SQSTM1', b: 'TDP43',  score: 0.83, type: 'physical' },
  { a: 'SQSTM1', b: 'HTT',    score: 0.76, type: 'functional' },
  // ALS / FTD cluster
  { a: 'TDP43',  b: 'FUS',      score: 0.91, type: 'physical' },
  { a: 'TDP43',  b: 'C9orf72',  score: 0.87, type: 'functional' },
  { a: 'FUS',    b: 'C9orf72',  score: 0.79, type: 'functional' },
  { a: 'SOD1',   b: 'TDP43',    score: 0.73, type: 'functional' },
  // Oxidative stress
  { a: 'SOD1',   b: 'SOD2',   score: 0.88, type: 'co-expression' },
  { a: 'SOD2',   b: 'NFE2L2', score: 0.84, type: 'functional' },
  { a: 'NFE2L2', b: 'SQSTM1', score: 0.81, type: 'functional' },
  // BDNF / synapse
  { a: 'BDNF',   b: 'DRD2',   score: 0.74, type: 'functional' },
  { a: 'BDNF',   b: 'GRIN2A', score: 0.82, type: 'functional' },
  { a: 'BDNF',   b: 'NRXN1',  score: 0.71, type: 'co-expression' },
];

export const ND = { GENES, METABOLITES, PATHWAYS, CELL_TYPES, CT_MARKERS, SAMPLES, PROTEINS, PPI_EDGES };
