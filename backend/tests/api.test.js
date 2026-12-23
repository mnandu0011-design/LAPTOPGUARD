import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db/index.js';
import { createApp } from '../src/app.js';

const config = {
  port: 0, jwtSecret: 'test-secret-test-secret-test-secret', jwtExpires: '1h', bcryptRounds: 4, dbPath: ':memory:', corsOrigin: ['http://localhost:5173'],
  freshnessSeconds: 300, agentOnlineSeconds: 90, soundTtlSeconds: 60, bleWindowMinutes: 15, locationRetentionDays: 90, devShowResetToken: true,
  rateLimit: { general: 100000, auth: 100000, ingest: 100000 },
};
let server, base, repos, db;
before(async () => {
  db = openDb(':memory:');
  const built = createApp({ db, config });
  repos = built.repos;
  await new Promise((r) => { server = built.app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

async function call(method, path, { body, token } = {}) {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, ...(await res.json()) };
}
const reg = async (email, name = 'Test User') => (await call('POST', '/auth/register', { body: { email, password: 'Passw0rd!', display_name: name } })).data;
const tag = (s) => s.replace(/[^A-Z0-9]/gi, '').toUpperCase().padStart(7, 'Q').slice(-7);
const dev = (serial = 'SN12345') => ({ brand: 'Dell', model: 'XPS 13 9310', serial_number: tag(serial), nickname: 'My XPS', os: 'Windows 11', processor: 'Intel Core i7-1165G7', ram: '16 GB', storage: '512 GB SSD', purchase_date: '2024-03-10' });

test('registration validation, duplicate email, login, me', async () => {
  const bad = await call('POST', '/auth/register', { body: { email: 'nope', password: 'x', display_name: '' } });
  assert.equal(bad.status, 400); assert.equal(bad.error.code, 'VALIDATION_ERROR'); assert.ok(bad.error.details.length >= 3);
  const a = await reg('a@example.com');
  assert.ok(a.token); assert.equal(a.user.email, 'a@example.com'); assert.equal(a.user.password_hash, undefined);
  assert.equal((await call('POST', '/auth/register', { body: { email: 'A@example.com', password: 'Passw0rd!', display_name: 'Dup' } })).status, 409);
  assert.equal((await call('POST', '/auth/login', { body: { email: 'a@example.com', password: 'wrongpass1' } })).status, 401);
  const l = await call('POST', '/auth/login', { body: { email: 'a@example.com', password: 'Passw0rd!' } });
  assert.equal(l.status, 200);
  const me = await call('GET', '/auth/me', { token: l.data.token });
  assert.equal(me.data.user.display_name, 'Test User');
  const stored = repos.users.byEmail('a@example.com');
  assert.match(stored.password_hash, /^\$2[aby]\$/); // bcrypt
});

test('protected routes reject missing/invalid tokens; logout revokes the token', async () => {
  assert.equal((await call('GET', '/devices')).status, 401);
  assert.equal((await call('GET', '/devices', { token: 'garbage' })).status, 401);
  const u = await reg('logout@example.com');
  assert.equal((await call('GET', '/devices', { token: u.token })).status, 200);
  assert.equal((await call('POST', '/auth/logout', { token: u.token })).status, 200);
  assert.equal((await call('GET', '/devices', { token: u.token })).status, 401);
});

test('device CRUD, duplicate serial, validation, ownership isolation', async () => {
  const a = await reg('own1@example.com'), b = await reg('own2@example.com');
  assert.equal((await call('POST', '/devices', { token: a.token, body: { ...dev(), brand: '' } })).status, 400);
  const c = await call('POST', '/devices', { token: a.token, body: dev('OWN-1') });
  assert.equal(c.status, 201); assert.equal(c.data.tracking.status, 'NO_LOCATION'); assert.equal(c.data.tracking.connection, 'NOT_PAIRED');
  const id = c.data.id;
  assert.equal((await call('POST', '/devices', { token: a.token, body: { ...dev('OWN-1'), serial_number: dev('OWN-1').serial_number.toLowerCase() } })).status, 409);
  assert.equal((await call('PATCH', `/devices/${id}`, { token: a.token, body: { nickname: 'Renamed' } })).data.nickname, 'Renamed');
  assert.equal((await call('GET', `/devices/${id}`, { token: b.token })).status, 404);
  assert.equal((await call('PATCH', `/devices/${id}`, { token: b.token, body: { nickname: 'hax' } })).status, 404);
  assert.equal((await call('DELETE', `/devices/${id}`, { token: b.token })).status, 404);
  assert.equal((await call('GET', `/devices/${id}/locations`, { token: b.token })).status, 404);
  assert.equal((await call('POST', `/devices/${id}/sound-alert`, { token: b.token })).status, 404);
  assert.equal((await call('GET', '/devices', { token: b.token })).data.length, 0);
  assert.equal((await call('DELETE', `/devices/${id}`, { token: a.token })).status, 200);
});

test('agent pairing requires consent; location reporting, freshness labels, pause, revoke', async () => {
  const u = await reg('track@example.com');
  const d = (await call('POST', '/devices', { token: u.token, body: dev('TRK-1') })).data;
  assert.equal((await call('POST', `/devices/${d.id}/agents`, { token: u.token, body: { consent: false } })).status, 400);
  const pair = await call('POST', `/devices/${d.id}/agents`, { token: u.token, body: { consent: true, platform: 'windows' } });
  assert.equal(pair.status, 201); assert.match(pair.data.token, /^lga_/);
  const at = pair.data.token, agentId = pair.data.agent.id;
  assert.equal((await call('POST', '/agent/location', { token: u.token, body: { latitude: 1, longitude: 2, source: 'gps' } })).status, 401); // user JWT is not an agent token
  assert.equal((await call('POST', '/agent/location', { token: at, body: { latitude: 0, longitude: 0, source: 'gps' } })).status, 400);
  assert.equal((await call('POST', '/agent/location', { token: at, body: { latitude: 91, longitude: 2, source: 'gps' } })).status, 400);
  assert.equal((await call('POST', '/agent/location', { token: at, body: { latitude: 12.97, longitude: 77.59, source: 'demo' } })).status, 400); // agents cannot send demo
  const r = await call('POST', '/agent/location', { token: at, body: { latitude: 12.9716, longitude: 77.5946, accuracy_m: 20, source: 'windows-location' } });
  assert.equal(r.status, 201);
  let s = (await call('GET', `/devices/${d.id}`, { token: u.token })).data;
  assert.equal(s.tracking.status, 'LIVE'); assert.equal(s.tracking.connection, 'ONLINE'); assert.equal(s.latest_location.source, 'windows-location');
  // stale report -> LAST SEEN
  const old = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  repos.locations.insert({ device_id: d.id, latitude: 10, longitude: 10, source: 'gps', recorded_at: old });
  await call('DELETE', `/devices/${d.id}/locations`, { token: u.token });
  repos.locations.insert({ device_id: d.id, latitude: 10, longitude: 10, source: 'gps', recorded_at: old });
  s = (await call('GET', `/devices/${d.id}`, { token: u.token })).data;
  // agent is still online but the position is stale -> LOCATION_UNAVAILABLE (never LIVE)
  assert.equal(s.tracking.status, 'LOCATION_UNAVAILABLE'); assert.ok(s.tracking.age_seconds >= 1190);
  // agent goes silent -> OFFLINE, last known position kept, sleep state honestly unknown
  db.prepare('UPDATE device_agents SET last_seen_at=? WHERE id=?').run(new Date(Date.now() - 10 * 60 * 1000).toISOString(), agentId);
  s = (await call('GET', `/devices/${d.id}`, { token: u.token })).data;
  assert.equal(s.tracking.status, 'OFFLINE'); assert.equal(s.tracking.sleep_status, 'SLEEP_STATUS_UNKNOWN');
  assert.equal(s.tracking.last_known, true); assert.equal(s.latest_location.latitude, 10);
  assert.equal((await call('POST', '/agent/location', { token: at, body: { latitude: 5, longitude: 5, source: 'gps', recorded_at: new Date(Date.now() + 3600e3).toISOString() } })).status, 422);
  // history + ip approximate flag
  await call('POST', '/agent/location', { token: at, body: { latitude: 12.9, longitude: 77.5, accuracy_m: 5000, source: 'ip' } });
  s = (await call('GET', `/devices/${d.id}`, { token: u.token })).data;
  assert.equal(s.tracking.approximate, true);
  const h = await call('GET', `/devices/${d.id}/locations?source=ip`, { token: u.token });
  assert.equal(h.data.length, 1);
  // pause stops storage
  assert.equal((await call('PATCH', `/agents/${agentId}`, { token: u.token, body: { paused: true } })).data.tracking_paused, true);
  assert.equal((await call('POST', '/agent/location', { token: at, body: { latitude: 5, longitude: 5, source: 'gps' } })).error.code, 'TRACKING_PAUSED');
  assert.equal((await call('GET', `/devices/${d.id}`, { token: u.token })).data.tracking.status, 'LAST_SEEN');
  // revoke
  await call('DELETE', `/agents/${agentId}`, { token: u.token });
  assert.equal((await call('POST', '/agent/heartbeat', { token: at })).error.code, 'AGENT_REVOKED');
  assert.equal((await call('GET', '/agent/commands', { token: at })).status, 401);
});

test("another account cannot pause/revoke someone else's agent", async () => {
  const a = await reg('ag1@example.com'), b = await reg('ag2@example.com');
  const d = (await call('POST', '/devices', { token: a.token, body: dev('AG-1') })).data;
  const p = (await call('POST', `/devices/${d.id}/agents`, { token: a.token, body: { consent: true } })).data;
  assert.equal((await call('PATCH', `/agents/${p.agent.id}`, { token: b.token, body: { paused: true } })).status, 404);
  assert.equal((await call('DELETE', `/agents/${p.agent.id}`, { token: b.token })).status, 404);
  assert.equal((await call('POST', `/devices/${d.id}/agents`, { token: b.token, body: { consent: true } })).status, 404);
});

test('lost / recovered workflow and alert on new report from missing device', async () => {
  const u = await reg('lost@example.com');
  const d = (await call('POST', '/devices', { token: u.token, body: dev('LOST-1') })).data;
  const at = (await call('POST', `/devices/${d.id}/agents`, { token: u.token, body: { consent: true } })).data.token;
  assert.equal((await call('POST', `/devices/${d.id}/mark-recovered`, { token: u.token })).status, 409);
  const lost = await call('POST', `/devices/${d.id}/mark-lost`, { token: u.token, body: { note: 'Left in cab' } });
  assert.equal(lost.data.status, 'missing'); assert.equal(lost.data.lost_note, 'Left in cab');
  assert.equal((await call('POST', `/devices/${d.id}/mark-lost`, { token: u.token })).status, 409);
  await call('POST', '/agent/location', { token: at, body: { latitude: 28.6, longitude: 77.2, source: 'windows-location', accuracy_m: 30 } });
  const n = (await call('GET', '/notifications', { token: u.token })).data;
  assert.equal(n.alerts.filter((a) => a.type === 'lost_device_report').length, 1);
  assert.ok(n.unread >= 1);
  const rec = await call('POST', `/devices/${d.id}/mark-recovered`, { token: u.token });
  assert.equal(rec.data.status, 'recovered'); assert.ok(rec.data.recovered_at);
  await call('POST', '/notifications/read-all', { token: u.token });
  assert.equal((await call('GET', '/notifications', { token: u.token })).data.unread, 0);
});

test('demo laptop is labelled DEMO and excluded from real location stats', async () => {
  const u = await reg('demo@example.com');
  const d = (await call('POST', '/devices/demo', { token: u.token })).data;
  assert.equal(d.tracking.status, 'DEMO'); assert.equal(d.latest_location.is_demo, true); assert.equal(d.latest_location.source, 'demo');
  const dash = (await call('GET', '/dashboard', { token: u.token })).data;
  assert.equal(dash.latest_location, null); assert.equal(dash.counts.demo, 1); assert.equal(dash.counts.online, 0);
  assert.equal((await call('POST', `/devices/${d.id}/agents`, { token: u.token, body: { consent: true } })).status, 400);
});

test('remote sound finder: offline/not connected errors, full lifecycle, stop, expiry, replay', async () => {
  const u = await reg('sound@example.com');
  const d = (await call('POST', '/devices', { token: u.token, body: dev('SND-1') })).data;
  assert.equal((await call('POST', `/devices/${d.id}/sound-alert`, { token: u.token })).error.code, 'AGENT_NOT_CONNECTED');
  assert.equal((await call('GET', `/devices/${d.id}/sound-alert/status`, { token: u.token })).data.connection, 'AGENT_NOT_CONNECTED');
  const p = (await call('POST', `/devices/${d.id}/agents`, { token: u.token, body: { consent: true } })).data;
  assert.equal((await call('POST', `/devices/${d.id}/sound-alert`, { token: u.token })).error.code, 'DEVICE_OFFLINE'); // never heartbeated
  await call('POST', '/agent/heartbeat', { token: p.token });
  const req1 = await call('POST', `/devices/${d.id}/sound-alert`, { token: u.token });
  assert.equal(req1.status, 201); assert.equal(req1.data.current.state, 'COMMAND SENT');
  assert.equal((await call('POST', `/devices/${d.id}/sound-alert`, { token: u.token })).error.code, 'ALREADY_ACTIVE');
  const polled = (await call('GET', '/agent/commands', { token: p.token })).data.commands;
  assert.equal(polled.length, 1); assert.equal(polled[0].command, 'play');
  const cid = polled[0].id;
  assert.equal((await call('POST', `/agent/commands/${cid}/status`, { token: p.token, body: { status: 'playing' } })).error.code, 'BAD_TRANSITION'); // must ack first
  assert.equal((await call('POST', `/agent/commands/${cid}/status`, { token: p.token, body: { status: 'received' } })).status, 200);
  assert.equal((await call('GET', `/devices/${d.id}/sound-alert/status`, { token: u.token })).data.current.state, 'COMMAND RECEIVED');
  assert.equal((await call('GET', '/agent/commands', { token: p.token })).data.commands.length, 0); // not re-delivered after ack
  await call('POST', `/agent/commands/${cid}/status`, { token: p.token, body: { status: 'playing' } });
  assert.equal((await call('GET', `/devices/${d.id}/sound-alert/status`, { token: u.token })).data.current.state, 'SOUND PLAYING');
  await call('POST', `/devices/${d.id}/sound-alert/stop`, { token: u.token });
  const stopCmd = (await call('GET', '/agent/commands', { token: p.token })).data.commands[0];
  assert.equal(stopCmd.command, 'stop');
  await call('POST', `/agent/commands/${stopCmd.id}/status`, { token: p.token, body: { status: 'received' } });
  await call('POST', `/agent/commands/${stopCmd.id}/status`, { token: p.token, body: { status: 'stopped' } });
  assert.equal((await call('GET', `/devices/${d.id}/sound-alert/status`, { token: u.token })).data.current.state, 'SOUND STOPPED');
  // cancel before delivery
  await call('POST', `/devices/${d.id}/sound-alert`, { token: u.token });
  await call('POST', `/devices/${d.id}/sound-alert/stop`, { token: u.token });
  assert.equal((await call('GET', `/devices/${d.id}/sound-alert/status`, { token: u.token })).data.current.state, 'SOUND STOPPED');
  // expiry
  const r3 = await call('POST', `/devices/${d.id}/sound-alert`, { token: u.token });
  repos.sound.update(r3.data.current.id, {}); // no-op
  const db = repos; // force expiry through the repo layer
  db.sound.expireStale(new Date(Date.now() + 120 * 1000).toISOString());
  assert.equal((await call('GET', `/devices/${d.id}/sound-alert/status`, { token: u.token })).data.current.state, 'EXPIRED');
  assert.equal((await call('POST', `/agent/commands/${r3.data.current.id}/status`, { token: p.token, body: { status: 'received' } })).error.code, 'BAD_TRANSITION');
  // another user's agent cannot touch the command
  const o = await reg('sound2@example.com');
  const od = (await call('POST', '/devices', { token: o.token, body: dev('SND-2') })).data;
  const op = (await call('POST', `/devices/${od.id}/agents`, { token: o.token, body: { consent: true } })).data;
  assert.equal((await call('POST', `/agent/commands/${cid}/status`, { token: op.token, body: { status: 'failed' } })).status, 404);
});

test('BLE: consent, rotating identifiers, invalid and replayed detections, owner-only visibility', async () => {
  const u = await reg('ble@example.com'), x = await reg('ble2@example.com');
  const d = (await call('POST', '/devices', { token: u.token, body: dev('BLE-1') })).data;
  const at = (await call('POST', `/devices/${d.id}/agents`, { token: u.token, body: { consent: true } })).data.token;
  assert.equal((await call('GET', '/agent/ble-identifier', { token: at })).error.code, 'BLE_DISABLED');
  await call('POST', `/devices/${d.id}/ble`, { token: u.token, body: { enabled: true } });
  const idr = (await call('GET', '/agent/ble-identifier', { token: at })).data;
  assert.ok(!idr.identifier.includes('BLE-1')); // serial is never broadcast
  assert.equal((await call('POST', '/ble/detectors', { token: u.token, body: { label: 'Phone', consent: false } })).status, 400);
  const det = (await call('POST', '/ble/detectors', { token: u.token, body: { label: 'My phone', consent: true } })).data;
  assert.match(det.token, /^lgd_/);
  const when = new Date().toISOString();
  const body = { identifier: idr.identifier, latitude: 12.9, longitude: 77.6, accuracy_m: 30, rssi: -70, detected_at: when };
  assert.equal((await call('POST', '/detections', { token: det.token, body: { ...body, identifier: 'f'.repeat(32) } })).error.code, 'INVALID_IDENTIFIER');
  const good = await call('POST', '/detections', { token: det.token, body });
  assert.equal(good.status, 201); assert.deepEqual(good.data, { accepted: true }); // no owner info leaked
  assert.equal((await call('POST', '/detections', { token: det.token, body })).error.code, 'REPLAYED_DETECTION');
  assert.equal((await call('POST', '/detections', { token: u.token, body })).status, 401);
  const ov = (await call('GET', '/ble/overview', { token: u.token })).data;
  assert.equal(ov.detections.length, 1); assert.equal(ov.detections[0].device_name, 'My XPS');
  assert.equal((await call('GET', '/ble/overview', { token: x.token })).data.detections.length, 0);
  const sum = (await call('GET', `/devices/${d.id}`, { token: u.token })).data;
  assert.ok(sum.latest_detection); assert.equal(sum.tracking.status, 'LOCATION_UNAVAILABLE'); assert.ok(!sum.latest_location); // detection never becomes laptop GPS
  assert.equal((await call('DELETE', `/ble/detectors/${det.id}`, { token: x.token })).status, 404);
  await call('DELETE', `/ble/detectors/${det.id}`, { token: u.token });
  assert.equal((await call('POST', '/detections', { token: det.token, body: { ...body, detected_at: new Date().toISOString() } })).status, 401);
});

test('hardware tests: validation, owner-only, verdict needs repeatable evidence', async () => {
  const u = await reg('hw@example.com'), x = await reg('hw2@example.com');
  const base = { brand: 'Dell', model: 'XPS 13 9310', os: 'Windows 11 23H2', power_state: 'sleep', tested_at: '2026-12-10', trials: 10, successes: 9, failures: 1 };
  assert.equal((await call('POST', '/hardware-tests', { token: u.token, body: { ...base, successes: 11, failures: 1 } })).status, 400);
  assert.equal((await call('POST', '/hardware-tests', { token: u.token, body: { ...base, power_state: 'warp' } })).status, 400);
  assert.equal((await call('GET', '/hardware-tests', { token: u.token })).data.results.length, 0); // empty until real data is entered
  const c = await call('POST', '/hardware-tests', { token: u.token, body: base });
  assert.equal(c.status, 201);
  await call('POST', '/hardware-tests', { token: u.token, body: { ...base, power_state: 'shutdown', trials: 2, successes: 1, failures: 1 } });
  const l = (await call('GET', '/hardware-tests', { token: u.token })).data;
  assert.equal(l.summary.find((s) => s.power_state === 'sleep').verdict, 'SUPPORTED');
  assert.equal(l.summary.find((s) => s.power_state === 'shutdown').verdict, 'INCONCLUSIVE');
  assert.equal((await call('GET', '/hardware-tests', { token: x.token })).data.results.length, 0);
  assert.equal((await call('DELETE', `/hardware-tests/${c.data.id}`, { token: x.token })).status, 404);
});

test('password reset, change password, delete account cascades', async () => {
  const u = await reg('pw@example.com');
  const f = await call('POST', '/auth/forgot-password', { body: { email: 'pw@example.com' } });
  assert.ok(f.data.dev_token);
  assert.equal((await call('POST', '/auth/reset-password', { body: { token: 'invalid-code-123', password: 'NewPassw0rd' } })).status, 400);
  assert.equal((await call('POST', '/auth/reset-password', { body: { token: f.data.dev_token, password: 'NewPassw0rd' } })).status, 200);
  assert.equal((await call('POST', '/auth/reset-password', { body: { token: f.data.dev_token, password: 'Another1pass' } })).status, 400); // single use
  const l = await call('POST', '/auth/login', { body: { email: 'pw@example.com', password: 'NewPassw0rd' } });
  assert.equal(l.status, 200);
  assert.equal((await call('POST', '/profile/change-password', { token: l.data.token, body: { current_password: 'bad', new_password: 'Whatever123' } })).status, 400);
  assert.equal((await call('POST', '/profile/change-password', { token: l.data.token, body: { current_password: 'NewPassw0rd', new_password: 'Whatever123' } })).status, 200);
  assert.equal((await call('PATCH', '/profile', { token: l.data.token, body: { display_name: 'New Name', phone: '12345' } })).data.display_name, 'New Name');
  await call('POST', '/devices', { token: l.data.token, body: dev('DEL-1') });
  assert.equal((await call('POST', '/profile/delete-account', { token: l.data.token, body: { password: 'Whatever123' } })).status, 200);
  assert.equal(repos.devices.listByOwner(u.user.id).length, 0);
  assert.equal((await call('POST', '/auth/login', { body: { email: 'pw@example.com', password: 'Whatever123' } })).status, 401);
});

test('dashboard reflects real database state; unknown route and bad JSON are clean errors', async () => {
  const u = await reg('dash@example.com');
  const empty = (await call('GET', '/dashboard', { token: u.token })).data;
  assert.equal(empty.counts.total, 0); assert.equal(empty.latest_location, null); assert.equal(empty.activity.length, 7);
  const d = (await call('POST', '/devices', { token: u.token, body: dev('DSH-1') })).data;
  const at = (await call('POST', `/devices/${d.id}/agents`, { token: u.token, body: { consent: true } })).data.token;
  await call('POST', '/agent/location', { token: at, body: { latitude: 19.07, longitude: 72.87, source: 'windows-location' } });
  const full = (await call('GET', '/dashboard', { token: u.token })).data;
  assert.equal(full.counts.total, 1); assert.equal(full.counts.online, 1); assert.equal(full.latest_location.device_name, 'My XPS');
  assert.equal(full.activity.at(-1).count, 1);
  assert.equal((await call('GET', '/nope', { token: u.token })).status, 404);
  const bad = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
  assert.equal(bad.status, 400);
});
