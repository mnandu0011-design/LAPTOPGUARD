import { Link } from 'react-router-dom';
import { MapPin, Plus } from 'lucide-react';
import { useApi } from '../services/hooks.js';
import { Card, ConnBadge, EmptyState, ErrorBox, Loader, Notice, PageHeader, StatusBadge } from '../components/ui.jsx';
import LocationMap from '../components/LocationMap.jsx';
import { fmtCoord, fmtDate, SOURCE_LABEL, STATUS_TEXT, timeAgo } from '../services/util.js';

export default function Tracking() {
  const devs = useApi('/devices', { interval: 10000 });
  const ble = useApi('/ble/overview', { interval: 20000 });
  if (devs.loading && !devs.data) return <Loader />;
  const list = devs.data || [];
  const markers = list.filter((d) => d.latest_location).map((d) => ({
    id: d.id, lat: d.latest_location.latitude, lng: d.latest_location.longitude, status: d.tracking.status, accuracy: d.latest_location.accuracy_m,
    popup: <><strong>{d.nickname}</strong><br />{d.tracking.status.replace('_', ' ')}{d.tracking.status === 'DEMO' ? ' (sample data)' : ` · ${SOURCE_LABEL[d.latest_location.source]}`}<br />{fmtDate(d.latest_location.recorded_at)}<br /><Link to={`/devices/${d.id}`}>Open device</Link></>,
  }));
  // latest detection per device -> detector position markers
  const seen = new Set();
  const det = (ble.data?.detections || []).filter((x) => x.latitude != null && !seen.has(x.device_id) && seen.add(x.device_id)).map((x) => ({
    id: `d${x.id}`, kind: 'detector', lat: x.latitude, lng: x.longitude, accuracy: x.accuracy_m,
    popup: <><strong>NEARBY DETECTED: {x.device_name}</strong><br />Detector position, not laptop GPS<br />{fmtDate(x.detected_at)}</>,
  }));
  return (
    <div className="stack">
      <PageHeader title="Live Tracking" subtitle="Refreshes every 10 seconds. A marker pulses only when its report is LIVE." />
      <ErrorBox error={devs.error} retry={devs.reloadLoud} />
      {list.length === 0 ? <Card><EmptyState icon={MapPin} title="No laptops to track" action={<div style={{ marginTop: 12 }}><Link className="btn btn-primary" to="/devices/new"><Plus size={16} />Add laptop</Link></div>}>Add a laptop and pair its agent to see real reports on the map.</EmptyState></Card> : (
        <>
          {markers.length + det.length === 0 && <Notice kind="warn">No laptop has reported a location yet, so the map is empty. No position is ever guessed.</Notice>}
          <LocationMap markers={[...markers, ...det]} tall />
          <div className="row small muted"><span className="badge live"><i className="dot" />LIVE</span><span className="badge last_seen">LAST SEEN</span><span className="badge demo">DEMO</span><span className="badge nearby">NEARBY DETECTED (square)</span></div>
          <div className="grid cols-2">
            {list.map((d) => (
              <Card key={d.id}>
                <div className="card-head"><Link to={`/devices/${d.id}`}><h3 style={{ margin: 0 }}>{d.nickname}</h3></Link><div className="row gap-s"><StatusBadge status={d.tracking.status} /><ConnBadge connection={d.tracking.connection} /></div></div>
                <p className="small muted">{STATUS_TEXT[d.tracking.status]}</p>
                {d.latest_location ? <p className="small">Last report {timeAgo(d.latest_location.recorded_at)} · <span className="mono">{fmtCoord(d.latest_location.latitude)}, {fmtCoord(d.latest_location.longitude)}</span>{d.latest_location.accuracy_m != null && ` · ±${Math.round(d.latest_location.accuracy_m)} m`}{d.tracking.approximate && ' · approximate'}</p> : <p className="small muted">No location report.</p>}
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
