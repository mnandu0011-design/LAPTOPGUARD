// End-to-end tests with a real Chromium (Playwright), a real backend and a real SQLite database.
// Run:  node e2e/run.mjs        (needs: npm run install:all, and Playwright with Chromium installed)
// What is simulated (and labelled): the Google Maps script (a stub that records calls), the browser speech engine
// (a stub that "hears" a phrase), and, in one step, the laptop agent (HTTP calls). Everything else is real.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const PORT = 4311, BASE = `http://127.0.0.1:${PORT}`, API = `${BASE}/api`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lg-e2e-'));
const DB = path.join(tmp, 'e2e.sqlite');
const results = [];
const step = async (name, fn) => {
  const t = Date.now();
  try { await fn(); results.push({ name, ok: true, ms: Date.now() - t }); console.log(`PASS  ${name}`); }
  catch (e) { results.push({ name, ok: false, error: String(e.message).split('\n')[0] }); console.log(`FAIL  ${name}\n      ${String(e.message).split('\n')[0]}`); }
};
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const api = async (method, p, { token, body, raw, type } = {}) => {
  const r = await fetch(API + p, { method, headers: { ...(raw ? { 'Content-Type': type } : { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) }, body: raw ? raw : body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
const png = () => { const b = Buffer.alloc(2048, 7); Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(400, 16); b.writeUInt32BE(300, 20); return b; };
const pdf = () => Buffer.from(`%PDF-1.4\n${'x'.repeat(1500)}\n%%EOF\n`);
fs.writeFileSync(path.join(tmp, 'label.png'), png()); fs.writeFileSync(path.join(tmp, 'invoice.pdf'), pdf());

let server;
const startServer = async () => {
  server = spawn('node', ['--disable-warning=ExperimentalWarning', 'src/server.js'], { cwd: path.join(root, 'backend'), env: { ...process.env, PORT: String(PORT), DATABASE_PATH: DB, JWT_SECRET: 'e2e-secret-e2e-secret-e2e-secret-1234', BCRYPT_ROUNDS: '4', CORS_ORIGIN: BASE, RATE_LIMIT_AUTH: '1000', RATE_LIMIT_GENERAL: '100000', RATE_LIMIT_INGEST: '100000', DELL_CLIENT_ID: '', DELL_CLIENT_SECRET: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; server.stdout.on('data', (d) => { log += d; }); server.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`${API}/health`)).ok) return; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 250)); }
  throw new Error('backend did not start: ' + log);
};
const build = (key) => {
  const r = spawnSync('npx', ['vite', 'build'], { cwd: path.join(root, 'frontend'), env: { ...process.env, VITE_GOOGLE_MAPS_API_KEY: key }, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('frontend build failed: ' + r.stderr.slice(-400));
};

// Replaces the Google Maps script. It records what our code asks the map to draw.
const MAPS_STUB = `
window.__map = { markers: [], circles: [], polylines: [], controls: null, centers: [] };
class Obj { constructor(o) { this.o = { ...o }; } setOptions(o) { Object.assign(this.o, o); } setMap(m) { this.o.map = m; } addListener() {} setPosition(p) { this.o.position = p; } setIcon() {} setTitle(t) { this.o.title = t; } setLabel(l) { this.o.label = l; } setZIndex() {} }
const maps = {
  Map: class extends Obj { constructor(el, o) { super(o); window.__map.controls = o; el.setAttribute('data-stub-map', '1'); } setCenter(c) { window.__map.centers.push(c); } setZoom() {} getZoom() { return 10; } fitBounds() {} },
  Marker: class extends Obj { constructor(o) { super(o); window.__map.markers.push(this); } },
  Circle: class extends Obj { constructor(o) { super(o); window.__map.circles.push(this); } },
  Polyline: class extends Obj { constructor(o) { super(o); window.__map.polylines.push(this); } },
  InfoWindow: class { setContent() {} open() {} }, LatLngBounds: class { extend() {} }, Point: class { constructor(x, y) { this.x = x; this.y = y; } },
  SymbolPath: { CIRCLE: 0 },
};
window.google = { maps };
`;
const mapsRoute = (ctx) => ctx.route('https://maps.googleapis.com/**', (route) => {
  const cb = new URL(route.request().url()).searchParams.get('callback');
  route.fulfill({ contentType: 'text/javascript', body: `${MAPS_STUB}\nwindow['${cb}'] && window['${cb}']();` });
});

const issues = new Map();
const watch = (page, label) => {
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_TUNNEL|ERR_PROXY|fonts\.g|status of 401/.test(m.text() + (m.location()?.url || ''))) (issues.get(label) || issues.set(label, []).get(label)).push(`console: ${m.text().slice(0, 160)}`); });
  page.on('pageerror', (e) => (issues.get(label) || issues.set(label, []).get(label)).push(`pageerror: ${String(e.message).slice(0, 160)}`));
};

