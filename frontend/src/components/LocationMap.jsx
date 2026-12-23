import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { hasMapsKey, loadGoogleMaps } from '../services/googleMaps.js';

const COLORS = { LIVE: '#00A67E', LAST_SEEN: '#E69A2E', OFFLINE: '#7A8A99', LOCATION_UNAVAILABLE: '#E69A2E', DEMO: '#21C8F6', NEARBY: '#1976D2', NO_LOCATION: '#7A8A99', POINT: '#5B7C99' };
export const MAP_STATUS_LABEL = { LIVE: 'LIVE', LAST_SEEN: 'LAST SEEN', OFFLINE: 'OFFLINE', LOCATION_UNAVAILABLE: 'LOCATION UNAVAILABLE', DEMO: 'DEMO', NO_LOCATION: 'NO LOCATION', DETECTOR: 'DETECTOR SIGHTING', POINT: 'HISTORY' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function symbol(maps, m) {
  const detector = m.kind === 'detector', point = m.kind === 'point';
  const color = COLORS[detector ? 'NEARBY' : point ? 'POINT' : m.status] || COLORS.NO_LOCATION;
  return {
    path: detector ? 'M-9,-9 L9,-9 L9,9 L-9,9 Z' : maps.SymbolPath.CIRCLE,
    scale: detector ? 1 : point ? 4 : 9, fillColor: color, fillOpacity: m.status === 'DEMO' ? 0.55 : 1, strokeColor: '#fff', strokeWeight: 2,
    labelOrigin: new maps.Point(0, point ? -2.5 : detector ? -1.9 : -2.4),
  };
}
function infoHtml(m) {
  const head = m.kind === 'detector' ? `<div style="font-weight:700">${esc(m.title)}</div><div style="color:#b3261e;font-weight:600">Detector sighting: this is the position of the detecting phone, not the laptop's GPS.</div>`
    : `<div style="font-weight:700">${esc(m.title)}</div><div>${esc(MAP_STATUS_LABEL[m.status] || m.status)}</div>`;
  return `<div style="font-family:system-ui,sans-serif;font-size:13px;color:#102a43;max-width:260px">${head}${(m.lines || []).map((l) => `<div>${esc(l)}</div>`).join('')}${m.href ? `<a href="${esc(m.href)}" data-lg-link style="color:#0b6bcb">Open device</a>` : ''}</div>`;
}

/**
 * markers: [{ id, lat, lng, status, kind:'laptop'|'detector'|'point', accuracy, title, lines:[], href }]
 * path: [[lat,lng],...]  focusId: marker id to centre on (changes re-centre the map; live updates do not).
 * Shows only coordinates that were actually reported; with no markers it shows a message, never a guessed location.
 */
export default function LocationMap({ markers = [], path = [], focusId = null, tall = false, emptyMessage = 'No location has been reported yet.' }) {
  const el = useRef(null); const state = useRef({ map: null, items: new Map(), line: null, info: null, fitted: false, lastFocus: null });
  const [status, setStatus] = useState(hasMapsKey() ? 'loading' : 'nokey'); const [err, setErr] = useState('');
  const [mapsApi, setMapsApi] = useState(null);

  useEffect(() => {
    if (!hasMapsKey()) return undefined;
    let dead = false;
    loadGoogleMaps().then((maps) => { if (!dead) { setMapsApi(maps); setStatus('ready'); } }).catch((e) => { if (!dead) { setErr(e.message); setStatus('error'); } });
    return () => { dead = true; };
  }, []);

  useEffect(() => {
    if (status !== 'ready' || !mapsApi || !el.current) return;
    const maps = mapsApi, st = state.current;
    if (!st.map) {
      st.map = new maps.Map(el.current, { center: { lat: markers[0]?.lat ?? 20, lng: markers[0]?.lng ?? 0 }, zoom: markers.length ? 14 : 2, zoomControl: true, mapTypeControl: true, streetViewControl: true, fullscreenControl: true, scaleControl: true, rotateControl: true, gestureHandling: 'cooperative', mapTypeControlOptions: { mapTypeIds: ['roadmap', 'satellite', 'hybrid', 'terrain'] } });
      st.info = new maps.InfoWindow();
    }
    // sync markers by id: live updates move existing markers instead of rebuilding the map
    const seen = new Set();
    for (const m of markers) {
      seen.add(m.id);
      const pos = { lat: m.lat, lng: m.lng };
      let it = st.items.get(m.id);
      if (!it) {
        it = { marker: new maps.Marker({ map: st.map, position: pos }), circle: null, data: m };
        it.marker.addListener('click', () => { st.info.setContent(infoHtml(it.data)); st.info.open({ map: st.map, anchor: it.marker }); });
        st.items.set(m.id, it);
      }
      it.data = m;
      it.marker.setPosition(pos); it.marker.setIcon(symbol(maps, m)); it.marker.setTitle(`${m.title} - ${MAP_STATUS_LABEL[m.kind === 'detector' ? 'DETECTOR' : m.status] || m.status}`);
      it.marker.setLabel(m.kind === 'point' ? null : { text: m.title, color: '#102a43', fontSize: '12px', fontWeight: '700', className: 'lg-map-label' });
      it.marker.setZIndex(m.kind === 'laptop' ? 3 : m.kind === 'detector' ? 2 : 1);
      if (m.accuracy > 0 && m.kind !== 'point') {
        const opts = { center: pos, radius: m.accuracy, strokeColor: symbol(maps, m).fillColor, strokeOpacity: 0.7, strokeWeight: 1, fillColor: symbol(maps, m).fillColor, fillOpacity: 0.1, map: st.map, clickable: false };
        if (it.circle) it.circle.setOptions(opts); else it.circle = new maps.Circle(opts);
      } else if (it.circle) { it.circle.setMap(null); it.circle = null; }
    }
    for (const [id, it] of st.items) if (!seen.has(id)) { it.marker.setMap(null); it.circle?.setMap(null); st.items.delete(id); }
    // history path
    const pathPts = path.map(([lat, lng]) => ({ lat, lng }));
    if (pathPts.length > 1) {
      const o = { path: pathPts, strokeColor: '#1976D2', strokeOpacity: 0.75, strokeWeight: 3, map: st.map };
      if (st.line) st.line.setOptions(o); else st.line = new maps.Polyline(o);
    } else if (st.line) { st.line.setMap(null); st.line = null; }
    // focus: on first draw and whenever the selected laptop changes
    if (!st.fitted || st.lastFocus !== focusId) {
      const f = markers.find((m) => m.id === focusId);
      if (f) { st.map.setCenter({ lat: f.lat, lng: f.lng }); st.map.setZoom(Math.max(st.map.getZoom() || 0, f.accuracy > 2000 ? 12 : 15)); }
      else if (markers.length === 1) { st.map.setCenter({ lat: markers[0].lat, lng: markers[0].lng }); st.map.setZoom(15); }
      else if (markers.length > 1) { const b = new maps.LatLngBounds(); markers.forEach((m) => b.extend({ lat: m.lat, lng: m.lng })); st.map.fitBounds(b, 48); }
      st.fitted = markers.length > 0; st.lastFocus = focusId;
    }
  }, [status, mapsApi, markers, path, focusId]);

  const cls = `map-box ${tall ? 'tall' : ''}`;
  if (status === 'nokey') return <div className={cls} data-testid="map-nokey"><div className="map-msg"><strong>Google Maps is not configured.</strong><p>Set <code>VITE_GOOGLE_MAPS_API_KEY</code> in <code>frontend/.env.local</code> (or as a Render build variable) and rebuild. See docs/google-maps.md.</p>{markers.length > 0 && <Coords markers={markers} />}</div></div>;
  if (status === 'error') return <div className={cls} data-testid="map-error"><div className="map-msg"><strong>The map could not be loaded.</strong><p>{err}</p>{markers.length > 0 && <Coords markers={markers} />}</div></div>;
  return (
    <div className={cls} data-testid="map">
      {status === 'loading' && <div className="map-msg">Loading Google Maps…</div>}
      {markers.length === 0 && status === 'ready' && <div className="map-overlay" data-testid="map-empty">{emptyMessage}</div>}
      <div ref={el} style={{ position: 'absolute', inset: 0 }} />
    </div>
  );
}

function Coords({ markers }) {
  return <ul className="small" style={{ textAlign: 'left', margin: '8px 0 0', paddingLeft: 18 }}>{markers.slice(0, 6).map((m) => <li key={m.id}>{m.title}: {m.lat.toFixed(5)}, {m.lng.toFixed(5)}{m.href && <> · <Link to={m.href}>open</Link></>}</li>)}</ul>;
}
