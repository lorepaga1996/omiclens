/**
 * OmicLens — core/state.js
 * Shared mutable state for the whole app.
 *
 * Import from here in any module that needs to read or mutate app state.
 * Because ES modules give you a live binding for named exports, reading
 * `state.PAL` always reflects the latest value — even if another module
 * has mutated it via `setPal()`. DO NOT re-export these as `const` copies.
 *
 * Usage:
 *   import { state, setPal, setCur } from './core/state.js';
 *   console.log(state.cur);         // 'manhattan'
 *   setCur('volcano');              // mutates + notifies
 */

// ── Palettes ─────────────────────────────────────────────
// Order of relevance:
//   muted       — DEFAULT. Publication-ready, soft saturation, high readability.
//   publication — Adapted from Nature/Cell colour conventions.
//   nature      — Classic ColorBrewer Set1 (R 'nature' palette).
//   bio         — Bioinformatics-flavoured (DESeq2, Seurat-inspired).
//   neon        — High-saturation, high-energy. Demos / talks. Was the default.
export const PALS = {
  muted:       ['#5b8db8','#c97a64','#7aae8c','#c9a64e','#a07bc4','#7fc4c4','#d4855a'],
  publication: ['#3b6e9c','#a04545','#5b8a3a','#8a6d3b','#6e4b8a','#3a7a7a','#9a5a3a'],
  nature:      ['#e41a1c','#377eb8','#4daf4a','#984ea3','#ff7f00','#a65628','#f781bf'],
  bio:         ['#4cc9f0','#f72585','#7209b7','#3a0ca3','#4361ee','#480ca8','#4cc9f0'],
  neon:        ['#4d9fff','#ff4d6d','#39ff14','#ffbe00','#b44dff','#ff6b35','#00f5d4'],
};

// ── Shared mutable state ─────────────────────────────────
// Wrapped in a single object so that consumers can always see fresh values
// via property access (live view) without needing getter functions.
export const state = {
  // Default palette: 'muted' (publication-ready). Was 'neon' (loud).
  // 'neon' / 'bio' / 'nature' still selectable via the picker.
  PAL:  'muted',
  cur:  'manhattan',     // current plot key
  data: null,            // cached data for the current render
  _rid: 0,               // monotonic request id (for debouncing async)
};

// User-loaded CSV store.
//   userData[plotKey] = { raw: {headers, data, rows}, colMap: {field: colName} }
export const userData = {};

// CSV currently parsed in the upload modal (not yet applied).
// Exposed as a mutable export via setter; see setParsedCSV below.
let _parsedCSV = null;
export function getParsedCSV()      { return _parsedCSV; }
export function setParsedCSV(csv)   { _parsedCSV = csv;  }

// ── Setters (with change notification) ────────────────────
// Subscribers are called with (key, newValue). Useful for modules that
// need to react to state changes without tight coupling.
const _subs = new Set();
export function subscribe(fn)   { _subs.add(fn);    return () => _subs.delete(fn); }
function _notify(key, value)    { _subs.forEach(fn => { try { fn(key, value); } catch(e) {} }); }

export function setPal(p)   { state.PAL = p;   _notify('PAL', p);  }
export function setCur(k)   { state.cur = k;   _notify('cur', k);  }
export function setData(d)  { state.data = d;  _notify('data', d); }

// ── Helpers ──────────────────────────────────────────────
/** Active palette colors as an array (call as a function to get fresh values). */
export const P = () => PALS[state.PAL];

/** Monotonically increasing id — used to cancel stale async renders. */
export const uid = () => ++state._rid;
