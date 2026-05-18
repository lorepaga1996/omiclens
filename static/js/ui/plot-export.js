/**
 * OmicLens — ui/plot-export.js
 * Per-plot export buttons: SVG, PNG, CSV, print.
 *
 * Wired to header buttons via boot.js bridge:
 *   #export-svg-btn → xsvg()
 *   #export-png-btn → xpng()
 *   #export-csv-btn → xcsv()
 *   #print-btn      → printReport()
 */

import { state } from '../core/state.js';
import { notif } from '../core/utils.js';

export function printReport() {
  window.print();
}

export function _downloadSvgAsPng(svgEl, filename) {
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

export function xsvg() {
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
  a.download = 'omiclens_' + state.cur + '_' + new Date().toISOString().split('T')[0] + '.svg';
  document.body.appendChild(a);
  a.click();
  setTimeout(function() { document.body.removeChild(a); URL.revokeObjectURL(a.href); }, 500);
  notif('✓ SVG exported');
}
export function xpng(){
  const s=document.querySelector('#plot-box svg');
  if(!s)return;
  const clone=s.cloneNode(true);
  clone.querySelectorAll('.zoom-hint').forEach(function(el){el.remove();});
  const w=parseInt(s.getAttribute('width')),h=parseInt(s.getAttribute('height'));
  const c=document.createElement('canvas');c.width=w*2;c.height=h*2;
  const ctx=c.getContext('2d');ctx.fillStyle='#131720';ctx.fillRect(0,0,c.width,c.height);
  const img=new Image();
  img.onload=()=>{ctx.scale(2,2);ctx.drawImage(img,0,0);const a=document.createElement('a');a.download=`bioviz_${state.cur}.png`;a.href=c.toDataURL('image/png');a.click();notif('✓ PNG @2× exported');};
  img.src=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml;charset=utf-8'}));
}

// ── CSV export of significant state.data ───────────────────────────────
export function xcsv() {
  const d = state.data;
  if (!d) { notif('⚠ No state.data loaded'); return; }
  let rows = [], headers = [];

  switch(state.cur) {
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
      if (!d.genes || !d.matrix) { notif('No heatmap state.data'); return; }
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
  a.download = `omiclens_${state.cur}_sig_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a); a.click();
  setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(a.href); }, 500);
  notif('✓ CSV exported (' + rows.length + ' rows)');
}