import { AppError, notFound } from '../lib/errors.js';

const LABEL = { sent: 'COMMAND SENT', received: 'COMMAND RECEIVED', playing: 'SOUND PLAYING', stopped: 'SOUND STOPPED', expired: 'EXPIRED', failed: 'FAILED' };
const NEXT = { play: { sent: ['received', 'failed'], received: ['playing', 'stopped', 'failed'], playing: ['stopped', 'failed'] }, stop: { sent: ['received', 'failed'], received: ['stopped', 'failed'] } };

export function createSoundService({ repos, config, notify }) {
  const owned = (user, id) => repos.devices.getOwned(id, user.id) || (() => { throw notFound('Laptop not found'); })();
  const agentState = (device) => {
    const a = repos.agents.activeForDevice(device.id);
    if (!a) return { agent: null, connection: 'AGENT_NOT_CONNECTED', online: false };
    const online = a.last_seen_at && Date.now() - Date.parse(a.last_seen_at) <= config.agentOnlineSeconds * 1000;
    return { agent: a, connection: online ? 'ONLINE' : 'DEVICE_OFFLINE', online: !!online };
  };
  const requireOnline = (device) => {
    const s = agentState(device);
    if (!s.agent) throw new AppError(409, 'AGENT_NOT_CONNECTED', 'No authorized agent is paired with this laptop.');
    if (!s.online) throw new AppError(409, 'DEVICE_OFFLINE', 'The laptop agent is offline. It must be awake, online and running.');
    return s.agent;
  };
  const view = (c) => c && ({ id: c.id, command: c.command, status: c.status, state: LABEL[c.status], error: c.error, created_at: c.created_at, expires_at: c.expires_at, acknowledged_at: c.acknowledged_at });

  function status(user, id) {
    const d = owned(user, id);
    repos.sound.expireStale(new Date().toISOString());
    const s = agentState(d);
    const play = repos.sound.latestPlay(d.id);
    return { connection: s.connection, agent_last_seen_at: s.agent?.last_seen_at ?? null, ttl_seconds: config.soundTtlSeconds, current: view(play), history: repos.sound.history(d.id).map(view) };
  }

  return {
    status,
    request(user, id, ctx, source = 'web') {
      const d = owned(user, id);
      const agent = requireOnline(d);
      repos.sound.expireStale(new Date().toISOString());
      const active = repos.sound.activePlay(d.id);
      if (active) throw new AppError(409, 'ALREADY_ACTIVE', 'A sound alert is already in progress for this laptop.');
      repos.sound.create({ device_id: d.id, agent_id: agent.id, requested_by: user.id, command: 'play', source, expires_at: new Date(Date.now() + config.soundTtlSeconds * 1000).toISOString() });
      repos.audit.add(user.id, source === 'voice' ? 'sound.request_voice' : 'sound.request', d.nickname, ctx.ip);
      return status(user, id);
    },
    stop(user, id, ctx, source = 'web') {
      const d = owned(user, id);
      repos.sound.expireStale(new Date().toISOString());
      const active = repos.sound.activePlay(d.id);
      if (!active) throw new AppError(409, 'NOTHING_PLAYING', 'No sound alert is active.');
      if (active.status === 'sent') { repos.sound.update(active.id, { status: 'stopped' }); } // never delivered: cancel server-side
      else {
        const agent = requireOnline(d);
        repos.sound.create({ device_id: d.id, agent_id: agent.id, requested_by: user.id, command: 'stop', source, expires_at: new Date(Date.now() + config.soundTtlSeconds * 1000).toISOString() });
      }
      repos.audit.add(user.id, 'sound.stop', d.nickname, ctx.ip);
      return status(user, id);
    },
    // ---- agent side ----
    poll(agent) {
      const now = new Date().toISOString();
      repos.sound.expireStale(now);
      repos.agents.touch(agent.id);
      const list = repos.sound.pendingForAgent(agent.id, now);
      for (const c of list) repos.sound.update(c.id, { delivered_at: now });
      return list.map((c) => ({ id: c.id, command: c.command, expires_at: c.expires_at }));
    },
    agentUpdate(agent, commandId, { status: next, error }) {
      const c = repos.sound.get(commandId);
      if (!c || c.agent_id !== agent.id) throw notFound('Command not found');
      if (Date.parse(c.expires_at) <= Date.now() && c.status === 'sent') { repos.sound.update(c.id, { status: 'expired' }); throw new AppError(410, 'COMMAND_EXPIRED', 'Command expired.'); }
      if (!(NEXT[c.command][c.status] || []).includes(next)) throw new AppError(409, 'BAD_TRANSITION', `Cannot change ${c.command} command from ${c.status} to ${next}.`);
      const upd = { status: next, error: error ?? null };
      if (next === 'received') upd.acknowledged_at = new Date().toISOString();
      repos.sound.update(c.id, upd);
      if (c.command === 'stop' && next === 'stopped') repos.sound.closePlays(c.device_id);
      repos.agents.touch(agent.id);
      if (c.command === 'play' && next === 'failed') { const d = repos.devices.get(c.device_id); notify(d.owner_id, 'sound_failed', `Sound failed on ${d.nickname}`, error || 'The agent could not play audio.'); }
      return { id: c.id, status: next };
    },
  };
}
