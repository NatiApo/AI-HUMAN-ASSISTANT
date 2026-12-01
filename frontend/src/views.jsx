import { useEffect, useRef, useState } from 'react';
import { api, download, uploadFile, fmtDate, toDate } from './api.js';
import { Modal, Toggle, useLoad, Page, Empty } from './ui.jsx';
import { ALL_LANGS, UI_LANGS } from './i18n.js';
import { BCP47 } from './speech.js';

/* ---------------- History ---------------- */
export function HistoryView({ t, openConversation, toast }) {
  const [q, setQ] = useState(''); const [hits, setHits] = useState(null); const [summary, setSummary] = useState(null);
  const [list, reload] = useLoad(() => api('/conversations'), []);
  useEffect(() => {
    if (q.trim().length < 2) { setHits(null); return; }
    const id = setTimeout(() => api('/search?q=' + encodeURIComponent(q.trim())).then(setHits).catch((e) => toast(e.message)), 300);
    return () => clearTimeout(id);
  }, [q]); // eslint-disable-line
  const rename = async (c) => { const title = window.prompt('New title', c.title); if (title?.trim()) { await api('/conversations/' + c.id, { method: 'PATCH', body: { title } }).catch((e) => toast(e.message)); reload(); } };
  const del = async (c) => { if (window.confirm(`Delete "${c.title}"? This cannot be undone.`)) { await api('/conversations/' + c.id, { method: 'DELETE' }).catch((e) => toast(e.message)); reload(); } };
  const exp = (c, f) => download(`/conversations/${c.id}/export?format=${f}`, { fallbackName: `${c.title}.${f}` }).catch((e) => toast(e.message));
  const sum = async (c) => { setSummary({ title: c.title, text: '…' }); try { setSummary({ title: c.title, text: (await api(`/conversations/${c.id}/summary`, { method: 'POST' })).summary }); } catch (e) { setSummary(null); toast(e.message); } };
  return (
    <Page title={t('history')} sub="Everything you have talked about. Search words from any conversation.">
      <input className="search" placeholder={t('search') + '…'} value={q} onChange={(e) => setQ(e.target.value)} />
      {hits ? (hits.length === 0 ? <Empty icon="🔎" title="No matches" text="Try other words." /> : <div className="list">{hits.map((h) => <button key={h.id} className="row link" onClick={() => openConversation(h.conversation_id)}><b>{h.title}</b><span className="muted">{h.role === 'user' ? 'You' : 'Assistant'}: {h.content}</span></button>)}</div>)
        : !list ? <p className="muted">Loading…</p> : list.length === 0 ? <Empty icon="💬" title="No conversations yet" text="Start one from the chat screen." /> : (
          <div className="list">{list.map((c) => (
            <div key={c.id} className="row">
              <button className="grow link" onClick={() => openConversation(c.id)}><b>{c.title}</b><span className="muted">{c.count} messages · {fmtDate(c.updated_at)}</span></button>
              <div className="row-actions"><button onClick={() => rename(c)}>{t('edit')}</button><button onClick={() => sum(c)}>Summary</button><button onClick={() => exp(c, 'md')}>⬇ MD</button><button className="danger" onClick={() => del(c)}>{t('delete')}</button></div>
            </div>))}</div>)}
      {summary && <Modal title={'Summary: ' + summary.title} onClose={() => setSummary(null)}><div className="md"><p style={{ whiteSpace: 'pre-wrap' }}>{summary.text}</p></div></Modal>}
    </Page>
  );
}

