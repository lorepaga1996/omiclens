/**
 * OmicLens — Session Persistence (js/session.js)
 *
 * Manages multiple named sessions in IndexedDB. Each session is a
 * self-contained workspace with its own loaded CSVs, report snapshots,
 * and app state (palette, current plot).
 *
 * Storage layout (single object store `session`):
 *   meta                      → [{id, name, createdAt, updatedAt, description}, ...]
 *   currentSessionId          → "<uuid>"   (last opened, restored on app start)
 *   s_<sid>_ud_<plotKey>      → { raw, colMap }
 *   s_<sid>_app_state         → { cur, PAL }
 *   s_<sid>_snaps             → { plotKey: snapshot, ... }
 *
 * Retro-compatibility:
 *   On first load, if old global keys (`ud_*`, `app_state`, `report_snaps`)
 *   are detected but no `meta` exists, we migrate them into a session
 *   called "Imported (legacy)" and set it as current.
 */

const Session = (() => {
  const DB_NAME    = 'omiclens';
  const DB_VERSION = 1;
  const STORE      = 'session';
  let _db = null;

  // ── IndexedDB primitives ──────────────────────────────────────
  async function open() {
    if (_db) return _db;
    return new Promise((resolve, reject) => {
      let req;
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (e) {
        console.error('[Session] indexedDB.open threw:', e);
        reject(e);
        return;
      }
      // Safety: if no event fires within 5 s, surface an error rather
      // than hanging the UI forever.
      const timer = setTimeout(() => {
        console.error('[Session] IndexedDB open timed out after 5s');
        reject(new Error('IndexedDB open timed out (5s). Another tab may be holding the DB.'));
      }, 5000);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE);
        }
      };
      req.onsuccess  = e => { clearTimeout(timer); _db = e.target.result; resolve(_db); };
      req.onerror    = e => { clearTimeout(timer); console.error('[Session] IndexedDB open error:', e.target.error); reject(e.target.error); };
      req.onblocked  = e => { clearTimeout(timer); console.error('[Session] IndexedDB blocked — another tab holds an older version'); reject(new Error('Another tab is holding the database. Close other OmicLens tabs and refresh.')); };
    });
  }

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

  // ── Session metadata ─────────────────────────────────────────
  function _uuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }

  async function _readMeta()  { return (await get('meta')) || []; }
  async function _writeMeta(m) { await set('meta', m); }

  async function _bumpUpdatedAt(sid) {
    const meta = await _readMeta();
    const entry = meta.find(s => s.id === sid);
    if (entry) {
      entry.updatedAt = Date.now();
      await _writeMeta(meta);
    }
  }

  // Migrate legacy single-session layout on first load.
  async function _migrateLegacyIfNeeded() {
    const meta = await _readMeta();
    if (meta.length > 0) return;

    const allKeys = await keys();
    const legacyUd    = allKeys.filter(k => typeof k === 'string' && k.startsWith('ud_'));
    const hasAppState = allKeys.includes('app_state');
    const hasSnaps    = allKeys.includes('report_snaps');
    if (legacyUd.length === 0 && !hasAppState && !hasSnaps) return;

    const sid = _uuid();
    const now = Date.now();
    const session = {
      id: sid,
      name: 'Imported (legacy)',
      description: 'Migrated from a previous OmicLens session.',
      createdAt: now,
      updatedAt: now,
    };
    for (const oldKey of legacyUd) {
      const plotKey = oldKey.slice(3);
      const ud = await get(oldKey);
      await set(`s_${sid}_ud_${plotKey}`, ud);
      await del(oldKey);
    }
    if (hasAppState) {
      await set(`s_${sid}_app_state`, await get('app_state'));
      await del('app_state');
    }
    if (hasSnaps) {
      await set(`s_${sid}_snaps`, await get('report_snaps'));
      await del('report_snaps');
    }
    await _writeMeta([session]);
    await set('currentSessionId', sid);
  }

  async function _ensureUntitled() {
    const meta = await _readMeta();
    if (meta.length > 0) return meta[0].id;
    const sid = _uuid();
    const now = Date.now();
    const session = {
      id: sid,
      name: 'Untitled',
      description: '',
      createdAt: now,
      updatedAt: now,
    };
    await _writeMeta([session]);
    await set('currentSessionId', sid);
    return sid;
  }

  // ── Public session-management API ─────────────────────────────

  async function listSessions() {
    await _migrateLegacyIfNeeded();
    const meta = await _readMeta();
    if (meta.length === 0) {
      await _ensureUntitled();
      return await _readMeta();
    }
    return meta.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  async function getCurrentSessionId() {
    await _migrateLegacyIfNeeded();
    let sid = await get('currentSessionId');
    if (!sid) sid = await _ensureUntitled();
    const meta = await _readMeta();
    if (!meta.find(s => s.id === sid)) {
      sid = meta.length > 0 ? meta[0].id : await _ensureUntitled();
      await set('currentSessionId', sid);
    }
    return sid;
  }

  async function getCurrentSession() {
    const sid = await getCurrentSessionId();
    const meta = await _readMeta();
    return meta.find(s => s.id === sid) || null;
  }

  async function setCurrentSessionId(sid) {
    const meta = await _readMeta();
    if (!meta.find(s => s.id === sid)) throw new Error('Unknown session: ' + sid);
    await set('currentSessionId', sid);
  }

  async function createSession(name, description) {
    const sid = _uuid();
    const now = Date.now();
    const session = {
      id: sid,
      name: (name || 'New session').slice(0, 200),
      description: (description || '').slice(0, 1000),
      createdAt: now,
      updatedAt: now,
    };
    const meta = await _readMeta();
    meta.push(session);
    await _writeMeta(meta);
    return session;
  }

  async function renameSession(sid, name, description) {
    const meta = await _readMeta();
    const entry = meta.find(s => s.id === sid);
    if (!entry) throw new Error('Unknown session: ' + sid);
    if (typeof name === 'string') entry.name = name.slice(0, 200);
    if (typeof description === 'string') entry.description = description.slice(0, 1000);
    entry.updatedAt = Date.now();
    await _writeMeta(meta);
    return entry;
  }

  async function deleteSession(sid) {
    const allKeys = await keys();
    for (const k of allKeys) {
      if (typeof k === 'string' && k.startsWith(`s_${sid}_`)) await del(k);
    }
    const meta = await _readMeta();
    const newMeta = meta.filter(s => s.id !== sid);
    await _writeMeta(newMeta);
    const current = await get('currentSessionId');
    if (current === sid) {
      if (newMeta.length > 0) {
        await set('currentSessionId', newMeta[0].id);
      } else {
        await del('currentSessionId');
        await _ensureUntitled();
      }
    }
  }

  async function exportSession(sid) {
    const meta = await _readMeta();
    const entry = meta.find(s => s.id === sid);
    if (!entry) throw new Error('Unknown session: ' + sid);
    const allKeys = await keys();
    const payload = {};
    const prefix = `s_${sid}_`;
    for (const k of allKeys) {
      if (typeof k === 'string' && k.startsWith(prefix)) {
        payload[k.slice(prefix.length)] = await get(k);
      }
    }
    return {
      _format: 'omiclens.session.v1',
      _exportedAt: new Date().toISOString(),
      session: { ...entry },
      data: payload,
    };
  }

  async function importSession(json, opts) {
    if (!json || json._format !== 'omiclens.session.v1') {
      throw new Error('Not a valid OmicLens session file');
    }
    const newId = _uuid();
    const now   = Date.now();
    const orig  = json.session || {};
    const opt   = opts || {};
    const session = {
      id: newId,
      name: opt.name || (orig.name ? orig.name + ' (imported)' : 'Imported session'),
      description: orig.description || '',
      createdAt: now,
      updatedAt: now,
    };
    const data = json.data || {};
    for (const [localKey, value] of Object.entries(data)) {
      await set(`s_${newId}_${localKey}`, value);
    }
    const meta = await _readMeta();
    meta.push(session);
    await _writeMeta(meta);
    return session;
  }

  // ── Per-session data API (preserves the old function names) ──

  async function saveUserData(plotKey, ud) {
    try {
      const sid = await getCurrentSessionId();
      await set(`s_${sid}_ud_${plotKey}`, ud);
      await _bumpUpdatedAt(sid);
    } catch(e) { console.warn('[Session] saveUserData failed', e); }
  }

  async function loadAllUserData() {
    try {
      const sid = await getCurrentSessionId();
      const allKeys = await keys();
      const prefix  = `s_${sid}_ud_`;
      const result  = {};
      for (const k of allKeys) {
        if (typeof k === 'string' && k.startsWith(prefix)) {
          result[k.slice(prefix.length)] = await get(k);
        }
      }
      return result;
    } catch(e) { console.warn('[Session] loadAllUserData failed', e); return {}; }
  }

  async function deleteUserData(plotKey) {
    try {
      const sid = await getCurrentSessionId();
      await del(`s_${sid}_ud_${plotKey}`);
      await _bumpUpdatedAt(sid);
    } catch(e) {}
  }

  async function saveAppState(state) {
    try {
      const sid = await getCurrentSessionId();
      await set(`s_${sid}_app_state`, state);
      await _bumpUpdatedAt(sid);
    } catch(e) { console.warn('[Session] saveAppState failed', e); }
  }

  async function loadAppState() {
    try {
      const sid = await getCurrentSessionId();
      return await get(`s_${sid}_app_state`);
    } catch(e) { return null; }
  }

  async function saveSnapshots(snaps) {
    try {
      const sid = await getCurrentSessionId();
      const slim = {};
      for (const [k, v] of Object.entries(snaps)) {
        slim[k] = {
          title: v.title, desc: v.desc, ts: v.ts, stats: v.stats,
          sigThr: v.sigThr, w: v.w, h: v.h,
          png: v.png && v.png.length < 2097152 ? v.png : '',
          svg: v.svg ? v.svg.slice(0, 102400) : '',
          data: v.data ? JSON.stringify(v.data).slice(0, 204800) : null,
          _isIntegration: v._isIntegration || false,
        };
      }
      await set(`s_${sid}_snaps`, slim);
      await _bumpUpdatedAt(sid);
    } catch(e) {
      try {
        const sid = await getCurrentSessionId();
        const slim2 = {};
        for (const [k, v] of Object.entries(snaps)) {
          slim2[k] = { title: v.title, desc: v.desc, ts: v.ts, stats: v.stats,
            sigThr: v.sigThr, w: v.w, h: v.h, png: '',
            svg: v.svg ? v.svg.slice(0, 102400) : '',
            data: v.data ? JSON.stringify(v.data).slice(0, 204800) : null,
            _isIntegration: v._isIntegration || false };
        }
        await set(`s_${sid}_snaps`, slim2);
      } catch(e2) { console.warn('[Session] saveSnapshots failed', e2); }
    }
  }

  async function loadSnapshots() {
    try {
      const sid   = await getCurrentSessionId();
      const snaps = await get(`s_${sid}_snaps`);
      if (!snaps) return {};
      for (const [k, v] of Object.entries(snaps)) {
        if (v.data && typeof v.data === 'string') {
          try { v.data = JSON.parse(v.data); } catch(e) { v.data = null; }
        }
      }
      return snaps;
    } catch(e) { return {}; }
  }

  // Wipe data for the CURRENT session only (the rename of legacy clearAll).
  async function clearAll() {
    try {
      const sid = await getCurrentSessionId();
      const allKeys = await keys();
      for (const k of allKeys) {
        if (typeof k === 'string' && k.startsWith(`s_${sid}_`)) await del(k);
      }
      await _bumpUpdatedAt(sid);
    } catch(e) { console.warn('[Session] clearAll failed', e); }
  }

  // Wipe the entire database (every session, every key).
  async function clearEverything() {
    try {
      const db  = await open();
      await new Promise((resolve, reject) => {
        const tx  = db.transaction(STORE, 'readwrite');
        const req = tx.objectStore(STORE).clear();
        req.onsuccess = () => resolve();
        req.onerror   = e => reject(e.target.error);
      });
    } catch(e) { console.warn('[Session] clearEverything failed', e); }
  }

  return {
    // Per-session data API (called by session-glue.js, sidebar.js)
    saveUserData, loadAllUserData, deleteUserData,
    saveAppState, loadAppState,
    saveSnapshots, loadSnapshots,
    clearAll, clearEverything,
    // Multi-session management
    listSessions, getCurrentSessionId, getCurrentSession, setCurrentSessionId,
    createSession, renameSession, deleteSession,
    exportSession, importSession,
  };
})();

// Expose on window so ES modules (boot.js, ui/sessions-modal.js, etc.)
// can find it. A `const` at the top level of a classic script does NOT
// become a window property automatically (unlike `var`) — so we attach
// it explicitly. Without this, modules read `window.Session` as undefined.
if (typeof window !== 'undefined') {
  window.Session = Session;
}
