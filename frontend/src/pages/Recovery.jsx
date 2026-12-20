import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { useApi } from '../services/hooks.js';
import { api } from '../services/api.js';
import { Card, ConnBadge, EmptyState, ErrorBox, Field, Loader, Modal, PageHeader, StatusBadge, useToast } from '../components/ui.jsx';
import { fmtDate, timeAgo } from '../services/util.js';

export default function Recovery({ mode }) {
  const { data, error, loading, reload, reloadLoud } = useApi('/devices', { interval: 15000 });
  const toast = useToast(); const [target, setTarget] = useState(null); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const run = async (fn, ok) => { setBusy(true); try { await fn(); toast.success(ok); setTarget(null); setNote(''); reload(); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  if (loading && !data) return <Loader />;
  const list = data || [];

  if (mode === 'recovered') {
    const rec = list.filter((d) => d.status === 'recovered');
    return (
      <div className="stack">
        <PageHeader title="Recovered Devices" subtitle="Laptops you marked as recovered." />
        <ErrorBox error={error} retry={reloadLoud} />
        {rec.length === 0 ? <Card><EmptyState icon={CheckCircle2} title="No recovered laptops">When you get a lost laptop back, mark it as recovered from the Lost Laptop page.</EmptyState></Card> : rec.map((d) => (
          <Card key={d.id}><div className="card-head"><div><Link to={`/devices/${d.id}`}><h3 style={{ margin: 0 }}>{d.nickname}</h3></Link><div className="small muted">{d.brand} {d.model} · lost {fmtDate(d.lost_at)} · recovered {fmtDate(d.recovered_at)}</div></div><span className="badge ok">RECOVERED</span></div>
            <button className="btn btn-sm" onClick={() => run(() => api.post(`/devices/${d.id}/reset-status`), 'Returned to normal')}>Return to normal status</button></Card>))}
      </div>
    );
  }
  const lost = list.filter((d) => d.status === 'missing'), ok = list.filter((d) => d.status !== 'missing' && !d.is_demo);
  return (
    <div className="stack">
      <PageHeader title="Lost Laptop" subtitle="Mark a laptop as lost to get an alert for every valid new report or detection." />
      <ErrorBox error={error} retry={reloadLoud} />
      <h2>Currently lost</h2>
      {lost.length === 0 ? <Card><EmptyState icon={ShieldAlert} title="No laptops marked as lost">Good. Mark a laptop as lost below if it goes missing.</EmptyState></Card> : lost.map((d) => (
        <Card key={d.id}>
          <div className="card-head"><div><Link to={`/devices/${d.id}`}><h3 style={{ margin: 0 }}>{d.nickname}</h3></Link><div className="small muted">Lost {timeAgo(d.lost_at)}{d.lost_note ? ` · ${d.lost_note}` : ''}</div></div><div className="row gap-s"><StatusBadge status={d.tracking.status} /><ConnBadge connection={d.tracking.connection} /></div></div>
          <p className="small muted">{d.latest_location ? `Last verified report ${timeAgo(d.latest_location.recorded_at)}.` : 'No location report yet.'}</p>
          <div className="row"><Link className="btn btn-sm btn-primary" to="/tracking">Open Live Tracking</Link><Link className="btn btn-sm" to="/sound" onClick={() => sessionStorage.setItem('lg_device', d.id)}>Sound Finder</Link><button className="btn btn-sm" onClick={() => run(() => api.post(`/devices/${d.id}/mark-recovered`), 'Marked as recovered')}>Mark recovered</button></div>
        </Card>))}
      <h2>Report a laptop as lost</h2>
      {ok.length === 0 ? <p className="muted">No other laptops registered.</p> : <div className="grid cols-auto">{ok.map((d) => <Card key={d.id}><h3>{d.nickname}</h3><p className="small muted">{d.brand} {d.model}</p><button className="btn btn-danger btn-sm" onClick={() => setTarget(d)}>Mark as lost</button></Card>)}</div>}
      {target && <Modal title={`Mark ${target.nickname} as lost`} onClose={() => setTarget(null)}><Field label="Note (optional)"><textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field><div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => setTarget(null)}>Cancel</button><button className="btn btn-danger solid" disabled={busy} onClick={() => run(() => api.post(`/devices/${target.id}/mark-lost`, { note }), 'Marked as lost')}>Mark lost</button></div></Modal>}
    </div>
  );
}