/* ---------------- Memory ---------------- */
const CATS = ['general', 'preference', 'goal', 'project', 'decision', 'personal', 'language'];
export function MemoryView({ t, toast }) {
  const [list, reload] = useLoad(() => api('/memories'), []);
  const [text, setText] = useState(''); const [cat, setCat] = useState('general'); const [editing, setEditing] = useState(null);
  const add = async (e) => { e.preventDefault(); try { await api('/memories', { method: 'POST', body: { content: text, category: cat } }); setText(''); reload(); } catch (er) { toast(er.message); } };
  const saveEdit = async () => { try { await api('/memories/' + editing.id, { method: 'PATCH', body: { content: editing.content } }); setEditing(null); reload(); } catch (er) { toast(er.message); } };
  const del = async (m) => { await api('/memories/' + m.id, { method: 'DELETE' }).catch((er) => toast(er.message)); reload(); };
  const clear = async () => { if (window.confirm('Delete ALL memories? The assistant will forget everything it learned about you.')) { await api('/memories', { method: 'DELETE' }); reload(); } };
  return (
    <Page title={t('memory')} sub="Only things you approved. The assistant never saves anything without asking, and never stores passwords or keys." actions={list?.length > 0 && <button className="btn ghost danger" onClick={clear}>Clear all</button>}>
      <form className="inline-form" onSubmit={add}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add something to remember, for example: I prefer short answers" maxLength={1000} />
        <select value={cat} onChange={(e) => setCat(e.target.value)}>{CATS.map((c) => <option key={c}>{c}</option>)}</select>
        <button className="btn" disabled={!text.trim()}>{t('add')}</button>
      </form>
      {!list ? <p className="muted">Loading…</p> : list.length === 0 ? <Empty icon="🧠" title="Nothing remembered yet" text="When you share something lasting, the assistant will ask if it should remember it." /> : (
        <div className="list">{list.map((m) => (
          <div key={m.id} className="row">
            {editing?.id === m.id ? <input className="grow" value={editing.content} onChange={(e) => setEditing({ ...editing, content: e.target.value })} autoFocus /> : <div className="grow"><b>{m.content}</b><span className="muted"><span className="tag">{m.category}</span> {fmtDate(m.created_at)}</span></div>}
            <div className="row-actions">{editing?.id === m.id ? <><button onClick={saveEdit}>{t('save')}</button><button onClick={() => setEditing(null)}>{t('cancel')}</button></> : <><button onClick={() => setEditing({ id: m.id, content: m.content })}>{t('edit')}</button><button className="danger" onClick={() => del(m)}>{t('delete')}</button></>}</div>
          </div>))}</div>)}
    </Page>
  );
}

