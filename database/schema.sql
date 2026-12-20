-- LaptopGuard local SQLite schema. IDs are TEXT UUIDs so tables map 1:1 to Postgres/Supabase later.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  phone TEXT,
  organization TEXT,
  notify_in_app INTEGER NOT NULL DEFAULT 1 CHECK (notify_in_app IN (0,1)),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  serial_number TEXT NOT NULL COLLATE NOCASE,
  nickname TEXT NOT NULL,
  os TEXT,
  status TEXT NOT NULL DEFAULT 'normal' CHECK (status IN ('normal','missing','recovered')),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0,1)),
  ble_enabled INTEGER NOT NULL DEFAULT 0 CHECK (ble_enabled IN (0,1)),
  lost_at TEXT,
  lost_note TEXT,
  recovered_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, serial_number)
);
CREATE INDEX IF NOT EXISTS idx_devices_owner ON devices(owner_id);

CREATE TABLE IF NOT EXISTS device_agents (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  agent_token_hash TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL DEFAULT 'windows',
  agent_version TEXT,
  consent_given_at TEXT NOT NULL,
  tracking_paused INTEGER NOT NULL DEFAULT 0 CHECK (tracking_paused IN (0,1)),
  last_seen_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agents_device ON device_agents(device_id);

CREATE TABLE IF NOT EXISTS location_reports (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  agent_id TEXT REFERENCES device_agents(id) ON DELETE SET NULL,
  latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m REAL CHECK (accuracy_m IS NULL OR accuracy_m >= 0),
  source TEXT NOT NULL CHECK (source IN ('gps','windows-location','wifi','ip','demo')),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0,1)),
  recorded_at TEXT NOT NULL,
  received_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_loc_device_time ON location_reports(device_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS ble_identifiers (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  identifier_hash TEXT NOT NULL UNIQUE,
  valid_from TEXT NOT NULL,
  valid_until TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bleid_device ON ble_identifiers(device_id);

CREATE TABLE IF NOT EXISTS detectors (
  id TEXT PRIMARY KEY,
  registered_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  consent_given_at TEXT NOT NULL,
  last_seen_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ble_detections (
  id TEXT PRIMARY KEY,
  identifier_hash TEXT NOT NULL,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  detector_id TEXT NOT NULL REFERENCES detectors(id) ON DELETE CASCADE,
  latitude REAL CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude REAL CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  accuracy_m REAL,
  rssi INTEGER,
  detected_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  UNIQUE (identifier_hash, detector_id, detected_at)  -- replay protection
);
CREATE INDEX IF NOT EXISTS idx_det_device_time ON ble_detections(device_id, detected_at DESC);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT REFERENCES devices(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_alerts_owner ON alerts(owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS sound_commands (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES device_agents(id) ON DELETE CASCADE,
  requested_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  command TEXT NOT NULL CHECK (command IN ('play','stop')),
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','received','playing','stopped','expired','failed')),
  error TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  delivered_at TEXT,
  acknowledged_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_sound_device ON sound_commands(device_id, created_at DESC);

CREATE TABLE IF NOT EXISTS hardware_test_results (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT REFERENCES devices(id) ON DELETE SET NULL,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  os TEXT NOT NULL,
  firmware TEXT,
  bluetooth_adapter TEXT,
  power_state TEXT NOT NULL CHECK (power_state IN ('on','wifi_disconnected','sleep','hibernate','shutdown','battery_empty')),
  tested_at TEXT NOT NULL,
  trials INTEGER NOT NULL CHECK (trials >= 1),
  successes INTEGER NOT NULL CHECK (successes >= 0),
  failures INTEGER NOT NULL CHECK (failures >= 0),
  observations TEXT,
  created_at TEXT NOT NULL,
  CHECK (successes + failures <= trials)
);
CREATE INDEX IF NOT EXISTS idx_hw_owner ON hardware_test_results(owner_id, tested_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  detail TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
