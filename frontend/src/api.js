const KEY = 'aih_token';
export const session = {
  get token() { try { return localStorage.getItem(KEY); } catch { return null; } },
  set(t) { try { localStorage.setItem(KEY, t); } catch { /* private mode */ } },
  clear() { try { localStorage.removeItem(KEY); } catch { /* private mode */ } }
};
export class ApiError extends Error { constructor(message, status) { super(message); this.status = status; } }

const headers = (extra = {}) => ({ ...(session.token ? { authorization: 'Bearer ' + session.token } : {}), ...extra });

async function handle(res) {
  if (res.status === 401 && session.token) { session.clear(); window.dispatchEvent(new Event('aih:logout')); }
  if (res.ok) return res;
  let msg = `Request failed (${res.status})`;
  try { msg = (await res.json()).error || msg; } catch { /* not json */ }
  throw new ApiError(msg, res.status);
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  let res;
  try {
    res = await fetch('/api' + path, { method, signal, headers: headers(body !== undefined ? { 'content-type': 'application/json' } : {}), body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch (e) { if (e.name === 'AbortError') throw e; throw new ApiError('Cannot reach the server. Check your internet connection', 0); }
  await handle(res);
  return res.json().catch(() => ({}));
}

/** Streaming chat: calls onMeta / onDelta / onDone / onError as events arrive. */
export async function streamChat(body, { onMeta, onDelta, onDone, onError, signal }) {
  let res;
  try {
    res = await fetch('/api/chat/stream', { method: 'POST', signal, headers: headers({ 'content-type': 'application/json' }), body: JSON.stringify(body) });
  } catch (e) { if (e.name === 'AbortError') return; onError?.('Cannot reach the server. Check your internet connection'); return; }
  if (!res.ok) { try { onError?.((await res.json()).error || 'Request failed'); } catch { onError?.('Request failed'); } if (res.status === 401) { session.clear(); window.dispatchEvent(new Event('aih:logout')); } return; }
  const dec = new TextDecoder(); let buf = '';
  try {
    for await (const chunk of res.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const blk = buf.slice(0, i); buf = buf.slice(i + 2);
        const ev = /event: (\w+)/.exec(blk)?.[1]; const dt = /data: (.*)/.exec(blk)?.[1];
        if (!ev) continue;
        const data = JSON.parse(dt);
        if (ev === 'meta') onMeta?.(data); else if (ev === 'delta') onDelta?.(data.text); else if (ev === 'done') onDone?.(data); else if (ev === 'error') onError?.(data.message);
      }
    }
  } catch (e) { if (e.name !== 'AbortError') onError?.('The connection was interrupted'); }
}

export async function uploadFile(file) {
  const res = await fetch('/api/files', { method: 'POST', headers: headers({ 'content-type': 'application/octet-stream', 'x-filename': encodeURIComponent(file.name), 'x-mime': file.type || '' }), body: file });
  await handle(res);
  return res.json();
}

/** Downloads a binary/text response (documents, exports) through the browser. Returns the server warning, if any. */
export async function download(path, { method = 'GET', body, fallbackName = 'download' } = {}) {
  const res = await fetch('/api' + path, { method, headers: headers(body ? { 'content-type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
  await handle(res);
  const blob = await res.blob();
  let name = fallbackName;
  try { name = decodeURIComponent(res.headers.get('x-filename') || /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('content-disposition') || '')?.[1] || fallbackName); } catch { /* keep */ }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  const w = res.headers.get('x-warning');
  return w ? decodeURIComponent(w) : null;
}

/** DB timestamps come as UTC; some have no 'Z'. */
export const toDate = (s) => (s instanceof Date ? s : new Date(/Z|[+-]\d\d:?\d\d$/.test(String(s)) ? s : String(s).replace(' ', 'T') + 'Z'));
export const fmtDate = (s) => toDate(s).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
