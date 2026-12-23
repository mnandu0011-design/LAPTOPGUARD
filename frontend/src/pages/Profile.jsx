import { useState } from 'react';
import { Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, ApiError } from '../services/api.js';
import { Card, Field, PageHeader, useToast } from '../components/ui.jsx';
import { fmtDate } from '../services/util.js';

export default function Profile() {
  const { user, refresh } = useAuth(); const toast = useToast();
  const [v, setV] = useState({ display_name: user.display_name, phone: user.phone || '', organization: user.organization || '', notify_in_app: !!user.notify_in_app });
  const [fe, setFe] = useState({}); const [busy, setBusy] = useState(false);
  const save = async (e) => { e.preventDefault(); setBusy(true); setFe({}); try { await api.patch('/profile', v); await refresh(); toast.success('Profile saved'); } catch (x) { if (x instanceof ApiError) { setFe(x.fieldErrors()); toast.error(x.message); } } finally { setBusy(false); } };
  return (
    <div className="stack" style={{ maxWidth: 720 }}>
      <PageHeader title="User Profile" subtitle="Your account details." />
      <Card>
        <form className="stack" onSubmit={save} noValidate>
          <div className="form-grid">
            <Field label="Name" error={fe.display_name}><input value={v.display_name} onChange={(e) => setV({ ...v, display_name: e.target.value })} required /></Field>
            <Field label="Email" hint="Email cannot be changed in the local build."><input value={user.email} disabled /></Field>
            <Field label="Phone (optional)" error={fe.phone}><input value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>
            <Field label="Organization (optional)" error={fe.organization}><input value={v.organization} onChange={(e) => setV({ ...v, organization: e.target.value })} /></Field>
          </div>
          <label className="check"><span className="switch"><input type="checkbox" checked={v.notify_in_app} onChange={(e) => setV({ ...v, notify_in_app: e.target.checked })} /><i /></span><span>Create in-app notifications</span></label>
          <div><button className="btn btn-primary" disabled={busy}><Save size={16} />Save profile</button></div>
        </form>
      </Card>
      <Card><dl className="kv"><dt>Member since</dt><dd>{fmtDate(user.created_at)}</dd><dt>Last login</dt><dd>{fmtDate(user.last_login_at)}</dd></dl></Card>
    </div>
  );
}
