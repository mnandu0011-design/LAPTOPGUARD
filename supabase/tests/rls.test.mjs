// RLS tests for supabase/migrations/*.sql, run on PGlite (in-process PostgreSQL).
// This is NOT a test against a real Supabase project; auth.uid() is stubbed from a session setting.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const dir = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(dir, '../migrations');
const db = new PGlite();
const U = { alice: '00000000-0000-4000-8000-00000000000a', bob: '00000000-0000-4000-8000-00000000000b', admin: '00000000-0000-4000-8000-0000000000ad' };
const D = { alice: '10000000-0000-4000-8000-00000000000a', bob: '10000000-0000-4000-8000-00000000000b', adminDev: '10000000-0000-4000-8000-0000000000ad' };

// Minimal stand-ins for what Supabase provides.
const SUPABASE_STUBS = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant all on schema public to service_role;
  alter default privileges in schema public grant all on tables to service_role;
`;

async function as(user, fn) {            // run as an authenticated client
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`);
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const rows = async (sql, p) => (await db.query(sql, p)).rows;
const fails = (promise, re) => assert.rejects(promise, re);

before(async () => {
  await db.exec(SUPABASE_STUBS);
  for (const f of fs.readdirSync(migrationsDir).sort()) await db.exec(fs.readFileSync(path.join(migrationsDir, f), 'utf8'));
  await db.exec('grant all on all tables in schema public to service_role; grant all on all functions in schema public to service_role;');
  // seed as the backend would (service role / table owner bypasses RLS here: we are the superuser)
  for (const u of Object.values(U)) await db.query('insert into auth.users(id) values ($1)', [u]);
  await db.query(`insert into profiles(user_id, display_name, is_admin) values ($1,'Alice',false),($2,'Bob',false),($3,'Admin',true)`, [U.alice, U.bob, U.admin]);
  const dev = (id, owner, brand, serial) => db.query(
    `insert into devices(id, owner_id, brand, model, serial_number, nickname, verification_status) values ($1,$2,$3,'M',$4,'n','MANUAL_REVIEW')`, [id, owner, brand, serial]);
  await dev(D.alice, U.alice, 'HP', 'SERIALALICE1'); await dev(D.bob, U.bob, 'Lenovo', 'SERIALBOB001'); await dev(D.adminDev, U.admin, 'HP', 'SERIALADMIN1');
  await db.query(`insert into location_reports(device_id, latitude, longitude, source, recorded_at) values ($1, 12.9, 77.6, 'ip', now()), ($2, 1.0, 2.0, 'ip', now())`, [D.alice, D.bob]);
  await db.query(`insert into device_agents(device_id, agent_token_hash, consent_given_at) values ($1,'HASH_ALICE',now()), ($2,'HASH_BOB',now())`, [D.alice, D.bob]);
  await db.query(`insert into detectors(registered_by, label, token_hash, consent_given_at) values ($1,'phone','DETHASH',now())`, [U.bob]);
  await db.query(`insert into ble_identifiers(device_id, identifier_hash, valid_from, valid_until) values ($1,'IDH',now(),now())`, [D.alice]);
  await db.query(`insert into verification_checks(device_id, provider, outcome, response_json) values ($1,'dell','ERROR','{"raw":1}')`, [D.alice]);
  await db.query(`insert into audit_logs(user_id, action) values ($1,'login'),($2,'login')`, [U.alice, U.bob]);
  await db.query(`insert into device_documents(device_id, kind, mime, content) values ($1,'invoice','application/pdf','\\x00'),($1,'label','image/png','\\x00')`, [D.alice]);
  await db.query(`insert into device_documents(device_id, kind, mime, content) values ($1,'invoice','application/pdf','\\x00')`, [D.adminDev]);
});

test('a user sees only their own devices, locations and documents', async () => {
  await as(U.alice, async () => {
    assert.deepEqual((await rows('select serial_number from devices')).map((r) => r.serial_number), ['SERIALALICE1']);
    assert.equal((await rows('select * from location_reports')).length, 1);
    assert.equal((await rows('select * from device_documents')).length, 2);
  });
  await as(U.bob, async () => assert.equal((await rows('select * from location_reports where latitude = 12.9')).length, 0));
});

test('anonymous clients see nothing and cannot call admin functions', async () => {
  await as(null, async () => {
    await fails(db.query('select * from devices'), /permission denied/);
    await fails(db.query(`select admin_review_device('${D.alice}','APPROVE','long enough reason')`), /permission denied/);
  });
});

test('clients cannot read token hashes, BLE identifiers or raw manufacturer checks', async () => {
  await as(U.alice, async () => {
    await fails(db.query('select agent_token_hash from device_agents'), /permission denied/);
    await fails(db.query('select * from device_agents'), /permission denied/);       // select * includes the hash column
    assert.equal((await rows('select id, platform from device_agents')).length, 1);   // metadata columns are fine
    await fails(db.query('select * from ble_identifiers'), /permission denied/);
    assert.equal((await rows('select * from verification_checks')).length, 0);        // admin only: RLS hides rows
  });
  await as(U.bob, async () => {
    await fails(db.query('select token_hash from detectors'), /permission denied/);
    assert.equal((await rows('select id, label from detectors')).length, 1);
  });
});

