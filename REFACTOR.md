# OmicLens Frontend Refactor — Step 1 + Step 2 complete

## Step 1: Frontend modularization (done)

The monolithic `static/index.html` (9,126 lines) has been split into ES6
modules + a temporary `legacy.js` bridge.

### Before
```
static/
├── index.html   ← 9126 lines (markup + all JS inline)
└── js/
    ├── session.js
    └── security.js
```

### After
```
static/
├── index.html            ← 650 lines (markup + one <script type="module">)
└── js/
    ├── session.js        ← unchanged
    ├── security.js       ← unchanged
    ├── boot.js           ← ES module: imports core/*, sets up window.* bridge,
    │                       dynamically loads legacy.js as classic script
    ├── legacy.js         ← temporary: the un-refactored portion (18 plot
    │                       renderers, linking, export engine, AI chat, …)
    └── core/             ← real ES6 modules with import/export
        ├── state.js          Shared mutable state (PAL, cur, data, userData, subscribe)
        ├── utils.js          Pure helpers (fmtPos, randn, ax, setStats, tooltip, …)
        ├── meta.js           META config for all 17 plots
        ├── demo-data.js      Neurodegeneration demo dataset
        ├── csv-adapter.js    adaptDataForPlot()
        ├── api.js            Auth token + fetchJSON wrapper
        └── ui-bootstrap.js   load(), render(), debounce(), upload modal logic
```

## How booting works now

1. Classic scripts execute first (session, security, D3, Chart).
2. The browser sees `<script type="module" src="js/boot.js">` and defers it
   to DOMContentLoaded.
3. `boot.js` imports everything from `core/*`, then exposes the exports as
   `window.*` so the legacy code can still use them (the bridge).
4. `boot.js` finishes by dynamically appending a `<script src="legacy.js">`
   as a classic script. By that point the bridge is ready.
5. `legacy.js` executes and finds every global it expects (`PAL`, `cur`,
   `META`, `userData`, `showTip`, `notif`, `load`, `render`, …).

## Why a bridge

Strict mode in ES modules forbids implicit globals (`cur = 'x'` throws
`ReferenceError`). The legacy code is peppered with implicit assignments.
Rather than rewrite every site immediately, the bridge intercepts reads
and writes through accessor properties, so the legacy keeps working
unchanged while new code goes through clean imports.

## Next steps (not yet done)

- **Step 2**: extract `ui/` — upload-modal polish, report-modal, gene-inspector,
  gene-search, plot-chat, sidebar.
- **Step 3**: extract each of the 18 plot renderers into its own `plots/*.js`.
- **Step 4**: extract linking, export engine, and AI chat.
- **End state**: delete `legacy.js` entirely. `boot.js` becomes just
  `import './ui/sidebar.js'` or similar.

Every time a function moves out of `legacy.js` into a real module:
- Remove the corresponding `window.foo = …` line from `boot.js`
- Delete the function from `legacy.js`
- Update the module that uses it to `import { foo } from '…'`

## Sanity check

Before deploying, verify:
```
cd static && node --input-type=module -e "
  import('./js/core/state.js').then(m => console.log('state:', Object.keys(m)));
  import('./js/core/utils.js').then(m => console.log('utils exports:', Object.keys(m).length));
  import('./js/core/meta.js').then(m => console.log('META plots:', Object.keys(m.META).length));
"
```

Expected output: no errors, 17 META plots, ~11 state exports, ~17 utils exports.

Then open the app in the browser and verify:
- Splash renders, click emitters still burst particles
- Enter app → Manhattan plot loads
- Click each sidebar plot → renders without console errors
- Upload a CSV → plot switches to user data
- Click a data point → Gene Inspector opens
- Add to Report → snapshot saved

---

## Step 2: XSS hardening (done)

### What changed

A systematic pass over `legacy.js` to escape every `innerHTML` site that
interpolates data from outside the bundled code. Tooling-driven: a Python
classifier scanned all 115 `innerHTML` uses and flagged 16 hot + 9 warm
sites. All were patched, except 2 intentional exclusions documented below.

