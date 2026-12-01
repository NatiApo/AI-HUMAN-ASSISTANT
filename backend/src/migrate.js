// Creates / upgrades every table. Safe to run again at any time:  npm run migrate
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

const schemaFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../database/schema.sql');

// Columns added after the first version. If an older table exists, they are added without losing data.
const ENSURE = {
  users: { last_login_at: 'DATETIME NULL' },
  user_preferences: {
    ui_lang: "VARCHAR(10) DEFAULT 'en'", assistant_name: 'VARCHAR(60) NULL', volume: 'DECIMAL(3,2) DEFAULT 1.00',
    muted: 'TINYINT(1) DEFAULT 0', continuous: 'TINYINT(1) DEFAULT 0', interrupt: 'TINYINT(1) DEFAULT 0',
    compact: 'TINYINT(1) DEFAULT 0', welcome_done: 'TINYINT(1) DEFAULT 0'
  },
  messages: { meta: 'TEXT NULL' },
  tool_executions: { kind: "VARCHAR(30) DEFAULT 'command'", duration_ms: 'INT NULL' },
  uploaded_files: { char_count: 'INT DEFAULT 0', extracted_text: 'MEDIUMTEXT NULL' },
  audit_logs: {
    user_id: 'INT NULL', action: "VARCHAR(120) NOT NULL DEFAULT ''", detail: 'TEXT NULL', ip: 'VARCHAR(64) NULL',
    created_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'
  }
};

export function splitSql(sql) {
  return sql.replace(/^\s*--.*$/gm, '').split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter(Boolean);
}

export async function migrate(log = console.log) {
  for (const stmt of splitSql(fs.readFileSync(schemaFile, 'utf8'))) {
    const name = /CREATE TABLE IF NOT EXISTS\s+(\w+)/i.exec(stmt)?.[1];
    await pool.query(stmt);
    if (name) log(`  table ${name} ready`);
  }
  for (const [table, cols] of Object.entries(ENSURE)) {
    const [have] = await pool.query(
      'SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [table]);
    const names = new Set(have.map((r) => String(r.c).toLowerCase()));
    for (const [col, def] of Object.entries(cols)) {
      if (!names.has(col)) { await pool.query(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); log(`  added ${table}.${col}`); }
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log('Preparing the database...');
  migrate().then(async () => {
    const [t] = await pool.query('SHOW TABLES');
    console.log(`Done. ${t.length} tables in the database.`);
    process.exit(0);
  }).catch((e) => { console.error('Migration failed:', e.message); process.exit(1); });
}
