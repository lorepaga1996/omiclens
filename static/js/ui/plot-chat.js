/**
 * OmicLens — ui/plot-chat.js
 * Per-plot AI chat assistant in the right panel.
 *
 * Responsibilities:
 *   - Renders the chat UI under #ai-plot-rsec
 *   - Handles the streaming /api/ai/plot-chat endpoint
 *   - Maintains per-plot conversation history (in-memory only)
 *   - Provides "Interpret this plot" one-shot summary via /api/ai/plot
 *
 * Coupling notes (to be cleaned up in later passes):
 *   - Reads `_buildPlotContext` and `_extractFeatures` from legacy.js
 *     via window.* until those helpers are themselves modularised.
 *   - Reads global `cur` via state.cur from core/state.js.
 *   - Auth: uses authHeaders + handleAuthError from core/api.js.
 */

import { state } from '../core/state.js';
import { META } from '../core/meta.js';
import { authHeaders, handleAuthError } from '../core/api.js';

// ── Module-private state ─────────────────────────────────
const _plotChatHistory = {};   // { [plotKey]: [{role, content}] }
let   _plotChatRunning = false;
let   _plotAiRunning   = false;

// ── Per-plot suggestion seeds ────────────────────────────
const SUGGESTIONS = {
  manhattan:      ['Which genes are most significant?', 'Are there regional clusters?', 'What pathways might these SNPs affect?'],
  volcano:        ['Which upregulated genes stand out?', 'What do the downregulated genes share?', 'Suggest a validation experiment'],
  lollipop:       ['Which mutation is most clinically relevant?', 'Are hotspots in functional domains?', 'Compare missense vs nonsense'],
  cpgvolcano:     ['Which genes have promoter hypermethylation?', 'What does hypomethylation suggest?', 'Link methylation to expression'],
  heatmap:        ['What drives cluster separation?', 'Identify top differentially expressed genes', 'Any unexpected sample groupings?'],
  umap:           ['What cell types might these clusters be?', 'Are there transitional states?', 'Which genes define cluster boundaries?'],
  protvolcano:    ['Which proteins have the strongest signal?', 'Are PTMs driving the changes?', 'Map hits to disease pathways'],
  metvolcano:     ['Which metabolites are most dysregulated?', 'What pathways are affected?', 'Suggest targeted validation'],
  spatial_viewer: ['Which regions show highest expression?', 'Are there sharp expression boundaries?', 'What cell types occupy high-expression zones?'],
};
const DEFAULT_SUGGESTIONS = ['Interpret the key findings', 'Suggest next analysis steps', 'Explain statistical significance'];

// ── Local HTML escape (independent of Security module load order) ────
function chatEsc(s) {
  return String(s)
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;')
    .replace(/'/g,  '&#39;');
}

// ── Public: install the chat UI in the right panel ───────
export function initPlotChat() {
  const sec = document.getElementById('ai-plot-rsec');
  if (!sec) return;

  sec.innerHTML = `
    <h3 style="font-size:9px;letter-spacing:2px;text-transform:uppercase;color:var(--muted);margin-bottom:10px;padding-bottom:7px;border-bottom:1px solid var(--border);">🤖 AI Plot Chat</h3>
    <div id="pc-messages" style="min-height:60px;max-height:300px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:4px 0 8px;margin-bottom:8px;scrollbar-width:thin;scrollbar-color:#1e2535 transparent;"></div>
    <div style="display:flex;gap:6px;align-items:center;">
      <input id="pc-input" type="text" placeholder="Ask about this plot…"
        autocomplete="off" spellcheck="false"
        style="flex:1;background:var(--surface);border:1px solid var(--border);border-radius:8px;color:var(--text);font-family:'DM Mono',monospace;font-size:10px;padding:7px 10px;outline:none;min-width:0;">
      <button id="pc-send-btn" title="Send"
        style="flex-shrink:0;width:30px;height:30px;background:rgba(77,159,255,.1);border:1px solid rgba(77,159,255,.25);border-radius:8px;color:#4d9fff;cursor:pointer;display:grid;place-items:center;padding:0;">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
      </button>
    </div>
    <div id="pc-suggestions" style="display:flex;flex-direction:column;gap:4px;margin-top:8px;"></div>`;

  // Bind events programmatically (no inline onclick — safer + cleaner)
  const input = document.getElementById('pc-input');
  const btn   = document.getElementById('pc-send-btn');
  if (input) input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendPlotChat(); } });
  if (btn)   btn.addEventListener('click', () => sendPlotChat());

  renderPlotChatHistory();
  renderChatSuggestions();
}

