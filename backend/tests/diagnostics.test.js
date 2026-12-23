import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db/index.js';
import { createApp } from '../src/app.js';

const config = { jwtSecret: 'x'.repeat(32), jwtExpires: '1h', bcryptRounds: 4, corsOrigin: [], freshnessSeconds: 300, agentOnlineSeconds: 90, soundTtlSeconds: 60, bleWindowMinutes: 15, devShowResetToken: false,
  rateLimit: { general: 1e5, auth: 1e5, ingest: 1e5, verify: 1e5 } };
let server, base, db;
const call = async (method, url, token, body) => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, ...(await res.json()) };
};
const account = async (email) => (await call('POST', '/auth/register', null, { email, password: 'Passw0rd!', display_name: 'Tester' })).data;
const dev = (serial) => ({ brand: 'HP', model: 'Pavilion 15', serial_number: serial, nickname: 'Laptop ' + serial, product_number: '6N0X1PA#ACJ', processor: 'Intel Core i7', ram: '16 GB', storage: '512 GB SSD', os: 'Windows 11', purchase_date: '2024-03-01' });
const setup = async (email, serial) => {
  const u = await account(email);
  const d = (await call('POST', '/devices', u.token, dev(serial))).data;
  const pair = (await call('POST', `/devices/${d.id}/agents`, u.token, { consent: true, platform: 'windows' })).data;
  return { u, d, at: pair.token };
};
const diag = (o = {}) => ({ agent_version: '1.1.0', collected_at: new Date().toISOString(),
  bluetooth: { state: 'ENABLED', adapter_name: 'Intel(R) Wireless Bluetooth', detail: 'adapter OK', method: 'Get-PnpDevice' },
  wifi: { adapter: 'PRESENT', state: 'CONNECTED', ssid_hash: 'a'.repeat(64), method: 'netsh' },
  network: { internet: true, server_reachable: true, checked_via: 'gstatic' }, audio: { available: true, detail: 'Realtek' },
  location: { provider: 'windows-location', detail: 'ok' }, network_changed: false, connection_failures: 0, ...o });

