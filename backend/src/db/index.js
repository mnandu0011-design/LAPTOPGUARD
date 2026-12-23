import { DatabaseSync } from 'node:sqlite'; // built into Node 22.13+: no native compile step on Windows
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { migrate } from './migrate.js';

const schemaPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../database/schema.sql');
const clean = (args) => args.map((a) => (a === undefined ? null : typeof a === 'boolean' ? (a ? 1 : 0) : a));

function wrapStatement(st) {
  const guard = (fn) => (...args) => {
    try { return fn(...clean(args)); } catch (e) {
      if (e && (e.errcode & 0xff) === 19) e.code = 'SQLITE_CONSTRAINT'; // normalise constraint errors for the repositories
      throw e;
    }
  };
  return { run: guard((...a) => st.run(...a)), get: guard((...a) => st.get(...a)), all: guard((...a) => st.all(...a)) };
}

/** Small better-sqlite3-style facade over node:sqlite so repositories stay simple. */
export function openDb(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const raw = new DatabaseSync(dbPath);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  raw.exec(fs.readFileSync(schemaPath, 'utf8'));
  migrate(raw);
  return {
    prepare: (sql) => wrapStatement(raw.prepare(sql)),
    exec: (sql) => raw.exec(sql),
    transaction: (fn) => (...args) => {
      raw.exec('BEGIN');
      try { const r = fn(...args); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
    close: () => raw.close(),
  };
}
