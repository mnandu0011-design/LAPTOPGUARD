import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bluetooth as BtIcon, Copy, Radio, Trash2 } from 'lucide-react';
import { useApi } from '../services/hooks.js';
import { api } from '../services/api.js';
import { Card, EmptyState, ErrorBox, Field, Loader, Modal, Notice, PageHeader, useToast } from '../components/ui.jsx';
import Radar from '../components/Radar.jsx';
import { fmtCoord, fmtDate, timeAgo } from '../services/util.js';

export default function Bluetooth() {
  const { data, error, loading, reload, reloadLoud } = useApi('/ble/overview', { interval: 10000 });
  const toast = useToast();
  const [label, setLabel] = useState(''); const [consent, setConsent] = useState(false); const [token, setToken] = useState(null); const [busy, setBusy] = useState(false);
  const devs = useApi('/devices', { interval: 15000 });
  const webBt = typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  if (loading && !data) return <Loader />;
  const dets = data?.detections || [], detectors = data?.detectors || [];
  const active = detectors.filter((d) => !d.revoked_at);
  const lastReport = active.map((d) => d.last_seen_at).filter(Boolean).sort().pop();
  const register = async (e) => { e.preventDefault(); setBusy(true); try { setToken(await api.post('/ble/detectors', { label, consent: true })); setLabel(''); setConsent(false); reload(); } catch (x) { toast.error(x.message); } finally { setBusy(false); } };

  return (
    <div className="stack">
      <PageHeader title="Bluetooth Discovery" subtitle="Experimental. A nearby opted-in detector can report a laptop's rotating Bluetooth identifier. Detections are shown only when really received." />
      <ErrorBox error={error} retry={reloadLoud} />
      <Notice kind="warn">A detection shows where the <strong>detector</strong> was, not the exact laptop position. Support while asleep depends on the exact laptop hardware and firmware. See Sleep-Mode Research.</Notice>
      <Card data-testid="bt-hardware">
        <div className="card-head"><h2><BtIcon size={18} />Laptop Bluetooth status (from the laptop agent)</h2></div>
        <p className="small muted">Each status comes from a real hardware check run by the Windows agent, or from a real detection. NOT TESTED means the agent has not reported yet.</p>
        {(devs.data || []).filter((x) => !x.is_demo).length ? (devs.data || []).filter((x) => !x.is_demo).map((x) => (
          <div className="list-row" key={x.id}><div className="grow"><Link to={`/devices/${x.id}`}><strong>{x.nickname}</strong></Link><div className="small muted">{x.bluetooth_status.detail || '—'}{x.diagnostics?.collected_at ? ` · checked ${timeAgo(x.diagnostics.collected_at)}` : ''}{x.diagnostics?.ble_advertising ? ` · advertising: ${x.diagnostics.ble_advertising}` : ''}</div></div><span className={`badge ${x.bluetooth_status.status.toLowerCase()}`}>{x.bluetooth_status.status.replace(/_/g, ' ')}</span></div>
        )) : <p className="muted">No real laptops registered.</p>}
      </Card>
      <div className="grid cols-3">
        <Card><div className="small muted">Detector status</div><h3>{active.length ? `${active.length} registered` : 'No detector registered'}</h3><p className="small muted">{lastReport ? `Last report ${timeAgo(lastReport)}` : 'No detector has reported yet.'}</p></Card>
        <Card><div className="small muted">Scanning status</div><h3>{dets.length ? 'Detections received' : 'Waiting for detector'}</h3><p className="small muted">Scanning runs inside a detector app or script. This site cannot scan for you, so it never shows scanning that is not happening.</p></Card>
        <Card><div className="small muted">This browser</div><h3>{webBt ? 'Web Bluetooth available' : 'Web Bluetooth unavailable'}</h3><p className="small muted">Browsers cannot read rotating BLE advertisements reliably. Use a detector app or script with a detector token.</p></Card>
      </div>
      <div className="grid cols-2">
        <Card><div className="card-head"><h2><Radio size={18} />Radar</h2></div><Radar detections={dets} /></Card>
        <Card>
          <div className="card-head"><h2>Laptops allowing discovery</h2></div>
          {data?.enabled_devices?.length ? data.enabled_devices.map((d) => <div key={d.id} className="list-row"><Link to={`/devices/${d.id}`}>{d.nickname}</Link><span className="badge info">BLE ENABLED</span></div>) : <p className="muted">None. Turn on "Allow Bluetooth discovery research" on a device page. The identifier rotates every {data?.window_minutes} minutes and never contains the serial number.</p>}
          <h3 style={{ marginTop: 18 }}>Register a detector</h3>
          <form className="stack" onSubmit={register}>
            <Field label="Detector name"><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="My Android phone" required minLength={2} /></Field>
            <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>I opt in to this detector sharing its own location when it sees a registered laptop. Owners never see my identity.</span></label>
            <div><button className="btn btn-primary" disabled={!consent || busy}>Create detector token</button></div>
          </form>
        </Card>
      </div>
      <Card>
        <div className="card-head"><h2>Detectors</h2></div>
        {detectors.length === 0 ? <p className="muted">No detectors yet.</p> : detectors.map((d) => (
          <div className="list-row" key={d.id}><div className="grow"><strong>{d.label}</strong><div className="small muted">Opted in {fmtDate(d.consent_given_at)} · last report {timeAgo(d.last_seen_at)}</div></div>
            {d.revoked_at ? <span className="badge revoked">REVOKED</span> : <button className="btn btn-sm btn-danger" onClick={async () => { try { await api.del(`/ble/detectors/${d.id}`); toast.success('Detector revoked'); reload(); } catch (e) { toast.error(e.message); } }}><Trash2 size={14} />Revoke</button>}</div>))}
      </Card>
      <Card className="flush">
        <div className="card-head" style={{ padding: '16px 18px 0' }}><h2><BtIcon size={18} />Detection history</h2></div>
        {dets.length === 0 ? <EmptyState icon={BtIcon} title="No detections yet">Nothing has been detected. This page never shows fake successes.</EmptyState> : (
          <div className="table-wrap"><table><thead><tr><th>Laptop</th><th>Detected</th><th>Detector position (approx.)</th><th>Signal</th><th>Detector</th></tr></thead><tbody>
            {dets.map((x) => <tr key={x.id}><td>{x.device_name} <span className="badge nearby">NEARBY DETECTED</span></td><td>{fmtDate(x.detected_at)}</td><td className="mono">{x.latitude != null ? `${fmtCoord(x.latitude)}, ${fmtCoord(x.longitude)}${x.accuracy_m != null ? ` ±${Math.round(x.accuracy_m)} m` : ''}` : 'Not shared'}</td><td>{x.rssi != null ? `${x.rssi} dBm` : '—'}</td><td className="mono">{x.detector_ref}</td></tr>)}
          </tbody></table></div>)}
      </Card>
      {token && (
        <Modal title="Detector token (shown once)" onClose={() => setToken(null)}>
          <pre style={{ wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>{token.token}</pre>
          <p className="small muted">A detector submits a sighting with <code>POST /api/detections</code> and the header <code>Authorization: Bearer &lt;token&gt;</code>. See docs/detector-api.md.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => { navigator.clipboard?.writeText(token.token); toast.success('Copied'); }}><Copy size={16} />Copy</button><button className="btn btn-primary" onClick={() => setToken(null)}>Done</button></div>
        </Modal>)}
    </div>
  );
}
