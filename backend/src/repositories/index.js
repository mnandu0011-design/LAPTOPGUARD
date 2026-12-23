// Repository layer: the ONLY place that contains SQL. Swap this folder to migrate to Supabase/Postgres later.
import crypto from 'node:crypto';
export const uid = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function createRepos(db) {
  const q = (sql) => db.prepare(sql);
  const patch = (table, where, whereArgs, data, allowed) => {
    const keys = Object.keys(data).filter((k) => allowed.includes(k) && data[k] !== undefined);
    if (!keys.length) return;
    q(`UPDATE ${table} SET ${keys.map((k) => `${k}=?`).join(',')} WHERE ${where}`).run(...keys.map((k) => data[k]), ...whereArgs);
  };

  const users = {
    create({ email, password_hash, display_name }) {
      const id = uid(), t = nowIso();
      db.transaction(() => {
        q('INSERT INTO users(id,email,password_hash,created_at) VALUES(?,?,?,?)').run(id, email, password_hash, t);
        q('INSERT INTO profiles(user_id,display_name,updated_at) VALUES(?,?,?)').run(id, display_name, t);
      })();
      return id;
    },
    byEmail: (e) => q('SELECT * FROM users WHERE email=?').get(e),
    raw: (id) => q('SELECT * FROM users WHERE id=?').get(id),
    byId: (id) => q('SELECT u.id,u.email,u.created_at,u.last_login_at,u.is_admin,p.display_name,p.phone,p.organization,p.notify_in_app FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id=?').get(id),
    touchLogin: (id) => q('UPDATE users SET last_login_at=? WHERE id=?').run(nowIso(), id),
    updateProfile: (id, d) => patch('profiles', 'user_id=?', [id], { ...d, updated_at: nowIso() }, ['display_name', 'phone', 'organization', 'notify_in_app', 'updated_at']),
    setPassword: (id, hash) => q('UPDATE users SET password_hash=? WHERE id=?').run(hash, id),
    remove: (id) => q('DELETE FROM users WHERE id=?').run(id),
  };

  const tokens = {
    revoke: (jti, expiresAt) => q('INSERT OR IGNORE INTO revoked_tokens(jti,expires_at) VALUES(?,?)').run(jti, expiresAt),
    isRevoked: (jti) => !!q('SELECT 1 FROM revoked_tokens WHERE jti=?').get(jti),
    createReset: (userId, hash, expires) => q('INSERT INTO password_resets(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)').run(uid(), userId, hash, expires),
    findReset: (hash) => q('SELECT * FROM password_resets WHERE token_hash=?').get(hash),
    useReset: (id) => q('UPDATE password_resets SET used_at=? WHERE id=?').run(nowIso(), id),
    purge: (now) => { q('DELETE FROM revoked_tokens WHERE expires_at<?').run(now); q('DELETE FROM password_resets WHERE expires_at<?').run(now); },
  };

  const devices = {
    create(ownerId, d) {
      const id = uid(), t = nowIso();
      q('INSERT INTO devices(id,owner_id,brand,model,serial_number,nickname,os,product_number,processor,ram,storage,purchase_date,warranty_info,is_demo,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, ownerId, d.brand, d.model, d.serial_number, d.nickname, d.os, d.product_number, d.processor, d.ram, d.storage, d.purchase_date, d.warranty_info, d.is_demo ? 1 : 0, t, t);
      return id;
    },
    get: (id) => q('SELECT * FROM devices WHERE id=?').get(id),
    getOwned: (id, ownerId) => q('SELECT * FROM devices WHERE id=? AND owner_id=?').get(id, ownerId),
    listByOwner: (ownerId) => q('SELECT * FROM devices WHERE owner_id=? ORDER BY created_at DESC').all(ownerId),
    update: (id, d) => patch('devices', 'id=?', [id], { ...d, updated_at: nowIso() }, ['brand', 'model', 'serial_number', 'nickname', 'os', 'status', 'ble_enabled', 'lost_at', 'lost_note', 'recovered_at', 'updated_at', 'product_number', 'processor', 'ram', 'storage', 'purchase_date', 'warranty_info']),
    remove: (id) => q('DELETE FROM devices WHERE id=?').run(id),
  };

  const verification = {
    setStatus: (id, d) => patch('devices', 'id=?', [id], { ...d, updated_at: nowIso() }, ['flags', 'verification_status', 'verification_method', 'verification_date', 'verification_reason', 'manufacturer_response', 'admin_reviewed_by', 'admin_review_date', 'updated_at']),
    addHistory: ({ device: d, to, method, reason, actorId }) => q('INSERT INTO verification_history VALUES(?,?,?,?,?,?,?,?,?,?)').run(uid(), d.id, d.owner_id, d.serial_number, d.verification_status, to, method ?? null, reason ?? null, actorId ?? null, nowIso()),
    history: (deviceId) => q('SELECT from_status,to_status,method,reason,created_at FROM verification_history WHERE device_id=? ORDER BY created_at DESC, rowid DESC').all(deviceId),
    // A serial rejected for ANY account is treated as risky, not only the current owner's.
    wasRejected: (d) => !!q("SELECT 1 FROM verification_history WHERE serial_number=? AND to_status='REJECTED'").get(d.serial_number),
    addCheck: (deviceId, c) => { const id = uid(); q('INSERT INTO verification_checks(id,device_id,provider,outcome,reason,http_status,request_summary,response_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id, deviceId, c.provider, c.outcome, c.reason ?? null, c.http_status ?? null, c.request_summary ?? null, c.response_json ?? null, nowIso()); return id; },
    checks: (deviceId) => q('SELECT * FROM verification_checks WHERE device_id=? ORDER BY created_at DESC, rowid DESC').all(deviceId),
    stats: () => ({
      brands: q('SELECT brand, verification_status AS status, COUNT(*) AS count FROM devices WHERE is_demo=0 GROUP BY brand, verification_status ORDER BY brand').all(),
      duplicates: q('SELECT UPPER(serial_number) AS serial_number, COUNT(*) AS count FROM devices WHERE is_demo=0 GROUP BY UPPER(serial_number) HAVING COUNT(*)>1').all(),
      totals: q('SELECT verification_status AS status, COUNT(*) AS count FROM devices WHERE is_demo=0 GROUP BY verification_status').all(),
    }),
    byStatus: (s) => q('SELECT d.*, u.email AS owner_email FROM devices d JOIN users u ON u.id=d.owner_id WHERE d.verification_status=? AND d.is_demo=0 ORDER BY d.created_at').all(s),
    addDocument: (deviceId, kind, info, content) => { const id = uid(); q('INSERT INTO device_documents(id,device_id,kind,mime,content,created_at,sha256,width,height) VALUES(?,?,?,?,?,?,?,?,?)').run(id, deviceId, kind, info.mime, content, nowIso(), info.sha256, info.width, info.height); return id; },
    documents: (deviceId) => q('SELECT id,kind,mime,length(content) AS size,created_at,sha256,width,height FROM device_documents WHERE device_id=? ORDER BY created_at').all(deviceId),
    document: (id) => q('SELECT * FROM device_documents WHERE id=?').get(id),
    // Same file uploaded for a laptop with a different serial: a strong sign of a recycled or fake document.
    reusedDocument: (deviceId, sha, serial) => q('SELECT d.id, d.serial_number FROM device_documents x JOIN devices d ON d.id=x.device_id WHERE x.sha256=? AND x.device_id<>? AND d.serial_number<>? COLLATE NOCASE LIMIT 1').get(sha, deviceId, serial),
  };

  const agents = {
    create({ device_id, token_hash, platform, agent_version }) {
      const id = uid(), t = nowIso();
      q('INSERT INTO device_agents(id,device_id,agent_token_hash,platform,agent_version,consent_given_at,created_at) VALUES(?,?,?,?,?,?,?)').run(id, device_id, token_hash, platform, agent_version ?? null, t, t);
      return id;
    },
    get: (id) => q('SELECT * FROM device_agents WHERE id=?').get(id),
    getOwned: (id, ownerId) => q('SELECT a.* FROM device_agents a JOIN devices d ON d.id=a.device_id WHERE a.id=? AND d.owner_id=?').get(id, ownerId),
    byTokenHash: (h) => q('SELECT a.*, d.owner_id FROM device_agents a JOIN devices d ON d.id=a.device_id WHERE a.agent_token_hash=?').get(h),
    activeForDevice: (deviceId) => q('SELECT * FROM device_agents WHERE device_id=? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1').get(deviceId),
    lastForDevice: (deviceId) => q('SELECT * FROM device_agents WHERE device_id=? ORDER BY created_at DESC LIMIT 1').get(deviceId),
    listByOwner: (ownerId) => q('SELECT a.id,a.device_id,a.platform,a.agent_version,a.consent_given_at,a.tracking_paused,a.last_seen_at,a.revoked_at,a.created_at,d.nickname AS device_name FROM device_agents a JOIN devices d ON d.id=a.device_id WHERE d.owner_id=? ORDER BY a.created_at DESC').all(ownerId),
    setPaused: (id, paused) => q('UPDATE device_agents SET tracking_paused=? WHERE id=?').run(paused ? 1 : 0, id),
    revoke: (id) => q('UPDATE device_agents SET revoked_at=? WHERE id=? AND revoked_at IS NULL').run(nowIso(), id),
    revokeAllForDevice: (deviceId) => q('UPDATE device_agents SET revoked_at=? WHERE device_id=? AND revoked_at IS NULL').run(nowIso(), deviceId),
    touch: (id, version) => q('UPDATE device_agents SET last_seen_at=?, agent_version=COALESCE(?,agent_version) WHERE id=?').run(nowIso(), version ?? null, id),
  };

  const locations = {
    insert(r) {
      const id = uid();
      q('INSERT INTO location_reports(id,device_id,agent_id,latitude,longitude,accuracy_m,source,is_demo,recorded_at,received_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(id, r.device_id, r.agent_id ?? null, r.latitude, r.longitude, r.accuracy_m ?? null, r.source, r.is_demo ? 1 : 0, r.recorded_at, nowIso());
      return id;
    },
    latest: (deviceId) => q('SELECT * FROM location_reports WHERE device_id=? ORDER BY recorded_at DESC LIMIT 1').get(deviceId),
    list(deviceId, { from, to, source, limit = 200 } = {}) {
      const c = ['device_id=?'], a = [deviceId];
      if (from) { c.push('recorded_at>=?'); a.push(from); }
      if (to) { c.push('recorded_at<=?'); a.push(to); }
      if (source) { c.push('source=?'); a.push(source); }
      return q(`SELECT * FROM location_reports WHERE ${c.join(' AND ')} ORDER BY recorded_at DESC LIMIT ?`).all(...a, limit);
    },
    latestRealByOwner: (ownerId) => q('SELECT l.*, d.nickname AS device_name FROM location_reports l JOIN devices d ON d.id=l.device_id WHERE d.owner_id=? AND l.is_demo=0 ORDER BY l.recorded_at DESC LIMIT 1').get(ownerId),
    activityByDay: (ownerId, sinceIso) => q("SELECT substr(l.recorded_at,1,10) AS day, COUNT(*) AS count FROM location_reports l JOIN devices d ON d.id=l.device_id WHERE d.owner_id=? AND l.is_demo=0 AND l.recorded_at>=? GROUP BY day ORDER BY day").all(ownerId, sinceIso),
    removeForDevice: (deviceId) => q('DELETE FROM location_reports WHERE device_id=?').run(deviceId).changes,
    purgeOlderThan: (iso) => q('DELETE FROM location_reports WHERE recorded_at<?').run(iso).changes,
  };

  const ble = {
    addIdentifier: (deviceId, hash, from, until) => q('INSERT OR IGNORE INTO ble_identifiers(id,device_id,identifier_hash,valid_from,valid_until) VALUES(?,?,?,?,?)').run(uid(), deviceId, hash, from, until),
    findIdentifier: (hash, atIso) => q('SELECT * FROM ble_identifiers WHERE identifier_hash=? AND valid_from<=? AND valid_until>=?').get(hash, atIso, atIso),
    createDetector: (ownerId, label, hash) => { const id = uid(), t = nowIso(); q('INSERT INTO detectors(id,registered_by,label,token_hash,consent_given_at,created_at) VALUES(?,?,?,?,?,?)').run(id, ownerId, label, hash, t, t); return id; },
    detectorByHash: (h) => q('SELECT * FROM detectors WHERE token_hash=?').get(h),
    listDetectors: (ownerId) => q('SELECT id,label,consent_given_at,last_seen_at,revoked_at,created_at FROM detectors WHERE registered_by=? ORDER BY created_at DESC').all(ownerId),
    touchDetector: (id) => q('UPDATE detectors SET last_seen_at=? WHERE id=?').run(nowIso(), id),
    revokeDetector: (id, ownerId) => q('UPDATE detectors SET revoked_at=? WHERE id=? AND registered_by=? AND revoked_at IS NULL').run(nowIso(), id, ownerId).changes,
    insertDetection(d) {
      try {
        q('INSERT INTO ble_detections(id,identifier_hash,device_id,detector_id,latitude,longitude,accuracy_m,rssi,detected_at,received_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
          .run(uid(), d.identifier_hash, d.device_id, d.detector_id, d.latitude ?? null, d.longitude ?? null, d.accuracy_m ?? null, d.rssi ?? null, d.detected_at, nowIso());
        return true;
      } catch (e) { if (String(e.code).startsWith('SQLITE_CONSTRAINT')) return false; throw e; }
    },
    listDetections: (ownerId, limit = 100) => q('SELECT b.id, b.device_id, d.nickname AS device_name, substr(b.detector_id,1,8) AS detector_ref, b.latitude, b.longitude, b.accuracy_m, b.rssi, b.detected_at, b.received_at FROM ble_detections b JOIN devices d ON d.id=b.device_id WHERE d.owner_id=? ORDER BY b.detected_at DESC LIMIT ?').all(ownerId, limit),
    latestForDevice: (deviceId) => q('SELECT id, latitude, longitude, accuracy_m, rssi, detected_at, received_at FROM ble_detections WHERE device_id=? ORDER BY detected_at DESC LIMIT 1').get(deviceId),
    countForOwner: (ownerId) => q('SELECT COUNT(*) AS c FROM ble_detections b JOIN devices d ON d.id=b.device_id WHERE d.owner_id=?').get(ownerId).c,
    activeDetectorCount: (ownerId) => q('SELECT COUNT(*) AS c FROM detectors WHERE registered_by=? AND revoked_at IS NULL').get(ownerId).c,
    latestForOwner: (ownerId) => q('SELECT b.id, d.nickname AS device_name, b.latitude, b.longitude, b.accuracy_m, b.rssi, b.detected_at FROM ble_detections b JOIN devices d ON d.id=b.device_id WHERE d.owner_id=? ORDER BY b.detected_at DESC LIMIT 1').get(ownerId),
  };

  const sound = {
    create(c) {
      const id = uid();
      q('INSERT INTO sound_commands(id,device_id,agent_id,requested_by,command,status,created_at,expires_at,source) VALUES(?,?,?,?,?,?,?,?,?)').run(id, c.device_id, c.agent_id, c.requested_by, c.command, 'sent', nowIso(), c.expires_at, c.source || 'web');
      return id;
    },
    get: (id) => q('SELECT * FROM sound_commands WHERE id=?').get(id),
    pendingForAgent: (agentId, now) => q("SELECT * FROM sound_commands WHERE agent_id=? AND status='sent' AND expires_at>? ORDER BY created_at").all(agentId, now),
    update: (id, d) => patch('sound_commands', 'id=?', [id], d, ['status', 'error', 'delivered_at', 'acknowledged_at']),
    expireStale: (now) => q("UPDATE sound_commands SET status='expired' WHERE status IN ('sent','received') AND expires_at<=?").run(now).changes,
    activePlay: (deviceId) => q("SELECT * FROM sound_commands WHERE device_id=? AND command='play' AND status IN ('sent','received','playing') ORDER BY created_at DESC LIMIT 1").get(deviceId),
    closePlays: (deviceId) => q("UPDATE sound_commands SET status='stopped' WHERE device_id=? AND command='play' AND status IN ('sent','received','playing')").run(deviceId),
    latestPlay: (deviceId) => q("SELECT * FROM sound_commands WHERE device_id=? AND command='play' ORDER BY created_at DESC LIMIT 1").get(deviceId),
    latestVoiceForOwner: (ownerId) => q("SELECT c.id,c.command,c.status,c.error,c.created_at,d.nickname AS device_name FROM sound_commands c JOIN devices d ON d.id=c.device_id WHERE d.owner_id=? AND c.source='voice' ORDER BY c.created_at DESC LIMIT 1").get(ownerId),
    history: (deviceId, limit = 15) => q('SELECT id,command,status,error,created_at,expires_at,acknowledged_at FROM sound_commands WHERE device_id=? ORDER BY created_at DESC LIMIT ?').all(deviceId, limit),
  };

  const hardware = {
    create(ownerId, h) {
      const id = uid();
      q('INSERT INTO hardware_test_results(id,owner_id,device_id,brand,model,os,firmware,bluetooth_adapter,power_state,tested_at,trials,successes,failures,observations,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, ownerId, h.device_id ?? null, h.brand, h.model, h.os, h.firmware ?? null, h.bluetooth_adapter ?? null, h.power_state, h.tested_at, h.trials, h.successes, h.failures, h.observations ?? null, nowIso());
      return id;
    },
    list: (ownerId) => q('SELECT * FROM hardware_test_results WHERE owner_id=? ORDER BY tested_at DESC, created_at DESC').all(ownerId),
    remove: (id, ownerId) => q('DELETE FROM hardware_test_results WHERE id=? AND owner_id=?').run(id, ownerId).changes,
  };

  const notifications = {
    create: (userId, type, title, body) => q('INSERT INTO notifications(id,user_id,type,title,body,created_at) VALUES(?,?,?,?,?,?)').run(uid(), userId, type, title, body ?? null, nowIso()),
    list: (userId, limit = 100) => q('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT ?').all(userId, limit),
    unread: (userId) => q('SELECT COUNT(*) AS c FROM notifications WHERE user_id=? AND read_at IS NULL').get(userId).c + q('SELECT COUNT(*) AS c FROM alerts WHERE owner_id=? AND read_at IS NULL').get(userId).c,
    markRead: (userId, id) => q('UPDATE notifications SET read_at=? WHERE id=? AND user_id=? AND read_at IS NULL').run(nowIso(), id, userId).changes,
    markAll: (userId) => { q('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL').run(nowIso(), userId); q('UPDATE alerts SET read_at=? WHERE owner_id=? AND read_at IS NULL').run(nowIso(), userId); },
    createAlert: (ownerId, deviceId, type, message) => q('INSERT INTO alerts(id,owner_id,device_id,type,message,created_at) VALUES(?,?,?,?,?,?)').run(uid(), ownerId, deviceId, type, message, nowIso()),
    listAlerts: (ownerId, limit = 100) => q('SELECT a.*, d.nickname AS device_name FROM alerts a LEFT JOIN devices d ON d.id=a.device_id WHERE a.owner_id=? ORDER BY a.created_at DESC LIMIT ?').all(ownerId, limit),
    markAlertRead: (ownerId, id) => q('UPDATE alerts SET read_at=? WHERE id=? AND owner_id=? AND read_at IS NULL').run(nowIso(), id, ownerId).changes,
    recentAlert: (deviceId, type, sinceIso) => q('SELECT 1 FROM alerts WHERE device_id=? AND type=? AND created_at>=?').get(deviceId, type, sinceIso),
  };

  const audit = {
    add: (userId, action, detail, ip) => q('INSERT INTO audit_logs(id,user_id,action,detail,ip,created_at) VALUES(?,?,?,?,?,?)').run(uid(), userId, action, detail ?? null, ip ?? null, nowIso()),
    list: (userId, limit = 50) => q('SELECT id,action,detail,ip,created_at FROM audit_logs WHERE user_id=? ORDER BY created_at DESC LIMIT ?').all(userId, limit),
  };

  const diagnostics = {
    insert(deviceId, agentId, d) {
      q('INSERT INTO device_diagnostics(id,device_id,agent_id,collected_at,received_at,bluetooth_state,bluetooth_detail,ble_advertising,wifi_adapter,wifi_state,internet,server_reachable,network_changed,connection_failures,last_internet_ok_at,audio_available,audio_detail,location_provider,raw_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(uid(), deviceId, agentId, d.collected_at, nowIso(), d.bluetooth_state, d.bluetooth_detail, d.ble_advertising, d.wifi_adapter, d.wifi_state, d.internet, d.server_reachable, d.network_changed ? 1 : 0, d.connection_failures, d.last_internet_ok_at, d.audio_available, d.audio_detail, d.location_provider, d.raw_json);
    },
    latest: (deviceId) => q('SELECT * FROM device_diagnostics WHERE device_id=? ORDER BY received_at DESC, rowid DESC LIMIT 1').get(deviceId),
    lastInternetOk: (deviceId) => q('SELECT collected_at FROM device_diagnostics WHERE device_id=? AND internet=1 ORDER BY collected_at DESC LIMIT 1').get(deviceId)?.collected_at ?? null,
    history: (deviceId, limit = 30) => q('SELECT id,collected_at,received_at,bluetooth_state,wifi_adapter,wifi_state,internet,network_changed FROM device_diagnostics WHERE device_id=? ORDER BY received_at DESC LIMIT ?').all(deviceId, limit),
    purgeOlderThan: (iso) => q('DELETE FROM device_diagnostics WHERE received_at<?').run(iso).changes,
  };

  const admin = {
    counts: () => ({
      users: q('SELECT COUNT(*) AS c FROM users').get().c,
      devices: q('SELECT COUNT(*) AS c FROM devices WHERE is_demo=0').get().c,
      agents_active: q('SELECT COUNT(*) AS c FROM device_agents WHERE revoked_at IS NULL').get().c,
      detections: q('SELECT COUNT(*) AS c FROM ble_detections').get().c,
      locations: q('SELECT COUNT(*) AS c FROM location_reports WHERE is_demo=0').get().c,
    }),
    recentDevices: (limit = 8) => q('SELECT d.id, d.nickname, d.brand, d.model, d.verification_status, d.created_at, u.email AS owner_email FROM devices d JOIN users u ON u.id=d.owner_id WHERE d.is_demo=0 ORDER BY d.created_at DESC LIMIT ?').all(limit),
    recentAudit: (limit = 15) => q('SELECT a.id, a.action, a.detail, a.created_at, u.email AS user_email FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?').all(limit),
    failedRecords: (limit = 20) => q("SELECT d.id, d.brand, d.model, d.serial_number, d.verification_status, d.verification_reason, d.verification_date, u.email AS owner_email FROM devices d JOIN users u ON u.id=d.owner_id WHERE d.is_demo=0 AND d.verification_status IN ('FAILED','REJECTED') ORDER BY d.updated_at DESC LIMIT ?").all(limit),
    dbOk: () => q('SELECT 1 AS ok').get().ok === 1,
  };

  return { diagnostics, admin, users, tokens, devices, verification, agents, locations, ble, sound, hardware, notifications, audit };
}
