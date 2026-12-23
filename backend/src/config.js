import 'dotenv/config';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const num = (v, d) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);

const production = process.env.NODE_ENV === 'production';
let jwtSecret = process.env.JWT_SECRET;
if (production && (!jwtSecret || jwtSecret.length < 32)) {
  console.error('[config] FATAL: JWT_SECRET (32+ random characters) is required when NODE_ENV=production.');
  process.exit(1);
}
if (!jwtSecret || jwtSecret.length < 16) {
  jwtSecret = crypto.randomBytes(32).toString('hex');
  console.warn('[config] JWT_SECRET missing/short: using a temporary secret. Run "npm run setup" so logins survive restarts.');
}

export const config = {
  port: num(process.env.PORT, 4000),
  jwtSecret,
  jwtExpires: process.env.JWT_EXPIRES_IN || '8h',
  bcryptRounds: num(process.env.BCRYPT_ROUNDS, 12),
  dbPath: process.env.DATABASE_PATH ? path.resolve(root, process.env.DATABASE_PATH) : path.join(root, 'data', 'laptopguard.sqlite'),
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((s) => s.trim()),
  freshnessSeconds: num(process.env.LIVE_FRESHNESS_SECONDS, 300),
  agentOnlineSeconds: num(process.env.AGENT_ONLINE_SECONDS, 90),
  soundTtlSeconds: num(process.env.SOUND_COMMAND_TTL_SECONDS, 60),
  bleWindowMinutes: num(process.env.BLE_ID_WINDOW_MINUTES, 15),
  locationRetentionDays: num(process.env.LOCATION_RETENTION_DAYS, 90),
  dellClientId: process.env.DELL_CLIENT_ID || '',
  dellClientSecret: process.env.DELL_CLIENT_SECRET || '',
  production,
  trustProxy: num(process.env.TRUST_PROXY, production ? 1 : 0),
  devShowResetToken: !production && process.env.DEV_SHOW_RESET_TOKEN === 'true',
  rateLimit: { general: num(process.env.RATE_LIMIT_GENERAL, 600), auth: num(process.env.RATE_LIMIT_AUTH, 30), ingest: num(process.env.RATE_LIMIT_INGEST, 120) },
};
