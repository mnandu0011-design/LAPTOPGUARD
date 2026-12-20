import { Link } from 'react-router-dom';
import { Card, PageHeader } from '../components/ui.jsx';

const FAQ = [
  ['Why does my laptop show LAST SEEN instead of LIVE?', 'LIVE is shown only when a report arrived within the live window (5 minutes by default). Older reports are the last known position, not the current one.'],
  ['Can LaptopGuard find a laptop that is shut down?', 'No. Ordinary software cannot run or transmit when a laptop is off or its battery is empty. Some models may support limited Bluetooth discovery in sleep mode, but this must be proven by testing on the Sleep-Mode Research page.'],
  ['What does NEARBY DETECTED mean?', 'An opted-in detector saw your laptop\'s rotating Bluetooth identifier. The position shown is where the detector was, which is close to but not exactly the laptop.'],
  ['Why does the Sound Finder say DEVICE OFFLINE?', 'The agent has not checked in within the last 90 seconds. The laptop must be awake, connected and running the agent.'],
  ['Why is a location marked APPROXIMATE?', 'IP-address and Wi-Fi estimates are not GPS and may be kilometres off. The site always shows the source.'],
  ['How do I stop tracking?', 'Open the device page or Security Settings and choose Pause tracking or Revoke agent access.'],
  ['I forgot my password.', 'Use Forgot password. In this local build no email is sent: the reset code is printed in the backend terminal window.'],
];
export default function Help() {
  return (
    <div className="stack" style={{ maxWidth: 860 }}>
      <PageHeader title="Help and Support" subtitle="Quick start, status labels and answers." />
      <Card><h2>Quick start</h2><ol className="muted" style={{ paddingLeft: 20, margin: 0 }}>
        <li><Link to="/devices/new">Add your laptop</Link>.</li><li>Open the device page, give consent and pair the agent. Copy the token.</li>
        <li>On the laptop run <code>python agent.py setup</code> then <code>python agent.py run</code> (see the README).</li><li>Watch real reports appear in <Link to="/tracking">Live Tracking</Link>.</li><li>Try the <Link to="/sound">Sound Finder</Link> while the agent is running.</li></ol></Card>
      <Card><h2>Status labels</h2><div className="stack gap-s">
        {[['live', 'LIVE', 'Fresh report received from the laptop agent.'], ['last_seen', 'LAST SEEN', 'Latest report is older than the live window.'], ['offline', 'OFFLINE', 'Agent has not checked in. Current position unknown.'], ['no_location', 'NO LOCATION', 'No report or detection exists.'], ['demo', 'DEMO', 'Sample data, not a real device.'], ['nearby', 'NEARBY DETECTED', 'A detector saw the laptop. Shows detector position.']].map(([c, l, d]) => <div className="row" key={l}><span className={`badge ${c}`} style={{ minWidth: 130, justifyContent: 'center' }}>{l}</span><span className="muted small">{d}</span></div>)}</div></Card>
      <Card><h2>Frequently asked questions</h2>{FAQ.map(([q, a]) => <details className="faq" key={q}><summary>{q}</summary><p>{a}</p></details>)}</Card>
      <Card><h2>Still stuck?</h2><p className="muted">Check the README troubleshooting section and the backend terminal for error messages. This is a local project, so there is no support server.</p></Card>
    </div>
  );
}
