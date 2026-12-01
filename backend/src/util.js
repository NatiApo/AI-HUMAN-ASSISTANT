export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
/** Wraps an async route so errors reach the error handler. */
export const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const clean = (v, max) => String(v ?? '').trim().slice(0, max);
export const int = (v, def = 0, min = -Infinity, max = Infinity) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
export const bool = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);
/** JS Date -> 'YYYY-MM-DD HH:MM:SS' in UTC (for DATETIME columns). */
export const sqlDate = (d) => new Date(d).toISOString().slice(0, 19).replace('T', ' ');
export const looksSecret = (text) =>
  /(password|passwd|api[_ -]?key|secret|token|private[_ -]?key|credit card|card number)\s*[:=]/i.test(text) ||
  /\b(sk-[a-z0-9_-]{16,}|gsk_[a-z0-9]{16,}|AKIA[0-9A-Z]{12,})\b/i.test(text);