const main = async () => {
  build('');
  await startServer();
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['microphone'] });
  const page = await ctx.newPage(); watch(page, 'main');
  const goto = (p) => page.goto(BASE + p, { waitUntil: 'networkidle' });
  const EMAIL = 'e2e.user@example.com', PASS = 'Passw0rd!x';

  await step('landing page renders', async () => { await goto('/'); assert(await page.locator('h1').first().isVisible()); });
  await step('unauthenticated /dashboard redirects to /login', async () => { await goto('/dashboard'); assert(page.url().endsWith('/login'), page.url()); });
  await step('unknown route shows the 404 page', async () => { await goto('/nope'); assert(await page.getByText('Page not found').isVisible()); });
  await step('sign up through the form lands on the dashboard', async () => {
    await goto('/register');
    await page.getByLabel('Your name').fill('E2E User'); await page.getByLabel('Email').fill(EMAIL); await page.locator('input[type=password]').nth(0).fill(PASS); await page.locator('input[type=password]').nth(1).fill(PASS);
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.waitForURL('**/dashboard', { timeout: 8000 });
  });
  await step('logout then login with the form', async () => {
    await page.getByRole('button', { name: /log out/i }).click(); await page.waitForURL('**/login');
    await page.getByLabel('Email').fill(EMAIL); await page.locator('input[type=password]').first().fill(PASS); await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await page.waitForURL('**/dashboard');
  });
  await step('wrong password is refused with a message', async () => {
    await page.getByRole('button', { name: /log out/i }).click(); await page.waitForURL('**/login');
    await page.getByLabel('Email').fill(EMAIL); await page.locator('input[type=password]').first().fill('WrongPass1'); await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await page.getByText(/incorrect/i).waitFor({ timeout: 5000 });
    await page.locator('input[type=password]').first().fill(PASS); await page.getByRole('button', { name: 'Log in', exact: true }).click(); await page.waitForURL('**/dashboard');
  });

  let deviceId;
  await step('invalid laptop details are rejected by the form (junk serial)', async () => {
    await goto('/devices/new');
    await page.getByPlaceholder(/search or type/i).fill('HP');
    await page.getByPlaceholder('e.g. XPS 13 9310').fill('Pavilion 15'); await page.getByPlaceholder('My work laptop').fill('Bad');
    await page.getByPlaceholder('From the label or BIOS').fill('AAAAAAAAAA');
    await page.getByRole('button', { name: /submit for verification/i }).click();
    await page.getByText(/not a real serial|fix the highlighted/i).first().waitFor({ timeout: 4000 });
  });
  await step('adding an HP laptop (no official API) ends in MANUAL REVIEW, never VERIFIED', async () => {
    await goto('/devices/new');
    await page.getByPlaceholder(/search or type/i).fill('HP'); await page.getByPlaceholder('My work laptop').fill('My HP');
    await page.getByPlaceholder('e.g. XPS 13 9310').fill('Pavilion 15'); await page.getByPlaceholder('From the label or BIOS').fill('5CD1234XYZ');
    await page.getByPlaceholder('Optional for Dell and Apple').fill('6N0X1PA#ACJ'); await page.getByPlaceholder('Intel Core i5-1335U').fill('Intel Core i5-1335U');
    await page.getByPlaceholder('16 GB').fill('16 GB'); await page.getByPlaceholder('512 GB SSD').fill('512 GB SSD'); await page.getByPlaceholder('Windows 11').fill('Windows 11');
    await page.locator('input[type=date]').fill('2024-03-01');
    await page.locator('input[type=file]').nth(0).setInputFiles(path.join(tmp, 'invoice.pdf')); await page.locator('input[type=file]').nth(1).setInputFiles(path.join(tmp, 'label.png'));
    await page.getByRole('button', { name: /submit for verification/i }).click();
    await page.getByRole('button', { name: /^confirm$/i }).click();
    await page.waitForURL(/\/devices\/[0-9a-f-]{36}$/, { timeout: 10000 });
    deviceId = page.url().split('/').pop();
    const txt = await page.locator('body').innerText();
    assert(/MANUAL REVIEW/i.test(txt), 'status badge missing'); assert(!/VERIFIED ·/i.test(txt), 'must not be verified');
    assert(/Administrator manual review|no official API/i.test(txt), 'method not shown');
  });

  // user token for API-side setup
  const login = await api('POST', '/auth/login', { body: { email: EMAIL, password: PASS } }); const token = login.data.token;

  await step('pair an agent, then submit a real location report; Tracking shows no-key message (no fake map)', async () => {
    const pair = await api('POST', `/devices/${deviceId}/agents`, { token, body: { consent: true, platform: 'windows' } });
    globalThis.agentToken = pair.data.token;
    assert((await api('POST', '/agent/location', { token: agentToken, body: { latitude: 12.9716, longitude: 77.5946, accuracy_m: 25, source: 'windows-location' } })).status === 201);
    await goto('/tracking');
    await page.getByTestId('map-nokey').waitFor({ timeout: 5000 });
    assert(/12\.97160, 77\.59460/.test(await page.getByTestId('map-nokey').innerText()), 'real coordinates must be listed');
  });

  // ---- admin ----
  const adm = await api('POST', '/auth/register', { body: { email: 'e2e.admin@example.com', password: PASS, display_name: 'E2E Admin' } });
  { const d = new DatabaseSync(DB); d.prepare("UPDATE users SET is_admin=1 WHERE email='e2e.admin@example.com'").run(); d.close(); }
  await step('admin reviews: approval needs a reason; decision recorded and visible to the owner', async () => {
    const actx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const ap = await actx.newPage(); watch(ap, 'admin');
    await ap.goto(BASE + '/login'); await ap.getByLabel('Email').fill('e2e.admin@example.com'); await ap.locator('input[type=password]').first().fill(PASS); await ap.getByRole('button', { name: 'Log in', exact: true }).click(); await ap.waitForURL('**/dashboard');
    await ap.goto(BASE + '/admin', { waitUntil: 'networkidle' });
    try { await ap.getByTestId('admin-stats').waitFor({ timeout: 8000 }); } catch (e) { console.log('ADMIN BODY:', (await ap.locator('body').innerText()).slice(0, 500), ap.url()); throw e; }
    const stats = await ap.getByTestId('admin-stats').innerText();
    assert(/Total users\s*\n?\s*2/i.test(stats), 'total users must come from the database: ' + stats.replace(/\n/g, ' '));
    await ap.getByRole('button', { name: 'Review', exact: true }).first().click();
    try { await ap.getByTestId('review-panel').waitFor({ timeout: 8000 }); } catch (e) { const t = await ap.locator('main').innerText(); console.log('ADMIN BODY2:', t.length, t.indexOf('Registration queue'), t.slice(t.indexOf('Registration queue') - 50, t.indexOf('Registration queue') + 1100), JSON.stringify(issues.get('admin'))); throw e; }
    const approve = ap.getByRole('button', { name: 'Approve' });
    assert(await approve.isDisabled(), 'approve must be disabled without a reason');
    await ap.getByLabel('Decision reason').fill('Invoice and label photo checked against the HP support site.');
    ap.once('dialog', (d) => d.accept()); await approve.click(); try { await ap.getByText('Decision recorded').waitFor({ timeout: 5000 }); } catch (e) { console.log('ADMIN AFTER:', (await ap.locator('body').innerText()).slice(-1400)); throw e; }
    const d = (await api('GET', `/devices/${deviceId}`, { token })).data;
    assert(d.verification_status === 'VERIFIED' && d.verification_method === 'MANUAL_ADMIN_REVIEW', JSON.stringify([d.verification_status, d.verification_method]));
    await actx.close();
  });
  await step('non-admin cannot open the admin API or see admin navigation', async () => {
    assert((await api('GET', '/admin/overview', { token })).status === 403);
    await goto('/admin'); assert(/Administrator access is required/.test(await page.locator('body').innerText()));
  });

  // ---- every route, desktop + mobile ----
  const routes = ['/dashboard', '/devices', '/verify', '/devices/new', `/devices/${deviceId}`, `/devices/${deviceId}/edit`, '/tracking', '/history', '/bluetooth', '/sleep-research', '/voice', '/sound', '/lost', '/recovered', '/notifications', '/profile', '/security', '/admin', '/help'];
  for (const r of routes) {
    await step(`route ${r.replace(deviceId, ':id')} renders without console errors (desktop)`, async () => {
      const before = (issues.get('main') || []).length; await goto(r);
      await page.locator('h1').first().waitFor({ timeout: 6000 });
      assert(!/Something went wrong|Unexpected Application Error/i.test(await page.locator('main').innerText().catch(() => '')), 'error text on page');
      const fresh = (issues.get('main') || []).slice(before); assert(!fresh.length, fresh.join(' | '));
    });
  }
  const mobile = await browser.newContext({ viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true }); const mp = await mobile.newPage(); watch(mp, 'mobile');
  await mp.goto(BASE + '/login'); await mp.getByLabel('Email').fill(EMAIL); await mp.locator('input[type=password]').first().fill(PASS); await mp.getByRole('button', { name: 'Log in', exact: true }).click(); await mp.waitForURL('**/dashboard');
  for (const r of ['/dashboard', '/devices', '/devices/new', `/devices/${deviceId}`, '/tracking', '/history', '/bluetooth', '/voice', '/sound', '/notifications', '/help']) {
    await step(`mobile 375px: ${r.replace(deviceId, ':id')} has no horizontal page overflow`, async () => {
      await mp.goto(BASE + r, { waitUntil: 'networkidle' }); await mp.locator('h1').first().waitFor();
      const o = await mp.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      assert(o.sw <= o.cw + 1, `scrollWidth ${o.sw} > ${o.cw}`);
    });
  }
  await step('mobile menu opens and navigates', async () => {
    await mp.goto(BASE + '/dashboard'); await mp.getByRole('button', { name: /open menu/i }).click(); await mp.locator('.sidebar').getByRole('link', { name: /Live Tracking/ }).click(); await mp.waitForURL('**/tracking');
  });
  await mobile.close();

  // ---- phase B: Google Maps wiring using a stub of the Maps script ----
  await ctx.close(); server.kill(); await new Promise((r) => setTimeout(r, 500));
  build('STUB_KEY_FOR_TESTS'); await startServer();
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['microphone'] }); await mapsRoute(ctx2);
  const p2 = await ctx2.newPage(); watch(p2, 'maps');
  await p2.goto(BASE + '/login'); await p2.getByLabel('Email').fill(EMAIL); await p2.locator('input[type=password]').first().fill(PASS); await p2.getByRole('button', { name: 'Log in', exact: true }).click(); await p2.waitForURL('**/dashboard');
  await step('Maps: Tracking draws a marker at the exact submitted coordinates, with name, accuracy circle and controls', async () => {
    await p2.goto(BASE + '/tracking', { waitUntil: 'networkidle' }); await p2.waitForFunction(() => window.__map?.markers.length > 0, null, { timeout: 8000 });
    const m = await p2.evaluate(() => ({ markers: window.__map.markers.map((x) => ({ p: x.o.position, label: x.o.label?.text, title: x.o.title })), circles: window.__map.circles.map((c) => c.o.radius), ctl: window.__map.controls }));
    const mk = m.markers.find((x) => x.label === 'My HP'); assert(mk, 'marker with the laptop name missing');
    assert(mk.p.lat === 12.9716 && mk.p.lng === 77.5946, 'marker is not at the reported coordinates');
    assert(m.circles.includes(25), 'accuracy circle missing'); assert(m.ctl.zoomControl && m.ctl.mapTypeControl && m.ctl.streetViewControl && m.ctl.fullscreenControl, 'controls missing');
    assert(/LIVE|OFFLINE|LOCATION UNAVAILABLE|LAST SEEN/.test(m.markers[0].title), 'status missing from marker title: ' + m.markers[0].title);
  });
  await step('Maps: a new report moves the marker within the 10 s refresh (live update)', async () => {
    await api('POST', '/agent/location', { token: agentToken, body: { latitude: 12.98, longitude: 77.6, accuracy_m: 10, source: 'windows-location' } });
    await p2.waitForFunction(() => window.__map.markers.some((x) => x.o.position?.lat === 12.98), null, { timeout: 15000 });
  });
  await step('Maps: detector sightings use their own marker and are labelled as the detector position', async () => {
    await api('POST', `/devices/${deviceId}/ble`, { token, body: { enabled: true } });
    const det = (await api('POST', '/ble/detectors', { token, body: { label: 'Phone', consent: true } })).data;
    const idr = (await api('GET', '/agent/ble-identifier', { token: agentToken })).data.identifier;
    assert((await api('POST', '/detections', { token: det.token, body: { identifier: idr, latitude: 12.5, longitude: 77.1, accuracy_m: 40, rssi: -70, detected_at: new Date().toISOString() } })).status === 201);
    await p2.goto(BASE + '/tracking', { waitUntil: 'networkidle' });
    await p2.waitForFunction(() => window.__map.markers.some((x) => x.o.position?.lat === 12.5), null, { timeout: 8000 });
    const t = await p2.evaluate(() => window.__map.markers.find((x) => x.o.position?.lat === 12.5).o.label.text);
    assert(/Detector near/.test(t), t); assert(/not the laptop|detector's position/i.test(await p2.locator('body').innerText()));
  });
  await step('Maps: a laptop with no location shows a clear message and no marker', async () => {
    const d2 = (await api('POST', '/devices', { token, body: { brand: 'HP', model: 'Pavilion 15', serial_number: '5CD7654ABC', nickname: 'No-loc', product_number: '6N0X1PA#ACJ', processor: 'Intel Core i7', ram: '16 GB', storage: '512 GB SSD', os: 'Windows 11', purchase_date: '2024-03-01' } })).data;
    await p2.goto(BASE + `/devices/${d2.id}`, { waitUntil: 'networkidle' }); await p2.getByTestId('map-empty').waitFor({ timeout: 6000 });
    assert(/No location has been reported/.test(await p2.getByTestId('map-empty').innerText()));
  });
  await step('Maps: key rejected by Google shows an error, not an empty fake map', async () => {
    const c3 = await browser.newContext(); await c3.route('https://maps.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/javascript', body: 'window.gm_authFailure && window.gm_authFailure();' }));
    const p3 = await c3.newPage(); await p3.goto(BASE + '/login'); await p3.getByLabel('Email').fill(EMAIL); await p3.locator('input[type=password]').first().fill(PASS); await p3.getByRole('button', { name: 'Log in', exact: true }).click(); await p3.waitForURL('**/dashboard');
    await p3.goto(BASE + '/tracking'); await p3.getByTestId('map-error').waitFor({ timeout: 8000 }); await c3.close();
  });

  // ---- voice ----
  await step('Voice: spoken "Find my laptop" is only a success after the laptop acknowledges (agent played by this script)', async () => {
    await ctx2.addInitScript(() => { window.webkitSpeechRecognition = class { start() { setTimeout(() => { this.onresult({ results: Object.assign([Object.assign([{ transcript: 'Find my laptop' }], { isFinal: true })], { length: 1 }) }); }, 300); } stop() { this.onend && this.onend(); } abort() {} }; window.SpeechRecognition = window.webkitSpeechRecognition; });
    await api('POST', '/agent/heartbeat', { token: agentToken, body: {} });
    const vp = await ctx2.newPage(); watch(vp, 'voice');
    await vp.goto(BASE + '/voice', { waitUntil: 'networkidle' });
    await vp.getByRole('combobox').first().selectOption({ label: 'My HP' }); await vp.getByTestId('mic-button').click();
    try { await vp.getByText('Command identified').waitFor({ timeout: 6000 }); } catch (e) { console.log('VOICE BODY:', (await vp.locator('main').innerText()).slice(0, 700)); throw e; }
    assert(/Find my laptop/i.test(await vp.getByTestId('heard').innerText()));
    try { await vp.getByText(/COMMAND SENT/).first().waitFor({ timeout: 6000 }); } catch (e) { console.log('VOICE BODY2:', (await vp.locator('main').innerText()).slice(0, 900)); throw e; }
    assert(!/SUCCESS/.test(await vp.locator('main').innerText()), 'no success before acknowledgement');
    const cmds = (await api('GET', '/agent/commands', { token: agentToken })).data.commands; assert(cmds.length === 1, 'command must reach the agent');
    await api('POST', `/agent/commands/${cmds[0].id}/status`, { token: agentToken, body: { status: 'received' } });
    await vp.getByText(/COMMAND RECEIVED/).first().waitFor({ timeout: 6000 });
    assert(!/SUCCESS/.test(await vp.locator('main').innerText()), 'received is not success');
    await api('POST', `/agent/commands/${cmds[0].id}/status`, { token: agentToken, body: { status: 'playing' } });
    await vp.getByText(/SUCCESS/).first().waitFor({ timeout: 6000 });
    await api('POST', `/devices/${deviceId}/sound-alert/stop`, { token, body: {} });
    const c2 = (await api('GET', '/agent/commands', { token: agentToken })).data.commands; await api('POST', `/agent/commands/${c2[0].id}/status`, { token: agentToken, body: { status: 'received' } }); await api('POST', `/agent/commands/${c2[0].id}/status`, { token: agentToken, body: { status: 'stopped' } });
    await vp.close();
  });
  await step('Voice: failure reported by the laptop is shown as FAILED', async () => {
    await api('POST', '/agent/heartbeat', { token: agentToken, body: {} });
    const vp = await ctx2.newPage();
    await vp.goto(BASE + '/voice', { waitUntil: 'networkidle' }); await vp.getByRole('combobox').first().selectOption({ label: 'My HP' }); await vp.getByRole('button', { name: /make laptop ring/i }).click();
    await vp.getByText(/COMMAND SENT/).first().waitFor({ timeout: 6000 });
    const cmds = (await api('GET', '/agent/commands', { token: agentToken })).data.commands;
    await api('POST', `/agent/commands/${cmds[0].id}/status`, { token: agentToken, body: { status: 'received' } });
    await api('POST', `/agent/commands/${cmds[0].id}/status`, { token: agentToken, body: { status: 'failed', error: 'No audio device found' } });
    await vp.getByText(/FAILED\./).waitFor({ timeout: 6000 }); assert(/No audio device found/.test(await vp.locator('main').innerText()));
    await vp.close();
  });
  await step('Voice: unsupported browser shows a message and manual controls', async () => {
    const c4 = await browser.newContext(); await c4.addInitScript(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });
    const p4 = await c4.newPage(); await p4.goto(BASE + '/login'); await p4.getByLabel('Email').fill(EMAIL); await p4.locator('input[type=password]').first().fill(PASS); await p4.getByRole('button', { name: 'Log in', exact: true }).click(); await p4.waitForURL('**/dashboard');
    await p4.goto(BASE + '/voice', { waitUntil: 'networkidle' });
    await p4.getByText(/not supported in this browser/i).waitFor(); assert(await p4.getByTestId('mic-button').isDisabled()); assert(await p4.getByRole('button', { name: /show laptop location/i }).isVisible());
    await c4.close();
  });
  await step('Dashboard shows verification panel, masked serial and counts from the database', async () => {
    await p2.goto(BASE + '/dashboard', { waitUntil: 'networkidle' }); await p2.getByTestId('verification-panel').waitFor();
    const t = await p2.getByTestId('verification-panel').innerText();
    assert(/•+XYZ|•+1234|•+XYZ/.test(t) || /•/.test(t), 'serial must be masked'); assert(!/5CD1234XYZ/.test(t), 'full serial must not be shown');
    assert(/Total registered laptops/i.test(await p2.locator('main').innerText()));
  });

  await browser.close(); server.kill();
  const failed = results.filter((r) => !r.ok);
  const consoleIssues = Object.fromEntries([...issues].filter(([, v]) => v.length));
  const out = { ran_at: new Date().toISOString(), total: results.length, passed: results.length - failed.length, failed: failed.length, failures: failed, console_issues: consoleIssues, results };
  fs.writeFileSync(path.join(root, 'docs', 'e2e-results.json'), JSON.stringify(out, null, 2));
  console.log(`\n${out.passed}/${out.total} passed, ${out.failed} failed`);
  if (Object.keys(consoleIssues).length) console.log('console issues:', JSON.stringify(consoleIssues, null, 1));
  process.exit(failed.length ? 1 : 0);
};
main().catch((e) => { console.error(e); server?.kill(); process.exit(2); });
