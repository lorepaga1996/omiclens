/**
 * OmicLens — Security & Sanitization (js/security.js)
 *
 * Provides safe helpers for every place where user-supplied CSV data
 * flows into the DOM. Replaces raw innerHTML injection of user values.
 *
 * Rules enforced:
 *  1. All user-derived strings rendered as text content, never innerHTML.
 *  2. URLs from user data are validated before use as href/src.
 *  3. SVG tooltip content uses a whitelist of safe HTML tags.
 *  4. Column header strings used in <option> values are encoded.
 */

const Security = (() => {

  // ── String escaping ───────────────────────────────────────────

  /**
   * Escape a string for safe insertion into HTML text nodes.
   * Use this any time a user value goes into an element's textContent
   * via innerHTML (e.g. template literals).
   */
  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g,  '&amp;')
      .replace(/</g,  '&lt;')
      .replace(/>/g,  '&gt;')
      .replace(/"/g,  '&quot;')
      .replace(/'/g,  '&#39;');
  }

  /**
   * Escape a string for use as an HTML attribute value (inside quotes).
   */
  function escAttr(str) {
    return esc(str);
  }

  /**
   * Safe text setter — sets element.textContent (never innerHTML).
   */
  function setText(el, str) {
    el.textContent = str === null || str === undefined ? '' : String(str);
  }

  // ── Safe tooltip HTML builder ─────────────────────────────────
  /**
   * Build tooltip inner HTML from a structured descriptor.
   * Only allows a whitelist of simple formatting: <strong>, <br>, <span>.
   * User values (gene names, numbers, etc.) are always escaped.
   *
   * Usage:
   *   showTip(e, Sec.tip({ title: 'BRCA1', rows: [['FC', '2.3'], ['p', '0.001']] }))
   */
  function tip({ title = '', rows = [], note = '' }) {
    let html = '';
    if (title) {
      html += `<strong>${esc(title)}</strong>`;
    }
    for (const [label, value] of rows) {
      html += `${esc(label)}: ${esc(value)}<br>`;
    }
    if (note) {
      html += `<span style="color:#ffe033;font-size:9px">${esc(note)}</span>`;
    }
    return html;
  }

  /**
   * Convenience: build tooltip from a raw gene/variant click.
   * Commonly used pattern throughout viz code.
   */
  function geneTip(name, kvPairs, linkNote) {
    const rows = kvPairs.map(([k, v]) => [k, v == null ? '—' : String(v)]);
    return tip({ title: name, rows, note: linkNote || '' });
  }

  // ── URL validation ────────────────────────────────────────────
  /**
   * Validate that a URL is safe to use as an href (http/https only).
   * Returns the URL string if safe, '#' otherwise.
   */
  function safeUrl(url) {
    if (!url) return '#';
    try {
      const u = new URL(String(url));
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    } catch(e) { /* invalid URL */ }
    return '#';
  }

  // ── Safe option builder for <select> elements ─────────────────
  /**
   * Build <option> elements from an array of string values.
   * Safe: each value is set via textContent/value properties.
   */
  function buildOptions(selectEl, values, selectedValue, placeholder) {
    selectEl.innerHTML = '';
    if (placeholder !== undefined) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = placeholder;
      selectEl.appendChild(opt);
    }
    for (const v of values) {
      const opt = document.createElement('option');
      opt.value    = String(v);           // value property, not innerHTML
      opt.textContent = String(v);        // textContent, not innerHTML
      if (v === selectedValue) opt.selected = true;
      selectEl.appendChild(opt);
    }
  }

  // ── Safe column mapper builder ────────────────────────────────
  /**
   * Replaces the unsafe innerHTML-based buildColMapper in the main app.
   * Creates column mapping UI using DOM APIs instead of string templates.
   *
   * @param {HTMLElement} gridEl  - The .col-grid container
   * @param {string[]}    headers - CSV header names (user data)
   * @param {Object[]}    fields  - META[cur].colFields definitions
   * @returns {void}
   */
  function buildColMapper(gridEl, headers, fields) {
    gridEl.innerHTML = '';
    if (!headers || !fields) return;

    fields.forEach(f => {
      const div  = document.createElement('div');
      div.className = 'col-row' + (f.optional ? ' col-row-optional' : '');

      // Label
      const lbl = document.createElement('label');

      // Field label text
      lbl.appendChild(document.createTextNode(f.label));

      // Optional linking badge
      if (f.optional) {
        const badge = document.createElement('span');
        badge.style.cssText = 'font-size:9px;padding:1px 5px;border-radius:3px;background:rgba(255,190,0,.12);color:#ffbe00;border:1px solid rgba(255,190,0,.3);letter-spacing:.5px;margin-left:5px;vertical-align:middle;';
        badge.textContent = '🔗 linking';
        lbl.appendChild(badge);
      }
      div.appendChild(lbl);

      // Guess best column match
      let guess;
      if (f.optional) {
        guess = headers.find(h => h.toLowerCase() === f.id.toLowerCase()) ||
                headers.find(h => h.toLowerCase().includes('gene') && f.id === 'gene') ||
                '';
      } else {
        guess = headers.find(h => h.toLowerCase().includes(f.id.toLowerCase())) ||
                headers.find(h => f.hint.toLowerCase().includes(h.toLowerCase())) ||
                headers[0];
      }

      // Select element — built with DOM API (no innerHTML of user data)
      const sel = document.createElement('select');
      sel.id = 'colmap_' + f.id;
      buildOptions(sel, headers,
        guess,
        `— ${f.optional ? 'skip (optional)' : 'do not use'} —`
      );
      div.appendChild(sel);

      // Hint
      const hint = document.createElement('span');
      hint.className = 'hint';
      hint.textContent = f.hint;   // textContent — hint text is static/trusted
      div.appendChild(hint);

      gridEl.appendChild(div);
    });
  }

  // ── Safe preview table ────────────────────────────────────────
  /**
   * Builds the CSV preview table using DOM API (no innerHTML of CSV data).
   */
  function buildPreviewTable(tableEl, headers, dataRows) {
    tableEl.innerHTML = '';
    if (!headers || !dataRows) return;

    // Header row
    const thead = document.createElement('tr');
    headers.forEach(h => {
      const th = document.createElement('th');
      th.textContent = h;
      thead.appendChild(th);
    });
    tableEl.appendChild(thead);

    // Data rows (first 5)
    dataRows.slice(0, 5).forEach(row => {
      const tr = document.createElement('tr');
      row.forEach(cell => {
        const td = document.createElement('td');
        const val = String(cell || '');
        td.textContent = val.length > 18 ? val.slice(0, 18) + '…' : val;
        tr.appendChild(td);
      });
      tableEl.appendChild(tr);
    });
  }

  // ── Safe data badge builder ───────────────────────────────────
  /**
   * Builds the "Loaded Data" badge safely using DOM API.
   */
  function buildDataBadge(containerEl, nRows, onClear) {
    containerEl.innerHTML = '';
    const badge = document.createElement('div');
    badge.className = 'data-badge';

    const icon = document.createTextNode('📊 ');
    const info = document.createTextNode(`${Number(nRows).toLocaleString()} rows`);
    badge.appendChild(icon);
    badge.appendChild(info);

    const btn = document.createElement('button');
    btn.title       = 'Remove';
    btn.textContent = '✕';
    btn.addEventListener('click', e => { e.stopPropagation(); onClear(); });
    badge.appendChild(btn);

    containerEl.appendChild(badge);
  }

  return {
    esc, escAttr, setText,
    tip, geneTip, safeUrl,
    buildOptions, buildColMapper, buildPreviewTable, buildDataBadge,
  };
})();

// Expose on window for ES modules that need to call Security.* from inside
// the module body. A top-level `const` in a classic script does NOT become
// a window property — we attach it explicitly.
if (typeof window !== 'undefined') {
  window.Security = Security;
}
