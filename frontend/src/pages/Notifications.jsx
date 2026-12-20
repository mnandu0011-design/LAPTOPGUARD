import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellOff } from 'lucide-react';
import { useApi } from '../services/hooks.js';
import { api } from '../services/api.js';
import { Card, EmptyState, ErrorBox, Loader, PageHeader, useToast } from '../components/ui.jsx';
import { timeAgo } from '../services/util.js';

export default function Notifications() {
  const { data, error, loading, reload, reloadLoud } = useApi('/notifications', { interval: 20000 });
  const toast = useToast(); const [tab, setTab] = useState('all');
  if (loading && !data) return <Loader />;
  const items = [...(data?.notifications || []).map((n) => ({ ...n, kind: 'note', title: n.title, body: n.body })), ...(data?.alerts || []).map((a) => ({ ...a, kind: 'alert', title: a.device_name ? `Alert: ${a.device_name}` : 'Alert', body: a.message }))]
    .filter((i) => tab === 'all' || (tab === 'unread' ? !i.read_at : i.kind === 'alert')).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const mark = async (i) => { if (i.read_at) return; try { await api.post(i.kind === 'alert' ? `/alerts/${i.id}/read` : `/notifications/${i.id}/read`); reload(); } catch (e) { toast.error(e.message); } };
  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      <PageHeader title="Notifications" subtitle={`${data?.unread || 0} unread`} actions={<button className="btn" disabled={!data?.unread} onClick={async () => { try { await api.post('/notifications/read-all'); reload(); } catch (e) { toast.error(e.message); } }}>Mark all as read</button>} />
      <ErrorBox error={error} retry={reloadLoud} />
      <div className="tabs">{[['all', 'All'], ['unread', 'Unread'], ['alerts', 'Device alerts']].map(([k, l]) => <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      <Card>
        {items.length === 0 ? <EmptyState icon={BellOff} title="Nothing here">Alerts appear when a lost laptop reports, a detector sees a laptop, or a sound command fails.</EmptyState> : items.map((i) => (
          <div key={`${i.kind}${i.id}`} className={`list-row ${i.read_at ? '' : 'unread'}`} onClick={() => mark(i)} style={{ cursor: i.read_at ? 'default' : 'pointer' }}>
            <Bell size={18} color={i.kind === 'alert' ? '#FFBF69' : '#00D6A0'} style={{ flex: 'none', marginTop: 3 }} />
            <div className="grow"><strong>{i.title}</strong><div className="small muted">{i.body}</div>{i.device_id && <Link className="small" to={`/devices/${i.device_id}`} onClick={(e) => e.stopPropagation()}>Open device</Link>}</div>
            <span className="small muted">{timeAgo(i.created_at)}</span>
          </div>))}
      </Card>
    </div>
  );
}
