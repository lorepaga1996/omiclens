/**
 * OmicLens — js/boot.js
 * Entry point loaded as <script type="module">.
 *
 * Imports the full app graph (core/, ui/, plots/) and bridges named
 * exports onto window.* so that HTML `onclick="..."` attributes keep
 * working. As the HTML migrates to addEventListener, the window.*
 * bridge can shrink further.
 *
 * Refactor history:
 *   [x] Step 1 — core/ extracted (state, utils, meta, demo-data, csv-adapter, api, ui-bootstrap)
 *   [x] Step 2 — XSS hardening across legacy.js
 *   [x] Step 3 — ui/ extracted (plot-chat, gene-search, gene-inspector, report-modal, sidebar)
 *   [x] Step 4 — plots/ extracted (18 plot renderers)
 *   [x] Step 5 — legacy.js eliminated; remnants split into:
 *                  ui/integration-modal, ui/plot-export, ui/report-renderers,
 *                  core/session-glue, core/legacy-glue
 */

import { PALS, state, userData, setPal, setCur, setData, subscribe, P, uid, getParsedCSV, setParsedCSV } from './core/state.js';
import * as utils from './core/utils.js';
import { META } from './core/meta.js';
import { ND } from './core/demo-data.js';
import { adaptDataForPlot } from './core/csv-adapter.js';
import * as api from './core/api.js';
import * as ui from './core/ui-bootstrap.js';
import * as plotChat from './ui/plot-chat.js';
import * as geneSearch from './ui/gene-search.js';
import * as geneInspector from './ui/gene-inspector.js';
import * as reportModal from './ui/report-modal.js';
import * as sidebar from './ui/sidebar.js';
import * as sessionsModal from './ui/sessions-modal.js';
import * as exampleData from './ui/example-data.js';

// ── Plot renderers (Step 4) ──────────────────────────────
// Each plot module exports a single function with the same name; we
// re-export them on `window` so legacy code (and the render() loop in
// core/ui-bootstrap.js that does `window[state.cur](box)`) keeps working.
import { manhattan }      from './plots/manhattan.js';
import { volcano }        from './plots/volcano.js';
import { metvolcano }     from './plots/metvolcano.js';
import { upset }          from './plots/upset.js';
import { protvolcano }    from './plots/protvolcano.js';
import { ppi }            from './plots/ppi.js';
import { multicircos }    from './plots/multicircos.js';
import { heatmap }        from './plots/heatmap.js';
import { umap }           from './plots/umap.js';
import { lollipop }       from './plots/lollipop.js';
import { rainfall }       from './plots/rainfall.js';
import { cpgvolcano }     from './plots/cpgvolcano.js';
import { chromhmm }       from './plots/chromhmm.js';
import { chipseq }        from './plots/chipseq.js';
import { protein3d }      from './plots/protein3d.js';
import { integration }    from './plots/integration.js';
import * as spatialViewer from './plots/spatial_viewer.js';
import * as spatialMorph  from './plots/spatial_morph.js';

// ── State bridge ─────────────────────────────────────────
// The legacy code reads/writes `PAL`, `cur`, `data`, `_rid` directly.
// We expose getters/setters that proxy to the module-level `state`.
Object.defineProperty(window, 'PAL',   { get: () => state.PAL,  set: v => setPal(v)  });
Object.defineProperty(window, 'cur',   { get: () => state.cur,  set: v => setCur(v)  });
Object.defineProperty(window, 'data',  { get: () => state.data, set: v => setData(v) });
Object.defineProperty(window, '_rid',  { get: () => state._rid, set: v => { state._rid = v; } });

window.PALS       = PALS;
window.userData   = userData;
window.P          = P;
window.uid        = uid;

// parsedCSV is a let binding — proxy via accessors
Object.defineProperty(window, 'parsedCSV', {
  get: () => getParsedCSV(),
  set: v  => setParsedCSV(v),
});

// ── Utils bridge ─────────────────────────────────────────
window.showTip        = utils.showTip;
window.moveTip        = utils.moveTip;
window.hideTip        = utils.hideTip;
window.rnd            = utils.rnd;
window.randn          = utils.randn;
window.ax             = utils.ax;
window.setStats       = utils.setStats;
window.setLabels      = utils.setLabels;
window.gc             = utils.gc;
window.notif          = utils.notif;
window.getNum         = utils.getNum;
window.getStr         = utils.getStr;
window.fmtPos         = utils.fmtPos;
window.fmtAxisLabel   = utils.fmtAxisLabel;
window.fmtTick        = utils.fmtTick;
// Legacy names kept for the plot renderers still in index.html
window._detectPosUnit = utils.detectPosUnit;
window._toPosBp       = utils.toPosBp;

// ── Meta / demo / adapter bridge ──────────────────────────
window.META             = META;
window._ND              = ND;
window.adaptDataForPlot = adaptDataForPlot;

// ── API bridge ───────────────────────────────────────────
window._authHeaders    = api.authHeaders;
window._handleAuthError = api.handleAuthError;
Object.defineProperty(window, '_omicAuthToken', {
  get: () => api.getAuthToken(),
  set: v  => api.setAuthToken(v),
});

