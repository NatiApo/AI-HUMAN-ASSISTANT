import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth, requireAdmin } from '../auth.js';
import { h, int } from '../util.js';

const r = Router();
r.use(requireAuth, requireAdmin);
r.get('/audit', h(async (req, res) => {
  const n = int(req.query.limit, 100, 1, 500);
  const [rows] = await pool.query(`SELECT a.id,a.action,a.detail,a.ip,a.created_at,u.name AS user_name FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT ${n}`);
  res.json(rows);
}));
r.get('/stats', h(async (_req, res) => {
  const one = async (sql) => Number((await pool.query(sql))[0][0].n);
  res.json({ users: await one('SELECT COUNT(*) AS n FROM users'), conversations: await one('SELECT COUNT(*) AS n FROM conversations'), messages: await one('SELECT COUNT(*) AS n FROM messages'), memories: await one('SELECT COUNT(*) AS n FROM memories') });
}));
export default r;
