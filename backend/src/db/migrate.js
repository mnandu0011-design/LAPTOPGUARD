// Additive, idempotent migration. Never drops or rewrites existing user or laptop data.
// The only structural rewrite is widening the verification_status CHECK constraint (SQLite cannot alter a CHECK),
// which copies every row into a new table inside a transaction.
export const VERIFICATION_STATUSES = ['VERIFIED', 'PENDING', 'FAILED', 'UNAVAILABLE', 'MANUAL_REVIEW', 'REJECTED'];
const STATUS_SQL = VERIFICATION_STATUSES.map((s) => `'${s}'`).join(',');

export function migrate(raw) {
  const cols = (table) => raw.prepare(`PRAGMA table_info(${table})`).all();
  const add = (table, column, ddl) => {
    if (!cols(table).some((c) => c.name === column)) raw.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  };
  add('users', 'is_admin', 'INTEGER NOT NULL DEFAULT 0');
  for (const c of ['product_number', 'processor', 'ram', 'storage', 'purchase_date', 'warranty_info']) add('devices', c, 'TEXT');
  // Existing laptops were never verified, so they start as PENDING.
  add('devices', 'verification_status', `TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN (${STATUS_SQL}))`);
  for (const c of ['verification_method', 'verification_date', 'verification_reason', 'manufacturer_response', 'admin_reviewed_by', 'admin_review_date']) add('devices', c, 'TEXT');
  add('devices', 'flags', 'TEXT'); // JSON array of risk flags, e.g. SERIAL_PREVIOUSLY_REJECTED

  widenStatusCheck(raw);

  // Triggers rather than a unique index: an index would fail on databases that already hold duplicates.
  // A serial counts as "taken" while its registration is active (not FAILED / REJECTED).
  const clash = `WHEN NEW.is_demo=0 AND NEW.verification_status IN ('VERIFIED','PENDING','MANUAL_REVIEW','UNAVAILABLE') AND EXISTS (SELECT 1 FROM devices WHERE id<>NEW.id AND is_demo=0 AND serial_number=NEW.serial_number COLLATE NOCASE AND verification_status IN ('VERIFIED','PENDING','MANUAL_REVIEW','UNAVAILABLE'))`;
  raw.exec(`
    DROP TRIGGER IF EXISTS devices_serial_insert;
    DROP TRIGGER IF EXISTS devices_serial_update;
    CREATE TRIGGER devices_serial_insert BEFORE INSERT ON devices ${clash} BEGIN SELECT RAISE(ABORT,'duplicate serial'); END;
    CREATE TRIGGER devices_serial_update BEFORE UPDATE OF serial_number, verification_status ON devices ${clash} BEGIN SELECT RAISE(ABORT,'duplicate serial'); END;
    CREATE TABLE IF NOT EXISTS verification_history (
      id TEXT PRIMARY KEY, device_id TEXT NOT NULL, owner_id TEXT NOT NULL, serial_number TEXT NOT NULL COLLATE NOCASE,
      from_status TEXT, to_status TEXT NOT NULL, method TEXT, reason TEXT, actor_id TEXT, created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_vh_device ON verification_history(device_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_vh_serial ON verification_history(serial_number, to_status);
    CREATE TABLE IF NOT EXISTS device_documents (
      id TEXT PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('invoice','label')), mime TEXT NOT NULL, content BLOB NOT NULL, created_at TEXT NOT NULL);
    -- Every manufacturer lookup is kept verbatim (original response + timestamp) for the administrator.
    CREATE TABLE IF NOT EXISTS verification_checks (
      id TEXT PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      provider TEXT NOT NULL, outcome TEXT NOT NULL, reason TEXT, http_status INTEGER,
      request_summary TEXT, response_json TEXT, created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_vc_device ON verification_checks(device_id, created_at);
    -- Hardware / network facts reported by the laptop agent. Nothing here is ever inferred by the server.
    CREATE TABLE IF NOT EXISTS device_diagnostics (
      id TEXT PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      agent_id TEXT REFERENCES device_agents(id) ON DELETE SET NULL,
      collected_at TEXT NOT NULL, received_at TEXT NOT NULL,
      bluetooth_state TEXT, bluetooth_detail TEXT, ble_advertising TEXT,
      wifi_adapter TEXT, wifi_state TEXT, internet INTEGER, server_reachable INTEGER,
      network_changed INTEGER NOT NULL DEFAULT 0, connection_failures INTEGER, last_internet_ok_at TEXT,
      audio_available INTEGER, audio_detail TEXT, location_provider TEXT, raw_json TEXT);
    CREATE INDEX IF NOT EXISTS idx_diag_device ON device_diagnostics(device_id, received_at DESC);
  `);
  add('sound_commands', 'source', "TEXT NOT NULL DEFAULT 'web'");
  add('device_documents', 'sha256', 'TEXT');
  add('device_documents', 'width', 'INTEGER');
  add('device_documents', 'height', 'INTEGER');
}

function widenStatusCheck(raw) {
  const row = raw.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='devices'").get();
  if (!row || row.sql.includes("'MANUAL_REVIEW'")) return;
  const ddl = row.sql
    .replace(/^CREATE TABLE\s+"?devices"?/i, 'CREATE TABLE devices_new')
    .replace(/verification_status IN \([^)]*\)/, `verification_status IN (${STATUS_SQL})`);
  raw.exec('PRAGMA foreign_keys = OFF');
  try {
    raw.exec('BEGIN');
    raw.exec('DROP TRIGGER IF EXISTS devices_serial_insert; DROP TRIGGER IF EXISTS devices_serial_update;');
    raw.exec(ddl);
    raw.exec('INSERT INTO devices_new SELECT * FROM devices');
    raw.exec('DROP TABLE devices');
    raw.exec('ALTER TABLE devices_new RENAME TO devices');
    raw.exec('CREATE INDEX IF NOT EXISTS idx_devices_owner ON devices(owner_id)');
    raw.exec('COMMIT');
  } catch (e) {
    raw.exec('ROLLBACK');
    throw e;
  } finally {
    raw.exec('PRAGMA foreign_keys = ON');
  }
}
