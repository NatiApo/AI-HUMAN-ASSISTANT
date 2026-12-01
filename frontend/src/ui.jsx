import { useCallback, useEffect, useState } from 'react';

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'sheet' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close">✕</button></div>
        {children}
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }) {
  return (
    <label className="toggle">
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} /><i />
    </label>
  );
}

/** Loads data when the screen opens; reload() refreshes it. */
export function useLoad(fn, deps = []) {
  const [data, setData] = useState(null); const [error, setError] = useState('');
  const reload = useCallback(() => fn().then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)), deps); // eslint-disable-line
  useEffect(() => { reload(); }, [reload]);
  return [data, reload, error];
}

export const Page = ({ title, sub, actions, children }) => (
  <div className="page">
    <header className="page-head"><div><h1>{title}</h1>{sub && <p className="muted">{sub}</p>}</div><div className="page-actions">{actions}</div></header>
    {children}
  </div>
);
export const Empty = ({ icon = '✨', title, text }) => <div className="empty"><div className="empty-ico">{icon}</div><b>{title}</b>{text && <p className="muted">{text}</p>}</div>;