/* ---------------- Documents ---------------- */
const KINDS = [['docx', 'Word (.docx)'], ['pdf', 'PDF'], ['pptx', 'PowerPoint (.pptx)'], ['xlsx', 'Excel (.xlsx)'], ['csv', 'CSV'], ['txt', 'Text'], ['md', 'Markdown']];
const size = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
export function DocumentsView({ t, toast, askAbout }) {
  const [files, reload] = useLoad(() => api('/files'), []);
  const [preview, setPreview] = useState(null); const [busy, setBusy] = useState(false); const [drag, setDrag] = useState(false);
  const [kind, setKind] = useState('docx'); const [prompt, setPrompt] = useState(''); const [use, setUse] = useState([]); const [making, setMaking] = useState(false);
  const input = useRef(null);
  const upload = async (list) => { setBusy(true); for (const f of list) { try { await uploadFile(f); toast(`Added ${f.name}`); } catch (e) { toast(`${f.name}: ${e.message}`); } } setBusy(false); reload(); };
  const view = async (f) => { try { setPreview(await api('/files/' + f.id)); } catch (e) { toast(e.message); } };
  const del = async (f) => { if (window.confirm(`Delete "${f.name}"?`)) { await api('/files/' + f.id, { method: 'DELETE' }).catch((e) => toast(e.message)); reload(); } };
  const make = async (e) => { e.preventDefault(); setMaking(true); try { const w = await download('/documents/generate', { method: 'POST', body: { kind, prompt, fileIds: use }, fallbackName: 'document.' + kind }); toast(w || 'Your document is ready and downloading'); } catch (er) { toast(er.message); } setMaking(false); };
  return (
    <Page title={t('documents')} sub="Add PDF, Word, Excel, PowerPoint, text and code files so the assistant can read them. Or ask it to create new documents.">
      <div className={'drop' + (drag ? ' over' : '')} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); upload([...e.dataTransfer.files]); }} onClick={() => input.current.click()}>
        <div className="empty-ico">📄</div><b>{busy ? 'Reading…' : 'Drop files here or click to choose'}</b><span className="muted">PDF · DOCX · XLSX · PPTX · TXT · CSV · MD · JSON · code · up to 8 MB. Scanned images are not read.</span>
        <input ref={input} type="file" multiple hidden onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} />
      </div>
      {files?.length > 0 && <div className="list">{files.map((f) => (
        <div key={f.id} className="row"><div className="grow"><b>📄 {f.name}</b><span className="muted">{size(f.size)} · {f.chars.toLocaleString()} characters read · {fmtDate(f.created_at)}</span></div>
          <label className="check"><input type="checkbox" checked={use.includes(f.id)} onChange={(e) => setUse(e.target.checked ? [...use, f.id] : use.filter((x) => x !== f.id))} />use below</label>
          <div className="row-actions"><button onClick={() => askAbout(f)}>Ask about it</button><button onClick={() => view(f)}>View</button><button onClick={() => download(`/files/${f.id}?download=1`, { fallbackName: f.name + '.txt' })}>⬇ Text</button><button className="danger" onClick={() => del(f)}>{t('delete')}</button></div>
        </div>))}</div>}
      <form className="card form" onSubmit={make}>
        <h3>Create a document with AI</h3>
        <div className="form-row"><select value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><span className="muted">{use.length ? `Using ${use.length} document(s) as source` : 'Tick documents above to use them as a source'}</span></div>
        <textarea rows={4} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Example: A one-page proposal for a new coffee shop in Adama, with a budget table." />
        <button className="btn" disabled={making || !prompt.trim()}>{making ? 'Creating…' : 'Create and download'}</button>
        {kind === 'pdf' && <p className="muted small">PDF supports Latin letters only. For Amharic use Word.</p>}
      </form>
      {preview && <Modal title={preview.name} onClose={() => setPreview(null)} wide><pre className="preview">{preview.preview}{preview.truncated ? '\n\n… (showing the first part)' : ''}</pre></Modal>}
    </Page>
  );
}

/* ---------------- Reminders ---------------- */
const localInput = (d) => { const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return x.toISOString().slice(0, 16); };
export function RemindersView({ t, toast }) {
  const [list, reload] = useLoad(() => api('/reminders'), []);
  const [title, setTitle] = useState(''); const [when, setWhen] = useState(localInput(new Date(Date.now() + 3600e3)));
  const add = async (e) => { e.preventDefault(); try { await api('/reminders', { method: 'POST', body: { title, due_at: new Date(when).toISOString() } }); setTitle(''); reload(); } catch (er) { toast(er.message); } };
  const toggle = async (r) => { await api('/reminders/' + r.id, { method: 'PATCH', body: { done: !r.done } }); reload(); };
  const del = async (r) => { await api('/reminders/' + r.id, { method: 'DELETE' }); reload(); };
  return (
    <Page title={t('reminders')} sub="The assistant shows a notice when a reminder is due while this page is open. You can also ask it: “remind me tomorrow at 9 to call Sara”.">
      <form className="inline-form" onSubmit={add}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What should I remind you about?" maxLength={255} />
        <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        <button className="btn" disabled={!title.trim()}>{t('add')}</button>
      </form>
      {!list ? <p className="muted">Loading…</p> : list.length === 0 ? <Empty icon="⏰" title="No reminders" /> : <div className="list">{list.map((r) => (
        <div key={r.id} className={'row' + (r.done ? ' done' : '')}><input type="checkbox" checked={r.done} onChange={() => toggle(r)} aria-label="Done" /><div className="grow"><b>{r.title}</b><span className={'muted' + (!r.done && toDate(r.due_at) < new Date() ? ' late' : '')}>{toDate(r.due_at).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}</span></div><div className="row-actions"><button className="danger" onClick={() => del(r)}>{t('delete')}</button></div></div>))}</div>}
    </Page>
  );
}

