/**
 * OmicLens — core/api.js
 * Thin wrapper over `fetch` for talking to the OmicLens backend.
 * Centralises:
 *   - Access token management (X-OmicLens-Token header)
 *   - JSON request/response conventions
 *   - Auth-failure prompt flow (401 → ask user for token → store in session)
 *
 * For AI endpoints that stream (SSE), use raw fetch + getReader; see
 * individual modules (report modal, plot chat) for that flow.
 */

import { notif } from './utils.js';

const TOKEN_KEY = 'omiclens_token';

// Read token from sessionStorage if available. Guarded so this module
// can be imported in environments without a window (Node tests).
function _readStoredToken() {
  try { return (typeof sessionStorage !== 'undefined') ? (sessionStorage.getItem(TOKEN_KEY) || '') : ''; }
  catch (_) { return ''; }
}
function _writeStoredToken(t) {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (t) sessionStorage.setItem(TOKEN_KEY, t);
    else   sessionStorage.removeItem(TOKEN_KEY);
  } catch (_) { /* private mode, etc. */ }
}

/** Current access token — loaded on first import, mutated by setAuthToken. */
let _token = _readStoredToken();

export function getAuthToken() { return _token; }

export function setAuthToken(t) {
  _token = (t || '').trim();
  _writeStoredToken(_token);
}

/**
 * Headers for any API request. Always JSON + optional auth token.
 */
export function authHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (_token) h['X-OmicLens-Token'] = _token;
  return h;
}

/**
 * Prompt the user for a token on 401 and retry hint.
 * Called by `fetchJSON` automatically, but also exposed so streaming
 * endpoints can call it when they get a 401 on their own.
 */
export function handleAuthError() {
  const t = prompt('This OmicLens instance requires an access token:');
  if (t) {
    setAuthToken(t);
    notif('Token saved. Retry your request.');
  }
}

/**
 * Convenience wrapper: POST JSON, parse JSON response.
 * On 401: triggers the token prompt and re-throws.
 * On other non-2xx: throws Error with server message when available.
 */
export async function fetchJSON(url, opts = {}) {
  const init = {
    method:  opts.method || 'POST',
    headers: { ...authHeaders(), ...(opts.headers || {}) },
    body:    opts.body != null ? JSON.stringify(opts.body) : undefined,
    signal:  opts.signal,
  };
  const res = await fetch(url, init);
  if (res.status === 401) {
    handleAuthError();
    throw new Error('Unauthorized');
  }
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const j = await res.json();
      msg = j?.detail?.message || j?.detail || j?.message || msg;
    } catch (_) { /* non-JSON body */ }
    throw new Error(msg);
  }
  return res.json();
}

/** Convenience wrapper for GET. */
export async function fetchGET(url) {
  const res = await fetch(url, { headers: authHeaders() });
  if (res.status === 401) { handleAuthError(); throw new Error('Unauthorized'); }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
