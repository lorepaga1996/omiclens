/**
 * OmicLens — plots/protein3d.js
 * Interactive 3D protein viewer (NGL.js).
 * Owns:
 *   - Module-level state: _nglStage, _nglComp, _pdbRawStr, _curRep, _curColor
 *   - Helpers: _ensurePLDDTScheme, _getColorScheme, _applyRepColor
 *   - The protein3d() main render
 *
 * Bridge note:
 *   _nglStage is exposed to legacy.js (gene-inspector reads it via window
 *   for inspector resize when a gene click jumps to protein3d).
 */

import { state, userData } from '../core/state.js';
import { gc, setStats, setLabels, notif } from '../core/utils.js';
import { META } from '../core/meta.js';
import { ND } from '../core/demo-data.js';

const Security = (typeof window !== 'undefined' && window.Security) ||
                 { esc: (s) => String(s ?? ''), escAttr: (s) => String(s ?? '') };

// ── Module state (was global in legacy.js) ────────────────
export let _nglStage   = null;
export let _nglComp    = null;
export let _pdbRawStr  = null;
export let _curRep     = 'cartoon';
export let _curColor   = 'plddt';

const PLDDT_SCHEME_NAME = 'bioviz_plddt';

function _ensurePLDDTScheme() {
  try {
    NGL.ColormakerRegistry.addScheme(function() {
      this.atomColor = function(a) {
        const b = a.bfactor;
        if (b >= 90) return 0x0053d6;
        if (b >= 70) return 0x65cbf3;
        if (b >= 50) return 0xffdb13;
        return 0xff7d45;
      };
    }, PLDDT_SCHEME_NAME);
  } catch(e) { /* already registered */ }
}

function _getColorScheme(mode) {
  switch(mode) {
    case 'plddt':  _ensurePLDDTScheme(); return PLDDT_SCHEME_NAME;
    case 'chain':  return 'chainid';
    case 'ss':     return 'sstruc';
    case 'hydro':  return 'hydrophobicity';
    case 'bfactor':return 'bfactor';
    default:       return 'chainid';
  }
}

function _applyRepColor(rep, color, opacity) {
  if (!_nglComp) return;
  _nglComp.removeAllRepresentations();
  const scheme = _getColorScheme(color);
  const params = {color: scheme};
  if (rep === 'surface') {
    params.opacity = opacity != null ? opacity : 0.7;
    params.side = 'front';
  }
  const repMap = {'ball_stick':'ball+stick', 'spacefill':'spacefill'};
  _nglComp.addRepresentation(repMap[rep] || rep, params);
  // always show heteroatoms as ball+stick on top
  if (rep === 'cartoon') {
    _nglComp.addRepresentation('ball+stick', {sele:'hetero AND NOT water', color:scheme});
  }
}

