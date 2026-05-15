/**
 * OmicLens — plots/integration.js
 * MOFA+ / DIABLO multi-omics integration modal panel.
 *
 * Renders inside #int-panel-box (NOT the main #plot-box).
 * Triggered by the openIntegration() button in legacy.js, which still
 * owns the modal lifecycle (open/close/header).
 */

import { state, userData } from '../core/state.js';
import { gc, setStats, setLabels, notif, ax } from '../core/utils.js';
import { META } from '../core/meta.js';
import { ND } from '../core/demo-data.js';
import { authHeaders, handleAuthError } from '../core/api.js';

const Security = (typeof window !== 'undefined' && window.Security) ||
                 { esc: (s) => String(s ?? ''), escAttr: (s) => String(s ?? '') };

const P = () => (window.PALS || {})[state.PAL] || [];

export function integration(box) {
  // State stored on window so it persists across re-renders
  if (!window._int) window._int = { layers:[], results:null, tab:'mofa', counter:0, chart:null };
  const S = window._int;

  box.style.cssText = 'overflow-y:auto;padding:0;background:transparent;';

  function render() {
    box.innerHTML = '';

    // ── styles (scoped, injected once) ─────────────────────────
    if (!document.getElementById('_int_style')) {
      const st = document.createElement('style');
      st.id = '_int_style';
      st.textContent = `
        .int-wrap{display:grid;grid-template-columns:280px 1fr;gap:0;height:100%;min-height:520px;font-family:'DM Mono',monospace;}
        .int-l{border-right:1px solid var(--border);padding:16px;display:flex;flex-direction:column;gap:14px;overflow-y:auto;}
        .int-r{padding:16px;display:flex;flex-direction:column;gap:12px;overflow-y:auto;}
        .int-slabel{font-size:9px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#3a4a6a;margin-bottom:5px;}
        .int-lcard{border:1px solid var(--border);border-radius:8px;padding:10px 12px;background:rgba(77,159,255,.02);margin-bottom:7px;}
        .int-lcard.ok{border-color:rgba(0,212,120,.4);background:rgba(0,212,120,.03);}
        .int-lcard.err{border-color:rgba(255,77,109,.35);}
        .int-lname{background:none;border:none;outline:none;font-family:'DM Mono',monospace;font-size:11px;font-weight:700;color:#c8d3e8;width:100%;}
        .int-drop{border:1px dashed rgba(77,159,255,.25);border-radius:6px;padding:8px;text-align:center;font-size:10px;color:#3a5a8a;cursor:pointer;margin-top:6px;}
        .int-drop:hover{border-color:#4d9fff;color:#4d9fff;background:rgba(77,159,255,.06);}
        .int-lmeta{font-size:10px;color:#2a6a4a;margin-top:5px;line-height:1.5;}
        .int-lmeta.err{color:#ff4d6d;}
        .int-addbtn{border:1px dashed rgba(77,159,255,.2);border-radius:8px;padding:8px;text-align:center;font-size:10px;color:#3a5a8a;cursor:pointer;}
        .int-addbtn:hover{border-color:#4d9fff;color:#4d9fff;}
        .int-csvspec{background:rgba(77,159,255,.04);border:1px solid rgba(77,159,255,.1);border-radius:6px;padding:9px 11px;font-size:10px;color:#4a6a9a;line-height:1.8;}
        .int-valrow{display:flex;align-items:center;gap:7px;font-size:10px;color:#5a6a8a;margin-bottom:3px;}
        .int-dot{width:7px;height:7px;border-radius:50%;flex-shrink:0;}
        .int-runbtn{padding:10px;border-radius:7px;font-size:10px;font-weight:700;letter-spacing:1px;text-transform:uppercase;border:1px solid rgba(77,159,255,.3);background:rgba(77,159,255,.07);color:#4d9fff;cursor:pointer;width:100%;margin-top:auto;}
        .int-runbtn.ready{border-color:rgba(0,212,120,.5);background:rgba(0,212,120,.08);color:#00d478;}
        .int-runbtn:disabled{opacity:.3;cursor:not-allowed;}
        .int-tabs{display:flex;gap:6px;}
        .int-tab{padding:5px 14px;font-size:10px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;border-radius:20px;border:1px solid var(--border);cursor:pointer;color:#3a4a6a;}
        .int-tab.on{background:rgba(77,159,255,.12);border-color:rgba(77,159,255,.4);color:#4d9fff;}
        .int-sgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;}
        .int-scard{background:rgba(77,159,255,.04);border:1px solid rgba(77,159,255,.1);border-radius:7px;padding:9px 11px;}
        .int-scard-lbl{font-size:9px;color:#3a4a6a;margin-bottom:3px;}
        .int-scard-val{font-size:18px;font-weight:700;color:#c8d3e8;}
        .int-rbox{border:1px solid var(--border);border-radius:8px;padding:14px;background:rgba(77,159,255,.02);}
        .int-frow{display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid rgba(77,159,255,.07);}
        .int-frow:last-child{border-bottom:none;}
        .int-flbl{font-size:10px;color:#8a9ab8;width:60px;flex-shrink:0;}
        .int-barbg{flex:1;height:5px;background:rgba(77,159,255,.1);border-radius:3px;overflow:hidden;}
        .int-barfill{height:100%;border-radius:3px;}
        .int-barval{font-size:10px;color:#5a6a8a;width:36px;text-align:right;flex-shrink:0;}
        .int-pills{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;}
        .int-pill{font-size:10px;padding:2px 8px;border-radius:20px;border:1px solid;}
        .int-ccrow{display:flex;align-items:center;gap:6px;padding:3px 0;border-bottom:1px solid rgba(77,159,255,.06);font-size:10px;}
        .int-empty{text-align:center;padding:48px 20px;font-size:11px;color:#2a3a58;}
        .int-incbtn{padding:9px;border-radius:7px;font-size:10px;font-weight:700;letter-spacing:1px;text-transform:uppercase;border:1px solid rgba(0,212,120,.4);background:rgba(0,212,120,.06);color:#00d478;cursor:pointer;width:100%;}
        .int-incbtn:hover{background:rgba(0,212,120,.13);}
        .int-incbtn:disabled{opacity:.3;cursor:not-allowed;}
        .int-delbtn{background:none;border:none;color:#3a4a6a;cursor:pointer;font-size:13px;float:right;}
        .int-delbtn:hover{color:#ff4d6d;}
      `;
      document.head.appendChild(st);
    }

    const COLS = ['#4d9fff','#00d478','#b44dff','#ff9f4d','#ff4d9f'];

    const wrap = document.createElement('div');
    wrap.className = 'int-wrap';

    // ── LEFT COLUMN ─────────────────────────────────────────────
    const left = document.createElement('div');
    left.className = 'int-l';

    // Layer list
    const layersSection = document.createElement('div');
    const layersLabel = document.createElement('div');
    layersLabel.className = 'int-slabel';
    layersLabel.textContent = 'Omic layers';
    layersSection.appendChild(layersLabel);

    S.layers.forEach(layer => {
      const card = document.createElement('div');
      card.className = 'int-lcard' + (layer.matrix ? ' ok' : '');

      const head = document.createElement('div');
      head.style.cssText = 'display:flex;align-items:center;';
      const nameEl = document.createElement('input');
      nameEl.type = 'text'; nameEl.className = 'int-lname'; nameEl.value = layer.name;
      nameEl.addEventListener('change', () => { layer.name = nameEl.value || layer.name; });
      const del = document.createElement('button');
      del.className = 'int-delbtn'; del.textContent = '✕';
      del.onclick = () => { S.layers = S.layers.filter(l => l.id !== layer.id); render(); };
      head.appendChild(nameEl); head.appendChild(del);
      card.appendChild(head);

      if (layer.matrix) {
        const meta = document.createElement('div');
        meta.className = 'int-lmeta';
        meta.textContent = `${layer.samples.length} samples · ${layer.features.length} features · groups: ${[...new Set(layer.groups)].join(', ')}`;
        card.appendChild(meta);
      } else {
        const drop = document.createElement('div');
        drop.className = 'int-drop';
        drop.textContent = 'Drop CSV or click to upload';
        const fileInput = document.createElement('input');
        fileInput.type = 'file'; fileInput.accept = '.csv,.tsv,.txt';
        fileInput.style.display = 'none';
        drop.appendChild(fileInput);
        drop.addEventListener('click', () => fileInput.click());
        drop.addEventListener('dragover', e => { e.preventDefault(); drop.style.borderColor = '#4d9fff'; });
        drop.addEventListener('dragleave', () => { drop.style.borderColor = ''; });
        drop.addEventListener('drop', e => { e.preventDefault(); drop.style.borderColor = ''; parseLayerFile(layer.id, e.dataTransfer.files[0]); });
        fileInput.addEventListener('change', () => parseLayerFile(layer.id, fileInput.files[0]));
        card.appendChild(drop);
        if (layer._err) {
          const err = document.createElement('div');
          err.className = 'int-lmeta err'; err.textContent = layer._err;
          card.appendChild(err);
        }
      }
      layersSection.appendChild(card);
    });

    const addBtn = document.createElement('div');
    addBtn.className = 'int-addbtn';
    addBtn.textContent = '+ add layer';
    addBtn.onclick = () => { S.layers.push({ id: ++S.counter, name: `Layer ${S.counter}`, samples:null, groups:null, features:null, matrix:null, _err:null }); render(); };
    layersSection.appendChild(addBtn);
    left.appendChild(layersSection);

    // CSV spec
    const specSection = document.createElement('div');
    const specLabel = document.createElement('div');
    specLabel.className = 'int-slabel'; specLabel.textContent = 'CSV format';
    specSection.appendChild(specLabel);
    const spec = document.createElement('div');
    spec.className = 'int-csvspec';
    spec.innerHTML = 'sample_id, group, gene1, gene2, …<br>AD_01, AD, 2.31, 0.87, …<br>CTR_01, CTR, 1.12, 1.44, …<br><br>col 1 = sample_id<br>col 2 = group<br>col 3+ = features';
    specSection.appendChild(spec);
    left.appendChild(specSection);

    // Validation
    const valSection = document.createElement('div');
    const valLabel = document.createElement('div');
    valLabel.className = 'int-slabel'; valLabel.textContent = 'Validation';
    valSection.appendChild(valLabel);
    const valDiv = document.createElement('div');
    const loaded = S.layers.filter(l => l.matrix);
    const vmsgs = buildValidation(loaded);
    vmsgs.forEach(v => {
      const row = document.createElement('div');
      row.className = 'int-valrow';
      const dot = document.createElement('div');
      dot.className = 'int-dot';
      dot.style.background = v.ok ? '#00d478' : v.warn ? '#ffa500' : '#ff4d6d';
      const txt = document.createElement('span');
      txt.textContent = v.text;
      row.appendChild(dot); row.appendChild(txt);
      valDiv.appendChild(row);
    });
    valSection.appendChild(valDiv);
    left.appendChild(valSection);

    // Run button
    const canRun = loaded.length >= 2 && vmsgs.filter(v => !v.ok && !v.warn).length === 0;
    const runBtn = document.createElement('button');
    runBtn.className = 'int-runbtn' + (canRun ? ' ready' : '');
    runBtn.disabled = !canRun;
    runBtn.textContent = canRun ? `Run (${loaded.length} layers · ${loaded[0].samples.length} samples)` : 'Run analysis';
    runBtn.onclick = () => runAnalysis(loaded);
    left.appendChild(runBtn);

    wrap.appendChild(left);

    // ── RIGHT COLUMN ─────────────────────────────────────────────
    const right = document.createElement('div');
    right.className = 'int-r';

    // Tabs
    const tabs = document.createElement('div');
    tabs.className = 'int-tabs';
    ['mofa','diablo'].forEach(t => {
      const tab = document.createElement('div');
      tab.className = 'int-tab' + (S.tab === t ? ' on' : '');
      tab.textContent = t === 'mofa' ? 'MOFA+ — Factor analysis' : 'DIABLO — Biomarker discovery';
      tab.onclick = () => { S.tab = t; render(); };
      tabs.appendChild(tab);
    });
    right.appendChild(tabs);

    if (!S.results) {
      const empty = document.createElement('div');
      empty.className = 'int-empty';
      empty.innerHTML = 'Load ≥ 2 layers and click <span style="color:#00d478;">Run analysis</span> to start.';
      right.appendChild(empty);
    } else {
      // Stats row
      const sgrid = document.createElement('div');
      sgrid.className = 'int-sgrid';
      const res = S.tab === 'mofa' ? S.results.mofa : S.results.diablo;
      const stats = S.tab === 'mofa'
        ? [ ['Factors', res.n_factors], ['Top VE', Math.round((res.total_variance_explained[0]||0)*100)+'%'],
            ['Samples', res.n_samples], ['Layers', res.layer_names.length] ]
        : [ ['Components', res.n_components], ['Separation', Math.round((res.group_separation[0]||0)*100)+'%'],
            ['Samples', res.n_samples], ['Groups', res.n_groups] ];
      stats.forEach(([lbl, val]) => {
        const card = document.createElement('div');
        card.className = 'int-scard';
        card.innerHTML = `<div class="int-scard-lbl">${Security.esc(lbl)}</div><div class="int-scard-val">${Security.esc(String(val))}</div>`;
        sgrid.appendChild(card);
      });
      right.appendChild(sgrid);

      if (S.tab === 'mofa') renderMofaResults(right, S.results.mofa, COLS);
      else renderDiabloResults(right, S.results.diablo, COLS);

      // Include in report button
      const incBtn = document.createElement('button');
      incBtn.className = 'int-incbtn';
      incBtn.textContent = 'Include in report';
      incBtn.onclick = () => {
        window._plotSnapshots['_integration'] = {
          ts: Date.now(), title: 'Multi-omics Integration',
          desc: `MOFA+ & DIABLO · ${loaded.length} layers · ${loaded[0]?.samples?.length||0} samples`,
          data: { mofa: S.results.mofa, diablo: S.results.diablo,
                  layers: S.layers.filter(l=>l.matrix).map(l=>({name:l.name,nSamples:l.samples.length,nFeatures:l.features.length,groups:[...new Set(l.groups)]})) },
          _isIntegration: true,
        };
        window._updateReportBadge();
        incBtn.textContent = '✓ Added to report';
        setTimeout(() => { incBtn.textContent = 'Include in report'; }, 2000);
      };
      right.appendChild(incBtn);
    }

    wrap.appendChild(right);
    box.appendChild(wrap);
  }

  // ── CSV parser ──────────────────────────────────────────────────
  function parseLayerFile(id, file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
      const text = e.target.result;
      const sep  = text.includes('\t') ? '\t' : ',';
      const rows = text.trim().split('\n').map(r => r.split(sep).map(c => c.trim().replace(/^"|"$/g,'')));
      const headers = rows[0];
      const data    = rows.slice(1).filter(r => r.length >= 3);
      const layer   = S.layers.find(l => l.id === id);
      if (!layer) return;
      if (headers.length < 3) { layer._err = 'Need ≥ 3 columns: sample_id, group, feature…'; layer.matrix = null; render(); return; }
      const samples  = data.map(r => r[0]);
      const groups   = data.map(r => r[1]);
      const features = headers.slice(2);
      const matrix   = data.map(r => r.slice(2).map(v => { const n = parseFloat(v); return isNaN(n) ? 0 : n; }));
      if (samples.length < 4)              { layer._err = 'Need ≥ 4 samples.'; layer.matrix = null; render(); return; }
      if ([...new Set(groups)].length < 2) { layer._err = 'Need ≥ 2 distinct groups in col 2.'; layer.matrix = null; render(); return; }
      layer.name = file.name.replace(/\.[^.]+$/,'');
      layer.samples = samples; layer.groups = groups; layer.features = features; layer.matrix = matrix; layer._err = null;
      render();
    };
    reader.readAsText(file);
  }

  // ── validation messages ─────────────────────────────────────────
  function buildValidation(loaded) {
    const msgs = [];
    if (loaded.length === 0) { msgs.push({ ok:false, warn:true, text:'No layers loaded yet' }); return msgs; }
    msgs.push({ ok:true, warn:false, text:`${loaded.length} layer${loaded.length>1?'s':''} loaded` });
    if (loaded.length < 2)  { msgs.push({ ok:false, warn:true, text:'Need ≥ 2 layers to run' }); return msgs; }
    const ref = loaded[0];
    const aligned = loaded.every(l => l.samples.length === ref.samples.length && l.samples.every((s,i) => s === ref.samples[i]));
    const groupsOk = loaded.every(l => l.groups.every((g,i) => g === ref.groups[i]));
    msgs.push({ ok:aligned,  warn:false, text: aligned  ? `Samples aligned (${ref.samples.length})` : 'Sample IDs do not match across layers' });
    msgs.push({ ok:groupsOk, warn:false, text: groupsOk ? `Groups consistent (${[...new Set(ref.groups)].join(', ')})` : 'Group labels differ across layers' });
    return msgs;
  }

  // ── run analysis ────────────────────────────────────────────────
  async function runAnalysis(loaded) {
    const layers = {}, fnames = {};
    loaded.forEach(l => { layers[l.name] = l.matrix; fnames[l.name] = l.features; });
    const sampleNames = loaded[0].samples;
    const groups      = loaded[0].groups;
    const nf = parseInt(gc('nf')) || 5;
    const nc = parseInt(gc('nc')) || 3;

    // Show loading state
    box.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:300px;font-family:DM Mono,monospace;font-size:11px;color:#4d9fff;">Computing MOFA+ & DIABLO…</div>';

    try {
      const [mofaRes, diabloRes] = await Promise.all([
        fetch('/api/mofa',   { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ layers, feature_names:fnames, sample_names:sampleNames, n_factors:nf }) }).then(r => r.ok ? r.json() : r.text().then(t=>{throw new Error(t);})),
        fetch('/api/diablo', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ layers, feature_names:fnames, sample_names:sampleNames, groups, n_components:nc, keepX:Object.fromEntries(Object.keys(layers).map(k=>[k,20])) }) }).then(r => r.ok ? r.json() : r.text().then(t=>{throw new Error(t);})),
      ]);
      S.results = { mofa: mofaRes, diablo: diabloRes };
    } catch(err) {
      let errMsg = err.message || 'Unknown error';
      let hint = '';
      if (errMsg.toLowerCase().includes('failed to fetch') || errMsg.toLowerCase().includes('networkerror')) {
        hint = '<div style="margin-top:8px;font-size:10px;color:#ff7a7a;">Cannot reach the server. Make sure the OmicLens backend is running (<code>start.sh</code> / <code>start.bat</code>) and reload the page.</div>';
      } else if (errMsg.includes('413') || errMsg.includes('too large') || errMsg.includes('request body')) {
        hint = '<div style="margin-top:8px;font-size:10px;color:#ff7a7a;">Dataset too large. Try reducing the number of features per layer (keep ≤ 500 features).</div>';
      } else if (errMsg.includes('422')) {
        hint = '<div style="margin-top:8px;font-size:10px;color:#ff7a7a;">Invalid state.data format. Check that sample names and group labels are consistent across all layers.</div>';
      }
      box.innerHTML = `<div style="padding:20px;font-family:DM Mono,monospace;font-size:11px;color:#ff4d6d;line-height:1.6;">
        <strong>⚠ Analysis failed</strong><br>${errMsg.slice(0,300)}${hint}
      </div>`;
      return;
    }
    render();
  }

  // ── MOFA+ results renderer ──────────────────────────────────────
  function renderMofaResults(container, res, COLS) {
    const NF = Math.min(res.n_factors, 6);

    // VE bars
    const veBox = document.createElement('div');
    veBox.className = 'int-rbox';
    veBox.innerHTML = '<div class="int-slabel" style="margin-bottom:10px;">Variance explained per factor</div>';
    res.layer_names.forEach((ln, li) => {
      const lve = res.variance_explained[ln] || [];
      const lDiv = document.createElement('div');
      lDiv.style.marginBottom = '9px';
      lDiv.innerHTML = `<div style="font-size:9px;color:${COLS[li%5]};margin-bottom:3px;">${Security.esc(ln)}</div>`;
      for (let k = 0; k < NF; k++) {
        const pct = Math.round((lve[k]||0)*100);
        const row = document.createElement('div');
        row.className = 'int-frow';
        row.innerHTML = `<span class="int-flbl">F${k+1}</span><div class="int-barbg"><div class="int-barfill" style="width:${pct}%;background:${COLS[li%5]};opacity:.8;"></div></div><span class="int-barval">${pct}%</span>`;
        lDiv.appendChild(row);
      }
      veBox.appendChild(lDiv);
    });
    container.appendChild(veBox);

    // Top features
    const featBox = document.createElement('div');
    featBox.className = 'int-rbox';
    featBox.innerHTML = '<div class="int-slabel" style="margin-bottom:8px;">Top features</div>';
    for (let k = 0; k < Math.min(NF, 3); k++) {
      const fk = `Factor${k+1}`;
      featBox.insertAdjacentHTML('beforeend', `<div style="font-size:9px;color:#3a4a6a;margin:${k>0?'10px':0} 0 4px;">${fk}</div>`);
      const pills = document.createElement('div'); pills.className = 'int-pills';
      res.layer_names.forEach((ln, li) => {
        ((res.top_features[ln]||{})[fk]||[]).slice(0,5).forEach(f => {
          const p = document.createElement('span'); p.className = 'int-pill';
          p.style.cssText = `color:${COLS[li%5]};border-color:${COLS[li%5]}44;background:${COLS[li%5]}11;`;
          p.title = `${ln} · weight ${f.weight.toFixed(3)}`; p.textContent = f.feature;
          pills.appendChild(p);
        });
      });
      featBox.appendChild(pills);
    }
    container.appendChild(featBox);

    // Scatter: Factor1 vs Factor2
    const mScatterBox = document.createElement('div');
    mScatterBox.className = 'int-rbox';
    mScatterBox.innerHTML = '<div class="int-slabel" style="margin-bottom:8px;">Factor 1 vs Factor 2 — sample scatter</div>';
    const mWrap = document.createElement('div');
    mWrap.style.cssText = 'position:relative;height:240px;width:100%;';
    const mCanvas = document.createElement('canvas');
    mWrap.appendChild(mCanvas);
    mScatterBox.appendChild(mWrap);
    container.appendChild(mScatterBox);

    requestAnimationFrame(() => {
      const xArr = res.factors.map(r => r[0]);
      const yArr = res.factors.map(r => r[1] || 0);
      // Color by group if DIABLO groups are available on state
      const grps = S.layers.length > 0 && S.layers[0].groups ? S.layers[0].groups : null;
      let datasets;
      if (grps) {
        const uniq = [...new Set(grps)];
        datasets = uniq.map((g, gi) => ({
          label: g,
          data: grps.map((dg, i) => dg === g ? { x: xArr[i], y: yArr[i] } : null).filter(Boolean),
          backgroundColor: COLS[gi % COLS.length] + 'aa',
          borderColor: COLS[gi % COLS.length],
          borderWidth: 1, pointRadius: 4, pointHoverRadius: 4,
        }));
      } else {
        datasets = [{ label: 'samples', data: xArr.map((x, i) => ({ x, y: yArr[i] })),
          backgroundColor: '#4d9fff88', borderColor: '#4d9fff', borderWidth: 1, pointRadius: 4, pointHoverRadius: 4 }];
      }
      const mw = mWrap.offsetWidth || 500;
      mCanvas.width  = mw;
      mCanvas.height = 240;
      mCanvas.style.width  = mw + 'px';
      mCanvas.style.height = '240px';
      new Chart(mCanvas.getContext('2d'), {
        type: 'scatter', data: { datasets },
        options: {
          responsive: false, maintainAspectRatio: false,
          animation: false,
          plugins: {
            legend: { labels: { color: '#8a9ab8', font: { family: 'DM Mono', size: 10 }, boxWidth: 10 } },
            tooltip: { callbacks: { label: ctx => ctx.dataset.label + ': (' + ctx.parsed.x.toFixed(2) + ', ' + ctx.parsed.y.toFixed(2) + ')' } },
          },
          scales: {
            x: { ticks: { color: '#3a4a6a', font: { size: 9 } }, grid: { color: 'rgba(77,159,255,.08)' }, title: { display: true, text: 'Factor 1', color: '#3a4a6a', font: { size: 9 } } },
            y: { ticks: { color: '#3a4a6a', font: { size: 9 } }, grid: { color: 'rgba(77,159,255,.08)' }, title: { display: true, text: 'Factor 2', color: '#3a4a6a', font: { size: 9 } } },
          }
        }
      });
    });
  }

  // ── DIABLO results renderer ─────────────────────────────────────
  function renderDiabloResults(container, res, COLS) {
    const NC  = res.n_components;
    const sep = res.group_separation || [];

    // Separation bars
    const sepBox = document.createElement('div');
    sepBox.className = 'int-rbox';
    sepBox.innerHTML = '<div class="int-slabel" style="margin-bottom:10px;">Group separation per component</div>';
    for (let c = 0; c < NC; c++) {
      const pct = Math.round((sep[c]||0)*100);
      sepBox.insertAdjacentHTML('beforeend', `<div class="int-frow"><span class="int-flbl">Comp${c+1}</span><div class="int-barbg"><div class="int-barfill" style="width:${pct}%;background:#00d478;opacity:.8;"></div></div><span class="int-barval">${pct}%</span></div>`);
    }
    container.appendChild(sepBox);

    // Biomarkers
    const bmBox = document.createElement('div');
    bmBox.className = 'int-rbox';
    bmBox.innerHTML = '<div class="int-slabel" style="margin-bottom:8px;">Selected biomarkers</div>';
    for (let c = 0; c < Math.min(NC, 3); c++) {
      const ck = `Comp${c+1}`;
      bmBox.insertAdjacentHTML('beforeend', `<div style="font-size:9px;color:#3a4a6a;margin:${c>0?'10px':0} 0 4px;">${ck}</div>`);
      const pills = document.createElement('div'); pills.className = 'int-pills';
      res.layer_names.forEach((ln, li) => {
        ((res.selected_features[ln]||{})[ck]||[]).slice(0,5).forEach(f => {
          const p = document.createElement('span'); p.className = 'int-pill';
          p.style.cssText = `color:${COLS[li%5]};border-color:${COLS[li%5]}44;background:${COLS[li%5]}11;`;
          p.title = `${ln} · loading ${f.loading.toFixed(3)}`; p.textContent = f.feature;
          pills.appendChild(p);
        });
      });
      bmBox.appendChild(pills);
    }
    container.appendChild(bmBox);

    // Cross-correlations
    const cc = res.cross_correlations || [];
    if (cc.length > 0) {
      const ccBox = document.createElement('div');
      ccBox.className = 'int-rbox';
      ccBox.innerHTML = '<div class="int-slabel" style="margin-bottom:8px;">Top cross-layer correlations</div>';
      cc.slice(0, 8).forEach(e => {
        const col = e.correlation > 0 ? '#00d478' : '#ff4d6d';
        const row = document.createElement('div'); row.className = 'int-ccrow';
        row.innerHTML = `<span style="color:#4d9fff;flex:1;">${Security.esc(e.from_feature)}</span><span style="color:#3a4a6a;font-size:9px;">${Security.esc(e.from_layer)}</span><span style="color:${col};font-weight:700;width:36px;text-align:center;">${e.correlation>0?'+':''}${e.correlation.toFixed(2)}</span><span style="color:#3a4a6a;font-size:9px;">${Security.esc(e.to_layer)}</span><span style="color:#00d478;flex:1;text-align:right;">${Security.esc(e.to_feature)}</span>`;
        ccBox.appendChild(row);
      });
      container.appendChild(ccBox);
    }

    // Scatter: Comp1 vs Comp2 coloured by group — static (no resize on hover)
    const dScatterBox = document.createElement('div');
    dScatterBox.className = 'int-rbox';
    dScatterBox.innerHTML = '<div class="int-slabel" style="margin-bottom:8px;">Comp 1 vs Comp 2 — by group</div>';
    const dWrap = document.createElement('div');
    dWrap.style.cssText = 'position:relative;height:240px;width:100%;';
    const dCanvas = document.createElement('canvas');
    dWrap.appendChild(dCanvas);
    dScatterBox.appendChild(dWrap);
    container.appendChild(dScatterBox);

    requestAnimationFrame(() => {
      if (S.chart) { try { S.chart.destroy(); } catch(e){} S.chart = null; }
      const dGroups = res.groups;
      const dComps  = res.components;
      const dUniq   = [...new Set(dGroups)];
      const datasets = dUniq.map((g, gi) => ({
        label: g,
        data: dGroups.map((dg, i) => dg === g ? { x: dComps[i][0], y: dComps[i][1] || 0 } : null).filter(Boolean),
        backgroundColor: COLS[gi % COLS.length] + 'aa',
        borderColor: COLS[gi % COLS.length],
        borderWidth: 1, pointRadius: 4, pointHoverRadius: 4,
      }));
      const w = dWrap.offsetWidth || 500;
      dCanvas.width  = w;
      dCanvas.height = 240;
      dCanvas.style.width  = w + 'px';
      dCanvas.style.height = '240px';
      S.chart = new Chart(dCanvas.getContext('2d'), {
        type: 'scatter', data: { datasets },
        options: {
          responsive: false, maintainAspectRatio: false, animation: false,
          plugins: {
            legend: { labels: { color: '#8a9ab8', font: { family: 'DM Mono', size: 10 }, boxWidth: 10 } },
            tooltip: { callbacks: { label: ctx => ctx.dataset.label + ': (' + ctx.parsed.x.toFixed(2) + ', ' + ctx.parsed.y.toFixed(2) + ')' } },
          },
          scales: {
            x: { ticks: { color: '#3a4a6a', font: { size: 9 } }, grid: { color: 'rgba(77,159,255,.08)' }, title: { display: true, text: 'Comp 1', color: '#3a4a6a', font: { size: 9 } } },
            y: { ticks: { color: '#3a4a6a', font: { size: 9 } }, grid: { color: 'rgba(77,159,255,.08)' }, title: { display: true, text: 'Comp 2', color: '#3a4a6a', font: { size: 9 } } },
          }
        }
      });
    });
  }

  render();
}