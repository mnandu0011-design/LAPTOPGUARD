import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { wrap, ok, parse, ctxOf, requireUser, requireAgent, requireDetector } from '../middleware/index.js';
import * as v from '../validation.js';

const limiter = (limit, windowMs = 60 * 1000) => rateLimit({
  windowMs, limit, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down and try again shortly.' } }),
});

export function buildRouter({ services: s, config }) {
  const r = Router();
  const user = requireUser(s.auth);
  const agent = requireAgent(s.tracking);
  const detector = requireDetector(s.ble);
  const authLimit = limiter(config.rateLimit.auth, 15 * 60 * 1000);
  const ingestLimit = limiter(config.rateLimit.ingest);

  r.get('/health', (req, res) => ok(res, { service: 'laptopguard-api', time: new Date().toISOString() }));

  // ---- auth ----
  r.post('/auth/register', authLimit, wrap(async (req, res) => ok(res, await s.auth.register(parse(v.registerSchema, req.body), ctxOf(req)), 201)));
  r.post('/auth/login', authLimit, wrap(async (req, res) => ok(res, await s.auth.login(parse(v.loginSchema, req.body), ctxOf(req)))));
  r.post('/auth/forgot-password', authLimit, wrap(async (req, res) => ok(res, s.auth.forgot(parse(v.forgotSchema, req.body), ctxOf(req)))));
  r.post('/auth/reset-password', authLimit, wrap(async (req, res) => ok(res, await s.auth.reset(parse(v.resetSchema, req.body), ctxOf(req)))));
  r.post('/auth/logout', user, wrap(async (req, res) => { s.auth.logout(req.jwt, ctxOf(req)); ok(res, { loggedOut: true }); }));
  r.get('/auth/me', user, wrap(async (req, res) => ok(res, { user: req.user })));

  // ---- profile / security ----
  const repoUser = (req) => req.user;
  r.get('/profile', user, wrap(async (req, res) => ok(res, repoUser(req))));
  r.patch('/profile', user, wrap(async (req, res) => { s.profileUpdate(req.user.id, parse(v.profileSchema, req.body)); ok(res, s.profileGet(req.user.id)); }));
  r.post('/profile/change-password', user, wrap(async (req, res) => { await s.auth.changePassword(req.user, parse(v.changePasswordSchema, req.body), ctxOf(req)); ok(res, { changed: true }); }));
  r.post('/profile/delete-account', user, wrap(async (req, res) => { await s.auth.deleteAccount(req.user, parse(v.deleteAccountSchema, req.body)); ok(res, { deleted: true }); }));
  r.get('/audit', user, wrap(async (req, res) => ok(res, s.audit(req.user.id))));

  // ---- dashboard ----
  r.get('/dashboard', user, wrap(async (req, res) => ok(res, s.dashboard.get(req.user))));

  // ---- devices ----
  r.get('/devices', user, wrap(async (req, res) => ok(res, s.devices.list(req.user))));
  r.post('/devices', user, wrap(async (req, res) => ok(res, s.devices.create(req.user, parse(v.deviceSchema, req.body), ctxOf(req)), 201)));
  r.post('/devices/demo', user, wrap(async (req, res) => ok(res, s.devices.createDemo(req.user, ctxOf(req)), 201)));
  r.get('/devices/:id', user, wrap(async (req, res) => ok(res, s.devices.get(req.user, req.params.id))));
  r.patch('/devices/:id', user, wrap(async (req, res) => ok(res, s.devices.update(req.user, req.params.id, parse(v.devicePatchSchema, req.body), ctxOf(req)))));
  r.delete('/devices/:id', user, wrap(async (req, res) => { s.devices.remove(req.user, req.params.id, ctxOf(req)); ok(res, { deleted: true }); }));
  r.post('/devices/:id/mark-lost', user, wrap(async (req, res) => ok(res, s.devices.markLost(req.user, req.params.id, parse(v.lostSchema, req.body), ctxOf(req)))));
  r.post('/devices/:id/mark-recovered', user, wrap(async (req, res) => ok(res, s.devices.markRecovered(req.user, req.params.id, ctxOf(req)))));
  r.post('/devices/:id/reset-status', user, wrap(async (req, res) => ok(res, s.devices.resetStatus(req.user, req.params.id))));
  r.get('/devices/:id/locations/latest', user, wrap(async (req, res) => ok(res, s.devices.latestLocation(req.user, req.params.id))));
  r.get('/devices/:id/locations', user, wrap(async (req, res) => ok(res, s.devices.history(req.user, req.params.id, req.query))));
  r.delete('/devices/:id/locations', user, wrap(async (req, res) => ok(res, s.devices.clearHistory(req.user, req.params.id, ctxOf(req)))));
  r.post('/devices/:id/ble', user, wrap(async (req, res) => ok(res, s.devices.toggleBle(req.user, req.params.id, parse(v.bleToggleSchema, req.body).enabled, ctxOf(req)))));

  // ---- agents (owner) ----
  r.get('/agents', user, wrap(async (req, res) => ok(res, s.devices.listAgents(req.user))));
  r.post('/devices/:id/agents', user, wrap(async (req, res) => ok(res, s.devices.pairAgent(req.user, req.params.id, parse(v.pairSchema, req.body), ctxOf(req)), 201)));
  r.patch('/agents/:id', user, wrap(async (req, res) => ok(res, s.devices.setAgentPaused(req.user, req.params.id, parse(v.agentPatchSchema, req.body).paused, ctxOf(req)))));
  r.delete('/agents/:id', user, wrap(async (req, res) => ok(res, s.devices.revokeAgent(req.user, req.params.id, ctxOf(req)))));

  // ---- agent (laptop) ----
  r.post('/agent/heartbeat', agent, ingestLimit, wrap(async (req, res) => ok(res, s.tracking.heartbeat(req.agent, req.body?.agent_version))));
  r.post('/agent/location', agent, ingestLimit, wrap(async (req, res) => ok(res, s.tracking.ingestLocation(req.agent, parse(v.locationSchema, req.body)), 201)));
  r.get('/agent/commands', agent, wrap(async (req, res) => ok(res, { commands: s.sound.poll(req.agent), tracking_paused: !!req.agent.tracking_paused })));
  r.post('/agent/commands/:id/status', agent, wrap(async (req, res) => ok(res, s.sound.agentUpdate(req.agent, req.params.id, parse(v.agentStatusSchema, req.body)))));
  r.get('/agent/ble-identifier', agent, wrap(async (req, res) => ok(res, s.ble.agentIdentifier(req.agent))));

  // ---- sound finder (owner) ----
  r.get('/devices/:id/sound-alert/status', user, wrap(async (req, res) => ok(res, s.sound.status(req.user, req.params.id))));
  r.post('/devices/:id/sound-alert', user, wrap(async (req, res) => ok(res, s.sound.request(req.user, req.params.id, ctxOf(req)), 201)));
  r.post('/devices/:id/sound-alert/stop', user, wrap(async (req, res) => ok(res, s.sound.stop(req.user, req.params.id, ctxOf(req)))));

  // ---- BLE ----
  r.get('/ble/overview', user, wrap(async (req, res) => ok(res, s.ble.overview(req.user))));
  r.post('/ble/detectors', user, wrap(async (req, res) => ok(res, s.ble.registerDetector(req.user, parse(v.detectorSchema, req.body), ctxOf(req)), 201)));
  r.delete('/ble/detectors/:id', user, wrap(async (req, res) => { s.ble.revokeDetector(req.user, req.params.id, ctxOf(req)); ok(res, { revoked: true }); }));
  r.post('/detections', detector, ingestLimit, wrap(async (req, res) => ok(res, s.ble.submitDetection(req.detector, parse(v.detectionSchema, req.body)), 201)));

  // ---- hardware research ----
  r.get('/hardware-tests', user, wrap(async (req, res) => ok(res, s.hardware.list(req.user))));
  r.post('/hardware-tests', user, wrap(async (req, res) => ok(res, s.hardware.create(req.user, parse(v.hardwareSchema, req.body), ctxOf(req)), 201)));
  r.delete('/hardware-tests/:id', user, wrap(async (req, res) => { s.hardware.remove(req.user, req.params.id); ok(res, { deleted: true }); }));

  // ---- notifications ----
  r.get('/notifications', user, wrap(async (req, res) => ok(res, s.notifications.list(req.user.id))));
  r.post('/notifications/read-all', user, wrap(async (req, res) => { s.notifications.readAll(req.user.id); ok(res, { done: true }); }));
  r.post('/notifications/:id/read', user, wrap(async (req, res) => { s.notifications.read(req.user.id, req.params.id); ok(res, { done: true }); }));
  r.post('/alerts/:id/read', user, wrap(async (req, res) => { s.notifications.readAlert(req.user.id, req.params.id); ok(res, { done: true }); }));
  return r;
}
