import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bluetooth, KeyRound, MapPin, Pause, Pencil, Play, ShieldAlert, Trash2, Volume2, CheckCircle2, Copy } from 'lucide-react';
import { useApi } from '../services/hooks.js';
import { api } from '../services/api.js';
import { Card, ConnBadge, Confirm, DeviceStateBadge, ErrorBox, Field, Loader, Modal, Notice, PageHeader, StatusBadge, useToast } from '../components/ui.jsx';
import LocationMap from '../components/LocationMap.jsx';
import { fmtCoord, fmtDate, SOURCE_LABEL, STATUS_TEXT, timeAgo } from '../services/util.js';

export default function DeviceDetails() {
  const { id } = useParams(); const nav = useNavigate(); const toast = useToast();
  const { data: d, error, loading, reload, reloadLoud } = useApi(`/devices/${id}`, { interval: 10000 });
  const [dialog, setDialog] = useState(null); const [busy, setBusy] = useState(false); const [note, setNote] = useState('');
  const [consent, setConsent] = useState(false); const [pair, setPair] = useState(null);
  const act = async (fn, ok) => { setBusy(true); try { await fn(); toast.success(ok); setDialog(null); reload(); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };

  if (loading && !d) return <Loader />;
  if (error) return <ErrorBox error={error} retry={reloadLoud} />;
  const t = d.tracking, loc = d.latest_location, ag = d.agent;
  const markers = loc ? [{ id: 'l', lat: loc.latitude, lng: loc.longitude, status: t.status, accuracy: loc.accuracy_m, popup: <><strong>{d.nickname}</strong><br />{t.status === 'DEMO' ? 'DEMO sample' : SOURCE_LABEL[loc.source]}<br />{fmtDate(loc.recorded_at)}</> }] : [];

  return (
    <div className="stack">
      <PageHeader title={d.nickname} subtitle={`${d.brand} ${d.model}`}
        actions={<><Link className="btn" to={`/devices/${id}/edit`}><Pencil size={16} />Edit</Link><Link className="btn" to="/sound" onClick={() => sessionStorage.setItem('lg_device', id)}><Volume2 size={16} />Sound Finder</Link>
          {d.status === 'missing' ? <button className="btn btn-primary" onClick={() => setDialog('recovered')}><CheckCircle2 size={16} />Mark recovered</button> : <button className="btn btn-danger" onClick={() => setDialog('lost')}><ShieldAlert size={16} />Mark lost</button>}</>} />
      <div className="row gap-s"><DeviceStateBadge status={d.status} /><StatusBadge status={t.status} /><ConnBadge connection={t.connection} />{t.approximate && <span className="badge warn">APPROXIMATE</span>}{t.tracking_paused && <span className="badge warn">TRACKING PAUSED</span>}</div>
      {d.status === 'missing' && <Notice kind="warn"><strong>Marked as lost {timeAgo(d.lost_at)}.</strong>{d.lost_note ? ` Note: ${d.lost_note}` : ''} You get an alert when a valid new report or detection arrives.</Notice>}

      <div className="grid cols-2">
        <Card>
          <div className="card-head"><h2><MapPin size={18} />Tracking</h2></div>
          <p className="muted">{STATUS_TEXT[t.status]}{t.status === 'LAST_SEEN' && t.connection === 'OFFLINE' ? ' The agent has not checked in, which does not mean its current position is known.' : ''}</p>
          {loc ? <dl className="kv"><dt>Coordinates</dt><dd className="mono">{fmtCoord(loc.latitude)}, {fmtCoord(loc.longitude)}</dd><dt>Source</dt><dd>{SOURCE_LABEL[loc.source]}</dd><dt>Accuracy</dt><dd>{loc.accuracy_m != null ? `±${Math.round(loc.accuracy_m)} m` : 'Not provided'}</dd><dt>Recorded</dt><dd>{fmtDate(loc.recorded_at)} ({timeAgo(loc.recorded_at)})</dd></dl> : <p className="muted">No location report yet.</p>}
          {t.approximate && <Notice kind="warn">This position comes from an approximate source. It is not GPS.</Notice>}
          {d.latest_detection && <div style={{ marginTop: 10 }}><span className="badge nearby">NEARBY DETECTED</span> <span className="small muted">{timeAgo(d.latest_detection.detected_at)}. This is the detector's position, not laptop GPS.</span></div>}
        </Card>
        <Card>
          <div className="card-head"><h2>Device information</h2></div>
          <dl className="kv"><dt>Brand</dt><dd>{d.brand}</dd><dt>Model</dt><dd>{d.model}</dd><dt>Serial number</dt><dd className="mono">{d.serial_number}</dd><dt>Operating system</dt><dd>{d.os || '—'}</dd><dt>Registered</dt><dd>{fmtDate(d.created_at)}</dd><dt>Agent last seen</dt><dd>{t.last_agent_seen_at ? `${timeAgo(t.last_agent_seen_at)}` : 'Never'}</dd>{d.recovered_at && <><dt>Recovered</dt><dd>{fmtDate(d.recovered_at)}</dd></>}</dl>
          <div className="row" style={{ marginTop: 14 }}><label className="check"><span className="switch"><input type="checkbox" checked={d.ble_enabled} disabled={d.is_demo} onChange={(e) => act(() => api.post(`/devices/${id}/ble`, { enabled: e.target.checked }), e.target.checked ? 'Bluetooth discovery enabled' : 'Bluetooth discovery disabled')} aria-label="Bluetooth discovery" /><i /></span><span><Bluetooth size={14} /> Allow Bluetooth discovery research</span></label></div>
        </Card>
      </div>

      {markers.length > 0 && <LocationMap markers={markers} />}

      <Card>
        <div className="card-head"><h2><KeyRound size={18} />Laptop agent</h2></div>
        {d.is_demo ? <p className="muted">Demo laptops have no agent.</p> : ag ? (
          <div className="stack">
            <dl className="kv"><dt>Platform</dt><dd>{ag.platform}</dd><dt>Consent given</dt><dd>{fmtDate(ag.consent_given_at)}</dd><dt>Last check-in</dt><dd>{timeAgo(ag.last_seen_at)}</dd><dt>Tracking</dt><dd>{ag.tracking_paused ? 'Paused by you' : 'Active'}</dd></dl>
            <div className="row">
              <button className="btn" disabled={busy} onClick={() => act(() => api.patch(`/agents/${ag.id}`, { paused: !ag.tracking_paused }), ag.tracking_paused ? 'Tracking resumed' : 'Tracking paused')}>{ag.tracking_paused ? <><Play size={16} />Resume tracking</> : <><Pause size={16} />Pause tracking</>}</button>
              <button className="btn btn-danger" onClick={() => setDialog('revoke')}>Revoke agent access</button>
            </div>
          </div>
        ) : (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); act(async () => setPair(await api.post(`/devices/${id}/agents`, { consent: true, platform: 'windows' })), 'Agent paired'); }}>
            <p className="muted">Pair the laptop agent to send real location reports and receive sound commands. Nothing is collected until you pair and run it.</p>
            <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>I own this laptop and consent to it reporting its location to my LaptopGuard account. I can pause or revoke this at any time.</span></label>
            <div><button className="btn btn-primary" disabled={!consent || busy}>Pair laptop agent</button></div>
          </form>
        )}
      </Card>

      <Card>
        <div className="card-head"><h2>Danger zone</h2></div>
        <button className="btn btn-danger" onClick={() => setDialog('delete')}><Trash2 size={16} />Delete this laptop</button>
      </Card>

      {pair && (
        <Modal title="Agent token (shown once)" onClose={() => { setPair(null); reload(); }}>
          <Notice kind="warn">Copy this token now. It cannot be shown again. Anyone with it can send reports for this laptop.</Notice>
          <pre style={{ wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>{pair.token}</pre>
          <p className="small muted">On the laptop, in the <code>laptop-agent</code> folder:</p>
          <pre>{`python agent.py setup --server http://localhost:4000 --token ${pair.token}\npython agent.py run`}</pre>
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => { navigator.clipboard?.writeText(pair.token); toast.success('Token copied'); }}><Copy size={16} />Copy token</button><button className="btn btn-primary" onClick={() => { setPair(null); reload(); }}>Done</button></div>
        </Modal>
      )}
      {dialog === 'lost' && <Modal title="Mark as lost" onClose={() => setDialog(null)}><Field label="Note (optional)" hint="Where was it last? This is private."><textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field><div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => setDialog(null)}>Cancel</button><button className="btn btn-danger solid" disabled={busy} onClick={() => act(() => api.post(`/devices/${id}/mark-lost`, { note }), 'Marked as lost')}>Mark lost</button></div></Modal>}
      {dialog === 'recovered' && <Confirm title="Mark as recovered?" confirmLabel="Mark recovered" busy={busy} onClose={() => setDialog(null)} onConfirm={() => act(() => api.post(`/devices/${id}/mark-recovered`), 'Marked as recovered')}>Alerts for this laptop will stop.</Confirm>}
      {dialog === 'revoke' && <Confirm title="Revoke agent access?" danger confirmLabel="Revoke" busy={busy} onClose={() => setDialog(null)} onConfirm={() => act(() => api.del(`/agents/${ag.id}`), 'Agent revoked')}>The agent will be rejected immediately and stop reporting. You can pair a new one later.</Confirm>}
      {dialog === 'delete' && <Confirm title="Delete this laptop?" danger confirmLabel="Delete" busy={busy} onClose={() => setDialog(null)} onConfirm={async () => { setBusy(true); try { await api.del(`/devices/${id}`); toast.success('Laptop deleted'); nav('/devices'); } catch (e) { toast.error(e.message); setBusy(false); } }}>This permanently removes the laptop, its agent and all location history.</Confirm>}
    </div>
  );
}
