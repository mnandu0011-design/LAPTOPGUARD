import { Link } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bell, Bluetooth, CheckCircle2, Laptop, MapPin, Plus, ShieldAlert, Wifi, WifiOff } from 'lucide-react';
import { useApi } from '../services/hooks.js';
import { Card, ConnBadge, EmptyState, ErrorBox, PageHeader, Skeleton, StatusBadge } from '../components/ui.jsx';
import SceneFrame from '../components/SceneFrame.jsx';
import { fmtCoord, fmtDate, SOURCE_LABEL, timeAgo } from '../services/util.js';
import { useAuth } from '../context/AuthContext.jsx';

const COLORS = { LIVE: '#00D6A0', LAST_SEEN: '#FFBF69', NO_LOCATION: '#6f8a82', DEMO: '#21C8F6' };
const NAMES = { LIVE: 'Live', LAST_SEEN: 'Last seen', NO_LOCATION: 'No location', DEMO: 'Demo' };

export default function Dashboard() {
  const { user } = useAuth();
  const dash = useApi('/dashboard', { interval: 15000 });
  const devs = useApi('/devices', { interval: 15000 });
  const d = dash.data;
  const stat = (label, value, Icon, cls = '') => <Card className={`stat ${cls}`} key={label}><div className="label"><Icon size={16} />{label}</div><div className="value">{value}</div></Card>;

  return (
    <div className="stack">
      <PageHeader title={`Hello, ${user.display_name.split(' ')[0]}`} subtitle="Everything below comes from your local database. Nothing is simulated." actions={<Link to="/devices/new" className="btn btn-primary"><Plus size={16} />Add laptop</Link>} />
      <ErrorBox error={dash.error} retry={dash.reloadLoud} />
      {dash.loading && !d ? <div className="grid cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} />)}</div> : d && (
        <>
          <div className="grid cols-4 stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
            {stat('Registered laptops', d.counts.total, Laptop)}
            {stat('Online', d.counts.online, Wifi)}
            {stat('Offline', d.counts.offline, WifiOff, 'warn')}
            {stat('Lost', d.counts.lost, ShieldAlert, 'danger')}
            {stat('Recovered', d.counts.recovered, CheckCircle2)}
            {stat('Unread alerts', d.unread, Bell)}
          </div>
          {d.counts.total === 0 ? (
            <Card><EmptyState icon={Laptop} title="No laptops registered yet" action={<div className="row" style={{ justifyContent: 'center', marginTop: 12 }}><Link className="btn btn-primary" to="/devices/new">Add your first laptop</Link></div>}>Register a laptop, pair the agent and your real location reports will appear here. You can also add a clearly labelled DEMO laptop from My Devices.</EmptyState></Card>
          ) : (
            <div className="grid cols-2">
              <Card>
                <div className="card-head"><h2><MapPin size={18} />Latest verified location</h2></div>
                {d.latest_location ? (
                  <dl className="kv">
                    <dt>Laptop</dt><dd>{d.latest_location.device_name}</dd>
                    <dt>Coordinates</dt><dd className="mono">{fmtCoord(d.latest_location.latitude)}, {fmtCoord(d.latest_location.longitude)}</dd>
                    <dt>Source</dt><dd>{SOURCE_LABEL[d.latest_location.source]}</dd>
                    <dt>Accuracy</dt><dd>{d.latest_location.accuracy_m != null ? `±${Math.round(d.latest_location.accuracy_m)} m` : 'Not provided'}</dd>
                    <dt>Last seen</dt><dd>{timeAgo(d.latest_location.recorded_at)} <span className="muted">({fmtDate(d.latest_location.recorded_at)})</span></dd>
                  </dl>
                ) : <EmptyState icon={MapPin} title="No verified location yet">Pair the laptop agent from a device page. Demo data is never shown here.</EmptyState>}
                <div style={{ marginTop: 12 }}><Link to="/tracking" className="btn btn-sm">Open Live Tracking</Link></div>
              </Card>
              <Card className="flush" style={{ position: 'relative' }}>
                <div style={{ position: 'absolute', top: 16, left: 18, zIndex: 2 }}><h2>Fleet status</h2><div className="row gap-s">{d.status_breakdown.filter((s) => s.count).map((s) => <span key={s.status} className="small muted">{NAMES[s.status]}: <strong style={{ color: COLORS[s.status] }}>{s.count}</strong></span>)}</div></div>
                <SceneFrame kind="hero" />
              </Card>
            </div>
          )}
          <div className="grid cols-2">
            <Card>
              <div className="card-head"><h2>Location activity</h2><span className="small muted">Real reports, last 7 days</span></div>
              {d.activity.every((a) => a.count === 0) ? <EmptyState title="No reports in the last 7 days">Charts fill in as your laptop agent reports.</EmptyState> : (
                <div className="chart-box"><ResponsiveContainer><AreaChart data={d.activity.map((a) => ({ ...a, label: a.day.slice(5) }))}><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#00D6A0" stopOpacity={0.5} /><stop offset="100%" stopColor="#00D6A0" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="rgba(0,214,160,.12)" vertical={false} /><XAxis dataKey="label" stroke="#A9C0B7" fontSize={12} /><YAxis allowDecimals={false} stroke="#A9C0B7" fontSize={12} width={30} /><Tooltip contentStyle={{ background: '#0d2a27', border: '1px solid rgba(0,214,160,.3)', borderRadius: 10 }} /><Area type="monotone" dataKey="count" name="Reports" stroke="#00D6A0" fill="url(#g)" strokeWidth={2} /></AreaChart></ResponsiveContainer></div>
              )}
            </Card>
            <Card>
              <div className="card-head"><h2>Device status</h2></div>
              {d.counts.total === 0 ? <EmptyState title="No devices to chart" /> : (
                <div className="chart-box"><ResponsiveContainer><PieChart><Pie data={d.status_breakdown.filter((s) => s.count)} dataKey="count" nameKey="status" innerRadius={55} outerRadius={85} paddingAngle={3} stroke="none">{d.status_breakdown.filter((s) => s.count).map((s) => <Cell key={s.status} fill={COLORS[s.status]} />)}</Pie><Tooltip formatter={(v, n) => [v, NAMES[n]]} contentStyle={{ background: '#0d2a27', border: '1px solid rgba(0,214,160,.3)', borderRadius: 10 }} /></PieChart></ResponsiveContainer></div>
              )}
              <div className="row gap-s">{d.status_breakdown.filter((s) => s.count).map((s) => <span key={s.status} className="small"><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: COLORS[s.status], marginRight: 6 }} />{NAMES[s.status]} {s.count}</span>)}</div>
            </Card>
          </div>
          <div className="grid cols-2">
            <Card>
              <div className="card-head"><h2>Devices and last seen</h2><Link to="/devices" className="small">All devices</Link></div>
              {devs.data?.length ? devs.data.slice(0, 6).map((x) => (
                <div className="list-row" key={x.id}><div className="grow"><Link to={`/devices/${x.id}`}><strong>{x.nickname}</strong></Link><div className="small muted">Agent seen: {timeAgo(x.tracking.last_agent_seen_at)}</div></div><div className="row gap-s"><StatusBadge status={x.tracking.status} /><ConnBadge connection={x.tracking.connection} /></div></div>
              )) : <p className="muted">No devices yet.</p>}
            </Card>
            <Card>
              <div className="card-head"><h2><Bluetooth size={18} />Latest Bluetooth detection</h2></div>
              {d.latest_detection ? (
                <dl className="kv"><dt>Laptop</dt><dd>{d.latest_detection.device_name}</dd><dt>Detected</dt><dd>{timeAgo(d.latest_detection.detected_at)} ({fmtDate(d.latest_detection.detected_at)})</dd>
                  <dt>Detector position</dt><dd className="mono">{d.latest_detection.latitude != null ? `${fmtCoord(d.latest_detection.latitude)}, ${fmtCoord(d.latest_detection.longitude)}` : 'Not shared'}</dd></dl>
              ) : <p className="muted">No detections yet. A detection only appears after a real opted-in detector reports one.</p>}
              {d.latest_detection && <span className="badge nearby">NEARBY DETECTED &middot; detector position, not laptop GPS</span>}
            </Card>
          </div>
          <Card>
            <div className="card-head"><h2><Bell size={18} />Recent notifications</h2><Link to="/notifications" className="small">View all</Link></div>
            {d.notifications.length ? d.notifications.map((n) => <div key={n.id} className={`list-row ${n.read_at ? '' : 'unread'}`}><div className="grow"><strong>{n.title}</strong><div className="small muted">{n.body}</div></div><span className="small muted">{timeAgo(n.created_at)}</span></div>) : <p className="muted">No notifications.</p>}
          </Card>
        </>
      )}
    </div>
  );
}
