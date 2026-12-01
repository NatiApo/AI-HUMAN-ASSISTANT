import { Router } from 'express';
import { pool, audit } from '../db.js';
import { requireAuth } from '../auth.js';
import { h, HttpError, clean, looksSecret, int } from '../util.js';

const r = Router();
r.use(requireAuth);
const CATS = ['general', 'preference', 'goal', 'project', 'decision', 'personal', 'language'];

r.get('/', h(async (req, res) => {
  const [rows] = await pool.execute('SELECT id,content,category,created_at FROM memories WHERE user_id=? ORDER BY id DESC', [req.user.id]);
  res.json(rows);
}));
r.post('/', h(async (req, res) => {
  const content = clean(req.body?.content, 1000);
  if (!content) throw new HttpError(400, 'Write what should be remembered');
  if (looksSecret(content)) throw new HttpError(400, 'Memory never stores passwords, keys or secrets');
  const category = CATS.includes(req.body?.category) ? req.body.category : 'general';
  const [[{ n }]] = await pool.execute('SELECT COUNT(*) AS n FROM memories WHERE user_id=?', [req.user.id]);
  if (Number(n) >= 500) throw new HttpError(400, 'Memory is full (500 items). Delete some first');
  const [ins] = await pool.execute('INSERT INTO memories (user_id,content,category) VALUES (?,?,?)', [req.user.id, content, category]);
  res.json({ id: ins.insertId, content, category });
}));
r.patch('/:id', h(async (req, res) => {
  const content = clean(req.body?.content, 1000);
  if (!content) throw new HttpError(400, 'Memory cannot be empty');
  if (looksSecret(content)) throw new HttpError(400, 'Memory never stores passwords, keys or secrets');
  const [u] = await pool.execute('UPDATE memories SET content=? WHERE id=? AND user_id=?', [content, int(req.params.id), req.user.id]);
  if (!u.affectedRows) throw new HttpError(404, 'Not found');
  res.json({ ok: true });
}));
r.delete('/:id', h(async (req, res) => {
  await pool.execute('DELETE FROM memories WHERE id=? AND user_id=?', [int(req.params.id), req.user.id]);
  res.json({ ok: true });
}));
r.delete('/', h(async (req, res) => {
  await pool.execute('DELETE FROM memories WHERE user_id=?', [req.user.id]);
  await audit(req.user.id, 'memories_cleared', null, req.ip);
  res.json({ ok: true });
}));
export default r;