test('clients cannot write verification state or fake agents/locations', async () => {
  await as(U.alice, async () => {
    await fails(db.query(`update devices set verification_status='VERIFIED' where id='${D.alice}'`), /permission denied/);
    await fails(db.query(`insert into devices(owner_id, brand, model, serial_number, nickname, verification_status) values ('${U.alice}','HP','M','X1234567','n','VERIFIED')`), /permission denied/);
    await fails(db.query(`insert into location_reports(device_id, latitude, longitude, source, recorded_at) values ('${D.alice}',1,1,'gps',now())`), /permission denied/);
    await fails(db.query(`insert into audit_logs(user_id, action) values ('${U.alice}','forged')`), /permission denied/);
    await fails(db.query(`update profiles set is_admin = true where user_id='${U.alice}'`), /permission denied/);
  });
});

test("a user cannot touch or register devices for another user", async () => {
  await as(U.alice, async () => {
    const r = await db.query(`update devices set nickname='hijack' where id='${D.bob}'`);
    assert.equal(r.affectedRows, 0);
    await fails(db.query(`insert into devices(owner_id, brand, model, serial_number, nickname) values ('${U.bob}','HP','M','ABCD12345','n')`), /row-level security/);
    const del = await db.query(`delete from devices where id='${D.bob}'`);
    assert.equal(del.affectedRows, 0);
  });
});

test('a user can register a device but it starts as PENDING', async () => {
  await as(U.alice, async () => {
    await db.query(`insert into devices(owner_id, brand, model, serial_number, nickname) values ('${U.alice}','Acer','Aspire','ACER000111','mine')`);
    assert.equal((await rows(`select verification_status from devices where serial_number='ACER000111'`))[0].verification_status, 'PENDING');
  });
});

test('duplicate active serial is rejected across accounts, even without being able to see it', async () => {
  await as(U.bob, async () => {
    await fails(db.query(`insert into devices(owner_id, brand, model, serial_number, nickname) values ('${U.bob}','HP','M','serialalice1','dup')`), /duplicate key|unique/);
  });
});

test('users cannot read other users audit logs; admins can', async () => {
  await as(U.alice, async () => assert.deepEqual((await rows('select user_id from audit_logs')).map((r) => r.user_id), [U.alice]));
  await as(U.admin, async () => assert.ok((await rows('select * from audit_logs')).length >= 2));
});

test('admin sees all devices and raw checks but NOT other users locations', async () => {
  await as(U.admin, async () => {
    assert.ok((await rows('select * from devices')).length >= 3);
    assert.equal((await rows('select * from verification_checks')).length, 1);
    assert.equal((await rows('select * from location_reports')).length, 0);
  });
});

test('admin_review_device: non-admin refused', async () => {
  await as(U.bob, async () => fails(db.query(`select admin_review_device('${D.alice}','REJECT','long enough reason')`), /admin only/));
});

test('admin_review_device: reason, evidence and self-review rules', async () => {
  await as(U.admin, async () => {
    await fails(db.query(`select admin_review_device('${D.alice}','REJECT','short')`), /reason/);
    await fails(db.query(`select admin_review_device('${D.bob}','APPROVE','looks fine to me ok')`), /invoice and a label/);
    await fails(db.query(`select admin_review_device('${D.adminDev}','APPROVE','my own laptop, trust me')`), /own device/);
  });
});

test('admin approval and rejection update the device, history and audit log', async () => {
  await as(U.admin, async () => {
    const r = (await rows(`select admin_review_device('${D.alice}','APPROVE','invoice and label match serial')`))[0];
    assert.equal(Object.values(r)[0], 'VERIFIED');
  });
  const dev = (await rows(`select verification_status, verification_method, admin_reviewed_by from devices where id='${D.alice}'`))[0];
  assert.equal(dev.verification_status, 'VERIFIED'); assert.equal(dev.verification_method, 'MANUAL_ADMIN_REVIEW'); assert.equal(dev.admin_reviewed_by, U.admin);
  assert.equal((await rows(`select * from verification_history where device_id='${D.alice}'`)).length, 1);
  assert.equal((await rows(`select * from audit_logs where action='admin.verification.approve'`)).length, 1);
  await as(U.admin, async () => assert.equal(Object.values((await rows(`select admin_review_device('${D.alice}','REJECT','label photo was reused elsewhere')`))[0])[0], 'REJECTED'));
  // owner can see own history, bob cannot
  await as(U.alice, async () => assert.equal((await rows('select * from verification_history')).length, 2));
  await as(U.bob, async () => assert.equal((await rows('select * from verification_history')).length, 0));
});

test('notifications: only own, and only read_at may change', async () => {
  await db.query(`insert into notifications(user_id, type, title) values ('${U.bob}','t','hi bob')`);
  await as(U.alice, async () => assert.equal((await rows('select * from notifications')).length, 0));
  await as(U.bob, async () => {
    await db.query(`update notifications set read_at = now()`);
    await fails(db.query(`update notifications set title='x'`), /permission denied/);
  });
});

test('service role (the backend) can write what clients cannot', async () => {
  await db.exec('reset role; set role service_role');
  await db.query(`insert into location_reports(device_id, latitude, longitude, source, recorded_at) values ('${D.bob}',3,4,'gps',now())`);
  await db.query(`update devices set verification_status='VERIFIED' where id='${D.bob}'`);
  await db.exec('reset role');
});
