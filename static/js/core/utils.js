/**
 * OmicLens — core/utils.js
 * Small, pure-ish helpers used across the app.
 *
 * NO imports from other modules in this file — this module is a leaf.
 * Keep it that way so everything else can import from here without
 * introducing cycles.
 */

// ── Tooltip (singleton DOM element lazily resolved) ──────
// We resolve `#tip` on first use rather than at import time, because
// this module can be imported before the DOM is parsed.
let _tip = null;
function _getTip() {
  if (!_tip) _tip = document.getElementById('tip');
  return _tip;
}

/**
 * Show tooltip. `html` is injected as innerHTML — callers must already
 * have escaped user-supplied strings (use Security.tip / Security.geneTip).
 */
export function showTip(e, html) {
  const tip = _getTip();
  if (!tip) return;
  tip.innerHTML = html;
  tip.classList.add('show');
  moveTip(e);
}

export function moveTip(e) {
  const tip = _getTip();
  if (!tip) return;
  tip.style.left = Math.min(e.clientX + 14, window.innerWidth - 220) + 'px';
  tip.style.top  = Math.min(e.clientY - 8,  window.innerHeight - 90) + 'px';
}

export function hideTip() {
  const tip = _getTip();
  if (tip) tip.classList.remove('show');
}

// ── Math ─────────────────────────────────────────────────
/** Uniform random in [a, b). */
export function rnd(a, b) { return Math.random() * (b - a) + a; }

/** Standard normal via Box-Muller — for synthetic demo data only. */
export function randn() {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ── Genomic position unit normalisation ──────────────────
/**
 * Detect whether an array of genomic positions is in bp / kb / Mb,
 * and return the multiplier that converts the values to bp.
 *
 * Heuristic: median value
 *   ≥ 1e6 → already bp          (e.g. 44,900,000)
 *   ≥ 1e3 → kb; multiply by 1e3  (e.g. 44,900)
 *   else  → Mb; multiply by 1e6  (e.g. 44.9)
 */
export function detectPosUnit(values) {
  const nums = values.filter(v => v > 0);
  if (!nums.length) return 1;
  const sorted = nums.slice().sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  if (median >= 1e6) return 1;
  if (median >= 1e3) return 1e3;
  return 1e6;
}

/** Apply a precomputed multiplier; returns bp. */
export function toPosBp(val, mult) { return (val || 0) * mult; }

/** Format a bp value, using a unit appropriate to the overall span. */
export function fmtPos(bp, span) {
  if (span >= 1e6) return `${(bp / 1e6).toFixed(2)} Mb`;
  if (span >= 1e4) return `${(bp / 1e3).toFixed(1)} kb`;
  return `${Math.round(bp).toLocaleString()} bp`;
}

/** Axis label matching the span's unit. */
export function fmtAxisLabel(span) {
  if (span >= 1e6) return 'Genomic position (Mb)';
  if (span >= 1e4) return 'Genomic position (kb)';
  return 'Genomic position (bp)';
}

/** D3 tick formatter matching the span's unit. */
export function fmtTick(span) {
  if (span >= 1e6) return d => `${(d / 1e6).toFixed(2)}`;
  if (span >= 1e4) return d => `${(d / 1e3).toFixed(0)}`;
  return d => `${Math.round(d)}`;
}

// ── D3 axis styling ──────────────────────────────────────
/** Apply the standard OmicLens axis theme to a D3 axis <g>. */
export function ax(g) {
  g.selectAll('line,path').attr('stroke', '#1e2535');
  g.selectAll('text')
    .attr('fill', '#4a5878')
    .attr('font-size', '9px')
    .attr('font-family', 'DM Mono,monospace');
}

// ── Right-panel stat boxes ───────────────────────────────
/** Set the four numeric stat values (s1…s4). */
export function setStats(a, b, c, d) {
  document.getElementById('s1').textContent = a;
  document.getElementById('s2').textContent = b;
  document.getElementById('s3').textContent = c;
  document.getElementById('s4').textContent = d;
}

/** Set the four stat labels (l1…l4). */
export function setLabels(a, b, c, d) {
  document.getElementById('l1').textContent = a;
  document.getElementById('l2').textContent = b;
  document.getElementById('l3').textContent = c;
  document.getElementById('l4').textContent = d;
}

// ── Control reader ───────────────────────────────────────
/**
 * Read the current value of a slider / text / select by its control id.
 * Returns a string for text inputs, number otherwise.
 */
export function gc(id) {
  const e = document.getElementById('c_' + id);
  if (!e) return null;
  const isText = e.type === 'text' || (e.tagName === 'INPUT' && e.getAttribute('type') === 'text');
  return isText ? e.value : parseFloat(e.value);
}

// ── Notification toast ───────────────────────────────────
/** Brief bottom-right toast. */
export function notif(msg) {
  const n = document.getElementById('notif');
  if (!n) return;
  n.textContent = msg;
  n.classList.add('show');
  setTimeout(() => n.classList.remove('show'), 2500);
}

// ── CSV cell readers (used by csv-adapter) ────────────────
/** Numeric value from row[colName]; NaN if missing. */
export function getNum(row, headers, col) {
  if (!col) return NaN;
  const i = headers.indexOf(col);
  return i >= 0 ? parseFloat(row[i]) : NaN;
}

/** String value from row[colName]; '' if missing. */
export function getStr(row, headers, col) {
  if (!col) return '';
  const i = headers.indexOf(col);
  return i >= 0 ? (row[i] || '') : '';
}
