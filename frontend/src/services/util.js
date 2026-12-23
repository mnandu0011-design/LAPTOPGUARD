export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const fmtCoord = (n) => (typeof n === 'number' ? n.toFixed(5) : '—');
export function timeAgo(iso) {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
export const SOURCE_LABEL = { gps: 'GPS', 'windows-location': 'Windows Location', wifi: 'Wi-Fi (approximate)', ip: 'IP address (approximate)', demo: 'DEMO data' };
export const STATUS_TEXT = {
  LIVE: 'A recent position was received directly from the laptop agent, and the agent is online.',
  LAST_SEEN: 'No agent is actively reporting. This is the last known position, not the current one.',
  OFFLINE: 'The agent has stopped checking in. This is the last known position. Whether the laptop is asleep, hibernating, shut down or just offline cannot be determined by software.',
  LOCATION_UNAVAILABLE: 'The agent is online but is not delivering a fresh position (for example Windows Location Services is off). Any position shown is old.',
  NO_LOCATION: 'No location report or detection exists yet.',
  DEMO: 'Sample data. This is not a real device location.',
};
export const maskSerial = (s) => (s && s.length > 4 ? `${'•'.repeat(s.length - 4)}${s.slice(-4)}` : s || '—');
export const POWER_LABEL = { on: 'Powered ON', wifi_disconnected: 'Wi-Fi disconnected', sleep: 'Sleep mode', hibernate: 'Hibernate', shutdown: 'Fully shut down', battery_empty: 'Battery empty' };
import { BRANDS as MAKERS } from '../../../shared/manufacturers.js';
export const BRANDS = [...MAKERS, 'Other'];
export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