### Defence applied

For each interpolation, the appropriate `Security.*` helper is used:

| Helper | When to use |
|---|---|
| `Security.esc(str)`   | Default — value goes between tags, no special context |
| `Security.escAttr(str)` | Value goes inside an HTML attribute (still HTML-escapes; same rules as text in modern browsers) |
| `Security.safeUrl(str)` | URL going into `href` / `src` — validates scheme, returns null for `javascript:` etc. |
| `Security.setText(el, str)` | Preferred over `el.innerHTML = str` for plain text |
| `Security.tip(...)` / `Security.geneTip(...)` | Tooltip with structured data |

### Sites patched

**Protein 3D viewer** (3 sites)
- NGL stats card: escape `id` (UniProt ID from user input) and `chainList`
- PDB stats card: same

**Spatial Visium gene picker** (2 sites — *highest risk*)
- `<option value="${name}">${name}</option>` from `features.tsv` upload
- Now uses `escAttr` for value, `esc` for label
- Without this, a malicious features.tsv with `name="X"><script>...` would inject

**Gene Inspector + Gene Search cards** (2 mirror sites)
- All `result.detail`, `result.status`, `layer.label/sublabel/icon` escaped
- KB block (`kb.protein`, `kb.mw`, `kb.uniprot`) escaped, UniProt URL uses `escAttr`

**Report meta + remove button** (1 site, structural change)
- `s.title` and `s.desc` escaped
- The `<button onclick="_removeSnapshotWithUndo('${key}');">` pattern — where
  `key` interpolates into a JS string literal — has been replaced with
  `data-key="..."` + `addEventListener('click', ...)`. No more inline-onclick
  with quote-escaping risk.

**AI references list** (1 site)
- `r.authors`, `r.title`, `r.journal`, `r.year`, `r.num` escaped
- `r.url` validated through `Security.safeUrl()` before use as `href`
- Added `rel="noopener noreferrer"` to external links

**MOFA / DIABLO results** (4 sites)
- Stat cards: `lbl`, `val` escaped
- Variance-explained layer name (`ln`) in two places: escaped
- DIABLO selected feature name (`f.feature`): escaped
- Cross-correlation table: `e.from_feature`, `e.to_feature`, `e.from_layer`, `e.to_layer` escaped

**Connection pills** (1 site)
- `lk.type`, `lk.desc`, `lk.n` escaped (defence in depth — comes from internal builder)

**Error messages** (5 sites — batch-fixed)
- All `${err.message}` in `innerHTML` template literals escaped
- This matters because attacker-controlled inputs (e.g. malformed UniProt IDs)
  influence `err.message`. A backend that echoes user input in an error
  string would otherwise create a reflected XSS vector.

### Intentionally NOT patched (TODO Step 2.5)

Two sites where AI-generated HTML is streamed into the DOM:

```js
// legacy.js around L5722, L5726
artBody.innerHTML = streamedHTML + '<span class="ai-cursor"></span>';
artBody.innerHTML = streamedHTML;
```

These render Markdown-converted HTML from Claude. Naively escaping would
strip formatting (headings, lists, emphasis) and break the report UX.
Three options for Step 2.5:

1. **Add DOMPurify** (~50KB minified). Replace `innerHTML = html` with
   `innerHTML = DOMPurify.sanitize(html, {ALLOWED_TAGS:[...]})`. Lowest
   effort, well-understood security boundary.
2. **Backend sanitization**: have FastAPI sanitize the Markdown→HTML
   conversion server-side. Means trusting the conversion library only.
3. **Markdown rendering client-side**: stream raw Markdown, parse with
   `marked.parse()` + DOMPurify on each delta.

Option 1 is recommended.

### Sanity check

```bash
cd static && grep -c innerHTML js/legacy.js   # 115 — same count
node --check js/legacy.js                       # syntax OK
```

The patches are non-functional changes — same DOM output for any non-malicious
input. To verify, load the same CSV in v1 and v2; reports should look identical.

---

## Roadmap status

