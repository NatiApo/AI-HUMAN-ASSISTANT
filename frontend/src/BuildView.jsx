import { useCallback, useEffect, useRef, useState } from 'react';
import { api, fmtDate } from './api.js';
import { Modal, Page, Empty, useLoad } from './ui.jsx';

/** A small line diff (enough to review an AI change). */
export function lineDiff(a, b) {
  const x = String(a ?? '').split('\n'); const y = String(b ?? '').split('\n');
  if (x.length * y.length > 250000) return [{ t: '~', s: `Large change: ${x.length} lines before, ${y.length} lines after` }];
  const L = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0; let j = 0;
  while (i < x.length && j < y.length) { if (x[i] === y[j]) { out.push({ t: ' ', s: x[i] }); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: '-', s: x[i++] }); else out.push({ t: '+', s: y[j++] }); }
  while (i < x.length) out.push({ t: '-', s: x[i++] }); while (j < y.length) out.push({ t: '+', s: y[j++] });
  return out;
}

export default function BuildView({ config, toast }) {
  const [status, setStatus] = useState(null);
  useEffect(() => { api('/build/status').then(setStatus).catch(() => setStatus({ enabled: false })); }, []);
  if (!status) return <Page title="My Projects"><p className="muted">Loading…</p></Page>;
  if (!status.enabled) {
    return (
      <Page title="My Projects" sub="Live Build: the assistant helps you build real software step by step.">
        <div className="card notice-card"><h3>Live Build is turned off on this server</h3>
          <p>Live Build creates files and runs commands (like <code>npm install</code>) on the computer that hosts this app. On a public website that would be unsafe, so it is switched off here.</p>
          <p><b>To use it:</b> run AI HUMAN on your own PC, open <code>backend/.env</code>, set <code>LIVE_BUILD_ENABLED=true</code> and restart. Only the owner account can use it, every file change is shown to you first, and every command needs your click before it runs.</p></div>
      </Page>
    );
  }
  return <Workspace toast={toast} />;
}

function Workspace({ toast }) {
  const [projects, reloadProjects, err] = useLoad(() => api('/build/projects'), []);
  const [pid, setPid] = useState(null); const [creating, setCreating] = useState(false);
  const [name, setName] = useState(''); const [tpl, setTpl] = useState('web');
  const create = async (e) => { e.preventDefault(); try { const r = await api('/build/projects', { method: 'POST', body: { name, template: tpl } }); setCreating(false); setName(''); await reloadProjects(); setPid(r.id); } catch (er) { toast(er.message); } };
  if (err) return <Page title="My Projects"><div className="card notice-card"><p>{err}</p></div></Page>;
  if (pid) return <Project id={pid} back={() => { setPid(null); reloadProjects(); }} toast={toast} />;
  return (
    <Page title="My Projects" sub="Each project is a safe folder. The assistant proposes changes, you review them, then approve." actions={<button className="btn" onClick={() => setCreating(true)}>+ New project</button>}>
      {!projects ? <p className="muted">Loading…</p> : projects.length === 0 ? <Empty icon="🛠️" title="No projects yet" text="Create one, then describe what you want built." /> : (
        <div className="cards">{projects.map((p) => <button key={p.id} className="card project-card" onClick={() => setPid(p.id)}><b>{p.name}</b><span className="muted">updated {fmtDate(p.updated_at)}</span></button>)}</div>)}
      {creating && <Modal title="New project" onClose={() => setCreating(false)}>
        <form className="form" onSubmit={create}>
          <label>Project name<input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={160} /></label>
          <label>Start from<select value={tpl} onChange={(e) => setTpl(e.target.value)}><option value="web">Simple website (HTML, CSS, JS)</option><option value="node">Node.js program</option><option value="blank">Empty folder</option></select></label>
          <button className="btn" disabled={!name.trim()}>Create</button>
        </form></Modal>}
    </Page>
  );
}