// ── UI bootstrap bridge (render loop + upload modal + controls) ──
window.load             = ui.load;
window.render           = ui.render;
window.debounce         = ui.debounce;
window.buildCtrls       = ui.buildCtrls;
window.buildPals        = ui.buildPals;
window.openUpload       = ui.openUpload;
window.closeUpload      = ui.closeUpload;
window.clearData        = ui.clearData;
window.handleFile       = ui.handleFile;
window.buildColMapper   = ui.buildColMapper;
window.buildPreview     = ui.buildPreview;
window.getColMap        = ui.getColMap;
window.applyData        = ui.applyData;
window.updateDataBadge  = ui.updateDataBadge;

// ── Plot Chat bridge (Step 3a) ───────────────────────────
window.interpretPlot    = plotChat.interpretPlot;
window._sendPlotChat    = plotChat.sendPlotChat;
window._initPlotChat    = plotChat.initPlotChat;
// Hook plot switches: legacy.js currently overrides `load` to call this
// after the new plot mounts. Once core/ui-bootstrap.js owns it directly,
// remove that override and call `plotChat.refreshOnPlotSwitch()` here.
window._refreshPlotChatOnSwitch = plotChat.refreshOnPlotSwitch;

// ── Gene Search bridge (Step 3b) ─────────────────────────
window.openGeneSearch       = geneSearch.openGeneSearch;
window.closeGeneSearch      = geneSearch.closeGeneSearch;
window.handleGSOverlayClick = geneSearch.handleGSOverlayClick;
window.onGSInput            = geneSearch.onGSInput;
window.onGSKeydown          = geneSearch.onGSKeydown;
window.gsSelectGene         = geneSearch.gsSelectGene;
window.gsOpenInspector      = geneSearch.gsOpenInspector;
// _gsRunSearch is read by legacy `_registerLiveData` to refresh on plot switch
window._gsRunSearch         = geneSearch.gsRunSearch;
// Read-only accessor for legacy code's "is the modal showing X gene?" check
Object.defineProperty(window, '_gsCurrentGene', {
  get: () => geneSearch.getCurrentGene(),
});

// ── Gene Inspector bridge (Step 3c) ──────────────────────
window._liveData            = geneInspector._liveData;
window._isDemoData          = geneInspector._isDemoData;
window._GENE_KB             = geneInspector._GENE_KB;
window._GI_LAYERS           = geneInspector._GI_LAYERS;
window._SRC_COLOR           = geneInspector._SRC_COLOR;
window._SRC_LABEL           = geneInspector._SRC_LABEL;
window._kbLookup            = geneInspector._kbLookup;
window._broadcastGene       = geneInspector._broadcastGene;
window._openGeneInspector   = geneInspector._openGeneInspector;
window._registerLiveData    = geneInspector._registerLiveData;
window.closeGeneInspector   = geneInspector.closeGeneInspector;
window.toggleGeneInspector  = geneInspector.toggleGeneInspector;
Object.defineProperty(window, '_currentLinkedGene', {
  get: () => geneInspector._currentLinkedGene,
});
window.openGeneInspector    = geneInspector._openGeneInspector;

// ── Report Modal bridge (Step 3d) ────────────────────────
// State (objects — mutated in place, references shared with legacy)
window._plotSnapshots        = reportModal._plotSnapshots;
window._snapUndoStack        = reportModal._snapUndoStack;
// _aiRunning is a `let` export — proxied so writes from legacy reach the module
Object.defineProperty(window, '_aiRunning', {
  get: () => reportModal._aiRunning,
  // Note: legacy override `generateAIReport = async function...` doesn't
  // touch _aiRunning; the module manages it. If anyone else writes, it's a bug.
});
// Functions
window._removeSnapshotWithUndo = reportModal._removeSnapshotWithUndo;
window._updateReportBadge      = reportModal._updateReportBadge;
window._resolveCSSVars         = reportModal._resolveCSSVars;
window._svgToPNG               = reportModal._svgToPNG;
window.addToReport             = reportModal.addToReport;
window._detectCrossOmicsLinks  = reportModal._detectCrossOmicsLinks;
window.exportReport            = reportModal.exportReport;
window._extractFeatures        = reportModal._extractFeatures;
window._aiStep                 = reportModal._aiStep;
window.generateAIReport        = reportModal.generateAIReport;
window.downloadReportHTML      = reportModal.downloadReportHTML;

// ── Sidebar bridge (Step 3e) ─────────────────────────────
// onclick="toggleSec('sec-genomics', this)" in index.html
window.toggleSec = sidebar.toggleSec;
window.openSec   = sidebar.openSec;

// ── Sessions modal bridge ────────────────────────────────
window.openSessionsModal          = sessionsModal.openSessionsModal;
window.closeSessionsModal         = sessionsModal.closeSessionsModal;
window.handleSessionsOverlayClick = sessionsModal.handleSessionsOverlayClick;
window.createNewSession           = sessionsModal.createNewSession;
window.triggerSessionImport       = sessionsModal.triggerImport;
window.handleSessionImportFile    = sessionsModal.handleImportFile;
window.updateCurrentSessionBadge  = sessionsModal.updateCurrentSessionBadge;