- [x] **Step 1** — Modularize frontend (`core/*` modules + bridge)
- [x] **Step 2** — XSS hardening
- [ ] **Step 2.5** — DOMPurify for AI-streamed HTML
- [x] **Aesthetic** — Default palette + contrast + glow hierarchy
- [x] **Step 3a** — `ui/plot-chat.js` extracted (first ui/ module)
- [x] **Step 3b** — `ui/gene-search.js` extracted
- [ ] **Step 3** — Extract remaining `ui/` (gene-inspector, report-modal, sidebar)
- [ ] **Step 4** — Extract 18 plot renderers into `plots/*.js`
- [ ] **Step 5** — Delete `legacy.js`

---

## Aesthetic step (done)

### What changed

**1. Default palette**
- `state.PAL` default: `'neon'` → `'muted'`
- `muted` palette refined to publication-ready saturation
- Added `'publication'` palette (Nature/Cell-style muted dark tones)
- Order in picker: `muted, publication, nature, bio, neon` (sober first)

**2. Contrast**
- `--muted` token: `#4a5878` (3.8:1 contrast on `--surface`, fails WCAG AA)
  → `#7a8aa8` (5.4:1, passes WCAG AA for normal text)
- Added new tokens: `--accent-soft`, `--glow-primary`, `--glow-success`, `--glow-none`
  for intentional use of glow rather than ambient blur everywhere.

**3. Glow hierarchy**
- Gene Inspector ambient glow: 60px @ 7% opacity → 24px @ 4%
- Splash button idle glow: removed entirely (kept hover-only)
- `.btn.pri:hover`: was bizarre cyan `#33ecff`, now matched-blue `#6db4ff` + `--glow-primary`

**4. Typography**
- Added `body { line-height: 1.5 }` baseline (was unset)
- New `.prose` class for long-form text (Georgia 13px / 1.65) — apply to AI
  report bodies, modal descriptions, tooltips with full sentences. Reduces
  fatigue from prolonged DM Mono reading.

### Sites NOT changed

- Splash glitch animation: already short-duty (`0%,95%,100% { opacity: 0 }`),
  no change needed despite original audit comment.
- Body radial dot pattern: was inside `#splash::before` only, never appeared
  under plots. Original audit was wrong on this point.

---

## Step 3a: `ui/plot-chat.js` extracted (done)

### What's in the module

`static/js/ui/plot-chat.js` (~280 lines) owns:
- AI plot chat right-panel UI (`#ai-plot-rsec`)
- Streaming `/api/ai/plot-chat` requests (history-aware)
- One-shot `/api/ai/plot` interpretation (`interpretPlot`)
- Per-plot suggestion seeds, history rendering, escape helper

### Before / after

| | Before | After |
|---|---|---|
| `legacy.js` | 7568 lines | 7266 lines (-302) |
| Plot-chat code | scattered across 3 regions of legacy.js | single ES6 module |
| User message escape | `_chatEsc` (HTML escape via innerHTML) | `textContent` directly (always safe) |
| Event binding | inline `onclick="..."` strings | `addEventListener` |
| Test entry point | none — implicit DOMContentLoaded | `import { initPlotChat } from './ui/plot-chat.js'` |

### Coupling left for later

The module reads two helpers from `window.*` because they live in legacy.js
and are also used by `generateAIReport` (Step 3c):
- `window._buildPlotContext()` — assembles plot-specific context string
- `window._extractFeatures()` — extracts significant rows from current plot

When `report-modal.js` is extracted in Step 3c, both helpers move into a
new `core/plot-context.js` module and the `window.*` access becomes a
proper import.

### Verification

```bash
node --input-type=module -e "
  import('./js/ui/plot-chat.js').then(m =>
    console.log(Object.keys(m).join(', ')));
"
# → initPlotChat, interpretPlot, refreshOnPlotSwitch, sendPlotChat
```

In the browser:
1. Switch between plots → chat panel re-mounts cleanly, history is per-plot
2. Send a message → bubble appears (escaped textContent), AI streams in below
3. "Interpret this plot" button (top toolbar) → triggers same one-shot endpoint

