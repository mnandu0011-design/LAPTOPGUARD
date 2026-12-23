// Usage: npm run make-admin -- someone@example.com   (the account must already exist)
import { config } from '../backend/src/config.js';
import { openDb } from '../backend/src/db/index.js';

const email = process.argv[2];
if (!email) { console.error('Usage: npm run make-admin -- <email>'); process.exit(1); }
const db = openDb(config.dbPath);
const { changes } = db.prepare('UPDATE users SET is_admin=1 WHERE email=?').run(email);
db.close();
console.log(changes ? `${email} is now an administrator.` : `No account found for ${email}.`);
process.exit(changes ? 0 : 1);
