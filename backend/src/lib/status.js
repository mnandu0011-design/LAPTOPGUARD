// Pure function: decides honest tracking labels. Never invents a location.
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
  if (latest) {
    ageSeconds = Math.max(0, Math.round((now - ms(latest.recorded_at)) / 1000));
    if (latest.is_demo || device.is_demo) status = 'DEMO';
    else if (ageSeconds <= cfg.freshnessSeconds && connection !== 'REVOKED' && !paused) status = 'LIVE';
    else status = 'LAST_SEEN';
  } else if (device.is_demo) status = 'DEMO';
  const approximate = !!latest && !latest.is_demo && (latest.source === 'ip' || latest.source === 'wifi' || (latest.accuracy_m ?? 0) > 1000);
  return { status, connection, tracking_paused: paused, last_agent_seen_at: agent?.last_seen_at ?? null, age_seconds: ageSeconds, approximate };
}
