import { useState } from 'react';
import Avatar from './Avatar.jsx';
import { api, session } from './api.js';
import { ALL_LANGS, UI_LANGS } from './i18n.js';

export function AuthScreen({ t, config, onDone }) {
  const [mode, setMode] = useState('login'); const [f, setF] = useState({ name: '', email: '', password: '', code: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await api(mode === 'login' ? '/auth/login' : '/auth/register', { method: 'POST', body: f });
      session.set(r.token); await onDone(mode === 'register');
    } catch (er) { setErr(er.message); }
    setBusy(false);
  };
  return (
    <div className="auth">
      <div className="auth-hero">
        <div className="auth-avatar"><Avatar gender="female" mode="idle" /></div>
        <h1>AI HUMAN</h1>
        <p>A personal assistant you can see, talk to and trust. In English, አማርኛ and Afaan Oromoo.</p>
      </div>
      <form className="auth-card" onSubmit={submit}>
        <div className="seg"><button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>{t('signIn')}</button><button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>{t('createAccount')}</button></div>
        {mode === 'register' && <label>{t('yourName')}<input value={f.name} onChange={set('name')} autoComplete="name" required maxLength={120} /></label>}
        <label>{t('email')}<input type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></label>
        <label>{t('password')}<input type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 8 : 1} /></label>
        {mode === 'register' && config?.registrationCode && <label>{t('code')}<input value={f.code} onChange={set('code')} autoComplete="off" /></label>}
        {mode === 'register' && <p className="muted small">At least 8 characters. The first account created on a new server becomes the owner.</p>}
        {err && <p className="error-text" role="alert">{err}</p>}
        <button className="btn big" disabled={busy}>{busy ? '…' : mode === 'login' ? t('signIn') : t('createAccount')}</button>
      </form>
    </div>
  );
}

export function Welcome({ t, prefs, onStart }) {
  const [avatar, setAvatar] = useState(prefs.avatar || 'female'); const [lang, setLang] = useState(prefs.language || 'en'); const [ui, setUi] = useState(prefs.ui_lang || 'en'); const [name, setName] = useState('');
  return (
    <div className="welcome">
      <div className="welcome-card">
        <h1>{t('welcomeTitle')}</h1>
        <p className="muted">{t('welcomeSub')}</p>
        <div className="pick">
          {['female', 'male'].map((g) => (
            <button key={g} className={'pick-card' + (avatar === g ? ' on' : '')} onClick={() => setAvatar(g)}>
              <div className="pick-avatar"><Avatar gender={g} mode={avatar === g ? 'listening' : 'idle'} /></div><b>{t(g)}</b>
            </button>))}
        </div>
        <div className="form-row">
          <label>Interface<select value={ui} onChange={(e) => setUi(e.target.value)}>{UI_LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>{t('language')}<select value={lang} onChange={(e) => setLang(e.target.value)}>{ALL_LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        </div>
        <label>Name your assistant (optional)<input value={name} onChange={(e) => setName(e.target.value)} placeholder={avatar === 'male' ? 'Dawit' : 'Liya'} maxLength={60} /></label>
        <button className="btn big" onClick={() => onStart({ avatar, language: lang, ui_lang: ui, assistant_name: name.trim(), welcome_done: true })}>{t('start')}</button>
      </div>
    </div>
  );
}