before(async () => {
  db = openDb(':memory:');
  const { app } = createApp({ db, config });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

test('Bluetooth and Wi-Fi are NOT_TESTED until the agent really reports', async () => {
  const { u, d } = await setup('diag0@example.com', '5CD0000AAA');
  const s = (await call('GET', `/devices/${d.id}`, u.token)).data;
  assert.equal(s.bluetooth_status.status, 'NOT_TESTED'); assert.equal(s.wifi_status.status, 'NOT_TESTED'); assert.equal(s.diagnostics, null);
});
test('diagnostics require an agent token and valid data', async () => {
  const { u, at } = await setup('diag1@example.com', '5CD0000BBB');
  assert.equal((await call('POST', '/agent/diagnostics', null, diag())).status, 401);
  assert.equal((await call('POST', '/agent/diagnostics', u.token, diag())).status, 401, 'a user JWT is not an agent token');
  assert.equal((await call('POST', '/agent/diagnostics', at, diag({ bluetooth: { state: 'WORKING' } }))).status, 400, 'unknown state refused');
  assert.equal((await call('POST', '/agent/diagnostics', at, diag({ collected_at: new Date(Date.now() + 3600e3).toISOString() }))).status, 422);
  assert.equal((await call('POST', '/agent/diagnostics', at, diag({ collected_at: new Date(Date.now() - 48 * 3600e3).toISOString() }))).status, 422);
});
test('reported Bluetooth / Wi-Fi / audio states appear exactly as reported', async () => {
  const { u, d, at } = await setup('diag2@example.com', '5CD0000CCC');
  assert.equal((await call('POST', '/agent/diagnostics', at, diag())).status, 201);
  let s = (await call('GET', `/devices/${d.id}`, u.token)).data;
  assert.equal(s.bluetooth_status.status, 'ENABLED'); assert.equal(s.wifi_status.status, 'CONNECTED');
  assert.equal(s.diagnostics.internet, true); assert.equal(s.diagnostics.audio_available, true); assert.equal(s.diagnostics.location_provider, 'windows-location');
  for (const state of ['DISABLED', 'NOT_SUPPORTED', 'PERMISSION_DENIED', 'AVAILABLE']) {
    await call('POST', '/agent/diagnostics', at, diag({ bluetooth: { state } }));
    assert.equal((await call('GET', `/devices/${d.id}`, u.token)).data.bluetooth_status.status, state);
  }
  await call('POST', '/agent/diagnostics', at, diag({ wifi: { adapter: 'PRESENT', state: 'CONNECTED' }, network: { internet: false, server_reachable: true } }));
  s = (await call('GET', `/devices/${d.id}`, u.token)).data;
  assert.equal(s.wifi_status.status, 'CONNECTED_NO_INTERNET', 'Wi-Fi connected is not internet');
  await call('POST', '/agent/diagnostics', at, diag({ wifi: { adapter: 'ABSENT', state: 'UNKNOWN' } }));
  assert.equal((await call('GET', `/devices/${d.id}`, u.token)).data.wifi_status.status, 'NO_ADAPTER');
  await call('POST', '/agent/diagnostics', at, diag({ wifi: { adapter: 'PRESENT', state: 'DISCONNECTED' }, network_changed: true, connection_failures: 3 }));
  s = (await call('GET', `/devices/${d.id}`, u.token)).data;
  assert.equal(s.wifi_status.status, 'DISCONNECTED'); assert.equal(s.diagnostics.network_changed, true); assert.equal(s.diagnostics.connection_failures, 3);
  assert.ok(s.diagnostics.last_internet_ok_at, 'last successful connection is remembered from earlier reports');
  assert.ok((await call('GET', `/devices/${d.id}/diagnostics`, u.token)).data.length >= 6);
});
test('Bluetooth: DETECTOR_NOT_CONNECTED, then DETECTION_RECEIVED only after a real detection', async () => {
  const { u, d, at } = await setup('diag3@example.com', '5CD0000DDD');
  await call('POST', `/devices/${d.id}/ble`, u.token, { enabled: true });
  await call('POST', '/agent/diagnostics', at, diag());
  assert.equal((await call('GET', `/devices/${d.id}`, u.token)).data.bluetooth_status.status, 'DETECTOR_NOT_CONNECTED');
  const det = (await call('POST', '/ble/detectors', u.token, { label: 'Phone', consent: true })).data;
  assert.equal((await call('GET', `/devices/${d.id}`, u.token)).data.bluetooth_status.status, 'ENABLED');
  const idr = (await call('GET', '/agent/ble-identifier', at)).data;
  const good = await call('POST', '/detections', det.token, { identifier: idr.identifier, rssi: -60, detected_at: new Date().toISOString() });
  assert.equal(good.status, 201);
  assert.equal((await call('GET', `/devices/${d.id}`, u.token)).data.bluetooth_status.status, 'DETECTION_RECEIVED');
  // invalid BLE detections
  for (const bad of [{ identifier: 'zz' }, { identifier: 'g'.repeat(32), detected_at: new Date().toISOString() }, { identifier: idr.identifier, rssi: 50, detected_at: new Date().toISOString() }]) {
    assert.ok([400, 422].includes((await call('POST', '/detections', det.token, bad)).status));
  }
  assert.equal((await call('POST', '/detections', 'lgd_wrong', { identifier: idr.identifier, detected_at: new Date().toISOString() })).status, 401);
});
test("another account cannot read someone else's diagnostics", async () => {
  const a = await setup('diag4@example.com', '5CD0000EEE'); const b = await account('diag5@example.com');
  await call('POST', '/agent/diagnostics', a.at, diag());
  assert.equal((await call('GET', `/devices/${a.d.id}/diagnostics`, b.token)).status, 404);
  assert.equal((await call('GET', `/devices/${a.d.id}`, b.token)).status, 404);
});
test('voice-initiated sound commands are tagged and show the real device acknowledgement state', async () => {
  const { u, d, at } = await setup('voice1@example.com', '5CD0000FFF');
  assert.equal((await call('GET', '/dashboard', u.token)).data.voice, null);
  await call('POST', '/agent/heartbeat', at, {});
  const req = await call('POST', `/devices/${d.id}/sound-alert`, u.token, { source: 'voice' });
  assert.equal(req.status, 201); assert.equal(req.data.current.state, 'COMMAND SENT');
  let dash = (await call('GET', '/dashboard', u.token)).data;
  assert.equal(dash.voice.status, 'SENT', 'success is never shown before the laptop acknowledges');
  const cmds = (await call('GET', '/agent/commands', at)).data.commands;
  await call('POST', `/agent/commands/${cmds[0].id}/status`, at, { status: 'received' });
  await call('POST', `/agent/commands/${cmds[0].id}/status`, at, { status: 'playing' });
  dash = (await call('GET', '/dashboard', u.token)).data;
  assert.equal(dash.voice.status, 'PLAYING');
  await call('POST', `/devices/${d.id}/sound-alert/stop`, u.token, { source: 'voice' });
});
test('dashboard and admin overview are computed from the database', async () => {
  const { u, d, at } = await setup('dash1@example.com', '5CD0000GGG');
  await call('POST', '/agent/location', at, { latitude: 12.97, longitude: 77.59, accuracy_m: 20, source: 'windows-location' });
  await call('POST', '/agent/diagnostics', at, diag());
  const dash = (await call('GET', '/dashboard', u.token)).data;
  assert.equal(dash.registered, 1); assert.equal(dash.counts.active_agents, 1); assert.equal(dash.counts.online, 1);
  assert.equal(dash.verification.MANUAL_REVIEW, 1); assert.equal(dash.wifi_summary.CONNECTED, 1);
  assert.equal(dash.devices[0].tracking.status, 'LIVE'); assert.equal(dash.devices[0].bluetooth_status.status, 'ENABLED');
  const adm = await account('dash-admin@example.com');
  db.prepare("UPDATE users SET is_admin=1 WHERE email='dash-admin@example.com'").run();
  const ov = (await call('GET', '/admin/overview', adm.token)).data;
  assert.equal(ov.counts.users, db.prepare('SELECT COUNT(*) AS c FROM users').get().c);
  assert.equal(ov.counts.devices, db.prepare('SELECT COUNT(*) AS c FROM devices WHERE is_demo=0').get().c);
  assert.equal(ov.health.database, 'OK'); assert.ok(Array.isArray(ov.api_health) && ov.recent_devices.length);
  assert.ok(ov.pending_reviews >= 1);
});
test('health endpoint reports database status', async () => {
  const r = await call('GET', '/health');
  assert.equal(r.status, 200); assert.equal(r.data.database, 'ok');
});
test('every protected route refuses anonymous requests', async () => {
  for (const [m, url] of [['GET', '/devices'], ['GET', '/dashboard'], ['GET', '/ble/overview'], ['POST', '/ble/detectors'], ['GET', '/notifications'], ['GET', '/admin/overview'], ['POST', '/agent/diagnostics'], ['POST', '/detections'], ['GET', '/agent/commands'], ['GET', '/documents/x']]) {
    assert.equal((await call(m, url, null, m === 'POST' ? {} : undefined)).status, 401, `${m} ${url}`);
  }
});
