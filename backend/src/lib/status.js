// Pure function: decides honest tracking labels. Never invents a location.
//  LIVE                 fresh report from an ONLINE agent
//  LOCATION_UNAVAILABLE agent is online but no fresh position is arriving (provider returned nothing)
//  OFFLINE              agent paired but silent: the last known position is kept, current state unknown
//  LAST_SEEN            a position exists but no active agent is reporting (revoked, paused, never connected)
//  NO_LOCATION          nothing was ever reported
//  DEMO                 sample data
// sleep_status is SLEEP_STATUS_UNKNOWN whenever the agent is silent: software cannot tell sleep, hibernation,
// shutdown, or a network failure apart unless a hardware test for this exact model proved otherwise.
const ms = (s) => (s ? Date.parse(s) : NaN);

export function computeTracking({ device, latest, agent, now = Date.now(), cfg }) {
  let connection = 'NOT_PAIRED';
  if (agent) {
    if (agent.revoked_at) connection = 'REVOKED';
    else connection = agent.last_seen_at && now - ms(agent.last_seen_at) <= cfg.agentOnlineSeconds * 1000 ? 'ONLINE' : 'OFFLINE';
  }
  const paused = !!(agent && !agent.revoked_at && agent.tracking_paused);
  let status = 'NO_LOCATION';
  let ageSeconds = null;
  const fresh = latest && now - ms(latest.recorded_at) <= cfg.freshnessSeconds * 1000;
  if (latest) ageSeconds = Math.max(0, Math.round((now - ms(latest.recorded_at)) / 1000));
  if (latest?.is_demo || device.is_demo) status = 'DEMO';
  else if (connection === 'ONLINE' && !paused) status = latest ? (fresh ? 'LIVE' : 'LOCATION_UNAVAILABLE') : 'LOCATION_UNAVAILABLE';
  else if (latest) status = connection === 'OFFLINE' && !paused ? 'OFFLINE' : 'LAST_SEEN';
  const approximate = !!latest && !latest.is_demo && (latest.source === 'ip' || latest.source === 'wifi' || (latest.accuracy_m ?? 0) > 1000);
  const silent = status === 'OFFLINE' || (connection === 'OFFLINE' && !latest);
  return {
    status, connection, tracking_paused: paused, last_agent_seen_at: agent?.last_seen_at ?? null, age_seconds: ageSeconds, approximate,
    last_known: !!latest && status !== 'LIVE' && status !== 'DEMO', sleep_status: silent ? 'SLEEP_STATUS_UNKNOWN' : null,
  };
}

// Bluetooth dashboard status from REAL evidence only (agent diagnostics, detections, detector registration).
export function bluetoothStatus({ diag, device, hasDetection, activeDetectors }) {
  if (device.is_demo) return { status: 'NOT_TESTED', detail: 'Demo laptop: no hardware.' };
  if (hasDetection) return { status: 'DETECTION_RECEIVED', detail: 'A detector really reported this laptop.' };
  const s = diag?.bluetooth_state;
  if (!s) return { status: 'NOT_TESTED', detail: 'The laptop agent has not reported a Bluetooth check yet.' };
  if (s === 'ENABLED' && device.ble_enabled && !activeDetectors) return { status: 'DETECTOR_NOT_CONNECTED', detail: 'Adapter enabled, but no detector phone is registered to scan for it.' };
  if (['ENABLED', 'DISABLED', 'NOT_SUPPORTED', 'PERMISSION_DENIED', 'AVAILABLE'].includes(s)) return { status: s, detail: diag.bluetooth_detail || null };
  return { status: 'NOT_TESTED', detail: diag.bluetooth_detail || 'The agent could not determine the Bluetooth state.' };
}

export function wifiStatus(diag, device) {
  if (device.is_demo || !diag) return { status: 'NOT_TESTED', detail: 'No network check received from the laptop agent yet.' };
  if (diag.wifi_adapter === 'ABSENT') return { status: 'NO_ADAPTER', detail: 'No Wi-Fi adapter found.' };
  if (diag.wifi_state === 'CONNECTED') return { status: diag.internet === 1 ? 'CONNECTED' : 'CONNECTED_NO_INTERNET', detail: diag.internet === 1 ? 'Connected and internet reachable.' : 'Connected to Wi-Fi but the internet check failed.' };
  if (['DISCONNECTED', 'DISABLED'].includes(diag.wifi_state)) return { status: diag.wifi_state, detail: null };
  return { status: 'UNKNOWN', detail: 'The agent could not read the Wi-Fi state.' };
}
