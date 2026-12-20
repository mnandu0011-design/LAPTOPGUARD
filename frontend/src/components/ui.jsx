import { createContext, useCallback, useContext, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Inbox } from 'lucide-react';

export function Loader({ label = 'Loading…' }) {
  return <div className="loader" role="status" aria-live="polite"><div className="spinner" /><span>{label}</span></div>;
}
export function Skeleton({ h = 90 }) { return <div className="skeleton" style={{ height: h }} aria-hidden="true" />; }
export function Card({ children, className = '', ...p }) { return <section className={`card ${className}`} {...p}>{children}</section>; }
export function PageHeader({ title, subtitle, actions }) {
  return <div className="page-head"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{actions && <div className="row">{actions}</div>}</div>;
}
export function ErrorBox({ error, retry }) {
  if (!error) return null;
  return <div className="notice error" role="alert"><AlertTriangle size={18} /><div className="grow"><strong>{error.code === 'NETWORK' ? 'Server unreachable' : 'Something went wrong'}</strong><div>{error.message}</div></div>{retry && <button className="btn btn-sm" onClick={retry}>Retry</button>}</div>;
}
export function Notice({ kind = '', icon, children }) {
  const I = icon || (kind === 'warn' ? AlertTriangle : kind === 'ok' ? CheckCircle2 : Info);
  return <div className={`notice ${kind}`}><I size={18} /><div className="grow">{children}</div></div>;
}
export function EmptyState({ icon: I = Inbox, title, children, action }) {
  return <div className="empty"><I size={38} /><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}
export function Field({ label, error, hint, children }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}{error && <em className="err" role="alert">{error}</em>}</label>;
}

const STATUS_LABEL = { LIVE: 'LIVE', LAST_SEEN: 'LAST SEEN', NO_LOCATION: 'NO LOCATION', DEMO: 'DEMO' };
export function StatusBadge({ status }) {
  return <span className={`badge ${status.toLowerCase()}`}>{status === 'LIVE' && <i className="dot" />}{STATUS_LABEL[status] || status}</span>;
}
const CONN_LABEL = { ONLINE: 'AGENT ONLINE', OFFLINE: 'OFFLINE', NOT_PAIRED: 'NO AGENT', REVOKED: 'AGENT REVOKED', DEVICE_OFFLINE: 'DEVICE OFFLINE', AGENT_NOT_CONNECTED: 'AGENT NOT CONNECTED' };
export function ConnBadge({ connection }) { return <span className={`badge ${connection === 'ONLINE' ? 'online' : connection === 'REVOKED' ? 'revoked' : 'offline'}`}>{CONN_LABEL[connection] || connection}</span>; }
export function DeviceStateBadge({ status }) {
  if (status === 'missing') return <span className="badge danger">LOST</span>;
  if (status === 'recovered') return <span className="badge ok">RECOVERED</span>;
  return <span className="badge neutral">NORMAL</span>;
}

export function Modal({ title, children, onClose }) {
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal stack"><h2>{title}</h2>{children}</div>
    </div>
  );
}
export function Confirm({ title, children, confirmLabel = 'Confirm', danger, busy, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="muted">{children}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className={`btn ${danger ? 'btn-danger solid' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
      </div>
    </Modal>
  );
}

const ToastCtx = createContext({ success() {}, error() {} });
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [list, setList] = useState([]);
  const push = useCallback((kind, msg) => {
    const id = Math.random().toString(36).slice(2);
    setList((l) => [...l, { id, kind, msg }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), kind === 'error' ? 6500 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={{ success: (m) => push('ok', m), error: (m) => push('error', m) }}>
      {children}
      <div className="toasts" aria-live="polite">{list.map((t) => <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : ''}`}>{t.msg}</div>)}</div>
    </ToastCtx.Provider>
  );
}
