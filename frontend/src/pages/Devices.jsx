import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Laptop, Pencil, Plus, FlaskConical } from 'lucide-react';
import { useApi } from '../services/hooks.js';
import { api } from '../services/api.js';
import { Card, ConnBadge, DeviceStateBadge, EmptyState, ErrorBox, PageHeader, Skeleton, StatusBadge, useToast, VerifyBadge, VerifyFilter, byVerification } from '../components/ui.jsx';
import { fmtCoord, timeAgo } from '../services/util.js';

export default function Devices() {
  const { data, error, loading, reloadLoud } = useApi('/devices', { interval: 20000 });
  const toast = useToast(); const nav = useNavigate(); const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('ALL');
  const addDemo = async () => { setBusy(true); try { const d = await api.post('/devices/demo'); toast.success('Demo laptop added (labelled DEMO)'); nav(`/devices/${d.id}`); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  return (
    <div className="stack">
      <PageHeader title="My Devices" subtitle="Laptops registered to your account."
        actions={<><button className="btn" onClick={addDemo} disabled={busy}><FlaskConical size={16} />Add DEMO laptop</button><Link to="/devices/new" className="btn btn-primary"><Plus size={16} />Add laptop</Link></>} />
      <ErrorBox error={error} retry={reloadLoud} />
      {data?.length > 0 && <VerifyFilter value={filter} onChange={setFilter} devices={data} />}
      {data?.length > 0 && !byVerification(data, filter).length && <p className="muted">No laptops with this status.</p>}
      {loading && !data ? <div className="grid cols-auto">{[1, 2, 3].map((i) => <Skeleton key={i} h={190} />)}</div>
        : data?.length === 0 ? <Card><EmptyState icon={Laptop} title="No laptops yet" action={<div style={{ marginTop: 12 }}><Link to="/devices/new" className="btn btn-primary">Add your first laptop</Link></div>}>Register a laptop with its brand, model and serial number. The serial number identifies the device but cannot locate it on its own.</EmptyState></Card>
        : <div className="grid cols-auto">{data && byVerification(data, filter).map((d) => (
          <Card key={d.id}>
            <div className="card-head"><div className="row gap-s"><Laptop color="#00D6A0" size={22} /><div><h3 style={{ margin: 0 }}>{d.nickname}</h3><div className="small muted">{d.brand} {d.model}</div></div></div><DeviceStateBadge status={d.status} /></div>
            <div className="row gap-s" style={{ marginBottom: 10 }}><VerifyBadge device={d} /><StatusBadge status={d.tracking.status} /><ConnBadge connection={d.tracking.connection} />{d.tracking.approximate && <span className="badge warn">APPROXIMATE</span>}</div>
            <div className="small muted" style={{ minHeight: 40 }}>S/N {d.serial_number}<br />{d.latest_location ? <>Last report {timeAgo(d.latest_location.recorded_at)} · <span className="mono">{fmtCoord(d.latest_location.latitude)}, {fmtCoord(d.latest_location.longitude)}</span></> : 'No location report yet'}</div>
            <div className="row" style={{ marginTop: 12 }}><Link className="btn btn-sm btn-primary" to={`/devices/${d.id}`}>Details</Link><Link className="btn btn-sm" to={`/devices/${d.id}/edit`}><Pencil size={14} />Edit</Link></div>
          </Card>))}</div>}
    </div>
  );
}
