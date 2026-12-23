import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Square, Volume2 } from 'lucide-react';
import { useApi, useDevicePicker } from '../services/hooks.js';
import { api } from '../services/api.js';
import { Card, ConnBadge, EmptyState, ErrorBox, Field, Loader, Notice, PageHeader, useToast } from '../components/ui.jsx';
import SoundWaves from '../components/SoundWaves.jsx';
import { fmtDate } from '../services/util.js';

const STEPS = [['COMMAND SENT', 'Command sent'], ['COMMAND RECEIVED', 'Command received by laptop'], ['SOUND PLAYING', 'Sound playing'], ['SOUND STOPPED', 'Sound stopped']];
const ORDER = { 'COMMAND SENT': 0, 'COMMAND RECEIVED': 1, 'SOUND PLAYING': 2, 'SOUND STOPPED': 3 };

export default function Sound() {
  const pick = useDevicePicker(); const toast = useToast();
  const st = useApi(pick.selectedId ? `/devices/${pick.selectedId}/sound-alert/status` : null, { interval: 2000 });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(null); const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (pick.loading) return <Loader />;
  const s = st.data, cur = s?.current;
  const state = cur?.state, pending = state === 'COMMAND SENT' || state === 'COMMAND RECEIVED', playing = state === 'SOUND PLAYING', active = pending || playing;
  const online = s?.connection === 'ONLINE';
  const send = async (path, ok) => { setBusy(true); setErr(null); try { await api.post(`/devices/${pick.selectedId}/sound-alert${path}`); toast.success(ok); st.reload(); } catch (e) { setErr(e); } finally { setBusy(false); } };
  const left = cur && state === 'COMMAND SENT' ? Math.max(0, Math.round((Date.parse(cur.expires_at) - now) / 1000)) : null;

  return (
    <div className="stack" style={{ maxWidth: 860 }}>
      <PageHeader title="Remote Sound Finder" subtitle="Rings a laptop that is awake, online and running the authorized agent." />
      {!pick.devices?.length ? <Card><EmptyState icon={Volume2} title="No laptops yet" action={<div style={{ marginTop: 12 }}><Link className="btn btn-primary" to="/devices/new">Add laptop</Link></div>}>Add a laptop and pair its agent first.</EmptyState></Card> : (
        <>
          <ErrorBox error={pick.error || (st.error && st.error.code !== 'NOT_FOUND' ? st.error : null)} retry={st.reloadLoud} />
          <Card>
            <div className="form-grid"><Field label="Laptop"><select value={pick.selectedId} onChange={(e) => { pick.select(e.target.value); setErr(null); }}>{pick.devices.map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}</select></Field>
              <div><div className="small muted" style={{ marginBottom: 6 }}>Agent connection</div>{s ? <div className="row gap-s"><ConnBadge connection={s.connection} /><span className="small muted">{s.agent_last_seen_at ? `seen ${Math.max(0, Math.round((now - Date.parse(s.agent_last_seen_at)) / 1000))}s ago` : 'never connected'}</span></div> : <span className="muted">…</span>}</div></div>
            {pick.device?.is_demo && <div style={{ marginTop: 12 }}><Notice kind="warn">DEMO laptops have no agent and cannot play sound.</Notice></div>}
          </Card>
          {s && !online && <Notice kind="warn">{s.connection === 'AGENT_NOT_CONNECTED' ? 'AGENT NOT CONNECTED: no authorized agent is paired with this laptop. Pair one from the device page.' : 'DEVICE OFFLINE: the agent has not checked in recently. The laptop must be awake, online and running the agent. A sleeping laptop will not hear this command.'}</Notice>}
          {err && <Notice kind="error"><strong>{err.code}</strong>: {err.message}</Notice>}
          <Card>
            <SoundWaves active={playing} />
            <div className="center" style={{ margin: '8px 0 16px' }}><span className={`badge ${playing ? 'playing' : state === 'FAILED' || state === 'EXPIRED' ? 'failed' : 'neutral'}`}>{state || (online ? 'AGENT CONNECTED' : 'DEVICE OFFLINE')}</span>{playing && <p className="small muted" style={{ marginTop: 8 }}>The laptop agent confirmed that audio is playing.</p>}</div>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="btn btn-primary btn-lg" disabled={!online || busy || active || pick.device?.is_demo} onClick={() => send('', 'Command sent to the laptop')}><Volume2 size={18} />Find my laptop</button>
              <button className="btn btn-danger btn-lg" disabled={busy || !active} onClick={() => send('/stop', 'Stop requested')}><Square size={18} />Stop sound</button>
            </div>
          </Card>
          <Card>
            <h2>Command status</h2>
            <div className="timeline">{STEPS.map(([k, l]) => { const i = ORDER[k], c = ORDER[state]; const cls = !state || c === undefined ? '' : (state === 'SOUND STOPPED' && k === 'SOUND STOPPED') || (k === state && state !== 'SOUND STOPPED') ? 'current' : i < c ? 'done' : ''; return <div key={k} className={`step ${cls}`}>{l}</div>; })}
              {(state === 'EXPIRED' || state === 'FAILED') && <div className="step bad">{state}</div>}</div>
            {left != null && <p className="small muted" style={{ marginTop: 10 }}>Waiting for the laptop. Command expires in {left}s.</p>}
            {cur?.error && <p className="err small">Agent error: {cur.error}</p>}
            <p className="small muted" style={{ marginTop: 10 }}>PLAYING is shown only after the agent confirms playback. Commands expire after {s?.ttl_seconds ?? 60} seconds if the laptop does not pick them up.</p>
          </Card>
          {s?.history.length > 0 && <Card className="flush"><div style={{ padding: '16px 18px 0' }}><h2>Recent commands</h2></div><div className="table-wrap"><table><thead><tr><th>Time</th><th>Command</th><th>Result</th></tr></thead><tbody>{s.history.map((h) => <tr key={h.id}><td>{fmtDate(h.created_at)}</td><td>{h.command === 'play' ? 'Find my laptop' : 'Stop sound'}</td><td>{h.state}{h.error ? `: ${h.error}` : ''}</td></tr>)}</tbody></table></div></Card>}
        </>
      )}
    </div>
  );
}
