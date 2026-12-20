import { Fragment, useEffect } from 'react';
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';

const COLORS = { LIVE: '#00D6A0', LAST_SEEN: '#FFBF69', DEMO: '#21C8F6', NEARBY: '#21C8F6', NO_LOCATION: '#A9C0B7' };
const iconCache = {};
function icon(kind, status) {
  const key = `${kind}-${status}`;
  if (!iconCache[key]) {
    const live = status === 'LIVE' || kind === 'detector';
    iconCache[key] = L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -12],
      html: `<div class="lg-marker ${live ? '' : 'still'} ${kind === 'detector' ? 'square' : ''}" style="--c:${COLORS[kind === 'detector' ? 'NEARBY' : status] || COLORS.NO_LOCATION}"><span class="ring"></span><span class="core"></span></div>` });
  }
  return iconCache[key];
}

function Fit({ points }) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) map.setView(points[0], Math.max(map.getZoom(), 14));
    else map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 16 });
  }, [JSON.stringify(points)]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** markers: [{id, lat, lng, status, kind:'laptop'|'detector', accuracy, popup}] ; path: [[lat,lng],...] */
export default function LocationMap({ markers = [], path = [], tall = false }) {
  const pts = markers.map((m) => [m.lat, m.lng]);
  return (
    <div className={`map-box ${tall ? 'tall' : ''}`}>
      <MapContainer center={pts[0] || [20, 0]} zoom={pts.length ? 13 : 2} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {path.length > 1 && <Polyline positions={path} pathOptions={{ color: '#21C8F6', weight: 3, opacity: 0.7, dashArray: '6 8' }} />}
        {markers.map((m) => (
          <Fragment key={m.id}>
            {m.accuracy > 0 && <Circle center={[m.lat, m.lng]} radius={m.accuracy} pathOptions={{ color: COLORS[m.kind === 'detector' ? 'NEARBY' : m.status] || '#00D6A0', weight: 1, fillOpacity: 0.08 }} />}
            <Marker position={[m.lat, m.lng]} icon={icon(m.kind || 'laptop', m.status)}><Popup>{m.popup}</Popup></Marker>
          </Fragment>
        ))}
        <Fit points={pts} />
      </MapContainer>
    </div>
  );
}