function Project({ id, back, toast }) {
  const [tree, setTree] = useState(null); const [file, setFile] = useState(null); const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState('editor'); const [instr, setInstr] = useState(''); const [plan, setPlan] = useState(null); const [picked, setPicked] = useState({});
  const [busy, setBusy] = useState(false); const [out, setOut] = useState([]); const [run, setRun] = useState(null); const [preview, setPreview] = useState(''); const [hist, setHist] = useState([]);
  const pollRef = useRef(null); const termRef = useRef(null);
  const base = `/build/projects/${id}`;

  const loadTree = useCallback(() => api(base + '/tree').then(setTree).catch((e) => toast(e.message)), [base]); // eslint-disable-line
  useEffect(() => { loadTree(); return () => clearInterval(pollRef.current); }, [loadTree]);
  useEffect(() => { termRef.current?.scrollTo(0, termRef.current.scrollHeight); }, [out]);

  const open = async (path) => {
    if (dirty && !window.confirm('Discard unsaved changes?')) return;
    try { const f = await api(`${base}/file?path=${encodeURIComponent(path)}`); setFile(f); setDirty(false); setTab('editor'); } catch (e) { toast(e.message); }
  };
  const save = async () => { try { await api(base + '/file', { method: 'PUT', body: { path: file.path, content: file.content } }); setDirty(false); toast('Saved'); loadTree(); } catch (e) { toast(e.message); } };
  const newFile = async () => { const p = window.prompt('New file path, for example src/app.js'); if (!p) return; try { await api(base + '/file', { method: 'PUT', body: { path: p, content: '' } }); await loadTree(); open(p); } catch (e) { toast(e.message); } };
  const delFile = async () => { if (file && window.confirm(`Delete ${file.path}?`)) { await api(`${base}/file?path=${encodeURIComponent(file.path)}`, { method: 'DELETE' }).catch((e) => toast(e.message)); setFile(null); loadTree(); } };
  const delProject = async () => { if (window.confirm('Delete this whole project and its files?')) { await api(base, { method: 'DELETE' }).catch((e) => toast(e.message)); back(); } };

  const ask = async (e) => {
    e.preventDefault(); if (!instr.trim()) return; setBusy(true); setPlan(null);
    try { const p = await api(base + '/ai', { method: 'POST', body: { instruction: instr } }); setPlan(p); setPicked(Object.fromEntries(p.files.map((f) => [f.path, !f.unchanged]))); } catch (er) { toast(er.message); }
    setBusy(false);
  };
  const apply = async () => {
    const files = plan.files.filter((f) => picked[f.path]).map((f) => ({ path: f.path, content: f.content }));
    if (!files.length) return toast('Select at least one file');
    try { await api(base + '/apply', { method: 'POST', body: { files } }); toast(`Wrote ${files.length} file(s)`); setPlan({ ...plan, applied: true }); await loadTree(); if (file && files.some((f) => f.path === file.path)) open(file.path); } catch (er) { toast(er.message); }
  };

  const runCmd = async (command) => {
    if (!window.confirm(`Run this command on the server computer?\n\n${command}`)) return;
    clearInterval(pollRef.current); setTab('terminal'); setOut([`$ ${command}`]);
    try {
      const r = await api(base + '/run', { method: 'POST', body: { command, approved: true } });
      setRun({ id: r.runId, status: 'running' }); let since = 0;
      pollRef.current = setInterval(async () => {
        try {
          const s = await api(`/build/runs/${r.runId}?since=${since}`); since = s.next;
          if (s.text) setOut((o) => [...o, s.text]);
          if (s.status !== 'running') { clearInterval(pollRef.current); setRun({ id: r.runId, status: s.status, exitCode: s.exitCode }); loadTree(); }
        } catch { clearInterval(pollRef.current); }
      }, 700);
    } catch (er) { setOut((o) => [...o, er.message]); }
  };
  const stopRun = () => run && api(`/build/runs/${run.id}/stop`, { method: 'POST' }).catch(() => {});
  const showPreview = async () => { try { setPreview((await api(base + '/preview-token', { method: 'POST' })).url); setTab('preview'); } catch (e) { toast(e.message); } };
  const showHistory = async () => { setTab('history'); try { setHist(await api(base + '/history')); } catch (e) { toast(e.message); } };

  return (
    <div className="build">
      <header className="build-head"><button className="btn ghost sm" onClick={back}>← Projects</button><b>{tree?.name || 'Project'}</b><div className="grow" /><button className="btn ghost sm danger" onClick={delProject}>Delete project</button></header>
      <div className="build-grid">
        <aside className="tree card">
          <div className="tree-head"><b>Files</b><button className="btn ghost sm" onClick={newFile}>+ File</button></div>
          {!tree ? <p className="muted">Loading…</p> : tree.files.length === 0 ? <p className="muted small">Empty. Ask the assistant to build something →</p> : tree.files.map((f) => (
            <button key={f.path} className={'tnode' + (file?.path === f.path ? ' on' : '')} style={{ paddingLeft: 8 + f.path.split('/').length * 10 }} onClick={() => !f.dir && open(f.path)} disabled={f.dir}>{f.dir ? '📁' : '📄'} {f.path.split('/').pop()}</button>))}
        </aside>
        <main className="work">
          <div className="tabs">{[['editor', 'Editor'], ['preview', 'Preview'], ['terminal', 'Terminal'], ['history', 'History']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => (k === 'preview' ? showPreview() : k === 'history' ? showHistory() : setTab(k))}>{l}</button>)}</div>
          {tab === 'editor' && (file ? <div className="editor"><div className="editor-head"><b>{file.path}</b>{dirty && <span className="tag">unsaved</span>}<div className="grow" /><button className="btn sm" onClick={save} disabled={!dirty}>Save</button><button className="btn sm ghost danger" onClick={delFile}>Delete</button></div>
            <textarea spellCheck={false} value={file.content} onChange={(e) => { setFile({ ...file, content: e.target.value }); setDirty(true); }} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (dirty) save(); } }} /></div> : <Empty icon="📝" title="Select a file to edit" />)}
          {tab === 'preview' && (preview ? <iframe className="preview-frame" title="Preview" src={preview} sandbox="allow-scripts allow-forms allow-modals allow-popups" /> : <Empty icon="👁️" title="No preview yet" />)}
          {tab === 'terminal' && <div className="terminal" ref={termRef}><pre>{out.join('\n') || 'Commands you approve will show their real output here.'}</pre>{run && <div className="term-foot">{run.status === 'running' ? <><span className="dotlive" />running <button className="btn sm danger" onClick={stopRun}>Stop</button></> : `${run.status} · exit code ${run.exitCode}`}</div>}</div>}
          {tab === 'history' && <div className="list">{hist.length === 0 ? <Empty icon="🧾" title="Nothing recorded yet" /> : hist.map((h) => <div key={h.id} className="row"><div className="grow"><b>{h.kind === 'file_write' ? '✎ ' : '$ '}{h.command}</b><span className="muted">{fmtDate(h.created_at)}{h.exit_code != null && h.kind === 'command' ? ` · exit ${h.exit_code}` : ''}</span></div></div>)}</div>}
        </main>
        <aside className="ai card">
          <b>Ask the assistant</b>
          <form onSubmit={ask}><textarea rows={4} value={instr} onChange={(e) => setInstr(e.target.value)} placeholder="Example: Make a landing page for a coffee shop with a menu section and a contact form." /><button className="btn" disabled={busy || !instr.trim()}>{busy ? 'Thinking…' : 'Make a plan'}</button></form>
          {plan && (
            <div className="plan">
              <p><b>{plan.summary || 'Proposed changes'}</b></p>
              {plan.questions?.map((q, i) => <p key={i} className="warn">❓ {q}</p>)}
              {plan.files.map((f) => (
                <details key={f.path}><summary><label onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={!!picked[f.path]} disabled={plan.applied} onChange={(e) => setPicked({ ...picked, [f.path]: e.target.checked })} /></label> <code>{f.path}</code> <span className="tag">{f.unchanged ? 'no change' : f.exists ? 'update' : 'new'}</span></summary>
                  <pre className="diff">{lineDiff(f.oldContent, f.content).slice(0, 400).map((d, i) => <div key={i} className={'d' + (d.t === '+' ? 'a' : d.t === '-' ? 'r' : '')}>{d.t} {d.s}</div>)}</pre></details>))}
              {!plan.applied ? <button className="btn" onClick={apply}>Apply selected files</button> : <p className="okc">✓ Files written</p>}
              {plan.commands?.length > 0 && <><p><b>Commands</b> <span className="muted small">(nothing runs until you click)</span></p>{plan.commands.map((c, i) => (
                <div key={i} className="cmd"><code>{c.command}</code><span className="muted small">{c.why}</span>{c.allowed ? <button className="btn sm" onClick={() => runCmd(c.command)}>Approve &amp; run</button> : <span className="badc small">blocked: {c.reason}</span>}</div>))}</>}
            </div>)}
          <div className="runbox"><b>Run your own command</b><CommandBox onRun={runCmd} /><p className="muted small">Allowed: npm install/run/test/start, node, python, npx vite|eslint|prettier|tsc|vitest|jest|serve, git (status, log, diff, init, add ., commit -m).</p></div>
        </aside>
      </div>
    </div>
  );
}

function CommandBox({ onRun }) {
  const [v, setV] = useState('');
  return <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onRun(v.trim()); }}><input value={v} onChange={(e) => setV(e.target.value)} placeholder="npm run build" spellCheck={false} /><button className="btn sm">Run</button></form>;
}
