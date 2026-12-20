// Radar for Bluetooth page. Blips = real detections only. Ring distance maps to signal strength (RSSI); angle is not meaningful.
export default function Radar({ detections = [] }) {
  const recent = detections.filter((d) => Date.now() - Date.parse(d.detected_at) < 15 * 60 * 1000);
  const blips = recent.slice(0, 12).map((d, i) => {
    const rssi = typeof d.rssi === 'number' ? d.rssi : -80;
    const strength = Math.min(1, Math.max(0, (rssi + 100) / 60)); // -100 weak .. -40 strong
    const r = 0.9 - strength * 0.7; const a = (i * 137.5 * Math.PI) / 180;
    return { id: d.id, left: 50 + Math.cos(a) * r * 50, top: 50 + Math.sin(a) * r * 50 };
  });
  return (
    <div>
      <div className={`radar ${blips.length ? '' : 'idle'}`} role="img" aria-label={blips.length ? `${blips.length} recent detections` : 'No recent detections'}>
        <svg viewBox="0 0 100 100"><g fill="none" stroke="rgba(0,214,160,.28)" strokeWidth=".4"><circle cx="50" cy="50" r="16" /><circle cx="50" cy="50" r="32" /><circle cx="50" cy="50" r="48" /><path d="M50 2V98M2 50H98" /></g></svg>
        <div className="sweep" />
        {blips.map((b) => <span key={b.id} className="blip" style={{ left: `${b.left}%`, top: `${b.top}%` }} />)}
      </div>
      <p className="small muted center" style={{ marginTop: 10 }}>{blips.length ? `${blips.length} real detection(s) in the last 15 minutes. Closer to the centre = stronger signal.` : 'Listening for detector reports. No detections in the last 15 minutes.'}</p>
    </div>
  );
}
