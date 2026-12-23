import { Link } from 'react-router-dom';
import { MapPin, Plus } from 'lucide-react';
import { useApi, useDevicePicker } from '../services/hooks.js';
import { Card, ConnBadge, EmptyState, ErrorBox, Field, Loader, Notice, PageHeader, StatusBadge } from '../components/ui.jsx';
import LocationMap from '../components/LocationMap.jsx';
import { fmtCoord, fmtDate, SOURCE_LABEL, STATUS_TEXT, timeAgo } from '../services/util.js';

export default function Tracking() {
  const pick = useDevicePicker();
  const devs = useApi('/devices', { interval: 10000 }); // polling: new reports appear on the map within 10 s
  const ble = useApi('/ble/overview', { interval: 20000 });
  const hist = useApi(pick.selectedId ? `/devices/${pick.selectedId}/locations?limit=100` : null, { interval: 10000 });
  if (devs.loading && !devs.data) return <Loader />;
  const list = devs.data || [];
  const sel = list.find((d) => d.id === pick.selectedId) || null;
  const markers = list.filter((d) => d.latest_location).map((d) => ({
    id: d.id, kind: 'laptop', lat: d.latest_location.latitude, lng: d.latest_location.longitude, status: d.tracking.status, accuracy: d.latest_location.accuracy_m,
    title: d.nickname, href: `/devices/${d.id}`,
    lines: [`Source: ${SOURCE_LABEL[d.latest_location.source] || d.latest_location.source}`, d.latest_location.accuracy_m != null ? `Accuracy: ±${Math.round(d.latest_location.accuracy_m)} m` : 'Accuracy: not provided', `Reported: ${fmtDate(d.latest_location.recorded_at)}`, ...(d.tracking.status === 'DEMO' ? ['Sample data, not a real location'] : [])],
  }));
  const histRows = (hist.data || []).filter((r) => !r.is_demo).slice(1); // newest is already the laptop marker
  const histMarkers = histRows.slice(0, 30).map((r) => ({ id: `h${r.id}`, kind: 'point', lat: r.latitude, lng: r.longitude, status: 'POINT', title: 'History', lines: [fmtDate(r.recorded_at), SOURCE_LABEL[r.source] || r.source] }));
  const path = (hist.data || []).filter((r) => !r.is_demo).slice(0, 100).reverse().map((r) => [r.latitude, r.longitude]);
  // Detector sightings are drawn separately: they are the DETECTOR's position.
  const seen = new Set();
  const dets = (ble.data?.detections || []).filter((x) => x.latitude != null && !seen.has(x.device_id) && seen.add(x.device_id));
  const detMarkers = dets.map((x) => ({ id: `d${x.id}`, kind: 'detector', lat: x.latitude, lng: x.longitude, accuracy: x.accuracy_m, title: `Detector near ${x.device_name}`, lines: [`Seen: ${fmtDate(x.detected_at)}`, x.rssi != null ? `Signal: ${x.rssi} dBm` : 'Signal: not provided'] }));

  return (
    <div className="stack">
      <PageHeader title="Live Tracking" subtitle="Refreshes every 10 seconds. Only positions the laptop agent really reported are drawn." />
      <ErrorBox error={devs.error || pick.error} retry={devs.reloadLoud} />
      {list.length === 0 ? <Card><EmptyState icon={MapPin} title="No laptops to track" action={<div style={{ marginTop: 12 }}><Link className="btn btn-primary" to="/devices/new"><Plus size={16} />Add laptop</Link></div>}>Add a laptop and pair its agent to see real reports on the map.</EmptyState></Card> : (
        <>
          <Card><div className="form-grid"><Field label="Focus on laptop"><select value={pick.selectedId} onChange={(e) => pick.select(e.target.value)} aria-label="Focus on laptop">{list.map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}</select></Field></div></Card>
          {markers.length + detMarkers.length === 0 && <Notice kind="warn" >No location is available. No laptop has reported a position yet, so the map is empty. No position is ever guessed.</Notice>}
          <LocationMap markers={[...histMarkers, ...detMarkers, ...markers]} path={path} focusId={pick.selectedId} tall emptyMessage="No location is available for any laptop yet." />
          <div className="row small muted"><span className="badge live"><i className="dot" />LIVE</span><span className="badge last_seen">LAST SEEN</span><span className="badge offline">OFFLINE</span><span className="badge demo">DEMO</span><span className="badge nearby">DETECTOR SIGHTING (square, detector's position)</span></div>
          {sel && (
            <Card>
              <div className="card-head"><h2>{sel.nickname}</h2><div className="row gap-s"><StatusBadge status={sel.tracking.status} /><ConnBadge connection={sel.tracking.connection} /></div></div>
              <p className="muted">{STATUS_TEXT[sel.tracking.status]}</p>
              {sel.tracking.sleep_status && <p className="small"><span className="badge neutral">SLEEP STATUS UNKNOWN</span> Software cannot tell whether the laptop is asleep, hibernating or shut down. Check the Sleep-Mode Research results for this model.</p>}
              {sel.latest_location ? <dl className="kv">
                <dt>Coordinates</dt><dd className="mono">{fmtCoord(sel.latest_location.latitude)}, {fmtCoord(sel.latest_location.longitude)}</dd>
                <dt>Source</dt><dd>{SOURCE_LABEL[sel.latest_location.source]}{sel.tracking.approximate ? ' (approximate, not GPS)' : ''}</dd>
                <dt>Accuracy</dt><dd>{sel.latest_location.accuracy_m != null ? `±${Math.round(sel.latest_location.accuracy_m)} m` : 'Not provided'}</dd>
                <dt>Location reported</dt><dd>{fmtDate(sel.latest_location.recorded_at)} ({timeAgo(sel.latest_location.recorded_at)})</dd>
                <dt>Agent last seen</dt><dd>{sel.tracking.last_agent_seen_at ? `${fmtDate(sel.tracking.last_agent_seen_at)} (${timeAgo(sel.tracking.last_agent_seen_at)})` : 'Never'}</dd>
              </dl> : <p className="muted">No location is available for this laptop.</p>}
            </Card>
          )}
          <div className="grid cols-2">
            {list.filter((d) => d.id !== pick.selectedId).map((d) => (
              <Card key={d.id}>
                <div className="card-head"><Link to={`/devices/${d.id}`}><h3 style={{ margin: 0 }}>{d.nickname}</h3></Link><div className="row gap-s"><StatusBadge status={d.tracking.status} /><ConnBadge connection={d.tracking.connection} /></div></div>
                {d.latest_location ? <p className="small">Last report {timeAgo(d.latest_location.recorded_at)} · <span className="mono">{fmtCoord(d.latest_location.latitude)}, {fmtCoord(d.latest_location.longitude)}</span>{d.latest_location.accuracy_m != null && ` · ±${Math.round(d.latest_location.accuracy_m)} m`}</p> : <p className="small muted">No location report.</p>}
              </Card>
            ))}
          </div>
          {dets.length > 0 && <Card><h2>Bluetooth detector sightings</h2><p className="small muted">These are positions of the detecting phone. They show the laptop was within Bluetooth range, nothing more.</p>{dets.map((x) => <div className="list-row" key={x.id}><div className="grow"><strong>{x.device_name}</strong><div className="small muted">Detector at <span className="mono">{fmtCoord(x.latitude)}, {fmtCoord(x.longitude)}</span>{x.accuracy_m != null && ` ±${Math.round(x.accuracy_m)} m`}</div></div><span className="small muted">{fmtDate(x.detected_at)}</span></div>)}</Card>}
        </>
      )}
    </div>
  );
}
