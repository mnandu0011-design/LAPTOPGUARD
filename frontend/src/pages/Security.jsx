import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useApi } from '../services/hooks.js';
import { api, ApiError } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Card, Confirm, EmptyState, ErrorBox, Field, Notice, PageHeader, useToast } from '../components/ui.jsx';
import { fmtDate, timeAgo } from '../services/util.js';

export default function Security() {
  const toast = useToast(); const nav = useNavigate(); const { clear } = useAuth();
  const agents = useApi('/agents'); const audit = useApi('/audit');
  const [pw, setPw] = useState({ current_password: '', new_password: '' }); const [fe, setFe] = useState({}); const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false); const [delPw, setDelPw] = useState(''); const [delErr, setDelErr] = useState('');
  const changePw = async (e) => { e.preventDefault(); setBusy(true); setFe({}); try { await api.post('/profile/change-password', pw); toast.success('Password changed'); setPw({ current_password: '', new_password: '' }); audit.reload(); } catch (x) { if (x instanceof ApiError) { setFe({ ...x.fieldErrors(), ...(x.code === 'WRONG_PASSWORD' ? { current_password: x.message } : {}) }); } } finally { setBusy(false); } };
  const act = async (fn, ok) => { try { await fn(); toast.success(ok); agents.reload(); audit.reload(); } catch (e) { toast.error(e.message); } };
  return (
    <div className="stack">
      <PageHeader title="Security Settings" subtitle="Passwords, agent access and account activity." />
      <div className="grid cols-2">
        <Card>
          <h2><Lock size={18} />Change password</h2>
          <form className="stack" onSubmit={changePw} noValidate>
            <Field label="Current password" error={fe.current_password}><input type="password" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} required /></Field>
            <Field label="New password" error={fe.new_password} hint="At least 8 characters with a letter and a number."><input type="password" autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} required /></Field>
            <div><button className="btn btn-primary" disabled={busy}>Update password</button></div>
          </form>
        </Card>
        <Card>
          <h2>Privacy summary</h2>
          <ul className="muted" style={{ paddingLeft: 18, margin: 0 }}>
            <li>Passwords are stored as bcrypt hashes.</li><li>Agent and detector tokens are stored only as hashes.</li><li>Location is collected only after you pair an agent and consent.</li>
            <li>Location history older than the retention period (90 days by default) is deleted automatically.</li><li>Detectors never learn who owns a laptop.</li>
          </ul>
        </Card>
      </div>
      <Card>
        <h2>Laptop agents</h2><ErrorBox error={agents.error} />
        {!agents.data?.length ? <EmptyState title="No agents">Agents appear after you pair one from a device page.</EmptyState> : agents.data.map((a) => (
          <div className="list-row" key={a.id}><div className="grow"><strong>{a.device_name}</strong><div className="small muted">{a.platform} · consent {fmtDate(a.consent_given_at)} · last seen {timeAgo(a.last_seen_at)}</div></div>
            {a.revoked_at ? <span className="badge revoked">REVOKED</span> : <div className="row gap-s">{a.tracking_paused && <span className="badge warn">PAUSED</span>}<button className="btn btn-sm" onClick={() => act(() => api.patch(`/agents/${a.id}`, { paused: !a.tracking_paused }), a.tracking_paused ? 'Tracking resumed' : 'Tracking paused')}>{a.tracking_paused ? 'Resume' : 'Pause'}</button><button className="btn btn-sm btn-danger" onClick={() => act(() => api.del(`/agents/${a.id}`), 'Agent revoked')}>Revoke</button></div>}</div>))}
      </Card>
      <Card className="flush"><div style={{ padding: '16px 18px 0' }}><h2>Recent account activity</h2></div>
        {!audit.data?.length ? <p className="muted" style={{ padding: 18 }}>No activity yet.</p> : <div className="table-wrap"><table><thead><tr><th>When</th><th>Action</th><th>Detail</th></tr></thead><tbody>{audit.data.map((r) => <tr key={r.id}><td>{fmtDate(r.created_at)}</td><td className="mono">{r.action}</td><td className="muted">{r.detail || ''}</td></tr>)}</tbody></table></div>}
      </Card>
      <Card><h2>Delete account</h2><p className="muted">Permanently deletes your account, laptops, history and tokens.</p><button className="btn btn-danger" onClick={() => setDel(true)}>Delete my account</button></Card>
      {del && <Confirm title="Delete account?" danger confirmLabel="Delete everything" onClose={() => setDel(false)} onConfirm={async () => { try { await api.post('/profile/delete-account', { password: delPw }); clear(); nav('/'); } catch (e) { setDelErr(e.message); } }}>
        <Field label="Confirm with your password" error={delErr}><input type="password" value={delPw} onChange={(e) => setDelPw(e.target.value)} /></Field></Confirm>}
    </div>
  );
}
