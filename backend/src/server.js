import { config } from './config.js';
import { openDb } from './db/index.js';
import { createApp } from './app.js';

const db = openDb(config.dbPath);
const { app, repos } = createApp({ db, config });

const maintenance = () => {
  const now = new Date();
  repos.tokens.purge(now.toISOString());
  const removed = repos.locations.purgeOlderThan(new Date(now - config.locationRetentionDays * 86400000).toISOString());
  repos.diagnostics.purgeOlderThan(new Date(now - 14 * 86400000).toISOString());
  if (removed) console.log(`[maintenance] removed ${removed} location reports older than ${config.locationRetentionDays} days`);
};
maintenance();
setInterval(maintenance, 6 * 3600 * 1000).unref();

const server = app.listen(config.port, () => {
  console.log(`LaptopGuard API listening on http://localhost:${config.port}`);
  console.log(`SQLite database: ${config.dbPath}`);
});
const stop = () => { server.close(() => { db.close(); process.exit(0); }); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
