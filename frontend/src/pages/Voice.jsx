import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, MicOff, MapPin, Square, Volume2, Activity } from 'lucide-react';
import { Card, ConnBadge, ErrorBox, Field, Loader, Notice, PageHeader, StatusBadge } from '../components/ui.jsx';
import SoundWaves from '../components/SoundWaves.jsx';
import { api } from '../services/api.js';
import { useApi, useDevicePicker } from '../services/hooks.js';
import { COMMANDS, parseIntent } from '../services/voiceIntents.js';
import { timeAgo } from '../services/util.js';

const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
const ERR = { 'not-allowed': 'Microphone permission was denied. Allow it in your browser site settings, or use the manual buttons.', 'service-not-allowed': 'Speech recognition is blocked by the browser.', 'no-speech': 'No speech was heard. Try again.', 'audio-capture': 'No microphone was found.', network: 'Speech recognition needs an internet connection in this browser.' };
// Delivery states shown to the user. Success is claimed only for PLAYING / STOPPED, which come from the laptop agent.
const STAGES = ['COMMAND SENT', 'COMMAND RECEIVED', 'SOUND PLAYING'];

export default function Voice() {
  const nav = useNavigate(); const pick = useDevicePicker();
  const [listening, setListening] = useState(false); const [stream, setStream] = useState(null); const [heard, setHeard] = useState(''); const [cmd, setCmd] = useState(null);
  const [error, setError] = useState(''); const [mic, setMic] = useState('not requested');
  const [run, setRun] = useState(null); // { kind:'ring'|'stop', state, error }
  const rec = useRef(null); const timer = useRef(null);
  const stopMic = () => { rec.current?.stop(); setStream((s) => { s?.getTracks().forEach((t) => t.stop()); return null; }); setListening(false); };
  useEffect(() => () => { rec.current?.abort(); clearInterval(timer.current); }, []);
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);
  const status = useApi(pick.selectedId ? `/devices/${pick.selectedId}/sound-alert/status` : null, { interval: 4000 });

  // Poll the real command state until the agent reports a final state.
  const track = (kind) => {
    clearInterval(timer.current);
    const started = Date.now();
    timer.current = setInterval(async () => {
      try {
        const s = await api.get(`/devices/${pick.selectedId}/sound-alert/status`);
        const cur = s.current?.state;
        const final = kind === 'ring' ? ['SOUND PLAYING', 'FAILED', 'EXPIRED'] : ['SOUND STOPPED', 'FAILED', 'EXPIRED'];
        setRun((r) => ({ ...r, state: cur, error: s.current?.error }));
        if (final.includes(cur) || Date.now() - started > 75000) { clearInterval(timer.current); if (!final.includes(cur)) setRun((r) => ({ ...r, state: 'NO_ACK' })); }
      } catch (e) { clearInterval(timer.current); setRun((r) => ({ ...r, state: 'ERROR', error: e.message })); }
    }, 1500);
  };

  const exec = async (c) => {
    setCmd(c);
    if (c.id === 'where') { setTimeout(() => nav('/tracking'), 700); return; }
    if (c.id === 'status') { status.reloadLoud(); return; }
    if (!pick.selectedId) { setRun({ kind: c.id, state: 'ERROR', error: 'Choose a laptop first.' }); return; }
    const path = c.id === 'ring' ? '' : '/stop';
    setRun({ kind: c.id, state: 'SENDING' });
    try {
      const s = await api.post(`/devices/${pick.selectedId}/sound-alert${path}`, { source: 'voice' });
      setRun({ kind: c.id, state: s.current?.state || 'COMMAND SENT' });
      track(c.id);
    } catch (e) { setRun({ kind: c.id, state: 'FAILED_TO_SEND', error: `${e.code}: ${e.message}` }); }
  };

  const start = async () => {
    setError(''); setHeard(''); setCmd(null); setRun(null);
    try { setStream(await navigator.mediaDevices.getUserMedia({ audio: true })); setMic('granted'); } catch (e) { setMic(e.name === 'NotAllowedError' ? 'denied' : 'unavailable'); setError(e.name === 'NotAllowedError' ? ERR['not-allowed'] : `Could not open the microphone: ${e.message}`); return; }
    const r = new SR(); r.lang = 'en-US'; r.interimResults = true; r.continuous = false; rec.current = r;
    r.onresult = (e) => { const text = Array.from(e.results).map((x) => x[0].transcript).join(' '); setHeard(text); if (e.results[e.results.length - 1].isFinal) { const c = parseIntent(text); if (c) exec(c); else setCmd({ id: 'none' }); } };
    r.onerror = (e) => setError(ERR[e.error] || `Voice error: ${e.error}`);
    r.onend = () => stopMic();
    r.start(); setListening(true);
  };

  if (pick.loading) return <Loader />;
  const s = status.data; const d = pick.device;
  const outcome = () => {
    if (!run) return null;
    const { kind, state, error: er } = run;
    if (state === 'SENDING') return <Notice>Sending the command to the server…</Notice>;
    if (state === 'FAILED_TO_SEND') return <Notice kind="error">Not sent. {er}</Notice>;
    if (state === 'ERROR') return <Notice kind="error">{er}</Notice>;
    if (state === 'FAILED') return <Notice kind="error"><strong>FAILED.</strong> The laptop reported an error: {er || 'unknown'}</Notice>;
    if (state === 'EXPIRED' || state === 'NO_ACK') return <Notice kind="warn"><strong>No acknowledgement.</strong> The laptop did not confirm the command in time, so nothing is known to have happened.</Notice>;
    if (kind === 'ring' && state === 'SOUND PLAYING') return <Notice kind="ok"><strong>SUCCESS.</strong> The laptop agent confirmed that sound is playing.</Notice>;
    if (kind === 'stop' && state === 'SOUND STOPPED') return <Notice kind="ok"><strong>SUCCESS.</strong> The sound is stopped (confirmed by the laptop, or cancelled before it was ever delivered).</Notice>;
    return <Notice>Delivery status: <strong>{state}</strong>. Waiting for the laptop to confirm…</Notice>;
  };

  return (
    <div className="stack" style={{ maxWidth: 860 }}>
      <PageHeader title="Voice Finder" subtitle="Speak a command, or use the manual buttons. A voice command only counts as done when the laptop acknowledges it." />
      {!SR && <Notice kind="warn">Voice recognition is not supported in this browser. Chrome or Edge work best. Use the manual buttons below instead.</Notice>}
      <ErrorBox error={pick.error} />
      <Card>
        <div className="form-grid"><Field label="Laptop"><select value={pick.selectedId} onChange={(e) => { pick.select(e.target.value); setRun(null); }}>{pick.devices?.map((x) => <option key={x.id} value={x.id}>{x.nickname}</option>)}</select></Field>
          <div><div className="small muted" style={{ marginBottom: 6 }}>Agent</div>{s ? <ConnBadge connection={s.connection} /> : <span className="muted">…</span>}</div></div>
      </Card>
      <Card>
        <div className="stack">
          <SoundWaves stream={stream} active={false} color="#21C8F6" />
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className={`btn btn-lg ${listening ? 'btn-danger' : 'btn-primary'}`} onClick={listening ? stopMic : start} disabled={!SR} data-testid="mic-button">{listening ? <><MicOff size={18} />Stop listening</> : <><Mic size={18} />Start listening</>}</button>
          </div>
          <div className="row small muted" style={{ justifyContent: 'center' }}><span>Microphone: <strong>{mic}</strong></span><span>Status: <strong>{listening ? 'LISTENING' : 'idle'}</strong></span></div>
          <p className="small muted center">Your browser may send audio to its speech service. LaptopGuard does not record or store audio.</p>
          {error && <Notice kind="error">{error}</Notice>}
          <div><div className="small muted">Recognized speech</div><div style={{ minHeight: 28, fontSize: '1.15rem' }} data-testid="heard">{heard ? `“${heard}”` : listening ? 'Listening…' : '—'}</div></div>
          {cmd?.id === 'none' && <Notice kind="warn">Not a supported command. Try: {COMMANDS.map((c) => `“${c.example}”`).join(', ')}.</Notice>}
          {cmd && cmd.id !== 'none' && <Notice>Command identified: <strong>{cmd.label}</strong></Notice>}
          {outcome()}
          {run && run.kind === 'ring' && STAGES.includes(run.state) && <div className="timeline">{STAGES.map((k) => <div key={k} className={`step ${STAGES.indexOf(k) < STAGES.indexOf(run.state) ? 'done' : k === run.state ? 'current' : ''}`}>{k}</div>)}</div>}
        </div>
      </Card>
      {cmd?.id === 'status' && d && (
        <Card><div className="card-head"><h2><Activity size={18} />{d.nickname} status</h2></div>
          <div className="row gap-s"><StatusBadge status={d.tracking.status} /><ConnBadge connection={d.tracking.connection} /></div>
          <dl className="kv"><dt>Agent last seen</dt><dd>{d.tracking.last_agent_seen_at ? timeAgo(d.tracking.last_agent_seen_at) : 'never'}</dd><dt>Bluetooth</dt><dd>{d.bluetooth_status.status.replace(/_/g, ' ')}</dd><dt>Wi-Fi</dt><dd>{d.wifi_status.status.replace(/_/g, ' ')}</dd><dt>Verification</dt><dd>{d.verification_status.replace('_', ' ')}</dd></dl></Card>
      )}
      <Card>
        <h2>Manual controls</h2>
        <p className="small muted">Supported phrases: {COMMANDS.map((c) => `“${c.example}”`).join(' · ')}</p>
        <div className="row"><button className="btn" onClick={() => exec(COMMANDS[2])}><MapPin size={16} />Show laptop location</button><button className="btn" onClick={() => exec(COMMANDS[1])}><Activity size={16} />Check laptop status</button><button className="btn btn-primary" onClick={() => exec(COMMANDS[3])} disabled={!pick.selectedId || d?.is_demo}><Volume2 size={16} />Make laptop ring</button><button className="btn btn-danger" onClick={() => exec(COMMANDS[0])} disabled={!pick.selectedId || d?.is_demo}><Square size={16} />Stop sound</button></div>
      </Card>
    </div>
  );
}
