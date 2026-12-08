import Database from 'better-sqlite3';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const migrationDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations');

function ensureColumn(db: Database.Database, table: string, column: string, declaration: string) {
  const columns = db.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[];
  if (!columns.some((entry) => entry.name === column)) {
    db.exec(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${declaration}`);
  }
}

export function initializeDatabase(directory: string) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  chmodSync(directory, 0o700);
  const databasePath = path.join(directory, 'studyos.db');
  const db = new Database(databasePath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, passwordHash TEXT NOT NULL,
      name TEXT NOT NULL, isDemo INTEGER NOT NULL DEFAULT 0, createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS school_profiles (
      id TEXT PRIMARY KEY, adminUserId TEXT REFERENCES users(id) ON DELETE SET NULL,
      schoolName TEXT NOT NULL, foundedYear INTEGER, location TEXT, website TEXT,
      motto TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
    );
  `);
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, appliedAt TEXT NOT NULL)');

  ensureColumn(db, 'users', 'role', "TEXT NOT NULL DEFAULT 'student'");
  ensureColumn(db, 'users', 'emailVerified', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'users', 'disabled', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'school_profiles', 'countryCode', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'school_profiles', 'address', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'school_profiles', 'boardId', 'TEXT');
  ensureColumn(db, 'school_profiles', 'institutionalEmail', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'school_profiles', 'institutionalEmailVerifiedAt', 'TEXT');
  ensureColumn(db, 'school_profiles', 'registrationDetails', 'TEXT');
  ensureColumn(db, 'school_profiles', 'verificationStatus', "TEXT NOT NULL DEFAULT 'pending'");

  const appliedMigrations = new Set(
    (db.prepare('SELECT version FROM schema_migrations').all() as { version: number }[]).map(({ version }) => version),
  );
  const migrations = readdirSync(migrationDirectory)
    .map((file) => ({ file, version: Number(file.match(/^(\d+)_.*\.sql$/)?.[1]) }))
    .filter((entry) => Number.isInteger(entry.version) && !appliedMigrations.has(entry.version))
    .sort((a, b) => a.version - b.version);

  for (const migration of migrations) {
    const migrationPath = path.join(migrationDirectory, migration.file);
    if (!existsSync(migrationPath)) {
      db.close();
      throw new Error(`Database migration is missing: ${migrationPath}`);
    }
    const sql = readFileSync(migrationPath, 'utf8');
    db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, appliedAt) VALUES (?, ?)').run(migration.version, new Date().toISOString());
    })();
  }

  chmodSync(databasePath, 0o600);
  return db;
}

export type StudyOSDatabase = ReturnType<typeof initializeDatabase>;
