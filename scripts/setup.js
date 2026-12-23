// Creates backend/.env with a random JWT secret (never overwrites an existing file).
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'backend', '.env');
if (fs.existsSync(target)) { console.log('backend/.env already exists. Nothing changed.'); process.exit(0); }
const example = fs.readFileSync(path.join(root, 'backend', '.env.example'), 'utf8');
const secret = crypto.randomBytes(48).toString('hex');
fs.writeFileSync(target, example.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret}`));
console.log('Created backend/.env with a new random JWT secret. Do not commit or share this file.');
