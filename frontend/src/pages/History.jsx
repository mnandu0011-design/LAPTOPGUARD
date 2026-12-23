import { useState } from 'react';
import { History as HistoryIcon, Trash2 } from 'lucide-react';
import { useApi, useDevicePicker } from '../services/hooks.js';
import { api } from '../services/api.js';
import { Card, Confirm, EmptyState, ErrorBox, Field, Loader, Notice, PageHeader, useToast } from '../components/ui.jsx';
import LocationMap from '../components/LocationMap.jsx';
import { fmtCoord, fmtDate, SOURCE_LABEL } from '../services/util.js';

export default function History() {
  const pick = useDevicePicker(); const toast = useToast();
  const [source, setSource] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [confirm, setConfirm] = useState(false);
  const qs = new URLSearchParams(); if (source) qs.set('source', source); if (from) qs.set('from', new Date(from).toISOString()); if (to) qs.set('to', new Date(to + 'T23:59:59').toISOString());
  const hist = useApi(pick.selectedId ? `/devices/${pick.selectedId}/locations?${qs}` : null);
  if (pick.loading) return <Loader />;
  const rows = hist.data || [];
  const demo = pick.device?.is_demo;
  return (
    <div className="stack">
      <PageHeader title="Location History" subtitle="Timestamped reports stored for the selected laptop. Only you can see them." actions={pick.selectedId && rows.length > 0 && !demo ? <button className="btn btn-danger" onClick={() => setConfirm(true)}><Trash2 size={16} />Clear history</button> : null} />
      <ErrorBox error={pick.error || hist.error} retry={hist.reloadLoud} />
      {!pick.devices?.length ? <Card><EmptyState icon={HistoryIcon} title="No laptops yet">Add a laptop first. History appears after the agent reports.</EmptyState></Card> : (
        <>
          <Card><div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
            <Field label="Laptop"><select value={pick.selectedId} onChange={(e) => pick.select(e.target.value)}>{pick.devices.map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}</select></Field>
            <Field label="Source"><select value={source} onChange={(e) => setSource(e.target.value)}><option value="">All sources</option>{['gps', 'windows-location', 'wifi', 'ip'].map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</select></Field>
            <Field label="From"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label="To"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          </div></Card>
          {demo && <Notice kind="warn">This is a DEMO laptop. Its single point is sample data, not a real location.</Notice>}
          {hist.loading && !hist.data ? <Loader /> : rows.length === 0 ? <Card><EmptyState icon={HistoryIcon} title="No reports match">No location reports are stored for this selection.</EmptyState></Card> : (
            <>
              <LocationMap markers={rows.slice(0, 50).map((r, i) => ({ id: r.id, kind: i === 0 ? 'laptop' : 'point', lat: r.latitude, lng: r.longitude, status: i === 0 ? (demo ? 'DEMO' : 'LAST_SEEN') : 'POINT', accuracy: i === 0 ? r.accuracy_m : 0, title: i === 0 ? pick.device.nickname : 'History', lines: [fmtDate(r.recorded_at), SOURCE_LABEL[r.source]] }))} path={rows.slice(0, 200).map((r) => [r.latitude, r.longitude])} focusId={rows[0]?.id} />
              <Card className="flush"><div className="table-wrap"><table><thead><tr><th>Recorded</th><th>Coordinates</th><th>Accuracy</th><th>Source</th></tr></thead><tbody>
                {rows.map((r) => <tr key={r.id}><td>{fmtDate(r.recorded_at)}</td><td className="mono">{fmtCoord(r.latitude)}, {fmtCoord(r.longitude)}</td><td>{r.accuracy_m != null ? `±${Math.round(r.accuracy_m)} m` : '—'}</td><td>{r.is_demo ? <span className="badge demo">DEMO</span> : SOURCE_LABEL[r.source]}</td></tr>)}
              </tbody></table></div></Card>
            </>
          )}
        </>
      )}
      {confirm && <Confirm title="Clear location history?" danger confirmLabel="Clear history" onClose={() => setConfirm(false)} onConfirm={async () => { try { const r = await api.del(`/devices/${pick.selectedId}/locations`); toast.success(`${r.deleted} report(s) deleted`); setConfirm(false); hist.reloadLoud(); } catch (e) { toast.error(e.message); } }}>All stored reports for this laptop are permanently deleted.</Confirm>}
    </div>
  );
}
