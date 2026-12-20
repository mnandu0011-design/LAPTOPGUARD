import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, MicOff, MapPin, Volume2 } from 'lucide-react';
import { Card, Notice, PageHeader } from '../components/ui.jsx';
import SoundWaves from '../components/SoundWaves.jsx';

const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
function intent(text) {
  const t = text.toLowerCase();
  if (/where.*(laptop|computer)|locate.*(laptop|computer)|track.*(laptop|computer)/.test(t)) return { id: 'where', label: 'Open Live Tracking', to: '/tracking' };
  if (/(find|ring|play|sound|beep).*(laptop|computer|sound)|make.*(laptop|computer).*(ring|sound)/.test(t)) return { id: 'sound', label: 'Open Sound Finder', to: '/sound' };
  return null;
}
const ERR = { 'not-allowed': 'Microphone permission was denied. Allow it in your browser site settings, or use the buttons below.', 'service-not-allowed': 'Speech recognition is blocked by the browser.', 'no-speech': 'No speech was heard. Try again.', 'audio-capture': 'No microphone was found.', network: 'Speech recognition needs an internet connection in this browser.' };

export default function Voice() {
  const nav = useNavigate();
  const [listening, setListening] = useState(false); const [stream, setStream] = useState(null); const [heard, setHeard] = useState(''); const [cmd, setCmd] = useState(null); const [error, setError] = useState('');
  const rec = useRef(null);
  const stop = () => { rec.current?.stop(); setStream((s) => { s?.getTracks().forEach((t) => t.stop()); return null; }); setListening(false); };
  useEffect(() => () => { rec.current?.abort(); }, []);
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);

  const start = async () => {
    setError(''); setHeard(''); setCmd(null);
    try { setStream(await navigator.mediaDevices.getUserMedia({ audio: true })); } catch (e) { setError(e.name === 'NotAllowedError' ? ERR['not-allowed'] : 'Could not open the microphone: ' + e.message); return; }
    const r = new SR(); r.lang = 'en-US'; r.interimResults = true; r.continuous = false; rec.current = r;
    r.onresult = (e) => { const text = Array.from(e.results).map((x) => x[0].transcript).join(' '); setHeard(text); if (e.results[e.results.length - 1].isFinal) { const i = intent(text); setCmd(i || { id: 'none' }); if (i) setTimeout(() => nav(i.to), 900); } };
    r.onerror = (e) => setError(ERR[e.error] || `Voice error: ${e.error}`);
    r.onend = () => stop();
    r.start(); setListening(true);
  };

  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      <PageHeader title="Voice Finder" subtitle="Optional. Say “Where is my laptop?” to open Live Tracking, or “Find my laptop” to open the Sound Finder." />
      {!SR && <Notice kind="warn">Voice recognition is not supported in this browser. Chrome or Edge work best. Use the buttons below instead.</Notice>}
      <Card>
        <div className="stack">
          <SoundWaves stream={stream} active={false} color="#21C8F6" />
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className={`btn btn-lg ${listening ? 'btn-danger' : 'btn-primary'}`} onClick={listening ? stop : start} disabled={!SR}>{listening ? <><MicOff size={18} />Stop listening</> : <><Mic size={18} />Start listening</>}</button>
          </div>
          <p className="small muted center">Your browser may send audio to its speech service. Nothing is recorded or stored by LaptopGuard.</p>
          {error && <Notice kind="error">{error}</Notice>}
          <div><div className="small muted">Recognized</div><div style={{ minHeight: 28, fontSize: '1.15rem' }}>{heard ? `“${heard}”` : listening ? 'Listening…' : '—'}</div></div>
          {cmd?.id === 'none' && <Notice kind="warn">That was not a LaptopGuard command. Try “Where is my laptop?”.</Notice>}
          {cmd && cmd.id !== 'none' && <Notice kind="ok">Command understood: <strong>{cmd.label}</strong>…</Notice>}
        </div>
      </Card>
      <Card>
        <h2>Manual buttons</h2>
        <div className="row"><button className="btn" onClick={() => nav('/tracking')}><MapPin size={16} />Where is my laptop?</button><button className="btn" onClick={() => nav('/sound')}><Volume2 size={16} />Find my laptop with sound</button></div>
      </Card>
    </div>
  );
}
