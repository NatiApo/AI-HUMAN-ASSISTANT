import { useCallback, useEffect, useRef, useState } from 'react';
import Avatar from './Avatar.jsx';
import Waveform from './Waveform.jsx';
import Markdown from './Markdown.jsx';
import { api, streamChat, uploadFile, download } from './api.js';
import { detectLang } from './speech.js';
import { useVoice } from './useVoice.js';

export const assistantName = (prefs) => prefs.assistant_name || (prefs.avatar === 'male' ? 'Dawit' : 'Liya');
const VOICE_ERRORS = {
  blocked: 'The microphone is blocked. Click the lock icon in the address bar and allow the microphone.',
  unsupported: 'This browser cannot listen. Use Chrome or Edge, or type your message.',
  network: 'Voice recognition needs an internet connection.',
  lang: 'Listening is not available for this language in this browser. You can type instead.'
};
const IDEAS = ['Plan my day', 'Help me write a polite message', 'Explain something in simple words', 'Create a Word report about my business'];
const EXPORTS = ['docx', 'pdf', 'pptx', 'xlsx', 'csv', 'txt', 'md'];

export default function ChatView({ t, prefs, savePrefs, config, speaker, conv, setConv, attached, setAttached, toast, onNew }) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [web, setWeb] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [caption, setCaption] = useState('');
  const [note, setNote] = useState('');
  const [greetKey, setGreetKey] = useState(0);
  const busyRef = useRef(false); const abortRef = useRef(null); const ttsBuf = useRef(''); const endRef = useRef(null);
  const convRef = useRef(conv); convRef.current = conv;
  const sendRef = useRef(null); const voiceRef = useRef(null); const modeRef = useRef('idle');
  const fileRef = useRef(null);
  const name = assistantName(prefs);

  useEffect(() => speaker.onChange(() => { setSpeaking(speaker.speaking); setCaption(speaker.cur?.text || ''); }), [speaker]);
  useEffect(() => { speaker.onIdle = () => { setCaption(''); if (!busyRef.current) voiceRef.current?.resume(); }; return () => { speaker.onIdle = null; }; }, [speaker]);

  const voice = useVoice({ lang: prefs.language, live: prefs.continuous, interrupt: prefs.interrupt, speaker, onFinal: (txt) => sendRef.current?.(txt, true) });
  voiceRef.current = voice;
  useEffect(() => { if (voice.error) { toast(VOICE_ERRORS[voice.error] || 'The microphone had a problem: ' + voice.error); } }, [voice.error]); // eslint-disable-line

  const mode = speaking ? 'speaking' : voice.listening ? 'listening' : busy ? 'thinking' : 'idle';
  modeRef.current = mode;
  const label = { idle: t('ready'), listening: t('listening'), thinking: t('thinking'), speaking: t('speaking') }[mode];

  const speakOpts = (lang) => ({ lang, voice: prefs.voice, rate: prefs.speech_rate, volume: prefs.volume, gender: prefs.avatar });
  const say = useCallback((text) => {
    if (prefs.muted) return;
    const lang = detectLang(text, prefs.language);
    if (!speaker.canSpeak(lang)) { setNote(`No ${lang === 'am' ? 'Amharic' : lang === 'om' ? 'Afaan Oromoo' : 'matching'} voice was found in this browser, so I am showing text only.`); return; }
    setNote(''); speaker.enqueue(text, speakOpts(lang));
  }, [prefs, speaker]); // eslint-disable-line

  const feedTts = (delta) => {
    ttsBuf.current += delta;
    const re = /[.!?።፧؟]["')\]]?\s|\n/g; let cut = -1; let m;
    while ((m = re.exec(ttsBuf.current)) !== null) cut = m.index + m[0].length;
    if (cut > 0 && ttsBuf.current.slice(0, cut).trim().length >= 15) { const part = ttsBuf.current.slice(0, cut); ttsBuf.current = ttsBuf.current.slice(cut); say(part); }
  };

  const patchLast = (fn) => setConv((c) => { const ms = [...c.messages]; ms[ms.length - 1] = fn(ms[ms.length - 1]); return { ...c, messages: ms }; });

  const send = useCallback(async (text) => {
    text = String(text || '').trim();
    if (!text || busyRef.current) return;
    busyRef.current = true; setBusy(true); speaker.cancel(); ttsBuf.current = ''; setNote('');
    const files = attached; setAttached([]); setInput('');
    setConv((c) => ({ ...c, title: c.title || text.slice(0, 60), messages: [...c.messages, { id: 'u' + Date.now(), role: 'user', content: text, files }, { id: 'a' + Date.now(), role: 'assistant', content: '', streaming: true }] }));
    const ac = new AbortController(); abortRef.current = ac; let full = '';
    await streamChat({ message: text, conversationId: convRef.current.id, fileIds: files.map((f) => f.id), web, tzOffset: new Date().getTimezoneOffset() }, {
      signal: ac.signal,
      onMeta: (m) => setConv((c) => ({ ...c, id: m.conversationId })),
      onDelta: (d) => { full += d; feedTts(d); patchLast((m) => ({ ...m, content: full })); },
      onDone: (d) => { const rest = ttsBuf.current; ttsBuf.current = ''; if (rest.trim()) say(rest); patchLast((m) => ({ ...m, id: d.messageId, content: d.reply, streaming: false, sources: d.sources, suggestions: { memory: d.memory, reminder: d.reminder } })); },
      onError: (msg) => { toast(msg); patchLast((m) => ({ ...m, streaming: false, error: msg })); }
    });
    patchLast((m) => (m.streaming ? { ...m, streaming: false } : m));
    busyRef.current = false; setBusy(false);
    if (!speaker.speaking && !speaker.cur) voiceRef.current?.resume();
  }, [attached, web, say, speaker, setAttached, setConv]); // eslint-disable-line
  sendRef.current = send;

  const stop = () => { abortRef.current?.abort(); speaker.cancel(); };
  const toggleMic = () => { if (voice.listening || voice.active()) voice.stop(); else { speaker.cancel(); voice.start(); } };
  const toggleLive = () => { const on = !prefs.continuous; savePrefs({ continuous: on }); if (on) setTimeout(() => { speaker.cancel(); voiceRef.current?.start(); }, 50); else voice.stop(); };

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [conv.messages.length, conv.messages[conv.messages.length - 1]?.content]);

  const modeGet = useCallback((n) => {
    const m = modeRef.current;
    if (m === 'listening') return voiceRef.current?.bars(n) || null;
    if (m === 'speaking') { const sh = speaker.getMouth(); const o = sh ? sh.open : 0; const now = performance.now(); return Array.from({ length: n }, (_, i) => Math.min(1, o * (0.55 + 0.45 * Math.abs(Math.sin(now / 150 + i * 0.7))) + 0.06)); }
    return null;
  }, [speaker]);

  const attach = async (file) => {
    if (!file) return;
    try { const f = await uploadFile(file); setAttached((a) => [...a, { id: f.id, name: f.name }]); toast(`Attached ${f.name}`); } catch (e) { toast(e.message); }
  };
  const copy = (txt) => navigator.clipboard?.writeText(txt).then(() => toast('Copied'), () => toast('Copy is not available'));
  const clearSuggestion = (id, key) => setConv((c) => ({ ...c, messages: c.messages.map((m) => (m.id === id ? { ...m, suggestions: { ...m.suggestions, [key]: null } } : m)) }));
  const saveMemory = async (m) => { try { await api('/memories', { method: 'POST', body: { content: m.suggestions.memory } }); toast('Saved to memory'); } catch (e) { toast(e.message); } clearSuggestion(m.id, 'memory'); };
  const saveReminder = async (m) => { try { await api('/reminders', { method: 'POST', body: { title: m.suggestions.reminder.title, due_at: m.suggestions.reminder.dueAt } }); toast('Reminder added'); } catch (e) { toast(e.message); } clearSuggestion(m.id, 'reminder'); };
  const doExport = async (m, kind) => { try { const w = await download('/documents/export', { method: 'POST', body: { kind, title: conv.title || 'Answer', content: m.content }, fallbackName: 'answer.' + kind }); if (w) toast(w); } catch (e) { toast(e.message); } };

  return (
    <div className={'chat' + (prefs.compact ? ' compact' : '')}>
      <section className="stage">
        <div className="stage-card">
          <div className="avatar-wrap"><Avatar gender={prefs.avatar} mode={mode} speaker={speaker} greetKey={greetKey} onClick={() => { setGreetKey((k) => k + 1); say(t('greet')); }} /></div>
          <div className="stage-name">{name}</div>
          <div className={'status ' + mode}><i />{label}</div>
          <Waveform getBars={modeGet} mode={mode} />
          <div className="caption" aria-live="polite">{voice.interim || caption || note || (prefs.continuous ? 'Live conversation is on. Just talk.' : 'Press the microphone, or type below.')}</div>
          <div className="stage-controls">
            <button className={'orb mic' + (voice.listening ? ' on' : '')} onClick={toggleMic} title="Talk" aria-label="Talk"><svg viewBox="0 0 24 24"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V22h2v-3.08A7 7 0 0 0 19 12z" /></svg></button>
            <button className={'pill-btn' + (prefs.continuous ? ' on' : '')} onClick={toggleLive}>{t('live')}</button>
            <button className={'pill-btn' + (prefs.muted ? ' on' : '')} onClick={() => { savePrefs({ muted: !prefs.muted }); if (!prefs.muted) speaker.cancel(); }}>{prefs.muted ? t('unmute') : t('mute')}</button>
            {(busy || speaking) && <button className="pill-btn danger" onClick={stop}>{t('stop')}</button>}
          </div>
        </div>
      </section>

      <section className="convo">
        <div className="messages">
          {conv.messages.length === 0 && (
            <div className="empty-chat">
              <h2>{t('greet')}</h2>
              <p className="muted">{t('tryAsking')}:</p>
              <div className="chips">{IDEAS.map((x) => <button key={x} className="chip" onClick={() => send(x)}>{x}</button>)}</div>
            </div>
          )}
          {conv.messages.map((m) => (
            <div key={m.id} className={'msg ' + m.role}>
              {m.role === 'user' ? <div className="bubble">{m.content}{m.files?.length > 0 && <div className="filechips">{m.files.map((f) => <span key={f.id} className="fchip">📄 {f.name}</span>)}</div>}</div> : (
                <div className="bubble">
                  {m.content ? <Markdown text={m.content} /> : m.error ? <p className="error-text">{m.error}</p> : <span className="dots"><i /><i /><i /></span>}
                  {m.streaming && m.content && <span className="cursor" />}
                  {m.sources?.length > 0 && <div className="sources"><b>Sources</b>{m.sources.map((s, i) => <a key={i} href={s.url} target="_blank" rel="noopener noreferrer">[{i + 1}] {s.title}</a>)}</div>}
                  {m.suggestions?.memory && <div className="suggest"><span>🧠 {t('saveMemory')} <q>{m.suggestions.memory}</q></span><button className="btn sm" onClick={() => saveMemory(m)}>{t('yes')}</button><button className="btn sm ghost" onClick={() => clearSuggestion(m.id, 'memory')}>{t('no')}</button></div>}
                  {m.suggestions?.reminder && <div className="suggest"><span>⏰ {t('addReminder')} <q>{m.suggestions.reminder.title}</q> · {new Date(m.suggestions.reminder.dueAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span><button className="btn sm" onClick={() => saveReminder(m)}>{t('yes')}</button><button className="btn sm ghost" onClick={() => clearSuggestion(m.id, 'reminder')}>{t('no')}</button></div>}
                  {!m.streaming && m.content && (
                    <div className="actions">
                      <button onClick={() => copy(m.content)}>{t('copy')}</button>
                      <button onClick={() => { speaker.cancel(); say(m.content); }}>▶ Listen</button>
                      <select value="" onChange={(e) => e.target.value && doExport(m, e.target.value)} aria-label="Export"><option value="">⬇ Export as…</option>{EXPORTS.map((k) => <option key={k} value={k}>{k.toUpperCase()}</option>)}</select>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          {attached.length > 0 && <div className="filechips">{attached.map((f) => <span key={f.id} className="fchip">📄 {f.name}<button type="button" onClick={() => setAttached((a) => a.filter((x) => x.id !== f.id))} aria-label="Remove">×</button></span>)}</div>}
          <div className="crow">
            <button type="button" className="icon-btn" title={t('attach')} onClick={() => fileRef.current.click()}>📎</button>
            {config.webSearch && <button type="button" className={'icon-btn' + (web ? ' on' : '')} title={t('web')} onClick={() => setWeb(!web)}>🌐</button>}
            <textarea rows={1} value={input} placeholder={t('typeMessage')} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); } }} />
            <button className="btn send" disabled={busy || !input.trim()}>{t('send')}</button>
          </div>
          <input ref={fileRef} type="file" hidden accept=".pdf,.docx,.xlsx,.pptx,.txt,.md,.csv,.json,.html,.js,.py,.sql,.xml,.yaml,.yml,.log" onChange={(e) => { attach(e.target.files[0]); e.target.value = ''; }} />
        </form>
      </section>
    </div>
  );
}