### Recipe used (template for Steps 3b/c/d/e)

This is the workflow that worked for plot-chat — use it for the others:

1. Identify all functions in legacy.js that share state (e.g. `_plotChatHistory`)
2. Create `ui/<name>.js` with `import` declarations from `core/*`
3. Convert function declarations to `export function`
4. Replace inline `onclick="foo()"` with `addEventListener`
5. Replace HTML-escaped user input with `textContent` where possible
6. Auto-init at module-load time (guarded for SSR/Node)
7. Add bridge lines in `boot.js`: `window.foo = mod.foo;`
8. Delete the extracted code from `legacy.js`
9. Search for orphan declarations (`grep -n '_oldStateVar' legacy.js`)
10. `node --check js/legacy.js` to verify still parseable

---

## Step 3b: `ui/gene-search.js` extracted (done)

### What's in the module

`static/js/ui/gene-search.js` (~330 lines) owns:
- The global gene/metabolite search modal
- Autocomplete with live + demo split
- Keyboard navigation (↑↓ Enter Esc)
- Per-omic-layer result cards with cross-omics jump

### Numbers

| | Before | After |
|---|---|---|
| `legacy.js` | 7266 lines | 6938 lines (-328) |
| ui/ modules | 1 (plot-chat) | 2 (plot-chat + gene-search) |

### Bonus XSS fix

The autocomplete in legacy used:
```js
`<div class="gs-ac-item" onclick="gsSelectGene('${m.name}')">…`
```
A malicious CSV with `name = "X');alert(1);('"` would inject. The new
module builds DOM with `data-name` + `addEventListener`, eliminating the
quote-escape vector entirely.

### Coupling left

`ui/gene-search.js` reads from `window.*` (will be cleaned up in 3c):
- `_liveData`, `_isDemoData` — registered by each plot renderer
- `_GI_LAYERS`, `_kbLookup` — gene-inspector data (moves with 3c)
- `_broadcastGene` — the cross-omics jump trigger (moves with 3c)
- `spSetMode`, `spRenderGene` — Visium spatial helpers (move with Step 4)

Each access is guarded: `typeof window.foo === 'function'`. Missing
helpers degrade gracefully (no crash, no jump).

---

## Step 3c: `ui/gene-inspector.js` extracted (done)

The cross-omics linking engine — heart of OmicLens's value proposition.

### What's in the module (~650 lines)

- `_liveData` / `_isDemoData` — per-plot state registered on every render
- `_GENE_KB` — 43 curated neurodegeneration genes (UniProt, MW, metabolites, pathway)
- `_GI_LAYERS` — 11 omic-layer descriptors with their `find(gene, data)` strategies
- `_SRC_COLOR` / `_SRC_LABEL` — visual identity per source plot
- `_broadcastGene` — the cross-plot trigger
- `_openGeneInspector`, `closeGeneInspector`, `toggleGeneInspector`
- `_registerLiveData` — called by every plot at end of render

### Numbers

| | Before 3c | After 3c |
|---|---|---|
| `legacy.js` | 6938 lines | 6307 lines (-631) |

---

## Step 3d: `ui/report-modal.js` extracted (done)

Snapshot-based report builder + AI interpretation engine.

### What's in the module (~1000 lines)

- `_plotSnapshots` / `_snapUndoStack` — snapshot registry
- SVG capture: `_resolveCSSVars`, `_svgToPNG`
- `addToReport` (94 lines), `_removeSnapshotWithUndo`, `_updateReportBadge`
- `_detectCrossOmicsLinks` — cross-omic relationship detector
- `exportReport` (495 lines) — the report HTML builder
- AI runtime: `_aiRunning`, `_extractFeatures`, `_aiStep`, `generateAIReport`
- `downloadReportHTML` — self-contained file export

### Numbers

| | Before 3d | After 3d |
|---|---|---|
| `legacy.js` | 6307 lines | 5350 lines (-957) |

### Lessons learned