function renderPlotChatHistory() {
  const box = document.getElementById('pc-messages');
  if (!box) return;
  box.innerHTML = '';
  const hist = _plotChatHistory[state.cur] || [];
  if (hist.length === 0) {
    box.innerHTML = '<div style="display:flex;flex-direction:column;align-items:center;gap:6px;padding:16px 0;font-family:\'DM Mono\',monospace;font-size:10px;color:#3a4a6a;text-align:center;"><span style="font-size:18px;opacity:.3">💬</span><span>Ask anything about this plot</span></div>';
    return;
  }
  hist.forEach(msg => {
    const el = document.createElement('div');
    const isUser = msg.role === 'user';
    el.style.cssText = isUser
      ? 'font-family:Georgia,serif;font-size:11px;line-height:1.65;padding:8px 11px;border-radius:10px 10px 3px 10px;max-width:92%;align-self:flex-end;background:rgba(77,159,255,.1);border:1px solid rgba(77,159,255,.2);color:#c8d8f0;'
      : 'font-family:Georgia,serif;font-size:11px;line-height:1.65;padding:8px 11px;border-radius:10px 10px 10px 3px;max-width:92%;align-self:flex-start;background:rgba(255,255,255,.03);border:1px solid var(--border);color:#9aaac0;';
    // User messages are escaped (untrusted input). Assistant messages
    // are HTML produced by Claude — see Step 2.5 (DOMPurify) in REFACTOR.md.
    if (isUser) el.textContent = msg.content;
    else        el.innerHTML   = msg.content;
    box.appendChild(el);
  });
  box.scrollTop = box.scrollHeight;
}

function renderChatSuggestions() {
  const box = document.getElementById('pc-suggestions');
  if (!box) return;
  if ((_plotChatHistory[state.cur] || []).length > 0) { box.innerHTML = ''; return; }
  const list = SUGGESTIONS[state.cur] || DEFAULT_SUGGESTIONS;
  box.innerHTML = '';
  list.forEach(s => {
    const b = document.createElement('button');
    b.style.cssText = "background:rgba(255,255,255,.02);border:1px solid var(--border);border-radius:6px;color:#5a7090;font-family:'DM Mono',monospace;font-size:9.5px;padding:5px 9px;cursor:pointer;text-align:left;transition:all .15s;";
    b.textContent = s;
    b.addEventListener('mouseover', () => { b.style.background = 'rgba(77,159,255,.06)'; b.style.color = '#8aaac8'; });
    b.addEventListener('mouseout',  () => { b.style.background = 'rgba(255,255,255,.02)'; b.style.color = '#5a7090'; });
    b.addEventListener('click', () => {
      const input = document.getElementById('pc-input');
      if (input) { input.value = s; sendPlotChat(); }
    });
    box.appendChild(b);
  });
}

