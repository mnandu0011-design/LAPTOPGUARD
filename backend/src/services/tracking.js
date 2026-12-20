import { AppError } from '../lib/errors.js';
import { sha256 } from '../repositories/index.js';

export function createTrackingService({ repos, config, notify }) {
  return {
    authenticateAgent(raw) {
      const a = repos.agents.byTokenHash(sha256(raw));
      if (!a) throw new AppError(401, 'AGENT_UNAUTHENTICATED', 'Unknown agent token.');
      if (a.revoked_at) throw new AppError(401, 'AGENT_REVOKED', 'This agent was revoked by the owner. Stop the agent.');
      return a;
    },
    heartbeat(agent, version) {
      repos.agents.touch(agent.id, version);
      return { tracking_paused: !!agent.tracking_paused, server_time: new Date().toISOString() };
    },
    ingestLocation(agent, body) {
      if (agent.tracking_paused) throw new AppError(403, 'TRACKING_PAUSED', 'The owner paused tracking. Location was not stored.');
      const recorded = body.recorded_at ? Date.parse(body.recorded_at) : Date.now();
      const now = Date.now();
      if (recorded > now + 2 * 60 * 1000) throw new AppError(422, 'FUTURE_TIMESTAMP', 'recorded_at is in the future.');
      if (recorded < now - 24 * 3600 * 1000) throw new AppError(422, 'STALE_REPORT', 'Reports older than 24 hours are rejected.');
      repos.agents.touch(agent.id, body.agent_version);
      const id = repos.locations.insert({ device_id: agent.device_id, agent_id: agent.id, latitude: body.latitude, longitude: body.longitude, accuracy_m: body.accuracy_m, source: body.source, recorded_at: new Date(recorded).toISOString() });
      const device = repos.devices.get(agent.device_id);
      if (device.status === 'missing' && !repos.notifications.recentAlert(device.id, 'lost_device_report', new Date(now - 10 * 60 * 1000).toISOString())) {
        repos.notifications.createAlert(device.owner_id, device.id, 'lost_device_report', `${device.nickname} reported a new location (${body.source}).`);
        notify(device.owner_id, 'lost_device_report', `New report from ${device.nickname}`, 'A lost laptop just reported a location. Open Live Tracking.');
      }
      return { id };
    },
  };
}
