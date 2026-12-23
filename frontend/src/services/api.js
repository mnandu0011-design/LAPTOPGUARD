// All backend access goes through here. Responses are { ok, data } or { ok:false, error }.
let token = null;
try { token = localStorage.getItem('lg_token'); } catch { /* storage blocked */ }
let onUnauthorized = null;

export const getToken = () => token;
export const setToken = (t) => { token = t; try { t ? localStorage.setItem('lg_token', t) : localStorage.removeItem('lg_token'); } catch { /* ignore */ } };
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

export class ApiError extends Error {
  constructor(status, code, message, details) { super(message); this.status = status; this.code = code; this.details = details || []; }
  fieldErrors() { const m = {}; for (const d of this.details) if (d.field && !m[d.field]) m[d.field] = d.message; return m; }
}

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the LaptopGuard server. Check that the backend is running on port 4000.');
  }
  let json = null;
  try { json = await res.json(); } catch { /* non-json */ }
  if (!res.ok || !json || json.ok === false) {
    const e = json?.error || {};
    if (res.status === 401 && token && !path.startsWith('/auth/login')) onUnauthorized?.();
    throw new ApiError(res.status, e.code || 'ERROR', e.message || `Request failed (${res.status})`, e.details);
  }
  return json.data;
}

async function file(path, options = {}) {
  const res = await fetch(`/api${path}`, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } });
  if (!res.ok) { const j = await res.json().catch(() => null); throw new ApiError(res.status, j?.error?.code || 'ERROR', j?.error?.message || 'File request failed'); }
  return res;
}

export const api = {
  blobUrl: async (p) => URL.createObjectURL(await (await file(p)).blob()),
  upload: (p, f) => file(p, { method: 'POST', headers: { 'Content-Type': f.type }, body: f }),
  download: async (p, name) => {
    const url = URL.createObjectURL(await (await file(p)).blob());
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  get: (p) => request('GET', p),
  post: (p, b = {}) => request('POST', p, b),
  patch: (p, b = {}) => request('PATCH', p, b),
  del: (p) => request('DELETE', p),
};
