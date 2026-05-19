/**
 * OmicLens — core/legacy-glue.js
 * Last remaining piece of legacy.js: domain selector, auth token UI,
 * AI domain-injection decorators, drop zone, and the HTML export builder.
 *
 * This module:
 *   1. On import, runs side-effects (drop-zone listener, domain selector init)
 *   2. Decorates module functions on `window.*` to add domain/auth context
 *   3. Exports `_buildExportFromDOM` for ui/report-modal.js
 *
 * Step 6 (future): replace the decorator pattern with proper module hook
 * points (subscribe-style) so this whole file disappears.
 */

import { state, setCur, setPal } from './state.js';
import { notif } from './utils.js';
import { handleFile } from './ui-bootstrap.js';
import { _sessionSave } from './session-glue.js';

// Session is read lazily — see ui/sessions-modal.js getSession() for rationale.
function getSession() { return (typeof window !== 'undefined' && window.Session) || null; }

// ── DRAG AND DROP ────────────────────────────────────
if (typeof document !== 'undefined') {
  const dz = document.getElementById('drop-zone');
  if (dz) {
    dz.addEventListener('dragover',  e => { e.preventDefault(); dz.classList.add('drag'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
    dz.addEventListener('drop', e => {
      e.preventDefault();
      dz.classList.remove('drag');
      const f = e.dataTransfer.files[0];
      if (f) handleFile(f);
    });
  }
}

// sidebar / DOM-overrides / boot moved to ui/sidebar.js (Step 3e)

// ══════════════════════════════════════════════════════
// ── AI INTERPRETATION ENGINE ──────────────────────────
// Extracts biological context from current plot and
// calls Anthropic API for expert interpretation
// ══════════════════════════════════════════════════════

// ──────────────────────────

// ── Decorator installers ─────────────────────────────────
// These functions wrap module-exported globals (on window) AFTER boot.js
// has bridged them. They must be called from boot.js's body, NOT at
// module top level — because at module-load time `window.applyData` etc.
// are still undefined (boot.js hasn't reached its bridging body yet).

export function installPersistenceDecorators() {
  if (typeof window === 'undefined') return;
  // Patch applyData / clearData / buildPals to auto-save to IndexedDB
  const _origApplyData = window.applyData;
  window.applyData = async function() {
    _origApplyData();
    await _sessionSave();
  };
  const _origClearData = window.clearData;
  window.clearData = async function() {
    const key = state.cur;
    _origClearData();
    if (Session && typeof getSession().deleteUserData === 'function') {
      await getSession().deleteUserData(key);
    }
    await _sessionSave();
  };
  const _origBuildPals = window.buildPals;
  window.buildPals = function() {
    _origBuildPals();
    if (Session && typeof getSession().saveAppState === 'function') {
      getSession().saveAppState({ cur: state.cur, PAL: state.PAL }).catch(() => {});
    }
  };
}

// ──────────────────────────

// ══════════════════════════════════════════════════════════════
// ── FIX 2: DOMAIN SELECTOR
// ══════════════════════════════════════════════════════════════
if (typeof window !== 'undefined') {
  window._omicDomain      = localStorage.getItem('omiclens_domain')       || 'neurodegeneration';
  window._omicDomainLabel = localStorage.getItem('omiclens_domain_label') || 'Neurodegeneration';
}

if (typeof document !== 'undefined') (async function _initDomainSelector() {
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

// ──────────────────────────

// ══════════════════════════════════════════════════════════════
// ── FIX 3: AUTH TOKEN HELPER
// ══════════════════════════════════════════════════════════════
if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
  try {
    window._omicAuthToken = sessionStorage.getItem('omiclens_token') || '';
  } catch (_) { window._omicAuthToken = ''; }
}

// _authHeaders is exported AND placed on window for legacy compat
export function _authHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (typeof window !== 'undefined' && window._omicAuthToken) {
    h['X-OmicLens-Token'] = window._omicAuthToken;
  }
  return h;
}

if (typeof window !== 'undefined') {
  window._handleAuthError = function() {
    const t = prompt('This OmicLens instance requires an access token:');
    if (t) {
      window._omicAuthToken = t.trim();
      sessionStorage.setItem('omiclens_token', window._omicAuthToken);
      notif('Token saved. Retry your request.');
    }
  };
}

// ──────────────────────────

export function installAIDomainDecorators() {
  if (typeof window === 'undefined') return;

  // Wrap generateAIReport to inject domain into the fetch body
  const _origGenerateAIReport = window.generateAIReport;
  window.generateAIReport = async function() {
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
  const _origInterpretPlot = window.interpretPlot;
  window.interpretPlot = async function() {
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
}

// ──────────────────────────

var _cachedCSS = null;
export async function _fetchCSS() {
  if (_cachedCSS) return _cachedCSS;
  try {
    var r = await fetch('/css/main.css');
    _cachedCSS = await r.text();
  } catch(e) {
    _cachedCSS = '';
  }
  return _cachedCSS;
}

// ──────────────────────────

export async function _buildExportFromDOM() {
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
    'button[onclick*="window._plotSnapshots"]',
    // The action buttons row in ai-report-actions
    '.ai-report-actions',
  ];
  toRemove.forEach(function(sel) {
    clone.querySelectorAll(sel).forEach(function(el) { el.remove(); });
  });

  // 5. Replace SVG thumbnails with pre-captured PNGs
  // The report-body contains report-plot-card divs with an SVG in the first child
  var snap = window._plotSnapshots;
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

// ──────────────────────────

export function installExportReportDecorator() {
  if (typeof window === 'undefined') return;
  const _origExportReport = window.exportReport;
  window.exportReport = async function(silent) {
    await _origExportReport.apply(this, arguments);
    if (silent === true) {
      document.getElementById('report-modal').classList.remove('show');
    }
  };
}