The first attempt at this extraction failed because of imprecise function
boundary detection — the AI took line numbers from rough greps that matched
the start of nested functions. The fix was a brace-aware boundary finder
(string/comment/regex aware) that correctly identifies the closing `}` of
each top-level function. **For Step 4, use the same approach.**

The legacy.js still has two override blocks that will keep working:
```js
const _origGenerateAIReport = generateAIReport;   // reads window.generateAIReport
generateAIReport = async function() { ... };      // writes window.generateAIReport
```
These are domain-injection wrappers that decorate the module function via
the bridge. They're a temporary pattern that disappears with Step 4.

---

## Step 3e: `ui/sidebar.js` extracted (done)

Final piece of `ui/` modularization.

### What's in the module (~140 lines)

- `openSec`, `toggleSec` — accordion section helpers
- Session reset button injection
- Responsive (mobile) sidebar behaviour
- The original BOOT block (open-all-sections + session restore)

### Bonus cleanup

Removed the redundant DOM override block in legacy.js (lines 4996-5028)
that was patching `buildColMapper`, `buildPreview`, and `updateDataBadge` —
all now properly defined in `core/ui-bootstrap.js` with Security helper integration.

### Numbers

| | Before 3e | After 3e |
|---|---|---|
| `legacy.js` | 5350 lines | 5257 lines (-93) |

---

## Cumulative: from monolith to modular

| File | Original (start) | After Step 3e | Delta |
|---|---|---|---|
| `index.html` | 9126 lines | 650 lines | **-8476 (-92.9%)** |
| `legacy.js` | (was inline) | 5257 lines | (created from extract) |
| ES modules | 0 | **12** | (7 core + 5 ui) |

`legacy.js` retains the 18 plot renderers (~3500 lines) plus auxiliary
glue (Session persistence, domain selector, integration modal entry,
report rendering helpers). All scheduled for Step 4.

---

## Roadmap status

- [x] **Step 1** — Modularize frontend (`core/*` modules + bridge)
- [x] **Step 2** — XSS hardening
- [ ] **Step 2.5** — DOMPurify for AI-streamed HTML
- [x] **Aesthetic** — Default palette + contrast + glow hierarchy
- [x] **Step 3a** — `ui/plot-chat.js`
- [x] **Step 3b** — `ui/gene-search.js`
- [x] **Step 3c** — `ui/gene-inspector.js`
- [x] **Step 3d** — `ui/report-modal.js`
- [x] **Step 3e** — `ui/sidebar.js`
- [ ] **Step 4** — Extract 18 plot renderers into `plots/*.js`
- [ ] **Step 5** — Delete `legacy.js`

---

## Step 4: 18 plot renderers extracted (done)

The largest slice of the original monolith — every D3 rendering function is
now its own ES6 module under `js/plots/`.

### What's in `plots/`

```
plots/
├── manhattan.js         134 lines
├── volcano.js           115 lines
├── metvolcano.js        140 lines
├── upset.js             246 lines
├── protvolcano.js       175 lines
├── ppi.js               207 lines
├── multicircos.js       271 lines
├── heatmap.js           303 lines
├── umap.js              270 lines
├── lollipop.js          174 lines
├── rainfall.js          119 lines
├── cpgvolcano.js        149 lines
├── chromhmm.js          226 lines  (incl. _fetchRefSeqGenes, _drawFallbackGenes)
├── chipseq.js           172 lines
├── protein3d.js         358 lines  (NGL ecosystem: stage, helpers, scheme)
├── integration.js       526 lines  (MOFA+/DIABLO modal panel)
├── spatial_viewer.js    759 lines  (Visium parsers, demo, sp* helpers, plot)
└── spatial_morph.js     292 lines  (AI morphological annotation)
```

### Numbers

| | Before 4 | After 4 |
|---|---|---|
| `legacy.js` | 5257 lines | **1361 lines** (-3896) |
| ES modules | 12 | **30** (+18 plots) |

### Tooling: brace-aware boundary finder