// ── Public: streaming chat request ───────────────────────
export async function sendPlotChat() {
  if (_plotChatRunning) return;
  const input = document.getElementById('pc-input');
  const box   = document.getElementById('pc-messages');
  const btn   = document.getElementById('pc-send-btn');
  if (!input || !box) return;
  const msg = input.value.trim();
  if (!msg) return;
  input.value = '';

  if (!_plotChatHistory[state.cur]) _plotChatHistory[state.cur] = [];
  const hist = _plotChatHistory[state.cur];
  hist.push({ role: 'user', content: msg });

  // Clear empty placeholder
  const empty = box.querySelector('div[style*="Ask anything"]');
  if (empty) empty.remove();

  // User bubble — user-supplied → textContent only.
  const ub = document.createElement('div');
  ub.style.cssText = 'font-family:Georgia,serif;font-size:11px;line-height:1.65;padding:8px 11px;border-radius:10px 10px 3px 10px;max-width:92%;align-self:flex-end;background:rgba(77,159,255,.1);border:1px solid rgba(77,159,255,.2);color:#c8d8f0;';
  ub.textContent = msg;
  box.appendChild(ub);

  // AI streaming bubble
  const ab = document.createElement('div');
  ab.id = 'pc-ai-bubble';
  ab.style.cssText = 'font-family:Georgia,serif;font-size:11px;line-height:1.65;padding:8px 11px;border-radius:10px 10px 10px 3px;max-width:92%;align-self:flex-start;background:rgba(255,255,255,.03);border:1px solid var(--border);color:#9aaac0;';
  ab.innerHTML = '<span class="ai-cursor"></span>';
  box.appendChild(ab);
  box.scrollTop = box.scrollHeight;

  _plotChatRunning = true;
  btn.disabled = true;
  input.disabled = true;
  const sugBox = document.getElementById('pc-suggestions');
  if (sugBox) sugBox.innerHTML = '';

  let streamedHTML = '';
  try {
    // _buildPlotContext lives in legacy.js for now — fall through gracefully if missing.
    const ctx = (typeof window._buildPlotContext === 'function') ? window._buildPlotContext() : '';
    const resp = await fetch('/api/ai/plot-chat', {
      method:  'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        plot:    (META[state.cur] || {}).title || state.cur,
        context: ctx,
        history: hist.slice(0, -1),
        message: msg,
        domain:  window._omicDomain || 'neurodegeneration',
      }),
    });
    if (resp.status === 401) { handleAuthError(); ab.remove(); hist.pop(); return; }
    if (!resp.ok) throw new Error(`Server error ${resp.status}`);

    const reader  = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop();
      for (const part of parts) {
        let evtName = '', evtData = '';
        for (const l of part.split('\n')) {
          if (l.startsWith('event: ')) evtName = l.slice(7).trim();
          if (l.startsWith('data: '))  evtData = l.slice(6).trim();
        }
        if (!evtName || !evtData) continue;
        try {
          const p = JSON.parse(evtData);
          if (evtName === 'delta') {
            streamedHTML += p.text || '';
            ab.innerHTML = streamedHTML + '<span class="ai-cursor"></span>';
            box.scrollTop = box.scrollHeight;
          }
          if (evtName === 'done') {
            ab.innerHTML = streamedHTML || '<em style="opacity:.5">No response.</em>';
            ab.removeAttribute('id');
          }
        } catch (e) { /* malformed SSE chunk — skip */ }
      }
    }
    hist.push({ role: 'assistant', content: streamedHTML });
  } catch (err) {
    ab.innerHTML = `<span style="color:#ff5555;font-size:10px;">⚠ ${chatEsc(err.message)}</span>`;
    ab.removeAttribute('id');
    hist.pop();
  } finally {
    _plotChatRunning = false;
    btn.disabled = false;
    input.disabled = false;
    input.focus();
  }
}

