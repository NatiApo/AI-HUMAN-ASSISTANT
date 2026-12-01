import mysql from 'mysql2/promise';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

export const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Local development: read backend/.env. On a hosting service the real environment variables are used instead.
// (A Windows-made file may start with a hidden BOM character and use CRLF line endings: both are handled.)
try {
  const text = fs.readFileSync(path.join(backendRoot, '.env'), 'utf8').replace(/^\uFEFF/, '');
  for (const [k, v] of Object.entries(parseEnv(text))) if (process.env[k] === undefined) process.env[k] = v;
} catch { /* no .env file */ }

function ssl() {
  if (process.env.DB_SSL !== 'true') return undefined;
  const caFile = path.join(backendRoot, 'certs', 'tidb-ca.pem');
  const base = { rejectUnauthorized: true, minVersion: 'TLSv1.2' };
  return fs.existsSync(caFile) ? { ...base, ca: fs.readFileSync(caFile, 'utf8') } : base;
}

function createReal() {
  const p = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    charset: 'utf8mb4',
    timezone: 'Z',
    ssl: ssl()
  });
  // Every connection works in UTC so timestamps are unambiguous.
  p.pool.on('connection', (c) => c.query("SET time_zone = '+00:00'"));
  return p;
}

let real = null;
let override = null;
/** Tests replace the database with an in-memory one. */
export function useTestPool(p) { override = p; }
const current = () => override || (real ??= createReal());
export const pool = new Proxy({}, {
  get(_t, key) { const p = current(); const v = p[key]; return typeof v === 'function' ? v.bind(p) : v; }
});

export async function audit(userId, action, detail, ip) {
  try {
    await pool.execute('INSERT INTO audit_logs (user_id, action, detail, ip) VALUES (?,?,?,?)',
      [userId ?? null, String(action).slice(0, 120), detail == null ? null : String(detail).slice(0, 2000), ip ?? null]);
  } catch { /* the audit log must never break a request */ }
}