The first attempt at Step 3d failed due to imprecise `grep` for `^}`. For
Step 4 with 18 functions to extract, I built a proper lexer that tracks
state across:
- Single/double-quoted strings (with `\\` escapes)
- Template literals AND nested `${...}` expressions
- Line and block comments
- Regex literals (with character classes)

This identified the real start/end line of each function with zero false
positives. Combined with `acorn.parse({sourceType: 'module'})` for output
validation, every plot module passes ES-module syntax check on the first
extraction attempt (modulo two browser-only top-level statements that
needed `if (typeof window !== 'undefined')` guards for SSR/Node).

### Transformation rules applied

Each plot's body went through:

| Bare global | Replacement |
|---|---|
| `cur` | `state.cur` (read), `setCur(...)` would be needed for write but plots never write `cur` |
| `data` (read) | `state.data` |
| `_ND.X` | `ND.X` (imported from `core/demo-data.js`) |
| `_pendingProteinGene`, `_spPendingGene`, `_umapPendingGene`, `_omicDomain` | `window.<name>` (still on legacy) |
| `_plotSnapshots`, `_updateReportBadge` (in `integration`) | `window.<name>` (now from `report-modal`) |

### Spatial-Viewer special handling

`spatial_viewer.js` is the heaviest module because it owns the whole 10x
Visium ecosystem: `_parseMTX`, `_parseTSV`, `_parsePositions`,
`_getGeneExpr`, `_genDemoVisium`, plus 12 `sp*` UI helpers and the main
plot. All exposed on `window.*` because HTML `onclick` attributes still
target them — when Step 5 cleans those up, the bridge shrinks.

### Legacy.js: what remains (1361 lines)

```
- _resolveCSSVars / _svgToPNG (used by report-modal)  — wait, those moved already
- _renderReportCircos (~227 lines)        // visualization helper for report
- _renderReportUpset (~245 lines)         // visualization helper for report
- printReport, _downloadSvgAsPng           // print + download utilities
- xsvg / xpng / xcsv                       // per-plot export buttons
- deleteCurrentData                        // hooks Session + plot state
- openIntegration / closeIntegration       // modal lifecycle (calls integration())
- Session persistence: _sessionSave / _sessionRestore
- Override decorators:
    _origApplyData = applyData; applyData = ...
    _origGenerateAIReport = generateAIReport; generateAIReport = ...
    _origExportReport = exportReport; exportReport = ...
- Domain selector (_omicDomain)
- _authHeaders (legacy duplicate; module version in core/api.js wins)
- _buildExportFromDOM (HTML report builder for downloadReportHTML)
- _cachedCSS / _fetchCSS (CSS dump for HTML export)
```

The decorator pattern is the trickiest remaining piece — `legacy.js`
wraps three module functions to inject domain context. These need a
proper module-side hook point in Step 5 (e.g. an `extendGenerateAIReport(fn)`
exported from `report-modal.js`). For now they keep working because
`generateAIReport` is `window.generateAIReport` via the bridge.

### Cumulative dashboard

| File | Original | Now | Change |
|---|---|---|---|
| `index.html` | 9126 | 650 | **-92.9%** |
| `legacy.js` | (was inline) | 1361 | (-82% from peak) |
| ES modules | 0 | **30** | (7 core + 5 ui + 18 plots) |

---

## Roadmap status

- [x] **Step 1** — Modularize frontend
- [x] **Step 2** — XSS hardening
- [ ] **Step 2.5** — DOMPurify for AI-streamed HTML
- [x] **Aesthetic** — Default palette + contrast + glow hierarchy
- [x] **Step 3** (a, b, c, d, e) — All UI modules extracted
- [x] **Step 4** — All 18 plot renderers extracted
- [ ] **Step 5** — Delete `legacy.js` (move remaining helpers, switch HTML
       onclicks to `addEventListener`, remove the bridge)

---

## Step 5: `legacy.js` ELIMINATED (done)

The final piece of the refactor. `legacy.js` no longer exists.

### What was extracted in Step 5

