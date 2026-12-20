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
  LIVE: 'A recent report was received directly from the laptop agent.',
  LAST_SEEN: 'The latest report is older than the live window. This is the last known location, not the current one.',
  NO_LOCATION: 'No verified location report or detection exists yet.',
  DEMO: 'Sample data. This is not a real device location.',
};
export const POWER_LABEL = { on: 'Powered ON', wifi_disconnected: 'Wi-Fi disconnected', sleep: 'Sleep mode', hibernate: 'Hibernate', shutdown: 'Fully shut down', battery_empty: 'Battery empty' };
export const BRANDS = ['HP', 'Dell', 'ASUS', 'Lenovo', 'Acer', 'MSI', 'Apple', 'Samsung', 'Microsoft', 'Other'];
export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
