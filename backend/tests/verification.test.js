import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db/index.js';
import { createApp } from '../src/app.js';
import { png, jpeg, pdf } from './helpers.js';

// TEST DOUBLE for Dell's HTTP API. It exists only in tests; the application has no fake mode.
const catalogue = { AB1CD23: 'XPS 13 9310', ZX9YW87: 'Latitude 5440' };
let dellMode = 'ok'; // ok | down | timeout
const fakeFetch = async (url) => {
  if (dellMode === 'down') throw new Error('offline');
  if (dellMode === 'timeout') throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  if (url.includes('oauth')) return Response.json({ access_token: 't' });
  const t = new URL(url).searchParams.get('servicetags');
  return Response.json([catalogue[t] ? { serviceTag: t, invalid: false, systemDescription: catalogue[t], shipDate: '2024-01-05T00:00:00Z', entitlements: [{ serviceLevelDescription: 'Basic', startDate: '2024-01-05', endDate: '2027-01-05' }] } : { serviceTag: t, invalid: true }]);
};
const config = { jwtSecret: 'x'.repeat(32), jwtExpires: '1h', bcryptRounds: 4, corsOrigin: [], freshnessSeconds: 300, agentOnlineSeconds: 90, soundTtlSeconds: 60, bleWindowMinutes: 15, devShowResetToken: false,
  dellClientId: 'id', dellClientSecret: 'secret', fetch: fakeFetch, rateLimit: { general: 1e5, auth: 1e5, ingest: 1e5, verify: 1e5 } };
let server, base, db, owner, admin;
const call = async (method, url, token, body, type = 'application/json') => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': type, ...(token && { Authorization: `Bearer ${token}` }) }, body: type === 'application/json' ? body && JSON.stringify(body) : body });
  return { status: res.status, ...(await res.json()) };
};
const account = async (email) => (await call('POST', '/auth/register', null, { email, password: 'Passw0rd!', display_name: 'Tester' })).data;
const laptop = (o = {}) => ({ brand: 'Dell', model: 'XPS 13 9310', serial_number: 'AB1CD23', nickname: 'XPS', processor: 'Intel Core i7', ram: '16 GB', storage: '512 GB SSD', os: 'Windows 11', purchase_date: '2024-03-01', ...o });
const hp = (serial) => laptop({ brand: 'HP', model: 'Pavilion 15', serial_number: serial, product_number: '6N0X1PA#ACJ' });
const add = (body, token = owner.token) => call('POST', '/devices', token, body);
const upload = (id, kind, buf, type, token = owner.token) => call('POST', `/devices/${id}/documents?kind=${kind}`, token, buf, type);
const evidence = async (id, salt = 1, token = owner.token) => { await upload(id, 'invoice', pdf(String(salt)), 'application/pdf', token); return upload(id, 'label', jpeg(640, 480, salt), 'image/jpeg', token); };

before(async () => {
  db = openDb(':memory:');
  const { app } = createApp({ db, config });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
  owner = await account('owner@example.com'); admin = await account('admin@example.com');
  db.prepare("UPDATE users SET is_admin=1 WHERE email='admin@example.com'").run();
});
after(() => server.close());

