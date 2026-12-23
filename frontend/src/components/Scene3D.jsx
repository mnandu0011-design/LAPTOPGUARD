import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { reducedMotion } from '../services/util.js';

// Lid hinge angle (radians): negative = open, positive = closed.
const LID = { open: -0.32, closed: 1.5 };

function LaptopModel({ lid = LID.open, screen = '#00D6A0', screenIntensity = 0.9, spin = true, pulse = false }) {
  const group = useRef(), hinge = useRef(), scr = useRef();
  const still = reducedMotion();
  useFrame((st, dt) => {
    if (spin && !still) group.current.rotation.y += dt * 0.32;
    hinge.current.rotation.x = THREE.MathUtils.lerp(hinge.current.rotation.x, lid, Math.min(1, dt * 4));
    if (scr.current) scr.current.material.emissiveIntensity = screenIntensity * (pulse && !still ? 0.65 + 0.35 * Math.sin(st.clock.elapsedTime * 2.2) : 1);
  });
  return (
    <group ref={group} rotation={[0.25, 0.6, 0]} position={[0, -0.5, 0]}>
      <mesh><boxGeometry args={[3.2, 0.12, 2.2]} /><meshStandardMaterial color="#15382f" metalness={0.75} roughness={0.32} /></mesh>
      <mesh position={[0, 0.065, 0.12]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[2.8, 1.15]} /><meshStandardMaterial color="#0a1f1b" emissive="#00D6A0" emissiveIntensity={0.14} /></mesh>
      <mesh position={[0, 0.065, 0.85]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.9, 0.5]} /><meshStandardMaterial color="#123a31" metalness={0.5} roughness={0.4} /></mesh>
      <group ref={hinge} position={[0, 0.06, -1.1]} rotation={[LID.open, 0, 0]}>
        <mesh position={[0, 1.05, 0]}><boxGeometry args={[3.2, 2.1, 0.08]} /><meshStandardMaterial color="#12332c" metalness={0.8} roughness={0.28} /></mesh>
        <mesh ref={scr} position={[0, 1.05, 0.045]}><planeGeometry args={[2.95, 1.85]} /><meshStandardMaterial color="#04141a" emissive={screen} emissiveIntensity={screenIntensity} /></mesh>
      </group>
    </group>
  );
}

function Rings() {
  const refs = [useRef(), useRef(), useRef()];
  const still = reducedMotion();
  useFrame((st) => {
    refs.forEach((r, i) => {
      const t = still ? i / 3 : ((st.clock.elapsedTime * 0.4 + i / 3) % 1);
      r.current.scale.setScalar(1 + t * 1.6);
      r.current.material.opacity = (1 - t) * 0.55;
    });
  });
  return refs.map((r, i) => (
    <mesh key={i} ref={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.95, 0]}>
      <torusGeometry args={[2.1, 0.012, 8, 96]} /><meshBasicMaterial color="#00D6A0" transparent opacity={0.4} />
    </mesh>
  ));
}

function Particles({ count = 110 }) {
  const ref = useRef();
  const pos = useMemo(() => { const a = new Float32Array(count * 3); for (let i = 0; i < count; i++) { a[i * 3] = (Math.random() - 0.5) * 9; a[i * 3 + 1] = (Math.random() - 0.5) * 5; a[i * 3 + 2] = (Math.random() - 0.5) * 6; } return a; }, [count]);
  useFrame((st, dt) => { if (!reducedMotion()) { ref.current.rotation.y += dt * 0.04; ref.current.position.y = Math.sin(st.clock.elapsedTime * 0.5) * 0.12; } });
  return <points ref={ref}><bufferGeometry><bufferAttribute attach="attributes-position" count={count} array={pos} itemSize={3} /></bufferGeometry><pointsMaterial color="#21C8F6" size={0.035} transparent opacity={0.75} sizeAttenuation /></points>;
}

function Lights() { return <><ambientLight intensity={0.55} /><directionalLight position={[3, 5, 4]} intensity={1.2} color="#bffff0" /><pointLight position={[-3, 1, 2]} intensity={14} color="#21C8F6" /></>; }

/** Hero laptop with scanning rings and floating particles (login/landing/dashboard). */
export default function LaptopScene({ rings = true, particles = true }) {
  return (
    <Canvas dpr={[1, 1.5]} frameloop={reducedMotion() ? 'demand' : 'always'} camera={{ position: [0, 1.2, 6], fov: 42 }} gl={{ antialias: true, powerPreference: 'low-power' }}>
      <Lights />
      <LaptopModel />
      {rings && <Rings />}
      {particles && <Particles />}
    </Canvas>
  );
}

const POWER = {
  on: { lid: LID.open, screen: '#00D6A0', screenIntensity: 1, pulse: false },
  wifi_disconnected: { lid: LID.open, screen: '#21C8F6', screenIntensity: 0.8, pulse: true },
  sleep: { lid: LID.open, screen: '#FFBF69', screenIntensity: 0.22, pulse: true },
  hibernate: { lid: LID.open, screen: '#21C8F6', screenIntensity: 0.04, pulse: false },
  shutdown: { lid: LID.closed, screen: '#000000', screenIntensity: 0, pulse: false },
  battery_empty: { lid: LID.open, screen: '#FF5C65', screenIntensity: 0.12, pulse: true },
};
/** Illustration of a power state. It is not live data from any device. */
export function PowerScene({ state = 'on' }) {
  const p = POWER[state] || POWER.on;
  return (
    <Canvas dpr={[1, 1.5]} frameloop={reducedMotion() ? 'demand' : 'always'} camera={{ position: [0, 1.4, 6.2], fov: 40 }} gl={{ antialias: true, powerPreference: 'low-power' }}>
      <Lights />
      <LaptopModel {...p} spin />
      <Particles count={50} />
    </Canvas>
  );
}