// ── Public: one-shot "Interpret this plot" ───────────────
export async function interpretPlot() {
  if (_plotAiRunning) return;

  const btn   = document.getElementById('ai-plot-interpret-btn');
  const panel = document.getElementById('ai-plot-panel');
  if (!btn || !panel) return;

  _plotAiRunning = true;
  btn.disabled = true;
  btn.innerHTML = '<span>⟳</span> Analyzing…';
  panel.style.display = 'block';
  panel.innerHTML = '<span class="ai-cursor"></span>';

  // Build context — _extractFeatures lives in legacy.js.
  const features = (typeof window._extractFeatures === 'function')
    ? window._extractFeatures()
    : { snps: [], degs: [], cpgs: [], mutations: [], metabolites: [] };

  const meta = META[state.cur] || {};
  let context = '';
  switch (state.cur) {
    case 'manhattan': {
      const s = features.snps;
      context = s.length
        ? `${s.length} significant SNPs. Top genes: ${s.slice(0, 10).map(d => d.gene || d.id).filter(Boolean).join(', ')}. Top -log10p=${s[0]?.lp}.`
        : 'Manhattan plot (demo data).';
      break;
    }
    case 'volcano': {
      const up = features.degs.filter(d => d.direction === 'up').slice(0, 8).map(d => d.id).join(', ');
      const dn = features.degs.filter(d => d.direction === 'down').slice(0, 8).map(d => d.id).join(', ');
      context = `Volcano plot. Upregulated: ${up || 'none'}. Downregulated: ${dn || 'none'}.`;
      break;
    }
    case 'lollipop': {
      const h = features.mutations;
      context = h.length
        ? `Hotspot mutations: ${h.map(d => `${d.gene} ${d.type} aa${d.pos}(n=${d.count})`).join(', ')}.`
        : 'Lollipop plot (demo data).';
      break;
    }
    case 'cpgvolcano': {
      const hy = features.cpgs.filter(d => d.hyper).slice(0, 6).map(d => d.gene || d.id).filter(Boolean).join(', ');
      const ho = features.cpgs.filter(d => !d.hyper).slice(0, 6).map(d => d.gene || d.id).filter(Boolean).join(', ');
      context = `CpG volcano. Hypermethylated: ${hy || 'none'}. Hypomethylated: ${ho || 'none'}.`;
      break;
    }
    default:
      context = `${meta.title || state.cur} visualization in a neurodegeneration multi-omics study.`;
  }

  try {
    const resp = await fetch('/api/ai/plot', {
      method:  'POST',
      headers: authHeaders(),
      body: JSON.stringify({ plot: meta.title || state.cur, context }),
    });
    if (resp.status === 401) { handleAuthError(); return; }
    if (!resp.ok) throw new Error(`Server error ${resp.status}`);

    const reader  = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '', html = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop();
      for (const part of parts) {
        let evtName = '', evtData = '';
        for (const l of part.split('\n')) {
          if (l.startsWith('event: ')) evtName = l.slice(7).trim();
          if (l.startsWith('data: '))  evtData = l.slice(6).trim();
        }
        if (!evtName || !evtData) continue;
        try {
          const p = JSON.parse(evtData);
          if (evtName === 'delta') { html += p.text || ''; panel.innerHTML = html + '<span class="ai-cursor"></span>'; }
          if (evtName === 'done')  { panel.innerHTML = html; }
        } catch (e) { /* skip */ }
      }
    }
    if (!html) panel.innerHTML = '<p style="color:#4a5878;font-size:11px">No response received.</p>';
  } catch (err) {
    panel.innerHTML = `<div style="color:#ff5555;font-family:'DM Mono',monospace;font-size:10px;padding:8px;">⚠ ${chatEsc(err.message)}</div>`;
  } finally {
    _plotAiRunning = false;
    btn.disabled = false;
    btn.innerHTML = '<span style="font-size:14px">✦</span> Interpret this plot';
  }
}

// ── Hook for plot switches ────────────────────────────────
/**
 * Re-initialise the chat UI when the user switches plots.
 * Called from `core/ui-bootstrap.js → load()` after the new plot mounts.
 * (Until that's wired, legacy.js still calls _initPlotChat directly.)
 */
export function refreshOnPlotSwitch() {
  initPlotChat();   // re-renders history + suggestions for new state.cur
}

// ── Initial render on first import (DOMContentLoaded already fired
//    by the time boot.js runs us) ─────────────────────────
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPlotChat);
  } else {
    // Defer to next microtask so the DOM elements added by index.html
    // are guaranteed to exist by the time we touch them.
    queueMicrotask(initPlotChat);
  }
}