test('1 a matching manufacturer response is VERIFIED via MANUFACTURER_API and the raw response is stored', async () => {
  const r = await add(laptop());
  assert.equal(r.data.verification_status, 'VERIFIED'); assert.equal(r.data.verification_method, 'MANUFACTURER_API');
  assert.equal(r.data.manufacturer_response.outcome, 'MATCH'); assert.ok(r.data.manufacturer_response.checked_at);
  const detail = await call('GET', `/admin/registrations/${r.data.id}`, admin.token);
  assert.equal(detail.data.checks.length, 1); assert.equal(detail.data.checks[0].response.serviceTag, 'AB1CD23');
  assert.ok(detail.data.checks[0].created_at);
});
test('2 and 5 unknown tag or wrong model FAILS; brand/model mismatch is rejected', async () => {
  const unknown = await add(laptop({ serial_number: 'NOPE123' }));
  assert.equal(unknown.data.verification_status, 'FAILED'); assert.match(unknown.data.verification_reason, /no record/);
  const wrong = await add(laptop({ serial_number: 'ZX9YW87' }));
  assert.equal(wrong.data.verification_status, 'FAILED'); assert.match(wrong.data.verification_reason, /Latitude 5440/);
  assert.equal((await add(laptop({ model: 'ThinkPad X1', serial_number: 'QW8ER76' }))).status, 400);
});
test('3 invalid serials, product numbers and empty fields are refused', async () => {
  for (const serial_number of ['123', 'AAAAAAA', '1234567', '']) assert.equal((await add(laptop({ serial_number }))).status, 400, serial_number);
  assert.equal((await add({ brand: 'Dell' })).status, 400);
  assert.equal((await add({ ...hp('5CD0000ZZZ'), product_number: 'xx' })).status, 400);
  assert.equal((await add({ ...hp('5CD0000ZZZ'), product_number: 'not a number!' })).status, 400);
});
test('4 duplicate serial is refused across accounts', async () => {
  const other = await account('other@example.com');
  assert.equal((await add(laptop({ serial_number: 'ab1cd23' }), other.token)).status, 409);
});
test('6 and 7 manufacturer API down or timing out is UNAVAILABLE, never VERIFIED', async () => {
  dellMode = 'down';
  const a = await add(laptop({ serial_number: 'MN4BV56' }));
  assert.equal(a.data.verification_status, 'UNAVAILABLE'); assert.match(a.data.verification_reason, /could not be reached/);
  dellMode = 'timeout';
  const b = await add(laptop({ serial_number: 'MN4BV57' }));
  assert.equal(b.data.verification_status, 'UNAVAILABLE'); assert.equal(b.data.verification_method, null);
  dellMode = 'ok';
  const d = await call('GET', `/admin/registrations/${a.data.id}`, admin.token);
  assert.equal(d.data.checks[0].outcome, 'UNAVAILABLE'); assert.match(d.data.checks[0].response.error, /offline/);
});
test('7b brands without an official API go to MANUAL_REVIEW and are never auto-verified', async () => {
  const r = await add(hp('5CD1234XYZ'));
  assert.equal(r.data.verification_status, 'MANUAL_REVIEW'); assert.equal(r.data.verification_method, null);
  assert.match(r.data.verification_reason, /Manual verification is required/);
  assert.equal((await call('GET', `/admin/registrations/${r.data.id}`, admin.token)).data.checks.length, 0, 'no fake API check is recorded');
});
test('8 admin needs evidence, a reason and cannot self-review; approve/reject/request-info are recorded as MANUAL_ADMIN_REVIEW', async () => {
  const d = (await add(hp('5CD9876ABC'))).data, url = `/admin/registrations/${d.id}/review`;
  assert.equal((await call('POST', url, owner.token, { action: 'APPROVE', reason: 'checked invoice' })).status, 403);
  assert.equal((await call('POST', url, admin.token, { action: 'REJECT' })).status, 400);
  const noDocs = await call('POST', url, admin.token, { action: 'APPROVE', reason: 'Invoice and label checked' });
  assert.equal(noDocs.status, 409); assert.equal(noDocs.error.code, 'EVIDENCE_REQUIRED');
  await evidence(d.id, 2);
  const info = await call('POST', url, admin.token, { action: 'REQUEST_INFO', reason: 'Label photo is blurry' });
  assert.equal(info.data.device.verification_status, 'PENDING');
  const ok = await call('POST', url, admin.token, { action: 'APPROVE', reason: 'Invoice and label checked' });
  assert.equal(ok.data.device.verification_status, 'VERIFIED'); assert.equal(ok.data.device.verification_method, 'MANUAL_ADMIN_REVIEW');
  const no = await call('POST', url, admin.token, { action: 'REJECT', reason: 'Invoice does not match' });
  assert.equal(no.data.device.verification_status, 'REJECTED'); assert.equal(no.data.history.length, 4);
  const audit = db.prepare("SELECT action FROM audit_logs WHERE action LIKE 'verification.%' ORDER BY rowid").all().map((x) => x.action);
  assert.deepEqual(audit, ['verification.request_info', 'verification.approve', 'verification.reject']);
});
test('8b a serial rejected before can never be auto-verified again (any account)', async () => {
  // 5CD9876ABC was rejected above. Another account registers it and goes to MANUAL_REVIEW with a flag.
  const other = await account('second@example.com');
  const r = await add(hp('5CD9876ABC'), other.token);
  assert.equal(r.status, 201); assert.equal(r.data.verification_status, 'MANUAL_REVIEW'); assert.ok(r.data.flags.includes('SERIAL_PREVIOUSLY_REJECTED'));
  assert.match(r.data.verification_reason, /rejected/);
});
test('9 the API cannot be used to set or keep a verified status', async () => {
  const d = (await add({ ...hp('5CD5555QRS'), verification_status: 'VERIFIED', verification_method: 'MANUFACTURER_API' })).data;
  assert.equal(d.verification_status, 'MANUAL_REVIEW');
  assert.equal((await call('PATCH', `/devices/${d.id}`, owner.token, { verification_status: 'VERIFIED' })).data.verification_status, 'MANUAL_REVIEW');
  const v = (await call('GET', '/devices', owner.token)).data.find((x) => x.serial_number === 'AB1CD23');
  const changed = await call('PATCH', `/devices/${v.id}`, owner.token, { serial_number: 'HG5FD43' });
  assert.equal(changed.data.verification_status, 'FAILED');
  assert.equal((await call('PATCH', `/devices/${d.id}`, owner.token, { serial_number: '1' })).status, 400);
});
test('10 dashboard counts come from the database per status', async () => {
  const all = (await call('GET', '/devices', owner.token)).data, dash = (await call('GET', '/dashboard', owner.token)).data;
  for (const s of ['VERIFIED', 'PENDING', 'FAILED', 'UNAVAILABLE', 'MANUAL_REVIEW', 'REJECTED']) assert.equal(dash.verification[s], all.filter((d) => d.verification_status === s).length, s);
  assert.equal(dash.registered, all.length);
});
test('documents: structure is checked, junk/tiny/reused files are refused or flagged, other users cannot read them', async () => {
  const d = (await add(hp('5CD7777TUV'))).data;
  assert.equal((await upload(d.id, 'invoice', Buffer.from('<script>'), 'application/pdf')).status, 400);
  assert.equal((await upload(d.id, 'invoice', Buffer.from('%PDF-1.4 test'), 'application/pdf')).status, 400, 'too small');
  assert.equal((await upload(d.id, 'label', png(50, 50), 'image/png')).status, 400, 'image too small');
  assert.equal((await upload(d.id, 'invoice', Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(2000, 'a')]), 'application/pdf')).status, 400, 'truncated pdf');
  const up = await upload(d.id, 'invoice', pdf('z'), 'application/pdf');
  assert.equal(up.status, 201);
  const stranger = await account('stranger@example.com');
  assert.equal((await call('GET', `/documents/${up.data.id}`, stranger.token)).status, 404);
  // same file on a different serial is flagged for the administrator
  const d2 = (await add(hp('5CD8888WXY'))).data;
  const reuse = await upload(d2.id, 'invoice', pdf('z'), 'application/pdf');
  assert.equal(reuse.data.flagged, true);
  assert.ok((await call('GET', `/devices/${d2.id}`, owner.token)).data.flags.includes('DOCUMENT_REUSED_ON_OTHER_SERIAL'));
});
test('owner can request manual review only with both documents', async () => {
  dellMode = 'down';
  const d = (await add(laptop({ serial_number: 'RV1EW23' }))).data;
  dellMode = 'ok';
  assert.equal(d.verification_status, 'UNAVAILABLE');
  assert.equal((await call('POST', `/devices/${d.id}/request-review`, owner.token)).error.code, 'EVIDENCE_REQUIRED');
  await evidence(d.id, 9);
  assert.equal((await call('POST', `/devices/${d.id}/request-review`, owner.token)).data.verification_status, 'MANUAL_REVIEW');
});
test('admin endpoints refuse normal users and anonymous callers', async () => {
  for (const url of ['/admin/overview', '/admin/stats', '/admin/registrations']) {
    assert.equal((await call('GET', url, owner.token)).status, 403, url);
    assert.equal((await call('GET', url)).status, 401, url);
  }
});
test('migration keeps old laptops, widens the status constraint from the Phase 2 table, and keeps data', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lg-')), 'old.sqlite');
  const old = new DatabaseSync(file);
  old.exec(fs.readFileSync(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
  // Recreate the exact Phase 2 shape (CHECK limited to 4 statuses).
  old.exec("ALTER TABLE devices ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('VERIFIED','PENDING','FAILED','REJECTED'))");
  old.exec("INSERT INTO users(id,email,password_hash,created_at) VALUES('u','a@b.co','h','now'); INSERT INTO devices(id,owner_id,brand,model,serial_number,nickname,created_at,updated_at,verification_status) VALUES('d','u','Dell','XPS','OLD1','Old','now','now','VERIFIED'); INSERT INTO location_reports(id,device_id,latitude,longitude,source,recorded_at,received_at) VALUES('l','d',1,2,'gps','now','now')");
  old.close();
  const mig = openDb(file); mig.close();
  const again = openDb(file);
  assert.equal(again.prepare("SELECT verification_status AS s FROM devices WHERE id='d'").get().s, 'VERIFIED');
  again.prepare("UPDATE devices SET verification_status='MANUAL_REVIEW' WHERE id='d'").run();
  assert.equal(again.prepare("SELECT COUNT(*) AS c FROM location_reports WHERE device_id='d'").get().c, 1, 'child rows survive the table rebuild');
  assert.throws(() => again.prepare("UPDATE devices SET verification_status='BOGUS' WHERE id='d'").run());
  assert.equal(again.prepare("PRAGMA foreign_key_check").all().length, 0);
  again.close();
});
