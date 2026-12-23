import { Component, lazy, Suspense, useMemo } from 'react';
import { Laptop } from 'lucide-react';

const Hero = lazy(() => import('./Scene3D.jsx'));
const Power = lazy(() => import('./Scene3D.jsx').then((m) => ({ default: m.PowerScene })));

class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <Fallback note="3D preview unavailable on this device" /> : this.props.children; }
}
const Fallback = ({ note }) => <div className="scene-fallback"><div className="center"><Laptop size={56} color="#00D6A0" /><div className="small muted">{note}</div></div></div>;
const webglOk = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } };

/** Lazy-loaded, error-isolated 3D wrapper. The app never depends on it to function. */
export default function SceneFrame({ kind = 'hero', state, tall = false }) {
  const ok = useMemo(webglOk, []);
  return (
    <div className={`scene ${tall ? 'tall' : ''}`} aria-hidden="true">
      {!ok ? <Fallback note="WebGL is not available" /> : (
        <Boundary><Suspense fallback={<Fallback note="Loading 3D…" />}>{kind === 'power' ? <Power state={state} /> : <Hero />}</Suspense></Boundary>
      )}
    </div>
  );
}
