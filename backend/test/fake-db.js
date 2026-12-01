// An in-memory SQL database for the automated tests (SQLite), speaking the same calls as the real MySQL/TiDB pool.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';

export function schemaForSqlite(sql) {
  return sql
    .replace(/^\s*--.*$/gm, '')
    .replace(/\b(?:BIG)?INT AUTO_INCREMENT PRIMARY KEY/g, 'INTEGER PRIMARY KEY AUTOINCREMENT')
    .replace(/ENUM\([^)]*\)/g, 'TEXT')
    .replace(/MEDIUMTEXT/g, 'TEXT')
    .replace(/DECIMAL\(\d+,\d+\)/g, 'REAL')
    .replace(/ON UPDATE CURRENT_TIMESTAMP/g, '')
    .replace(/(\w+)\(255\)/g, '$1')
    .replace(/UNIQUE KEY \w+ \(([^)]*)\)/g, 'UNIQUE ($1)')
    .replace(/,\s*INDEX \w+ \([^)]*\)/g, '');
}

export function createFakePool(schemaFile) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const stmt of schemaForSqlite(fs.readFileSync(schemaFile, 'utf8')).split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter(Boolean)) db.exec(stmt);

  const norm = (p) => (p ?? []).map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v instanceof Date ? v.toISOString().slice(0, 19).replace('T', ' ') : v));
  function run(sql, params) {
    if (/^\s*CREATE TABLE/i.test(sql)) sql = schemaForSqlite(sql);
    sql = String(sql).replace(/\bNOW\(\)/gi, 'CURRENT_TIMESTAMP').replace(/\bINSERT IGNORE\b/gi, 'INSERT OR IGNORE');
    if (/information_schema\.COLUMNS/i.test(sql)) {
      const t = params[0];
      return [db.prepare(`PRAGMA table_info(${t})`).all().map((r) => ({ c: r.name }))];
    }
    if (/^\s*SHOW TABLES/i.test(sql)) return [db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()];
    if (/^\s*(SELECT|WITH)/i.test(sql)) return [db.prepare(sql).all(...norm(params))];
    const r = db.prepare(sql).run(...norm(params));
    return [{ insertId: Number(r.lastInsertRowid), affectedRows: Number(r.changes) }];
  }
  return { execute: async (s, p) => run(s, p), query: async (s, p) => run(s, p), end: async () => db.close(), raw: db };
}