| Module | Lines | Contents |
|---|---|---|
| `ui/integration-modal.js` | 54 | open/close + MOFA/DIABLO disclaimer injection |
| `ui/plot-export.js` | 210 | xsvg, xpng, xcsv, printReport, _downloadSvgAsPng |
| `ui/report-renderers.js` | 475 | _renderReportCircos, _renderReportUpset |
| `core/session-glue.js` | 107 | _sessionSave, _sessionRestore, deleteCurrentData |
| `core/legacy-glue.js` | 340 | drop zone, domain selector, auth, AI decorators, _buildExportFromDOM |

Total: **5 new modules, ~1186 lines** of refactored code replacing the
1361-line `legacy.js`.

### Key architectural improvement: decorator installers

The biggest insight of Step 5 was the **module-load-order problem**:

```js
// In legacy.js (classic script):
const _origApplyData = applyData;        // reads global at load time
window.applyData = async function() { ... };
```

In ES modules, all `import` statements evaluate *before* the body of the
importing file. So when `core/legacy-glue.js` ran its top-level code:
```js
const _origApplyData = window.applyData;   // ← undefined! boot.js hasn't bridged yet
```

The fix: extract the decorator logic into exported installer functions
(`installPersistenceDecorators`, `installAIDomainDecorators`,
`installExportReportDecorator`) that boot.js calls **after** all the
`window.X = mod.X` bridges are in place.

### Bug fixes discovered during Step 5

While migrating `deleteCurrentData` we noticed `_updateDataStatus()` —
called but never defined in the original. Replaced with the actual
function `updateDataBadge()`. Also fixed `notify()` → `notif()` typo.

### Final architecture

```
static/js/
├── boot.js                    280 lines — entry point, imports all modules
├── core/                       9 modules, 2049 lines
│   ├── state.js               69
│   ├── utils.js              161
│   ├── meta.js               309
│   ├── demo-data.js          222
│   ├── csv-adapter.js        302
│   ├── api.js                 97
│   ├── ui-bootstrap.js       383
│   ├── session-glue.js       107
│   └── legacy-glue.js        340  ← Step 5 final
├── ui/                         7 modules, 2620 lines
│   ├── plot-chat.js          338
│   ├── gene-search.js        407
│   ├── gene-inspector.js     646
│   ├── report-modal.js      1007
│   ├── sidebar.js            137
│   ├── integration-modal.js   54
│   ├── plot-export.js        210
│   └── report-renderers.js   475
├── plots/                     18 modules, 4632 lines
│   └── (all 18 plot renderers, see Step 4)
├── security.js               (classic, kept for now)
└── session.js                (classic, kept for now)

legacy.js                     DELETED
```

### Final dashboard

| | Original | After Step 5 |
|---|---|---|
| `index.html` | 9126 lines | 650 lines |
| Monolithic JS | ~7500 lines in `legacy.js` | 0 lines (deleted) |
| ES6 modules | 0 | **35** |
| Total module code | — | ~9300 lines (with comments, headers) |
| Classic scripts kept | many | 2 (`security.js`, `session.js`) |

`security.js` and `session.js` remain as classic scripts because they
were already self-contained and well-organised. Converting them is a
30-minute cleanup whenever convenient.

---

## Refactor complete

- [x] Step 1 — Modularize frontend (core/)
- [x] Step 2 — XSS hardening (41 Security.* applications)
- [ ] Step 2.5 — DOMPurify for AI-streamed HTML (deferred)
- [x] Aesthetic — Palette + contrast + glow hierarchy
- [x] Step 3 — ui/ extracted (5 modules from 3a to 3e)
- [x] Step 4 — plots/ extracted (18 plot renderers)
- [x] **Step 5 — legacy.js deleted; everything is ES modules**

The remaining items are:
- **Step 2.5**: Add DOMPurify (~50KB) to sanitize AI-streamed HTML in
  `ui/report-modal.js` and `ui/plot-chat.js`.
- **Cleanup**: Convert `security.js` and `session.js` from classic to
  ES module (~30 min each).
- **Sketch**: Move HTML inline `onclick` handlers to `addEventListener`
  in `index.html`, then the window.* bridge in boot.js can shrink to
  almost nothing.