// ── Example datasets bridge ──────────────────────────────
window.loadExampleDataset = exampleData.loadExampleDataset;
window.loadExampleBundle  = exampleData.loadExampleBundle;
window.getDatasetsForPlot = exampleData.getDatasetsForPlot;
window.getExampleMeta     = exampleData.getExampleMeta;

// ── Plot bridge (Step 4) ─────────────────────────────────
// `core/ui-bootstrap.js` render() does `window[state.cur](box)` to render
// the active plot. Each plot also has its own onclick attributes that
// reference Spatial-related helpers — they all live on window.
window.manhattan      = manhattan;
window.volcano        = volcano;
window.metvolcano     = metvolcano;
window.upset          = upset;
window.protvolcano    = protvolcano;
window.ppi            = ppi;
window.multicircos    = multicircos;
window.heatmap        = heatmap;
window.umap           = umap;
window.lollipop       = lollipop;
window.rainfall       = rainfall;
window.cpgvolcano     = cpgvolcano;
window.chromhmm       = chromhmm;
window.chipseq        = chipseq;
window.protein3d      = protein3d;
window.integration    = integration;
window.spatial_viewer = spatialViewer.spatial_viewer;
window.spatial_morph  = spatialMorph.spatial_morph;

// Spatial-Visium helpers (HTML onclick targets)
window.spLoadFile         = spatialViewer.spLoadFile;
window.spProceed          = spatialViewer.spProceed;
window.spLoadDemo         = spatialViewer.spLoadDemo;
window.spLoadFolder       = spatialViewer.spLoadFolder;
window.spResetData        = spatialViewer.spResetData;
window.spSetMode          = spatialViewer.spSetMode;
window.spRenderGene       = spatialViewer.spRenderGene;
window.spFilterGenes      = spatialViewer.spFilterGenes;
window.spSelectGene       = spatialViewer.spSelectGene;
window.spRedraw           = spatialViewer.spRedraw;
// Morpho annotation helpers
window.runMorphAnnotation  = spatialMorph.runMorphAnnotation;
window.runMorphAnnotationR = spatialMorph.runMorphAnnotationR;
window._buildMorphRPanel   = spatialMorph._buildMorphRPanel;

// Mark the bridge as ready. Legacy code in index.html should not run
// before this; see the order of <script> tags in index.html.
window.__omicBootReady = true;

// ─────────────────────────────────────────────────────────
// Load legacy.js AFTER the bridge is in place
// ─────────────────────────────────────────────────────────
// legacy.js is a CLASSIC script (not a module) because it still relies
// on implicit globals (`cur = 'volcano'` etc.) which strict-mode modules
// forbid. Adding it dynamically guarantees:
//   1. All window.* bridge properties are defined first.
//   2. legacy.js has synchronous access to d3, Chart, Session, Security,
//      which were loaded via earlier <script src=…> tags in index.html
// ── Step 5 modules (final batch) ─────────────────────────
// These replaced the last remnants of legacy.js. The dynamic-loader for
// js/legacy.js below was removed — every chunk is now a real ES module.
import * as integrationModal from './ui/integration-modal.js';
import * as plotExport       from './ui/plot-export.js';
import * as reportRenderers  from './ui/report-renderers.js';
import * as sessionGlue      from './core/session-glue.js';
import * as legacyGlue       from './core/legacy-glue.js';

// Integration modal
window.openIntegration  = integrationModal.openIntegration;
window.closeIntegration = integrationModal.closeIntegration;

// Per-plot export buttons (header)
window.xsvg              = plotExport.xsvg;
window.xpng              = plotExport.xpng;
window.xcsv              = plotExport.xcsv;
window.printReport       = plotExport.printReport;
window._downloadSvgAsPng = plotExport._downloadSvgAsPng;

// Report-internal renderers (used by exportReport)
window._renderReportCircos = reportRenderers._renderReportCircos;
window._renderReportUpset  = reportRenderers._renderReportUpset;

// Session persistence
window._sessionSave     = sessionGlue._sessionSave;
window._sessionRestore  = sessionGlue._sessionRestore;
window.deleteCurrentData = sessionGlue.deleteCurrentData;

// Legacy-glue (drop zone, domain selector, auth, AI decorators, export builder)
window._authHeaders        = legacyGlue._authHeaders;
window._buildExportFromDOM = legacyGlue._buildExportFromDOM;
window._fetchCSS           = legacyGlue._fetchCSS;

// ── Decorator installers (MUST run AFTER all window.* bridges above) ──
// These wrap the bridged functions (applyData, clearData, buildPals,
// generateAIReport, interpretPlot, exportReport) to add session save
// and domain-injection side-effects.
legacyGlue.installPersistenceDecorators();
legacyGlue.installAIDomainDecorators();
legacyGlue.installExportReportDecorator();
// legacy.js no longer loaded — everything is modular now.
