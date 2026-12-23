import crypto from 'node:crypto';
import { AppError, notFound } from '../lib/errors.js';
import { sha256 } from '../repositories/index.js';

export function createBleService({ repos, config, notify }) {
  const bleSecret = crypto.createHmac('sha256', config.jwtSecret).update('ble-identifier-key').digest();
  const windowMs = config.bleWindowMinutes * 60 * 1000;
  // Rotating identifier: HMAC(secret, deviceId|window). Only its hash is stored; the serial number is never broadcast.
  const rawFor = (deviceId, windowIdx) => crypto.createHmac('sha256', bleSecret).update(`${deviceId}|${windowIdx}`).digest('hex').slice(0, 32);

  return {
    authenticateDetector(raw) {
      const d = repos.ble.detectorByHash(sha256(raw));
      if (!d || d.revoked_at) throw new AppError(401, 'DETECTOR_UNAUTHENTICATED', 'Unknown or revoked detector token.');
      return d;
    },
    agentIdentifier(agent) {
      const device = repos.devices.get(agent.device_id);
      if (!device.ble_enabled) throw new AppError(403, 'BLE_DISABLED', 'The owner has not enabled BLE discovery for this laptop.');
      repos.agents.touch(agent.id);
      const idx = Math.floor(Date.now() / windowMs);
      const identifier = rawFor(device.id, idx);
      const from = new Date(idx * windowMs).toISOString(), until = new Date((idx + 1) * windowMs).toISOString();
      repos.ble.addIdentifier(device.id, sha256(identifier), from, until);
      return { identifier, valid_from: from, valid_until: until };
    },
    registerDetector(user, { label }, ctx) {
      const token = 'lgd_' + crypto.randomBytes(32).toString('base64url');
      const id = repos.ble.createDetector(user.id, label, sha256(token));
      repos.audit.add(user.id, 'detector.register', label, ctx.ip);
      return { id, label, token, notice: 'Copy this detector token now. It is shown only once.' };
    },
    revokeDetector(user, id, ctx) { if (!repos.ble.revokeDetector(id, user.id)) throw notFound('Detector not found'); repos.audit.add(user.id, 'detector.revoke', id, ctx.ip); },
    submitDetection(detector, body) {
      const detectedMs = Date.parse(body.detected_at), now = Date.now();
      if (detectedMs > now + 2 * 60 * 1000) throw new AppError(422, 'FUTURE_TIMESTAMP', 'detected_at is in the future.');
      if (detectedMs < now - 24 * 3600 * 1000) throw new AppError(422, 'STALE_DETECTION', 'Detections older than 24 hours are rejected.');
      const hash = sha256(body.identifier);
      const idr = repos.ble.findIdentifier(hash, new Date(detectedMs).toISOString());
      if (!idr) throw new AppError(422, 'INVALID_IDENTIFIER', 'Identifier is unknown or was not valid at detection time.');
      const fresh = repos.ble.insertDetection({ identifier_hash: hash, device_id: idr.device_id, detector_id: detector.id, latitude: body.latitude, longitude: body.longitude, accuracy_m: body.accuracy_m, rssi: body.rssi, detected_at: new Date(detectedMs).toISOString() });
      if (!fresh) throw new AppError(409, 'REPLAYED_DETECTION', 'This detection was already submitted.');
      repos.ble.touchDetector(detector.id);
      const device = repos.devices.get(idr.device_id);
      repos.notifications.createAlert(device.owner_id, device.id, 'nearby_detected', `${device.nickname} was detected nearby by a participating detector. This is the detector's position, not exact laptop GPS.`);
      notify(device.owner_id, 'nearby_detected', `Nearby detection: ${device.nickname}`, 'A detector observed your laptop BLE signal.');
      return { accepted: true }; // detector never learns who owns the laptop
    },
    overview(user) {
      return {
        browser_note: 'Scanning for rotating BLE identifiers is done by a detector app/script. The website only shows detections that were actually submitted.',
        detectors: repos.ble.listDetectors(user.id),
        detections: repos.ble.listDetections(user.id, 100),
        enabled_devices: repos.devices.listByOwner(user.id).filter((d) => d.ble_enabled).map((d) => ({ id: d.id, nickname: d.nickname })),
        window_minutes: config.bleWindowMinutes,
      };
    },
  };
}
