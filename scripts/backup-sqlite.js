import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import Database from 'better-sqlite3';

const source = path.resolve(process.env.DB_PATH || './kairoforge.sqlite');
const backupDir = path.resolve(process.env.BACKUP_DIR || './backups');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const destination = path.join(backupDir, `kairoforge-${stamp}.sqlite`);

await mkdir(backupDir, { recursive: true });
const db = new Database(source, { readonly: true, fileMustExist: true });
try {
  await db.backup(destination);
  console.log(`SQLite backup created: ${destination}`);
} finally {
  db.close();
}
