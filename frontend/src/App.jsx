import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, session } from './api.js';
import { makeT, ALL_LANGS } from './i18n.js';
import { Speaker } from './speech.js';
import { AuthScreen, Welcome } from './Auth.jsx';
import ChatView, { assistantName } from './ChatView.jsx';
import BuildView from './BuildView.jsx';
import { HistoryView, MemoryView, DocumentsView, RemindersView, SettingsView } from './views.jsx';

const ICONS = {
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  history: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  projects: 'M3 7l9-4 9 4-9 4-9-4zM3 12l9 4 9-4M3 17l9 4 9-4',
  documents: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6',
  memory: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z',
  reminders: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'
};
const Icon = ({ n }) => <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[n]} /></svg>;
const EMPTY = { id: null, title: '', messages: [] };

export default function App() {
  const [config, setConfig] = useState(null);
  const [user, setUser] = useState(undefined);
  const [prefs, setPrefs] = useState(null);
  const [view, setView] = useState('chat');
  const [conv, setConv] = useState(EMPTY);
  const [attached, setAttached] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [menu, setMenu] = useState(false);
  const [online, setOnline] = useState(true);
  const speaker = useMemo(() => new Speaker(), []);
  const notified = useRef(new Set());
  const t = useMemo(() => makeT(prefs?.ui_lang || 'en'), [prefs?.ui_lang]);

  const toast = useCallback((msg) => { const id = Math.random(); setToasts((x) => [...x.slice(-3), { id, msg }]); setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 5500); }, []);
  const loadSession = useCallback(async () => {
    if (!session.token) { setUser(null); return; }
    try { const [u, p] = await Promise.all([api('/auth/me'), api('/auth/prefs')]); setUser(u); setPrefs(p); } catch { session.clear(); setUser(null); }
  }, []);
  useEffect(() => { api('/config').then(setConfig).catch(() => setConfig({})); loadSession(); }, [loadSession]);
  useEffect(() => { const f = () => { setUser(null); setPrefs(null); }; window.addEventListener('aih:logout', f); return () => window.removeEventListener('aih:logout', f); }, []);
  useEffect(() => { document.documentElement.dataset.theme = prefs?.theme || 'dark'; document.documentElement.lang = prefs?.ui_lang || 'en'; }, [prefs?.theme, prefs?.ui_lang]);
  useEffect(() => { const ping = () => fetch('/api/health').then((r) => setOnline(r.ok)).catch(() => setOnline(false)); ping(); const id = setInterval(ping, 20000); return () => clearInterval(id); }, []);

  // reminders that are due
  useEffect(() => {
    if (!user) return undefined;
    const check = async () => {
      try {
        for (const r of await api('/reminders/due')) {
          if (notified.current.has(r.id)) continue;
          notified.current.add(r.id); toast(`⏰ Reminder: ${r.title}`);
          try { if ('Notification' in window && Notification.permission === 'granted') new Notification('Reminder', { body: r.title }); } catch { /* optional */ }
        }
      } catch { /* offline */ }
    };
    check(); const id = setInterval(check, 30000);
    try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch { /* optional */ }
    return () => clearInterval(id);
  }, [user, toast]);

  const savePrefs = useCallback((patch, localOnly = false) => {
    setPrefs((p) => ({ ...p, ...patch }));
    if (!localOnly) api('/auth/prefs', { method: 'PUT', body: patch }).catch((e) => toast(e.message));
  }, [toast]);
  const logout = useCallback(() => { speaker.cancel(); session.clear(); setUser(null); setPrefs(null); setConv(EMPTY); setView('chat'); }, [speaker]);
  const newConversation = () => { speaker.cancel(); setConv(EMPTY); setAttached([]); setView('chat'); setMenu(false); };
  const openConversation = async (id) => {
    try {
      const d = await api(`/conversations/${id}/messages`);
      setConv({ id: d.id, title: d.title, messages: d.messages.map((m) => ({ id: m.id, role: m.role, content: m.content, sources: m.meta?.sources, files: m.meta?.files })) });
      setView('chat');
    } catch (e) { toast(e.message); }
  };
  const askAbout = (f) => { setAttached([{ id: f.id, name: f.name }]); setView('chat'); toast(`“${f.name}” is attached. Ask your question.`); };

  if (user === undefined || !config) return <div className="boot"><div className="spinner" /></div>;
  if (!user) return <><div className="apk-download-banner"><div className="apk-download-copy"><b>AI HUMAN for Android</b><span>Get the app on your Android phone</span></div><a className="btn apk-download-button" href="https://github.com/NatiApo/AI-HUMAN-ASSISTANT/releases/latest/download/ai-human.apk" download><span aria-hidden="true">↓</span> Download APK</a></div><AuthScreen t={makeT('en')} config={config} onDone={async () => { await loadSession(); }} /><Toasts items={toasts} /></>;
  if (!prefs) return <div className="boot"><div className="spinner" /></div>;
  if (!prefs.welcome_done) return <><Welcome t={t} prefs={prefs} onStart={(p) => savePrefs(p)} /><Toasts items={toasts} /></>;

  const nav = [['chat', t('newChat'), newConversation], ['history', t('history')], ['projects', t('projects')], ['documents', t('documents')], ['memory', t('memory')], ['reminders', t('reminders')], ['settings', t('settings')]];
  const title = { chat: conv.title || assistantName(prefs), history: t('history'), projects: t('projects'), documents: t('documents'), memory: t('memory'), reminders: t('reminders'), settings: t('settings') }[view];

  return (
    <div className={'app' + (menu ? ' menu-open' : '')}>
      <aside className="side">
        <div className="brand"><span className="logo-mark" /><b>AI HUMAN</b></div>
        <nav>{nav.map(([k, label, fn]) => <button key={k} className={view === k && !(k === 'chat' && false) ? 'on' : ''} onClick={() => { if (fn) fn(); else { setView(k); setMenu(false); } }}><Icon n={k} />{label}</button>)}</nav>
        <div className="side-foot"><div className="me"><span className="av">{user.name?.[0]?.toUpperCase()}</span><span><b>{user.name}</b><small>{user.role === 'admin' ? 'Owner' : 'Member'}</small></span></div><button className="link-btn" onClick={logout}>{t('signOut')}</button></div>
      </aside>
      <div className="scrim" onClick={() => setMenu(false)} />
      <div className="main">
        <header className="topbar">
          <button className="icon-btn burger" onClick={() => setMenu(true)} aria-label="Menu">☰</button>
          <h2 className="top-title">{title}</h2>
          <a className="apk-top-link" href="https://github.com/NatiApo/AI-HUMAN-ASSISTANT/releases/latest/download/ai-human.apk" download>↓ Download APK</a>
          <div className="grow" />
          <select className="mini-select" value={prefs.language} onChange={(e) => savePrefs({ language: e.target.value, voice: '' })} aria-label="Language">{ALL_LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <div className="seg mini">{['female', 'male'].map((g) => <button key={g} className={prefs.avatar === g ? 'on' : ''} onClick={() => savePrefs({ avatar: g, voice: '' })}>{t(g)}</button>)}</div>
          <span className={'conn' + (online ? ' on' : '')}><i />{online ? t('online') : t('offline')}</span>
        </header>
        <div className="content">
          <div style={{ display: view === 'chat' ? 'block' : 'none', height: '100%' }}>
            <ChatView t={t} prefs={prefs} savePrefs={savePrefs} config={config} speaker={speaker} conv={conv} setConv={setConv} attached={attached} setAttached={setAttached} toast={toast} onNew={newConversation} />
          </div>
          {view === 'history' && <HistoryView t={t} openConversation={openConversation} toast={toast} />}
          {view === 'projects' && <BuildView config={config} toast={toast} />}
          {view === 'documents' && <DocumentsView t={t} toast={toast} askAbout={askAbout} />}
          {view === 'memory' && <MemoryView t={t} toast={toast} />}
          {view === 'reminders' && <RemindersView t={t} toast={toast} />}
          {view === 'settings' && <SettingsView t={t} prefs={prefs} savePrefs={savePrefs} speaker={speaker} config={config} user={user} toast={toast} logout={logout} />}
        </div>
      </div>
      <Toasts items={toasts} />
    </div>
  );
}

const Toasts = ({ items }) => <div className="toasts" role="status" aria-live="polite">{items.map((x) => <div key={x.id} className="toast">{x.msg}</div>)}</div>;