export function protein3d(box) {
  const CHART_H = 100;

  box.style.cssText = 'display:grid;grid-template-columns:1fr 260px;gap:0;width:100%;height:620px;overflow:hidden;';

  const mk = (tag, css, html) => { const el=document.createElement(tag); el.style.cssText=css||''; if(html) el.innerHTML=html; return el; };
  const btn = (t, css='') => { const b=mk('button',`background:#0e1420;border:1px solid #1e2d4a;color:#8a9ab8;padding:5px 10px;border-radius:4px;cursor:pointer;font-size:10px;font-family:'DM Mono',monospace;transition:all .15s;${css}`); b.textContent=t; b.onmouseover=()=>{b.style.borderColor='#4d9fff44';b.style.color='#c8d8f0';}; b.onmouseout=()=>{b.style.borderColor='#1e2d4a';b.style.color='#8a9ab8';}; return b; };
  const lbl = t => { const d=mk('div','font-size:9px;color:#3a4a6a;font-family:"DM Mono",monospace;text-transform:uppercase;letter-spacing:1.5px;margin:10px 0 5px;'); d.textContent=t; return d; };
  const sep = () => mk('div','width:100%;height:1px;background:#1e2d4a;margin:8px 0;');

  // ── Left: NGL viewer ──
  const vid = 'nglvp-' + Date.now();
  const viewerDiv = document.createElement('div');
  viewerDiv.id = vid;
  viewerDiv.style.cssText = 'width:100%;height:100%;background:#07090f;position:relative;border-radius:6px 0 0 6px;overflow:hidden;';
  box.appendChild(viewerDiv);

  const loadOverlay = mk('div','position:absolute;inset:0;background:#07090fdd;display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:10;gap:10px;');
  loadOverlay.innerHTML = `<div style="font-size:32px">🔬</div><div style="font-family:'DM Mono',monospace;font-size:11px;color:#4d9fff;letter-spacing:1px;">Initializing…</div>`;
  viewerDiv.appendChild(loadOverlay);
  const showLoading = msg => { loadOverlay.style.display='flex'; loadOverlay.querySelector('div:last-child').textContent=msg||'Loading…'; };
  const hideLoading = () => { loadOverlay.style.display='none'; };

  // ── Right: control panel ──
  const panel = document.createElement('div');
  panel.style.cssText = 'background:#0a0f1a;border:1px solid #1e2d4a;border-left:none;border-radius:0 6px 6px 0;padding:14px 14px;display:flex;flex-direction:column;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#1e2535 transparent;';
  box.appendChild(panel);

  // Search
  panel.appendChild(lbl('Load structure'));
  const sRow = mk('div','display:flex;gap:5px;');
  const sInput = mk('input','flex:1;min-width:0;background:#07090f;border:1px solid #1e2d4a;color:#c8d8f0;padding:6px 8px;border-radius:4px;font-family:"DM Mono",monospace;font-size:11px;outline:none;');
  sInput.placeholder = 'UniProt ID (e.g. P37840)…';
  sInput.onfocus = () => sInput.style.borderColor='#4d9fff44';
  sInput.onblur  = () => sInput.style.borderColor='#1e2d4a';
  const sBtn = btn('Load','background:#4d9fff14;border-color:#4d9fff33;color:#4d9fff;padding:6px 10px;');
  sBtn.onmouseover=()=>{}; sBtn.onmouseout=()=>{};
  sRow.appendChild(sInput); sRow.appendChild(sBtn);
  panel.appendChild(sRow);
  panel.appendChild(mk('div','font-size:9px;color:#2a3a58;font-family:"DM Mono",monospace;margin-top:4px;','UniProt accession → AlphaFold DB'));

  // File upload
  const fInput = mk('input'); fInput.type='file'; fInput.accept='.pdb'; fInput.style.display='none';
  const fBtn = btn('⬆ Upload .pdb','width:100%;margin-top:6px;text-align:center;background:#39ff1410;border-color:#39ff1430;color:#39ff14aa;');
  fBtn.onclick = () => fInput.click();
  fInput.onchange = e => { const f=e.target.files[0]; if(!f) return; const r=new FileReader(); r.onload=ev=>_loadPDBString(ev.target.result,f.name.replace('.pdb','').toUpperCase()); r.readAsText(f); };
  panel.appendChild(fBtn); panel.appendChild(fInput);

  panel.appendChild(sep());

  // Neuro examples
  panel.appendChild(lbl('Neuro proteins'));
  const NEURO_EXAMPLES = [
    ['P05067','APP',     'AD / Amyloid precursor'],
    ['P37840','α-Syn',   'PD / α-Synuclein'],
    ['P10636','Tau',     'AD / Tauopathy'],
    ['P02649','APOE',    'AD risk protein'],
    ['O60260','Parkin',  'PD E3 ligase'],
    ['Q13148','TDP-43',  'ALS / FTD'],
    ['P04637','TP53',    'Tumor suppressor'],
    ['P00533','EGFR',    'Oncology target'],
  ];
  const exWrap = mk('div','display:grid;grid-template-columns:1fr 1fr;gap:4px;');
  NEURO_EXAMPLES.forEach(([id,name,desc]) => {
    const b = btn(name,'text-align:center;font-size:10px;padding:5px 6px;');
    b.title = `${id} — ${desc}`;
    b.onclick = () => { sInput.value=id; _loadByID(id); };
    exWrap.appendChild(b);
  });
  panel.appendChild(exWrap);

  panel.appendChild(sep());

  // Representation
  panel.appendChild(lbl('Representation'));
  const repWrap = mk('div','display:flex;flex-wrap:wrap;gap:3px;');
  const repDefs = [['cartoon','Cartoon'],['surface','Surface'],['licorice','Licorice'],['ball_stick','Ball+Stick'],['spacefill','Spacefill']];
  repDefs.forEach(([id,label],i) => {
    const b = btn(label, i===0?'background:#4d9fff18;border-color:#4d9fff44;color:#4d9fff;':'');
    b.dataset.rep=id;
    if(i===0){b.onmouseover=()=>{};b.onmouseout=()=>{};}
    b.onclick = () => {
      repWrap.querySelectorAll('button').forEach(x=>Object.assign(x.style,{background:'#0e1420',borderColor:'#1e2d4a',color:'#8a9ab8'}));
      Object.assign(b.style,{background:'#4d9fff18',borderColor:'#4d9fff44',color:'#4d9fff'});
      b.onmouseover=()=>{}; b.onmouseout=()=>{};
      _curRep=id; _applyRepColor(id,colorSel.value,parseFloat(opSlider.value)/100);
    };
    repWrap.appendChild(b);
  });
  panel.appendChild(repWrap);

  // Coloring
  panel.appendChild(lbl('Coloring'));
  const colorSel = mk('select','width:100%;background:#07090f;border:1px solid #1e2d4a;color:#c8d8f0;padding:5px 7px;border-radius:4px;font-family:"DM Mono",monospace;font-size:10px;');
  [['plddt','pLDDT (AlphaFold)'],['chain','Chain'],['ss','Secondary structure'],['hydro','Hydrophobicity'],['bfactor','B-factor']]
    .forEach(([v,t])=>{ const o=document.createElement('option'); o.value=v; o.textContent=t; colorSel.appendChild(o); });
  panel.appendChild(colorSel);

  // Opacity
  panel.appendChild(lbl('Surface opacity'));
  const opRow = mk('div','display:flex;align-items:center;gap:7px;');
  const opSlider = mk('input','flex:1;accent-color:#4d9fff;'); opSlider.type='range'; opSlider.min=10; opSlider.max=100; opSlider.value=70; opSlider.step=5;
  const opVal = mk('span','font-size:10px;color:#5a6a8a;font-family:"DM Mono",monospace;min-width:28px;'); opVal.textContent='70%';
  opSlider.oninput = () => { opVal.textContent=opSlider.value+'%'; _applyRepColor(_curRep,colorSel.value,parseFloat(opSlider.value)/100); };
  opRow.appendChild(opSlider); opRow.appendChild(opVal);
  panel.appendChild(opRow);

  panel.appendChild(sep());

  // Stats
  panel.appendChild(lbl('Structure info'));
  const statsDiv = mk('div','background:#07090f;border:1px solid #1e2d4a;border-radius:4px;padding:8px 10px;font-family:"DM Mono",monospace;font-size:10px;color:#5a6a8a;line-height:1.9;');
  statsDiv.innerHTML = '<em style="color:#2a3a58">No structure loaded</em>';
  panel.appendChild(statsDiv);

  // pLDDT legend
  panel.appendChild(lbl('pLDDT confidence'));
  panel.appendChild(mk('div','display:flex;flex-direction:column;gap:3px;',
    [['#0053d6','≥ 90 Very high'],['#65cbf3','70–89 Confident'],['#ffdb13','50–69 Low'],['#ff7d45','< 50 Very low']]
    .map(([c,t])=>`<div style="display:flex;align-items:center;gap:6px"><div style="width:10px;height:10px;background:${c};border-radius:2px;flex-shrink:0"></div><span style="font-size:9px;color:#5a6a8a;font-family:'DM Mono',monospace">${t}</span></div>`).join('')));

  // pLDDT profile chart
  panel.appendChild(lbl('pLDDT profile'));
  const chartDiv = mk('div',`width:100%;height:${CHART_H}px;`);
  panel.appendChild(chartDiv);

  // ── Core load functions (unchanged) ──
  function _loadPDBString(pdbStr, id) {
    _pdbRawStr = pdbStr;
    if (!_nglStage) return;
    showLoading('Rendering structure…');
    _nglStage.removeAllComponents(); _nglComp = null;
    const blob = new Blob([pdbStr], {type:'text/plain'});
    _nglStage.loadFile(blob, {ext:'pdb', name:id||'structure'}).then(comp => {
      _nglComp = comp;
      _applyRepColor(_curRep, colorSel.value, parseFloat(opSlider.value)/100);
      comp.autoView(); hideLoading(); _parsePDBStats(pdbStr, id);
    }).catch(err => { hideLoading(); statsDiv.innerHTML=`<span style="color:#ff4444">Error: ${Security.esc(err.message)}</span>`; });
  }

  function _loadByID(raw) {
    const id = raw.trim().toUpperCase();
    if (!id) return;
    showLoading('Loading ' + id + '…');
    statsDiv.innerHTML = '<em style="color:#4d9fff">Fetching <strong>' + id + '</strong> from AlphaFold…</em>';
    if (!_nglStage) { hideLoading(); return; }

    // Use our server-side proxy — avoids CORS issues with alphafold.ebi.ac.uk/files/
    fetch('/api/alphafold/' + id)
      .then(function(r) {
        if (r.status === 404) return Promise.reject('No AlphaFold model found for ' + id + '.');
        if (!r.ok) return Promise.reject('Server error ' + r.status);
        return r.text();
      })
      .then(function(pdbText) {
        if (!pdbText || pdbText.length < 100) return Promise.reject('Empty PDB response.');
        _pdbRawStr = pdbText;
        _nglStage.removeAllComponents(); _nglComp = null;
        const blob = new Blob([pdbText], { type: 'text/plain' });
        return _nglStage.loadFile(blob, { ext: 'pdb', name: id });
      })
      .then(function(comp) {
        _nglComp = comp;
        _applyRepColor(_curRep, colorSel.value, parseFloat(opSlider.value) / 100);
        comp.autoView();
        hideLoading();
        _parsePDBStats(_pdbRawStr, id);
      })
      .catch(function(err) {
        hideLoading();
        const msg = (err && err.message) ? err.message : String(err);
        statsDiv.innerHTML =
          '<span style="color:#ff4444"><strong>Error:</strong> ' + msg + '</span>' +
          '<br><small style="color:#3a4a6a;margin-top:4px;display:block;">' +
            'Enter a valid UniProt accession (e.g. P37840, P05067, P04637).' +
          '</small>';
      });
  }

  function _parseNGLStats(comp, id) {
    try {
      const s=comp.structure, residues=new Set(), chains=new Set(), bfs=[];
      s.eachResidue(r=>{residues.add(r.index);chains.add(r.chainname);});
      s.eachAtom(a=>{if(a.atomname==='CA') bfs.push(a.bfactor);});
      const meanB=bfs.length?(bfs.reduce((a,b)=>a+b,0)/bfs.length).toFixed(1):'—';
      const lowConf=bfs.filter(b=>b<50).length;
      const chainList=[...chains].filter(c=>c.trim()).join(', ')||'A';
      statsDiv.innerHTML=`<span style="color:#4d9fff;font-weight:600">${Security.esc(id)}</span><br>Residues: <strong style="color:#c8d8f0">${residues.size}</strong><br>Chains: <strong style="color:#c8d8f0">${Security.esc(chainList)}</strong><br>Mean pLDDT: <strong style="color:#c8d8f0">${meanB}</strong><br>Low conf: <strong style="color:#ff7d45">${lowConf}</strong>`;
      setStats(residues.size,[...chains].filter(c=>c.trim()).length||1,meanB,lowConf);
      setLabels('Residues','Chains','Mean pLDDT','Low conf.');
      _drawPLDDTProfile(bfs,chartDiv);
    } catch(e) { statsDiv.innerHTML=`<span style="color:#4d9fff;font-weight:600">${Security.esc(id)}</span><br>Structure loaded`; }
  }

  function _parsePDBStats(pdbStr, id) {
    const lines=pdbStr.split('\n'), atoms=lines.filter(l=>l.startsWith('ATOM'));
    const residues=new Set(atoms.map(l=>l.substring(21,26).trim()));
    const chains=new Set(atoms.map(l=>l[21]));
    const bfs=atoms.filter(l=>l.substring(12,16).trim()==='CA').map(l=>parseFloat(l.substring(60,66))).filter(v=>!isNaN(v));
    const meanB=bfs.length?(bfs.reduce((a,b)=>a+b,0)/bfs.length).toFixed(1):'—';
    const lowConf=bfs.filter(b=>b<50).length;
    // Detect if this looks like a fragment (AlphaFold fragments are capped at ~1400 aa)
    const isFragment = residues.size >= 1390;
    const fragNote = isFragment
      ? '<br><span style="color:#ffbe00;font-size:9px;">⚠ Large protein — showing fragment F1. Full structure has more domains.</span>'
      : '';
    statsDiv.innerHTML=`<span style="color:#4d9fff;font-weight:600">${Security.esc(id||'structure')}</span><br>Residues: <strong style="color:#c8d8f0">${residues.size}</strong><br>Chains: <strong style="color:#c8d8f0">${Security.esc([...chains].filter(c=>c.trim()).join(',')||'A')}</strong><br>Mean pLDDT: <strong style="color:#c8d8f0">${meanB}</strong><br>Low conf: <strong style="color:#ff7d45">${lowConf}</strong>${fragNote}`;
    setStats(residues.size,[...chains].filter(c=>c.trim()).length||1,meanB,lowConf);
    setLabels('Residues','Chains','Mean pLDDT','Low conf.');
    _drawPLDDTProfile(bfs,chartDiv);
  }

  function _drawPLDDTProfile(bfs, container) {
    container.innerHTML='';
    if(!bfs.length) return;
    const pts=bfs.map((b,i)=>({i:i+1,b}));
    const W=container.offsetWidth||230, H=CHART_H;
    const m={t:6,r:6,b:22,l:28};
    const iw=W-m.l-m.r, ih=H-m.t-m.b;
    const xS=d3.scaleLinear().domain([1,pts.length]).range([0,iw]);
    const yS=d3.scaleLinear().domain([0,100]).range([ih,0]);
    const svg=d3.select(container).append('svg').attr('width',W).attr('height',H);
    const g=svg.append('g').attr('transform',`translate(${m.l},${m.t})`);
    [[0,50,'#ff7d45'],[50,70,'#ffdb13'],[70,90,'#65cbf3'],[90,100,'#0053d6']].forEach(([y0,y1,c])=>{
      g.append('rect').attr('x',0).attr('y',yS(y1)).attr('width',iw).attr('height',yS(y0)-yS(y1)).attr('fill',c).attr('opacity',0.09);
    });
    [50,70,90].forEach(v=>g.append('line').attr('x1',0).attr('x2',iw).attr('y1',yS(v)).attr('y2',yS(v)).attr('stroke','#1e2d4a').attr('stroke-width',0.7).attr('stroke-dasharray','3,4'));
    g.append('path').datum(pts).attr('d',d3.area().x(d=>xS(d.i)).y0(ih).y1(d=>yS(d.b)).curve(d3.curveCatmullRom)).attr('fill','#4d9fff').attr('opacity',0.08);
    g.append('path').datum(pts).attr('d',d3.line().x(d=>xS(d.i)).y(d=>yS(d.b)).curve(d3.curveCatmullRom)).attr('fill','none').attr('stroke','#4d9fff').attr('stroke-width',1.2).attr('opacity',0.7);
    const step=Math.max(1,Math.floor(pts.length/50));
    const colFn=b=>b>=90?'#0053d6':b>=70?'#65cbf3':b>=50?'#ffdb13':'#ff7d45';
    pts.filter((_,i)=>i%step===0).forEach(d=>{
      g.append('circle').attr('cx',xS(d.i)).attr('cy',yS(d.b)).attr('r',2.2).attr('fill',colFn(d.b)).attr('opacity',0.9)
       .on('mouseover',e=>showTip(e,`Res ${d.i}<br>pLDDT: <strong>${d.b.toFixed(1)}</strong>`)).on('mousemove',moveTip).on('mouseout',hideTip);
    });
    const axStyle=a=>{a.select('.domain').attr('stroke','#1e2d4a');a.selectAll('text').attr('fill','#4a5878').attr('font-size','8px').attr('font-family','DM Mono,monospace');a.selectAll('.tick line').attr('stroke','#1e2d4a');};
    g.append('g').attr('transform',`translate(0,${ih})`).call(d3.axisBottom(xS).ticks(4)).call(axStyle);
    g.append('g').call(d3.axisLeft(yS).tickValues([0,50,70,90,100])).call(axStyle);
  }

  // Wire events
  sBtn.onclick     = () => _loadByID(sInput.value);
  sInput.onkeydown = e => { if(e.key==='Enter') _loadByID(sInput.value); };
  colorSel.onchange = () => _applyRepColor(_curRep, colorSel.value, parseFloat(opSlider.value)/100);

  // Init NGL
  const _autoGene = window._pendingProteinGene || null;
  window._pendingProteinGene = null;

  // Load NGL.js lazily — only when protein3d viewer opens.
  // This removes a 2.5MB blocking script from the initial page load.
  function _initNGL() {
    if (typeof NGL !== 'undefined') {
      // Already loaded — init immediately
      _startViewer();
      return;
    }
    showLoading('Loading 3D engine…');
    const script = document.createElement('script');
    // NGL loaded lazily on first use of Protein 3D Viewer
    script.src = 'https://cdn.jsdelivr.net/npm/ngl@2.1.0/dist/ngl.min.js';
    script.onload = function() { _startViewer(); };
    script.onerror = function() {
      viewerDiv.innerHTML = '<div style="color:#ff4444;padding:20px;font-family:DM Mono,monospace;font-size:11px;">Failed to load NGL.js — check your internet connection.</div>';
    };
    document.head.appendChild(script);
  }

  function _startViewer() {
    if (typeof NGL === 'undefined') {
      viewerDiv.innerHTML = '<div style="color:#ff4444;padding:20px;font-family:DM Mono,monospace;font-size:11px;">NGL.js unavailable — check network.</div>';
      return;
    }
    _nglStage = new NGL.Stage(viewerDiv, {backgroundColor:'#07090f', quality:'medium'});
    window.addEventListener('resize', () => _nglStage && _nglStage.handleResize());

    if (_autoGene) {
      const kb = _kbLookup(_autoGene);
      if (kb?.uniprot) { sInput.value=kb.uniprot; _loadByID(kb.uniprot); return; }
    }
    showLoading('Loading SNCA (AlphaFold)…');
    sInput.value = 'P37840';
    _loadByID('P37840');
  }

  setTimeout(_initNGL, 120);
}