# `js/ui/` — Step 3 extraction targets

This directory will hold UI-layer modules extracted from `legacy.js`.
The extraction order below is chosen to minimise cross-references —
extract from the bottom up.

## Extraction order (lowest coupling first)

### 3a. `ui/gene-search.js` — ~330 lines
- **Functions**: `closeGeneSearch`, `handleGSOverlayClick`, `onGSInput`,
  `onGSKeydown`, `_gsRunSearch`, `gsOpenInspector`, `_buildGsCards` (renamed from inline)
- **State**: `window._gsCurrentGene`
- **Imports**:
  - `state`, `META`, `userData`, `P` from `core/state.js`
  - `ND` from `core/demo-data.js` for KB lookups
- **Exposes**: `{openGeneSearch, closeGeneSearch, handleGSOverlayClick, onGSInput, onGSKeydown}`

### 3b. `ui/gene-inspector.js` — ~480 lines
- **Functions**: `openGeneInspector` (public), `_openGeneInspector`,
  `closeGeneInspector`, `toggleGeneInspector`, `_buildGiCards`, `_findGeneInPlot`
- **Constants**: `_SRC_COLOR`, `_SRC_LABEL`, `_LAYER_DEFS`
- **Imports**:
  - `state`, `META`, `userData` from `core/state.js`
  - `ND` from `core/demo-data.js`
  - `load()` from `core/ui-bootstrap.js`
- **Exposes**: `{openGeneInspector, closeGeneInspector, toggleGeneInspector}`

### 3c. `ui/report-modal.js` — ~620 lines (the largest)
- **Functions**: `addToReport`, `exportReport`, `_renderReport`,
  `_removeSnapshotWithUndo`, `_showUndoToast`, `downloadReportHTML`,
  `_updateReportBadge`, `_buildOmicConnections`
- **State**: `_plotSnapshots`, `_snapUndoStack`
- **Imports**: `state`, `META`, `userData` from `core/state.js`
- **Exposes**: `{addToReport, exportReport, downloadReportHTML}`

### 3d. `ui/plot-chat.js` — ~410 lines
- **Functions**: `interpretPlot`, `_initPlotChat`, `_aiSendMessage`,
  `_aiCloseChat`, `_chatEsc`
- **State**: `_plotAiRunning`, `_plotChatHistory`
- **Imports**: `state` from `core/state.js`, `fetchJSON`/`authHeaders` from `core/api.js`
- **Exposes**: `{interpretPlot}`

### 3e. `ui/sidebar.js` — ~120 lines (the smallest, do last)
- **Functions**: `openSec`, `_injectSessionResetBtn`, `_initResponsive`
- No state; pure DOM glue
- **Exposes**: `{openSec}`

## Per-module recipe

1. Open `legacy.js`, find the function block listed above.
2. Copy block into `ui/<name>.js`.
3. Add at the top:
   ```js
   import { state, userData, setData } from '../core/state.js';
   import { META } from '../core/meta.js';
   import { ND } from '../core/demo-data.js';
   ```
4. Convert to named exports:
   ```js
   function foo() { ... }    →    export function foo() { ... }
   ```
5. Replace any implicit global access:
   - `cur` → `state.cur`
   - `PAL` → `state.PAL`
   - `data` (read) → `state.data`
   - `data = X` (write) → `setData(X)`
6. In `boot.js`, replace the bridge line with a real import:
   ```js
   import { foo } from './ui/<name>.js';
   window.foo = foo;   // keep until ALL callers are also modules
   ```
7. **Delete** the function from `legacy.js`.
8. Open the app, click through the corresponding feature, watch console.
9. Commit one module at a time.

## Note on `security.js`

`security.js` is a classic-script IIFE exposing global `Security`. In
Step 3 it stays loaded as a classic script (no rewrite needed), but new
modules can access it via:
```js
const Security = window.Security;  // at top of module
```

When convenient, rewriting `security.js` as an ES module is a 30-minute
job that cleans up imports across all consumers.

## Step 4 — plot renderers (`js/plots/`)

Once `ui/` is done, do plots one by one:

```
plots/
├── manhattan.js     → exports default `function manhattan(box)`
├── volcano.js       → exports default `function volcano(box)`
├── … (16 more)
└── index.js         → re-exports all as `{ manhattan, volcano, … }`
```

In `core/ui-bootstrap.js`, replace `window[cur](box)` with:
```js
import { plots } from '../plots/index.js';
plots[state.cur](box);
```

## Step 5 — delete `legacy.js`

When `legacy.js` is empty or contains only generic helpers:
1. Move remaining helpers (e.g. `_chatEsc`, `_omicAuthToken` glue) into appropriate `core/` modules.
2. Delete `js/legacy.js`.
3. In `boot.js`, remove the dynamic-load block.
4. Delete every `window.foo = …` line in the bridge — direct imports from now on.
5. `boot.js` becomes:
   ```js
   import './ui/sidebar.js';   // installs the side-effects (autoboot)
   import { load } from './core/ui-bootstrap.js';
   document.addEventListener('DOMContentLoaded', () => load('manhattan'));
   ```
