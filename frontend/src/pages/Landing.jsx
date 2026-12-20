import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bluetooth, Lock, MapPin, ShieldCheck, Volume2, History } from 'lucide-react';
import SceneFrame from '../components/SceneFrame.jsx';
import { Logo } from '../components/Layout.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const FEATURES = [
  [MapPin, 'Verified location only', 'The map shows reports your laptop agent actually sent, with source, accuracy and time. Old reports are labelled LAST SEEN, never LIVE.'],
  [Volume2, 'Remote Sound Finder', 'Make an awake, online laptop ring. PLAYING appears only after the agent confirms the audio started.'],
  [Bluetooth, 'Bluetooth research', 'Opt-in detectors report real BLE sightings. The site labels them as the detector\'s position, not laptop GPS.'],
  [History, 'Location history', 'Review timestamped reports for your own devices and clear them whenever you choose.'],
  [Lock, 'Consent and control', 'Pause tracking or revoke an agent at any time. Every sound command is authenticated and expires.'],
  [ShieldCheck, 'Honest by design', 'Sleep-mode support is shown only for models with repeatable test evidence. Nothing is simulated as real.'],
];
const POWER = [
  ['Powered on, internet available', 'Online location reports and remote sound', 'Needs consent, the agent and a connection.'],
  ['Powered on, Wi-Fi off', 'BLE proximity discovery may be possible', 'Laptop must advertise and a detector must be nearby.'],
  ['Sleep mode', 'Research target', 'Only after repeatable tests on the exact model.'],
  ['Hibernate', 'Not guaranteed', 'Most systems suspend wireless activity.'],
  ['Shut down or battery empty', 'Not available with ordinary software', 'No software runs without power.'],
];

export default function Landing() {
  const { user } = useAuth();
  return (
    <div>
      <nav className="landing-nav">
        <Link to="/" className="brand" style={{ padding: 0 }}><Logo />LaptopGuard</Link>
        <div className="row">{user ? <Link className="btn btn-primary" to="/dashboard">Open dashboard</Link> : <><Link className="btn" to="/login">Log in</Link><Link className="btn btn-primary" to="/register">Create account</Link></>}</div>
      </nav>
      <header className="hero">
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <span className="badge info">Local build &middot; consent-based</span>
          <h1 style={{ marginTop: 14 }}>Know where your laptop was last seen, and what is actually proven.</h1>
          <p className="lead">LaptopGuard tracks laptops you own with a permission-based agent, rings them on demand and keeps a private location history. It tells you plainly when a position is live, old or only a nearby sighting.</p>
          <div className="row"><Link className="btn btn-primary btn-lg" to="/register">Register your laptop</Link><Link className="btn btn-lg" to="/login">Log in</Link></div>
        </motion.div>
        <SceneFrame kind="hero" tall />
      </header>
      <section className="section">
        <h2>What you get</h2>
        <div className="grid cols-3">{FEATURES.map(([Icon, t, d]) => <div className="card" key={t}><Icon color="#00D6A0" size={26} /><h3 style={{ marginTop: 10 }}>{t}</h3><p className="muted" style={{ margin: 0 }}>{d}</p></div>)}</div>
      </section>
      <section className="section">
        <h2>What works in each power state</h2>
        <div className="card table-wrap"><table><thead><tr><th>Laptop condition</th><th>Expected capability</th><th>Condition</th></tr></thead><tbody>{POWER.map((r) => <tr key={r[0]}><td><strong>{r[0]}</strong></td><td>{r[1]}</td><td className="muted">{r[2]}</td></tr>)}</tbody></table></div>
        <p className="muted small" style={{ marginTop: 12 }}>A serial or model number identifies a laptop but never transmits its location.</p>
      </section>
      <footer className="section muted small center">LaptopGuard &middot; Open Innovation project &middot; runs locally on your computer</footer>
    </div>
  );
}
