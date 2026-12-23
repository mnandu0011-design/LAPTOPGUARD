import crypto from 'node:crypto';
import { AppError, notFound } from '../lib/errors.js';
import { computeTracking, bluetoothStatus, wifiStatus } from '../lib/status.js';
import { laptopSchema, IDENTITY_FIELDS, SPEC_FIELDS } from '../validation.js';
import { sha256 } from '../repositories/index.js';

const pubAgent = (a) => a && ({ id: a.id, device_id: a.device_id, platform: a.platform, agent_version: a.agent_version, consent_given_at: a.consent_given_at, tracking_paused: !!a.tracking_paused, last_seen_at: a.last_seen_at, revoked_at: a.revoked_at, created_at: a.created_at, device_name: a.device_name });
const pubLoc = (l) => l && ({ id: l.id, device_id: l.device_id, latitude: l.latitude, longitude: l.longitude, accuracy_m: l.accuracy_m, source: l.source, is_demo: !!l.is_demo, recorded_at: l.recorded_at, received_at: l.received_at });

export function createDeviceService({ repos, config, notify }) {
  const owned = (user, id) => repos.devices.getOwned(id, user.id) || (() => { throw notFound('Laptop not found'); })();

  function summarize(d, now = Date.now()) {
    const latest = repos.locations.latest(d.id);
    const agent = repos.agents.activeForDevice(d.id) || repos.agents.lastForDevice(d.id);
    const diag = repos.diagnostics.latest(d.id);
    const detection = repos.ble.latestForDevice(d.id) || null;
    return {
      id: d.id, brand: d.brand, model: d.model, serial_number: d.serial_number, nickname: d.nickname, os: d.os,
      status: d.status, is_demo: !!d.is_demo, ble_enabled: !!d.ble_enabled, lost_at: d.lost_at, lost_note: d.lost_note, recovered_at: d.recovered_at,
      created_at: d.created_at, updated_at: d.updated_at,
      product_number: d.product_number, processor: d.processor, ram: d.ram, storage: d.storage, purchase_date: d.purchase_date, warranty_info: d.warranty_info,
      verification_status: d.verification_status, verification_method: d.verification_method, verification_date: d.verification_date,
      verification_reason: d.verification_reason ?? (d.verification_status === 'PENDING' ? 'Not yet verified.' : null),
      manufacturer_response: d.manufacturer_response ? JSON.parse(d.manufacturer_response) : null, admin_review_date: d.admin_review_date,
      tracking: computeTracking({ device: d, latest, agent, now, cfg: config }),
      latest_location: pubLoc(latest),
      latest_detection: detection,
      flags: (() => { try { return JSON.parse(d.flags || '[]'); } catch { return []; } })(),
      bluetooth_status: bluetoothStatus({ diag, device: d, hasDetection: !!detection, activeDetectors: repos.ble.activeDetectorCount(d.owner_id) }),
      wifi_status: wifiStatus(diag, d),
      diagnostics: diag ? { collected_at: diag.collected_at, received_at: diag.received_at, bluetooth_state: diag.bluetooth_state, bluetooth_detail: diag.bluetooth_detail, ble_advertising: diag.ble_advertising, wifi_adapter: diag.wifi_adapter, wifi_state: diag.wifi_state, internet: diag.internet == null ? null : !!diag.internet, server_reachable: diag.server_reachable == null ? null : !!diag.server_reachable, network_changed: !!diag.network_changed, connection_failures: diag.connection_failures, last_internet_ok_at: repos.diagnostics.lastInternetOk(d.id), audio_available: diag.audio_available == null ? null : !!diag.audio_available, audio_detail: diag.audio_detail, location_provider: diag.location_provider } : null,
      agent: pubAgent(agent && !agent.revoked_at ? agent : null),
    };
  }
  const dupGuard = (fn) => { try { return fn(); } catch (e) { if (String(e.code).startsWith('SQLITE_CONSTRAINT')) throw new AppError(409, 'DUPLICATE_SERIAL', 'This serial number is already registered.'); throw e; } };

  // Changing what identifies the laptop always discards the earlier verification.
  function db_update(id, patch, reverify, before, user) {
    repos.devices.update(id, patch);
    if (reverify) {
      const reason = 'Identity details changed. Verification is required again.';
      repos.verification.setStatus(id, { verification_status: 'PENDING', verification_method: null, verification_date: null, verification_reason: reason, manufacturer_response: null, admin_reviewed_by: null, admin_review_date: null });
      repos.verification.addHistory({ device: before, to: 'PENDING', reason, actorId: user.id });
    }
  }

  return {
    summarize,
    dupGuard,
    list: (user) => repos.devices.listByOwner(user.id).map((d) => summarize(d)),
    get: (user, id) => summarize(owned(user, id)),
    create(user, data, ctx) {
      const id = dupGuard(() => repos.devices.create(user.id, data));
      repos.audit.add(user.id, 'device.create', data.nickname, ctx.ip);
      return summarize(repos.devices.get(id));
    },
    createDemo(user, ctx) {
      const n = repos.devices.listByOwner(user.id).filter((d) => d.is_demo).length + 1;
      const id = repos.devices.create(user.id, { brand: 'Other', model: 'Demo Laptop', serial_number: `DEMO-${Date.now().toString(36).toUpperCase()}`, nickname: `DEMO laptop ${n}`, os: 'Demo data', is_demo: true });
      // Fixed, obviously sample coordinates (Eiffel Tower area) labelled DEMO everywhere.
      repos.locations.insert({ device_id: id, latitude: 48.8584, longitude: 2.2945, accuracy_m: 50, source: 'demo', is_demo: true, recorded_at: new Date().toISOString() });
      repos.audit.add(user.id, 'device.create_demo', null, ctx.ip);
      return summarize(repos.devices.get(id));
    },
    update(user, id, data, ctx) {
      const d = owned(user, id);
      const changed = [...IDENTITY_FIELDS, ...SPEC_FIELDS].filter((k) => data[k] !== undefined && (data[k] ?? '') !== (d[k] ?? ''));
      let patch = data, reverify = false;
      if (changed.length && !d.is_demo) {
        // Validate the laptop as it will be after the change, not just the fields sent.
        patch = laptopSchema.parse({ ...d, ...data });
        reverify = changed.some((k) => IDENTITY_FIELDS.includes(k));
      }
      dupGuard(() => db_update(id, patch, reverify, d, user));
      repos.audit.add(user.id, 'device.update', id, ctx.ip);
      return { ...summarize(repos.devices.get(id)), reverify };
    },
    remove(user, id, ctx) {
      const d = owned(user, id);
      repos.devices.remove(id);
      repos.audit.add(user.id, 'device.delete', d.nickname, ctx.ip);
    },
    markLost(user, id, { note }, ctx) {
      const d = owned(user, id);
      if (d.status === 'missing') throw new AppError(409, 'ALREADY_MISSING', 'This laptop is already marked as lost.');
      repos.devices.update(id, { status: 'missing', lost_at: new Date().toISOString(), lost_note: note, recovered_at: null });
      repos.audit.add(user.id, 'device.mark_lost', d.nickname, ctx.ip);
      notify(user.id, 'device_lost', `${d.nickname} marked as lost`, 'You will get an alert whenever a valid new report or detection arrives.');
      return summarize(repos.devices.get(id));
    },
    markRecovered(user, id, ctx) {
      const d = owned(user, id);
      if (d.status !== 'missing') throw new AppError(409, 'NOT_MISSING', 'Only a lost laptop can be marked as recovered.');
      repos.devices.update(id, { status: 'recovered', recovered_at: new Date().toISOString() });
      repos.audit.add(user.id, 'device.mark_recovered', d.nickname, ctx.ip);
      notify(user.id, 'device_recovered', `${d.nickname} recovered`, 'Good news. Status updated.');
      return summarize(repos.devices.get(id));
    },
    resetStatus(user, id) { owned(user, id); repos.devices.update(id, { status: 'normal' }); return summarize(repos.devices.get(id)); },
    latestLocation(user, id) { const d = owned(user, id); return summarize(d); },
    history(user, id, q) {
      owned(user, id);
      return repos.locations.list(id, { from: q.from, to: q.to, source: q.source, limit: Math.min(Number(q.limit) || 200, 1000) }).map(pubLoc);
    },
    clearHistory(user, id, ctx) { owned(user, id); const n = repos.locations.removeForDevice(id); repos.audit.add(user.id, 'location.clear_history', `${n} reports`, ctx.ip); return { deleted: n }; },
    toggleBle(user, id, enabled, ctx) { owned(user, id); repos.devices.update(id, { ble_enabled: enabled ? 1 : 0 }); repos.audit.add(user.id, enabled ? 'ble.enable' : 'ble.disable', id, ctx.ip); return summarize(repos.devices.get(id)); },
    owned,
    diagnosticsHistory(user, id) { owned(user, id); return repos.diagnostics.history(id, 30); },

    // ---- agents (owner side) ----
    listAgents: (user) => repos.agents.listByOwner(user.id).map(pubAgent),
    pairAgent(user, id, { platform }, ctx) {
      const d = owned(user, id);
      if (d.is_demo) throw new AppError(400, 'DEMO_DEVICE', 'Demo laptops cannot be paired with a real agent.');
      repos.agents.revokeAllForDevice(id);
      const token = 'lga_' + crypto.randomBytes(32).toString('base64url');
      const agentId = repos.agents.create({ device_id: id, token_hash: sha256(token), platform });
      repos.audit.add(user.id, 'agent.pair', d.nickname, ctx.ip);
      return { agent: pubAgent(repos.agents.get(agentId)), token, notice: 'Copy this token now. It is shown only once.' };
    },
    setAgentPaused(user, agentId, paused, ctx) {
      const a = repos.agents.getOwned(agentId, user.id); if (!a) throw notFound('Agent not found');
      if (a.revoked_at) throw new AppError(409, 'AGENT_REVOKED', 'This agent was revoked.');
      repos.agents.setPaused(agentId, paused);
      repos.audit.add(user.id, paused ? 'agent.pause' : 'agent.resume', agentId, ctx.ip);
      return pubAgent(repos.agents.get(agentId));
    },
    revokeAgent(user, agentId, ctx) {
      const a = repos.agents.getOwned(agentId, user.id); if (!a) throw notFound('Agent not found');
      repos.agents.revoke(agentId);
      repos.audit.add(user.id, 'agent.revoke', agentId, ctx.ip);
      return pubAgent(repos.agents.get(agentId));
    },
  };
}
