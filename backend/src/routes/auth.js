import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool, audit } from '../db.js';
import { sign, requireAuth } from '../auth.js';
import { h, HttpError, clean, bool, int } from '../util.js';

const r = Router();
const emailOk = (e) => typeof e === 'string' && e.length <= 255 && /^\S+@\S+\.\S+$/.test(e);
const LANGS = ['en', 'am', 'om', 'ar', 'fr', 'es', 'sw'];

r.post('/register', h(async (req, res) => {
  const email = clean(req.body?.email, 255).toLowerCase();
  const name = clean(req.body?.name, 120);
  const password = String(req.body?.password || '');
  if (!emailOk(email) || !name || password.length < 8 || password.length > 200) throw new HttpError(400, 'Enter your name, a valid email and a password of 8 or more characters');
  const [[{ n }]] = await pool.execute('SELECT COUNT(*) AS n FROM users');
  const first = Number(n) === 0;
  const code = process.env.REGISTRATION_CODE;
  if (!first && code && clean(req.body?.code, 100) !== code) throw new HttpError(403, 'A valid invitation code is needed to create an account');
  const [ex] = await pool.execute('SELECT id FROM users WHERE email=?', [email]);
  if (ex.length) throw new HttpError(409, 'This email is already registered');
  const [ins] = await pool.execute('INSERT INTO users (email,password_hash,name,role) VALUES (?,?,?,?)', [email, await bcrypt.hash(password, 12), name, first ? 'admin' : 'user']);
  await pool.execute('INSERT INTO user_preferences (user_id) VALUES (?)', [ins.insertId]);
  await audit(ins.insertId, 'register', first ? 'owner account' : null, req.ip);
  res.json({ token: sign({ id: ins.insertId, role: first ? 'admin' : 'user' }), name, role: first ? 'admin' : 'user' });
}));

r.post('/login', h(async (req, res) => {
  const email = clean(req.body?.email, 255).toLowerCase();
  const [rows] = await pool.execute('SELECT * FROM users WHERE email=?', [email]);
  const u = rows[0];
  if (!u || !(await bcrypt.compare(String(req.body?.password || ''), u.password_hash))) {
    await audit(u?.id, 'login_failed', email, req.ip);
    throw new HttpError(401, 'Wrong email or password');
  }
  await pool.execute('UPDATE users SET last_login_at=? WHERE id=?', [new Date().toISOString().slice(0, 19).replace('T', ' '), u.id]);
  await audit(u.id, 'login', null, req.ip);
  res.json({ token: sign(u), name: u.name, role: u.role });
}));

r.use(requireAuth);

r.get('/me', h(async (req, res) => {
  const [rows] = await pool.execute('SELECT id,email,name,role FROM users WHERE id=?', [req.user.id]);
  if (!rows[0]) throw new HttpError(401, 'Please sign in again');
  res.json(rows[0]);
}));

r.post('/password', h(async (req, res) => {
  const [rows] = await pool.execute('SELECT password_hash FROM users WHERE id=?', [req.user.id]);
  const next = String(req.body?.next || '');
  if (!rows[0] || !(await bcrypt.compare(String(req.body?.current || ''), rows[0].password_hash))) throw new HttpError(403, 'Your current password is wrong');
  if (next.length < 8 || next.length > 200) throw new HttpError(400, 'The new password needs 8 or more characters');
  await pool.execute('UPDATE users SET password_hash=? WHERE id=?', [await bcrypt.hash(next, 12), req.user.id]);
  await audit(req.user.id, 'password_changed', null, req.ip);
  res.json({ ok: true });
}));

// Privacy: delete the account and everything stored for it.
r.delete('/account', h(async (req, res) => {
  const [rows] = await pool.execute('SELECT password_hash FROM users WHERE id=?', [req.user.id]);
  if (!rows[0] || !(await bcrypt.compare(String(req.body?.password || ''), rows[0].password_hash))) throw new HttpError(403, 'Enter your password to confirm');
  const id = req.user.id;
  for (const sql of [
    'DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE user_id=?)',
    'DELETE FROM conversations WHERE user_id=?', 'DELETE FROM memories WHERE user_id=?', 'DELETE FROM reminders WHERE user_id=?',
    'DELETE FROM uploaded_files WHERE user_id=?', 'DELETE FROM tool_executions WHERE user_id=?',
    'DELETE FROM project_files WHERE project_id IN (SELECT id FROM projects WHERE user_id=?)',
    'DELETE FROM projects WHERE user_id=?', 'DELETE FROM user_preferences WHERE user_id=?', 'DELETE FROM users WHERE id=?'
  ]) await pool.execute(sql, [id]);
  await audit(null, 'account_deleted', `user ${id}`, req.ip);
  res.json({ ok: true });
}));

/* ---- preferences ---- */
const PREF_COLS = 'language,ui_lang,avatar,assistant_name,voice,speech_rate,volume,muted,continuous,interrupt,theme,compact,welcome_done';
const norm = (p) => ({
  language: p.language, ui_lang: p.ui_lang, avatar: p.avatar, assistant_name: p.assistant_name || '', voice: p.voice || '',
  speech_rate: Number(p.speech_rate), volume: Number(p.volume), muted: !!p.muted, continuous: !!p.continuous, interrupt: !!p.interrupt,
  theme: p.theme, compact: !!p.compact, welcome_done: !!p.welcome_done
});
r.get('/prefs', h(async (req, res) => {
  let [rows] = await pool.execute(`SELECT ${PREF_COLS} FROM user_preferences WHERE user_id=?`, [req.user.id]);
  if (!rows[0]) { await pool.execute('INSERT INTO user_preferences (user_id) VALUES (?)', [req.user.id]); [rows] = await pool.execute(`SELECT ${PREF_COLS} FROM user_preferences WHERE user_id=?`, [req.user.id]); }
  res.json(norm(rows[0]));
}));
r.put('/prefs', h(async (req, res) => {
  const b = req.body || {}; const set = []; const vals = [];
  const add = (col, v) => { set.push(`${col}=?`); vals.push(v); };
  if ('language' in b) { if (!LANGS.includes(b.language)) throw new HttpError(400, 'Unknown language'); add('language', b.language); }
  if ('ui_lang' in b) { if (!LANGS.includes(b.ui_lang)) throw new HttpError(400, 'Unknown language'); add('ui_lang', b.ui_lang); }
  if ('avatar' in b) { if (!['female', 'male'].includes(b.avatar)) throw new HttpError(400, 'Unknown avatar'); add('avatar', b.avatar); }
  if ('theme' in b) { if (!['dark', 'light'].includes(b.theme)) throw new HttpError(400, 'Unknown theme'); add('theme', b.theme); }
  if ('assistant_name' in b) add('assistant_name', clean(b.assistant_name, 60));
  if ('voice' in b) add('voice', clean(b.voice, 160));
  if ('speech_rate' in b) add('speech_rate', Math.min(2, Math.max(0.5, Number(b.speech_rate) || 1)));
  if ('volume' in b) add('volume', Math.min(1, Math.max(0, Number(b.volume))));
  for (const k of ['muted', 'continuous', 'interrupt', 'compact', 'welcome_done']) if (k in b) add(k, bool(b[k]));
  if (set.length) await pool.execute(`UPDATE user_preferences SET ${set.join(',')} WHERE user_id=?`, [...vals, req.user.id]);
  const [rows] = await pool.execute(`SELECT ${PREF_COLS} FROM user_preferences WHERE user_id=?`, [req.user.id]);
  res.json(norm(rows[0]));
}));

export default r;
