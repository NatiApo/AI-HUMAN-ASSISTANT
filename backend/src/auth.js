import jwt from 'jsonwebtoken';
import { pool } from './db.js';
import { HttpError } from './util.js';

export function sign(user) {
  return jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
}
export function verify(token) { return jwt.verify(token, process.env.JWT_SECRET); }
export function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  try { req.user = verify(h.replace(/^Bearer\s+/i, '')); next(); }
  catch { res.status(401).json({ error: 'Please sign in again' }); }
}
/** Admin = the owner. Checked against the database, not only the token. */
export async function requireAdmin(req, res, next) {
  try {
    const [rows] = await pool.execute('SELECT role FROM users WHERE id=?', [req.user.id]);
    if (rows[0]?.role !== 'admin') throw new HttpError(403, 'Only the owner (administrator) can do this');
    next();
  } catch (e) { next(e); }
}