/* ---------------- Settings ---------------- */
export function SettingsView({ t, prefs, savePrefs, speaker, config, user, toast, logout }) {
  const [voices, setVoices] = useState(speaker.voices);
  useEffect(() => speaker.onChange(() => setVoices([...speaker.voices])), [speaker]);
  const [audit, setAudit] = useState(null); const [stats, setStats] = useState(null);
  useEffect(() => { if (user.role === 'admin') { api('/admin/audit?limit=60').then(setAudit).catch(() => {}); api('/admin/stats').then(setStats).catch(() => {}); } }, [user.role]);
  const langVoices = speaker.voicesFor(prefs.language);
  const test = () => { speaker.cancel(); speaker.enqueue(t('greet'), { lang: prefs.language, voice: prefs.voice, rate: prefs.speech_rate, volume: prefs.volume, gender: prefs.avatar }); };
  const exportAll = async () => {
    try { const list = await api('/conversations'); const all = []; for (const c of list) all.push(await api(`/conversations/${c.id}/messages`)); const mem = await api('/memories');
      const url = URL.createObjectURL(new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), conversations: all, memories: mem }, null, 2)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: 'my-ai-human-data.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 4000); } catch (e) { toast(e.message); }
  };
  const clearChats = async () => { if (window.confirm('Delete ALL conversations permanently?')) { await api('/conversations', { method: 'DELETE' }); toast('All conversations deleted'); } };
  const delAccount = async () => {
    const pw = window.prompt('This permanently deletes your account, conversations, memories, documents and reminders.\nType your password to confirm:');
    if (!pw) return;
    try { await api('/auth/account', { method: 'DELETE', body: { password: pw } }); logout(); } catch (e) { toast(e.message); }
  };
  const changePw = async () => {
    const current = window.prompt('Current password:'); if (!current) return; const next = window.prompt('New password (8 or more characters):'); if (!next) return;
    try { await api('/auth/password', { method: 'POST', body: { current, next } }); toast('Password changed'); } catch (e) { toast(e.message); }
  };
  return (
    <Page title={t('settings')}>
      <div className="grid2">
        <section className="card form"><h3>{t('assistant')}</h3>
          <label>Name<input value={prefs.assistant_name} placeholder={prefs.avatar === 'male' ? 'Dawit' : 'Liya'} maxLength={60} onChange={(e) => savePrefs({ assistant_name: e.target.value }, true)} onBlur={(e) => savePrefs({ assistant_name: e.target.value })} /></label>
          <div className="seg">{['female', 'male'].map((g) => <button key={g} className={prefs.avatar === g ? 'on' : ''} onClick={() => savePrefs({ avatar: g, voice: '' })}>{t(g)}</button>)}</div>
          <Toggle label="Small floating assistant" hint="Shows the avatar smaller so conversations get more room" checked={prefs.compact} onChange={(v) => savePrefs({ compact: v })} />
        </section>
        <section className="card form"><h3>{t('language')}</h3>
          <label>Interface language<select value={prefs.ui_lang} onChange={(e) => savePrefs({ ui_lang: e.target.value })}>{UI_LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Speak and listen in<select value={prefs.language} onChange={(e) => savePrefs({ language: e.target.value, voice: '' })}>{ALL_LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <p className="muted small">The assistant answers in the language you write or speak. Amharic and Afaan Oromoo interface text was written by AI and should be reviewed by a native speaker.</p>
        </section>
        <section className="card form"><h3>{t('voice')}</h3>
          <label>Voice<select value={prefs.voice} onChange={(e) => savePrefs({ voice: e.target.value })}><option value="">Automatic</option>{langVoices.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}</select></label>
          <label>{t('speed')}: {Number(prefs.speech_rate).toFixed(1)}×<input type="range" min="0.6" max="1.6" step="0.1" value={prefs.speech_rate} onChange={(e) => savePrefs({ speech_rate: +e.target.value }, true)} onMouseUp={(e) => savePrefs({ speech_rate: +e.target.value })} onTouchEnd={(e) => savePrefs({ speech_rate: +e.target.value })} /></label>
          <label>{t('volume')}: {Math.round(prefs.volume * 100)}%<input type="range" min="0" max="1" step="0.05" value={prefs.volume} onChange={(e) => savePrefs({ volume: +e.target.value }, true)} onMouseUp={(e) => savePrefs({ volume: +e.target.value })} onTouchEnd={(e) => savePrefs({ volume: +e.target.value })} /></label>
          <Toggle label="Live conversation" hint="The microphone stays open and answers are spoken" checked={prefs.continuous} onChange={(v) => savePrefs({ continuous: v })} />
          <Toggle label="Allow talking over the assistant" hint="Use headphones, otherwise it can hear itself" checked={prefs.interrupt} onChange={(v) => savePrefs({ interrupt: v })} />
          <Toggle label="Mute the assistant's voice" checked={prefs.muted} onChange={(v) => savePrefs({ muted: v })} />
          <button className="btn ghost" onClick={test}>▶ Test the voice</button>
        </section>
        <section className="card"><h3>What works in this browser</h3>
          <table className="support"><thead><tr><th>Language</th><th>Spoken voice</th></tr></thead><tbody>{ALL_LANGS.map(([k, l]) => <tr key={k}><td>{l}</td><td>{speaker.canSpeak(k) ? <span className="okc">✓ {speaker.voicesFor(k).length} voice(s)</span> : <span className="badc">✗ text only</span>}</td></tr>)}</tbody></table>
          <p className="muted small">Listening: {('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) ? 'supported (needs internet; Chrome or Edge). Whether it understands a given language is decided by the browser’s speech service.' : 'not supported in this browser. Use Chrome or Edge.'}</p>
          <p className="muted small">Voices come from your device. Windows can add Amharic under Settings → Time &amp; language → Speech.</p>
        </section>
        <section className="card form"><h3>{t('appearance')}</h3>
          <div className="seg">{['dark', 'light'].map((m) => <button key={m} className={prefs.theme === m ? 'on' : ''} onClick={() => savePrefs({ theme: m })}>{t(m)}</button>)}</div>
        </section>
        <section className="card form"><h3>{t('privacy')}</h3>
          <p className="muted small">Your conversations are stored in your own database. Memory only holds what you approved. Nothing is sold or shared.</p>
          <button className="btn ghost" onClick={exportAll}>⬇ Download all my data</button>
          <button className="btn ghost" onClick={changePw}>Change password</button>
          <button className="btn ghost danger" onClick={clearChats}>Delete all conversations</button>
          <button className="btn ghost danger" onClick={delAccount}>Delete my account and data</button>
        </section>
        <section className="card"><h3>{t('about')}</h3>
          <table className="support"><tbody>
            <tr><td>AI model</td><td>{config.llm ? <span className="okc">✓ {config.provider}</span> : <span className="badc">✗ not configured</span>}</td></tr>
            <tr><td>Web search with sources</td><td>{config.webSearch ? <span className="okc">✓ on</span> : <span className="muted">off (add TAVILY_API_KEY)</span>}</td></tr>
            <tr><td>Live Build</td><td>{config.liveBuild ? <span className="okc">✓ on</span> : <span className="muted">off on this server</span>}</td></tr>
            <tr><td>PDF reading</td><td>{config.pdf ? <span className="okc">✓</span> : <span className="badc">✗ needs Node 22.13+</span>}</td></tr>
            <tr><td>Signed in as</td><td>{user.name} ({user.role === 'admin' ? 'owner' : 'user'})</td></tr>
          </tbody></table>
          <button className="btn ghost" onClick={logout}>{t('signOut')}</button>
        </section>
      </div>
      {user.role === 'admin' && (
        <section className="card"><h3>Owner: activity log {stats && <span className="muted small">· {stats.users} users · {stats.conversations} conversations · {stats.messages} messages</span>}</h3>
          {!audit ? <p className="muted">Loading…</p> : <div className="tablewrap"><table className="support"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead><tbody>{audit.map((a) => <tr key={a.id}><td>{fmtDate(a.created_at)}</td><td>{a.user_name || '—'}</td><td>{a.action}</td><td className="muted">{a.detail}</td></tr>)}</tbody></table></div>}
        </section>
      )}
    </Page>
  );
}
