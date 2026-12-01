import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../auth.js';
import { h, HttpError, clean, int, sqlDate, bool } from '../util.js';

const r = Router();
r.use(requireAuth);
// due_at is stored in UTC. The browser sends an ISO time and shows it in the user's own time zone.
const toIso = (s) => (s instanceof Date ? s.toISOString() : String(s).replace(' ', 'T').replace(/Z?$/, 'Z'));
const out = (x) => ({ id: x.id, title: x.title, due_at: toIso(x.due_at), done: !!x.done });

r.get('/', h(async (req, res) => {
  const [rows] = await pool.execute('SELECT id,title,due_at,done FROM reminders WHERE user_id=? ORDER BY done, due_at LIMIT 300', [req.user.id]);
  res.json(rows.map(out));
}));
r.get('/due', h(async (req, res) => {
  const [rows] = await pool.execute('SELECT id,title,due_at,done FROM reminders WHERE user_id=? AND done=0 AND due_at<=? ORDER BY due_at LIMIT 20', [req.user.id, sqlDate(Date.now())]);
  res.json(rows.map(out));
}));
r.post('/', h(async (req, res) => {
  const title = clean(req.body?.title, 255);
  const due = new Date(req.body?.due_at);
  if (!title || Number.isNaN(due.getTime())) throw new HttpError(400, 'A title and a valid date/time are needed');
  const [ins] = await pool.execute('INSERT INTO reminders (user_id,title,due_at) VALUES (?,?,?)', [req.user.id, title, sqlDate(due)]);
  res.json({ id: ins.insertId, title, due_at: due.toISOString(), done: false });
}));
r.patch('/:id', h(async (req, res) => {
  const b = req.body || {}; const set = []; const vals = [];
  if ('done' in b) { set.push('done=?'); vals.push(bool(b.done)); }
  if ('title' in b) { const t = clean(b.title, 255); if (!t) throw new HttpError(400, 'Title cannot be empty'); set.push('title=?'); vals.push(t); }
  if ('due_at' in b) { const d = new Date(b.due_at); if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Invalid date'); set.push('due_at=?'); vals.push(sqlDate(d)); }
  if (!set.length) throw new HttpError(400, 'Nothing to change');
  const [u] = await pool.execute(`UPDATE reminders SET ${set.join(',')} WHERE id=? AND user_id=?`, [...vals, int(req.params.id), req.user.id]);
  if (!u.affectedRows) throw new HttpError(404, 'Not found');
  res.json({ ok: true });
}));
r.delete('/:id', h(async (req, res) => {
  await pool.execute('DELETE FROM reminders WHERE id=? AND user_id=?', [int(req.params.id), req.user.id]);
  res.json({ ok: true });
}));
export default r;
