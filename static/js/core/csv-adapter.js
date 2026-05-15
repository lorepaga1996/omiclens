/**
 * OmicLens — core/csv-adapter.js
 * Converts a user-uploaded CSV (parsed into `{headers, data}`) + a column
 * mapping (`{fieldId: colName}`) into the data shape each plot expects.
 *
 * This is the single contract between the upload modal and the plot
 * renderers. If you want to support a new plot from a CSV, add a case here.
 *
 * Genomic-position-bearing plots (manhattan, rainfall, chromhmm, chipseq,
 * cpgvolcano, multicircos) use detectPosUnit() to auto-detect whether the
 * user provided bp, kb, or Mb — so users don't need to worry about units.
 */

import { userData } from './state.js';
import { detectPosUnit, getNum, getStr } from './utils.js';

export function adaptDataForPlot(key) {
  const ud = userData[key];
  if (!ud) return null;
  const { raw, colMap } = ud;
  const headers = raw.headers;
  const rows    = raw.data;

  switch (key) {
    case 'manhattan': {
      const snps = [];
      rows.forEach(r => {
        const chrRaw = getStr(r, headers, colMap.chr);
        const pos    = getNum(r, headers, colMap.pos) || 0;
        const pRaw   = getNum(r, headers, colMap.pval);
        if (isNaN(pRaw)) return;
        // Auto-detect whether p-value column is raw p or already -log10(p)
        const lp = pRaw <= 0 ? 0 : pRaw < 1 ? -Math.log10(pRaw) : pRaw;
        const chrNum = parseInt(chrRaw.replace(/[^0-9XY]/gi, '').replace('X', '23').replace('Y', '24')) || 1;
        const gene   = colMap.gene ? (getStr(r, headers, colMap.gene) || '') : '';
        snps.push({ chr: chrNum, pos, lp, gene: gene || undefined });
      });
      if (!snps.length) return null;
      // Auto-detect bp / kb / Mb — normalise internally to Mb
      const mult = detectPosUnit(snps.map(s => s.pos));
      if (mult !== 1e6) snps.forEach(s => { s.pos = (s.pos * mult) / 1e6; });
      // Assign cumulative positions for x-axis stacking across chromosomes
      const chrSizes = {};
      snps.forEach(s => { if (!chrSizes[s.chr] || s.pos > chrSizes[s.chr]) chrSizes[s.chr] = s.pos; });
      let cum = 0;
      const cumMap = {};
      Object.keys(chrSizes).sort((a, b) => +a - +b).forEach(c => { cumMap[c] = cum; cum += chrSizes[c] * 1.05; });
      snps.forEach(s => { s.cumPos = (cumMap[s.chr] || 0) + s.pos; });
      return { snps, tot: cum };
    }

    case 'volcano': {
      const chrCol = headers.find(h => /^chr$/i.test(h));
      const sCol   = headers.find(h => /start/i.test(h));
      const eCol   = headers.find(h => /end/i.test(h));
      // id: use mapped field, else auto-detect gene/symbol/id column
      const idCol = colMap.geneid || headers.find(h => /^gene$|^symbol$|^id$|^name$/i.test(h)) || headers[0];
      return rows.map(r => ({
        id:    getStr(r, headers, idCol) || 'gene',
        chr:   chrCol ? getNum(r, headers, chrCol) : 0,
        start: sCol   ? getNum(r, headers, sCol)   : 0,
        end:   eCol   ? getNum(r, headers, eCol)   : 0,
        fc:    getNum(r, headers, colMap.fc) || 0,
        lp:    (() => { const p = getNum(r, headers, colMap.pval); return p <= 0 ? 0 : p < 1 ? -Math.log10(p) : p; })(),
      })).filter(d => !isNaN(d.fc));
    }

    case 'heatmap': {
      const geneCol = colMap.gene || headers[0];
      const samps = headers.filter(h => h !== geneCol);
      const genes = [], matrix = [];
      rows.forEach(r => {
        const gi = headers.indexOf(geneCol);
        genes.push(gi >= 0 ? r[gi] : `G${genes.length}`);
        matrix.push(samps.map(s => { const v = getNum(r, headers, s); return isNaN(v) ? 0 : v; }));
      });
      return { genes, samps, matrix };
    }

    case 'umap': {
      const metaCols = new Set([colMap.x, colMap.y, colMap.cluster, 'cell_id', 'cellid', 'barcode'].map(v => (v || '').toLowerCase()));
      const geneCols = headers.filter(h => !metaCols.has(h.toLowerCase()));
      const parsed = rows.map(r => ({
        x: getNum(r, headers, colMap.x) || 0,
        y: getNum(r, headers, colMap.y) || 0,
        k: (() => { const s = getStr(r, headers, colMap.cluster); const n = parseInt(s); return isNaN(n) ? s : n; })(),
        r: 2.5,
        _expr: geneCols.length ? Object.fromEntries(geneCols.map(g => [g, parseFloat(r[headers.indexOf(g)]) || 0])) : null,
      })).filter(d => !isNaN(d.x));
      parsed._geneCols = geneCols;
      return parsed;
    }

    case 'lollipop': {
      const muts = rows.map(r => ({
        pos:   getNum(r, headers, colMap.pos) || 0,
        type:  getStr(r, headers, colMap.type) || 'Missense',
        count: getNum(r, headers, colMap.count) || 1,
        gene:  colMap.gene   ? (getStr(r, headers, colMap.gene) || undefined) : undefined,
        _dn:   colMap.domain ? getStr(r, headers, colMap.domain) : '',
        _ds:   colMap.dstart ? getNum(r, headers, colMap.dstart) : null,
        _de:   colMap.dend   ? getNum(r, headers, colMap.dend)   : null,
      })).filter(d => d.pos > 0);
      // Extract unique domains from rows that have domain info
      const domMap = {};
      muts.forEach(d => {
        if (d._dn && d._ds != null && d._de != null && !domMap[d._dn]) {
          domMap[d._dn] = { n: d._dn, s: d._ds, e: d._de };
        }
      });
      const doms = Object.values(domMap);
      // Strip temp fields
      muts.forEach(d => { delete d._dn; delete d._ds; delete d._de; });
      return { muts, doms };
    }

    case 'rainfall': {
      const rfRaw = rows.map(r => ({
        pos: getNum(r, headers, colMap.pos) || 0,
        t:   getStr(r, headers, colMap.type) || 'C>T',
      })).filter(d => d.pos > 0);
      // Normalise positions to bp
      const mult = detectPosUnit(rfRaw.map(d => d.pos));
      const muts = rfRaw.map(d => ({ ...d, pos: d.pos * mult })).sort((a, b) => a.pos - b.pos);
      // Compute inter-mutation distance (IMD)
      for (let i = 1; i < muts.length; i++) muts[i].imd = muts[i].pos - muts[i - 1].pos;
      muts[0].imd = muts.length > 1 ? muts[1].imd : 1000;
      return { muts };
    }

    case 'circos': {
      const links = rows.map(r => ({
        from:  getStr(r, headers, colMap.from) || 'A',
        to:    getStr(r, headers, colMap.to)   || 'B',
        value: getNum(r, headers, colMap.value) || 1,
        label: getStr(r, headers, colMap.label) || '',
      })).filter(l => l.from !== l.to && l.from && l.to);
      // Derive segments from unique names; size = frequency
      const sizeMap = {};
      links.forEach(l => { sizeMap[l.from] = (sizeMap[l.from] || 0) + 1; sizeMap[l.to] = (sizeMap[l.to] || 0) + 1; });
      const segs = Object.entries(sizeMap).map(([name, size]) => ({ name, size }));
      return { segs, links };
    }

    case 'chromhmm': {
      // Build tracks grouped by cellType (optional); segments use real bp coordinates
      const STATE_MAP = { TssA: 1, TssAFlnk: 2, TxFlnk: 3, Tx: 4, TxWk: 5, EnhG: 6, Enh: 7, 'ZNF/Rpts': 8, Het: 9, TssBiv: 10, BivFlnk: 11, EnhBiv: 12, ReprPC: 13, ReprPCWk: 14, Quies: 15 };
      const chromCol = colMap.chrom || headers.find(h => /^chr/i.test(h));
      const cellCol  = colMap.cell  || headers.find(h => /cell|sample|tissue/i.test(h));
      const segs = rows.map(r => {
        const rawState = getStr(r, headers, colMap.state) || '15';
        const stateNum = parseInt(rawState) || STATE_MAP[rawState] || 15;
        return {
          chrom: chromCol ? getStr(r, headers, chromCol) : 'chr?',
          start: getNum(r, headers, colMap.start) || 0,
          end:   getNum(r, headers, colMap.end)   || 0,
          state: Math.min(15, Math.max(1, stateNum)),
          cell:  cellCol ? (getStr(r, headers, cellCol) || 'Sample1') : 'Sample1',
        };
      }).filter(d => d.end > d.start);
      // Normalise start/end to bp
      const mult = detectPosUnit(segs.map(s => s.start).filter(v => v > 0));
      if (mult !== 1) segs.forEach(s => { s.start = s.start * mult; s.end = s.end * mult; });
      // Group into tracks by cell type
      const cellTypes = [...new Set(segs.map(s => s.cell))].slice(0, 6);
      const tracks = cellTypes.map(ct =>
        segs.filter(s => s.cell === ct).map(s => ({ pos: s.start, end: s.end, state: s.state }))
      );
      const allStarts = segs.map(s => s.start);
      const allEnds   = segs.map(s => s.end);
      const chrom     = segs[0]?.chrom || 'chr?';
      const gDataStart = Math.min(...allStarts);
      const gDataEnd   = Math.max(...allEnds);
      return { tracks, gDataStart, gDataEnd, chrom, cellTypes };
    }

    case 'chipseq': {
      const trackMap = {};
      rows.forEach(r => {
        const tn = getStr(r, headers, colMap.track) || 'Track1';
        if (!trackMap[tn]) trackMap[tn] = [];
        const rawStart = getNum(r, headers, colMap.start) || 0;
        const rawEnd   = getNum(r, headers, colMap.end)   || 0;
        trackMap[tn].push({ pos: rawStart, end: rawEnd, _rawSignal: (getNum(r, headers, colMap.signal) || 0.5) });
      });
      // Auto-detect bp/kb/Mb and normalise to kb (chipseq displays in kb)
      const allPos = Object.values(trackMap).flatMap(p => p.map(pk => pk.pos)).filter(v => v > 0);
      const mult   = detectPosUnit(allPos);
      if (mult !== 1e3) {
        Object.values(trackMap).forEach(peaks => peaks.forEach(pk => {
          pk.pos = (pk.pos * mult) / 1000;
          pk.end = (pk.end * mult) / 1000;
        }));
      }
      // Normalize height per track: max signal in track = 1.0
      Object.values(trackMap).forEach(peaks => {
        const maxSig = Math.max(...peaks.map(p => p._rawSignal), 0.001);
        peaks.forEach(p => { p.height = Math.min(1, p._rawSignal / maxSig); delete p._rawSignal; });
      });
      return Object.entries(trackMap).map(([name, peaks]) => ({ name, peaks }));
    }

    case 'cpgvolcano': {
      const chrColC   = headers.find(h => /^chr$/i.test(h));
      const posColC   = headers.find(h => /pos_mb|pos|start/i.test(h) && !/end/i.test(h));
      const probeColC = colMap.probe || headers.find(h => /probe|cpg|id/i.test(h)) || headers[0];
      // Auto-detect gene column even if user didn't explicitly map it
      const geneColC  = colMap.gene || headers.find(h => /^gene$|gene_symbol|gene_name|symbol|ucsc_ref/i.test(h));
      const cpgRaw = rows.map(r => ({
        probe: getStr(r, headers, probeColC) || 'cg',
        chr:   chrColC ? getNum(r, headers, chrColC) : 0,
        pos:   posColC ? getNum(r, headers, posColC) : 0,
        db:    getNum(r, headers, colMap.db) || 0,
        lp:    (() => { const p = getNum(r, headers, colMap.pval); return p <= 0 ? 0 : p < 1 ? -Math.log10(p) : p; })(),
        gene:  geneColC ? (getStr(r, headers, geneColC) || undefined) : undefined,
      })).filter(d => !isNaN(d.db));
      if (posColC) {
        const mult = detectPosUnit(cpgRaw.map(d => d.pos));
        if (mult !== 1) cpgRaw.forEach(d => { d.pos = d.pos * mult; });
      }
      return cpgRaw;
    }

    case 'metvolcano': {
      return rows.map(r => ({
        name: getStr(r, headers, colMap.name) || 'met',
        fc:   getNum(r, headers, colMap.fc)   || 0,
        lp:   (() => { const p = getNum(r, headers, colMap.pval); return p <= 0 ? 0 : p < 1 ? -Math.log10(p) : p; })() || 0,
        vip:  getNum(r, headers, colMap.vip)  || 0,
        gene: getStr(r, headers, colMap.gene) || '',
      })).filter(d => !isNaN(d.fc));
    }

    case 'upset': {
      // CSV: feature_id, layer
      const sets = { snp: new Set(), cpg: new Set(), deg: new Set() };
      rows.forEach(r => {
        const id    = getStr(r, headers, colMap.id) || '';
        const layer = (getStr(r, headers, colMap.layer) || '').toLowerCase().trim();
        if      (layer.includes('snp'))                                               sets.snp.add(id);
        else if (layer.includes('meth') || layer.includes('cpg'))                     sets.cpg.add(id);
        else if (layer.includes('exp')  || layer.includes('deg') || layer.includes('gene')) sets.deg.add(id);
      });
      return { snp: [...sets.snp], cpg: [...sets.cpg], deg: [...sets.deg] };
    }

    case 'multicircos': {
      const CHR_LEN = [248, 242, 198, 190, 181, 170, 159, 145, 138, 133, 135, 133, 114, 107, 102, 90, 83, 80, 58, 64, 46, 50];
      const snps = [], cpg = [], exp = [];
      rows.forEach(r => {
        const chrRaw = getStr(r, headers, colMap.chr).replace(/[^0-9]/g, '');
        const chr    = (parseInt(chrRaw) || 1) - 1;
        const rawPos = getNum(r, headers, colMap.pos) || 0;
        const layer  = (getStr(r, headers, colMap.layer) || 'snp').toLowerCase().trim();
        const value  = getNum(r, headers, colMap.value) || 0;
        const pvalue = colMap.pvalue ? getNum(r, headers, colMap.pvalue) : null;
        if      (layer.includes('meth'))                           cpg.push({ chr, pos: rawPos, beta: Math.min(Math.max(value, 0), 1), pvalue });
        else if (layer.includes('exp') || layer.includes('gene')) exp.push({ chr, pos: rawPos, fc: value, pvalue });
        else                                                       snps.push({ chr, pos: rawPos, lp: value, pvalue });
      });
      // Detect unit from all positions combined, normalise to fractional Mb-per-chromosome
      const allPos  = [...snps, ...cpg, ...exp].map(d => d.pos);
      const mult    = detectPosUnit(allPos);
      const toMbFrac = (pos, chr) => {
        const posMb = (pos * mult) / 1e6;
        return Math.min(posMb / (CHR_LEN[chr] || 200), 0.999);
      };
      snps.forEach(d => { d.pos = toMbFrac(d.pos, d.chr); });
      cpg.forEach (d => { d.pos = toMbFrac(d.pos, d.chr); });
      exp.forEach (d => { d.pos = toMbFrac(d.pos, d.chr); });
      return { snps, cpg, exp };
    }

    case 'protvolcano': {
      const idCol = colMap.geneid || headers.find(h => /^gene$|^symbol$|^protein$|^id$/i.test(h)) || headers[0];
      return rows.map(r => {
        const site = colMap.ptmsite ? (getStr(r, headers, colMap.ptmsite) || '') : '';
        const type = colMap.ptmtype ? (getStr(r, headers, colMap.ptmtype) || '') : '';
        // Build ptms array expected by protvolcano() renderer
        const ptms = (site && type) ? [{ site, type }] : [];
        return {
          id: getStr(r, headers, idCol) || 'prot',
          fc: getNum(r, headers, colMap.fc) || 0,
          lp: (() => { const p = getNum(r, headers, colMap.pval); return p <= 0 ? 0 : p < 1 ? -Math.log10(p) : p; })(),
          ptms,
        };
      }).filter(d => !isNaN(d.fc));
    }

    case 'ppi': {
      return rows.map(r => ({
        a:     getStr(r, headers, colMap.a) || '',
        b:     getStr(r, headers, colMap.b) || '',
        score: getNum(r, headers, colMap.score) || 0.5,
        type:  getStr(r, headers, colMap.type) || 'functional',
      })).filter(d => d.a && d.b);
    }

    default:
      return null;
  }
}
