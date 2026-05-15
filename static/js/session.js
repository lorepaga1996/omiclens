/**
 * OmicLens — Session Persistence (js/session.js)
 * Saves loaded CSVs, palette, current plot, and report snapshots
 * to IndexedDB so they survive page refresh.
 */

const Session = (() => {
  const DB_NAME    = 'omiclens';
  const DB_VERSION = 1;
  const STORE      = 'session';
  let _db = null;

  // ── Open DB ───────────────────────────────────────────────────
  async function open() {
    if (_db) return _db;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE);
        }
      };
      req.onsuccess  = e => { _db = e.target.result; resolve(_db); };
      req.onerror    = e => reject(e.target.error);
    });
  }

  // ── Generic get/set ───────────────────────────────────────────
  async function get(key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = e => resolve(e.target.result);
      req.onerror   = e => reject(e.target.error);
    });
  }

  async function set(key, value) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readwrite');
      const req = tx.objectStore(STORE).put(value, key);
      req.onsuccess = () => resolve();
      req.onerror   = e => reject(e.target.error);
    });
  }

  async function del(key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readwrite');
      const req = tx.objectStore(STORE).delete(key);
      req.onsuccess = () => resolve();
      req.onerror   = e => reject(e.target.error);
    });
  }

  async function keys() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAllKeys();
      req.onsuccess = e => resolve(e.target.result);
      req.onerror   = e => reject(e.target.error);
    });
  }

  // ── High-level API ────────────────────────────────────────────

  /**
   * Persist a loaded CSV for a given plot key.
   * Stores { raw: {headers, data}, colMap } — same shape as userData[key].
   * NOTE: raw.data is an array of string arrays (no File objects), safe to serialize.
   */
  async function saveUserData(plotKey, ud) {
    try {
      await set('ud_' + plotKey, ud);
    } catch(e) {
      console.warn('[Session] Could not save userData for', plotKey, e);
    }
  }

  async function loadAllUserData() {
    try {
      const allKeys = await keys();
      const result  = {};
      for (const k of allKeys) {
        if (k.startsWith('ud_')) {
          const plotKey = k.slice(3);
          result[plotKey] = await get(k);
        }
      }
      return result;
    } catch(e) {
      console.warn('[Session] Could not load userData', e);
      return {};
    }
  }

  async function deleteUserData(plotKey) {
    try { await del('ud_' + plotKey); } catch(e) {}
  }

  /** Persist app-level settings (palette, current plot). */
  async function saveAppState(state) {
    try {
      await set('app_state', state);
    } catch(e) {
      console.warn('[Session] Could not save app state', e);
    }
  }

  async function loadAppState() {
    try { return await get('app_state'); }
    catch(e) { return null; }
  }

  /**
   * Persist report snapshots.
   * Snapshots contain SVG strings and stats — safe to serialize.
   */
  async function saveSnapshots(snaps) {
    try {
      const slim = {};
      for (const [k, v] of Object.entries(snaps)) {
        slim[k] = {
          title:  v.title,
          desc:   v.desc,
          ts:     v.ts,
          stats:  v.stats,
          sigThr: v.sigThr,
          w:      v.w,
          h:      v.h,
          // Save PNG data URL (primary thumbnail — restores full fidelity after refresh)
          // Cap at 2MB per snapshot to avoid IDB quota issues
          png:  v.png  && v.png.length  < 2097152 ? v.png  : '',
          // Keep truncated SVG as fallback
          svg:  v.svg  ? v.svg.slice(0, 102400)  : '',
          data: v.data ? JSON.stringify(v.data).slice(0, 204800) : null,
          _isIntegration: v._isIntegration || false,
        };
      }
      await set('report_snaps', slim);
    } catch(e) {
      // If storage quota exceeded, try saving without PNGs
      try {
        const slim2 = {};
        for (const [k, v] of Object.entries(snaps)) {
          slim2[k] = { title: v.title, desc: v.desc, ts: v.ts, stats: v.stats,
            sigThr: v.sigThr, w: v.w, h: v.h, png: '', svg: v.svg ? v.svg.slice(0, 102400) : '',
            data: v.data ? JSON.stringify(v.data).slice(0, 204800) : null,
            _isIntegration: v._isIntegration || false };
        }
        await set('report_snaps', slim2);
      } catch(e2) {
        console.warn('[Session] Could not save snapshots', e2);
      }
    }
  }

  async function loadSnapshots() {
    try {
      const snaps = await get('report_snaps');
      if (!snaps) return {};
      // Re-parse data strings back to objects
      for (const [k, v] of Object.entries(snaps)) {
        if (v.data && typeof v.data === 'string') {
          try { v.data = JSON.parse(v.data); } catch(e) { v.data = null; }
        }
      }
      return snaps;
    } catch(e) { return {}; }
  }

  /** Wipe all session data (user-facing "reset all" action). */
  async function clearAll() {
    try {
      const db  = await open();
      await new Promise((resolve, reject) => {
        const tx  = db.transaction(STORE, 'readwrite');
        const req = tx.objectStore(STORE).clear();
        req.onsuccess = () => resolve();
        req.onerror   = e => reject(e.target.error);
      });
    } catch(e) {
      console.warn('[Session] clearAll failed', e);
    }
  }

  return {
    saveUserData, loadAllUserData, deleteUserData,
    saveAppState, loadAppState,
    saveSnapshots, loadSnapshots,
    clearAll,
  };
})();
