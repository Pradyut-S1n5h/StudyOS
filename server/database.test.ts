import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { initializeDatabase } from './database';

test('migrations upgrade an existing StudyOS database without losing legacy accounts or classes', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'studyos-legacy-db-'));
  const databasePath = path.join(directory, 'studyos.db');
  const legacyDb = new Database(databasePath);
  legacyDb.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, passwordHash TEXT NOT NULL, name TEXT NOT NULL,
      isDemo BOOLEAN DEFAULT FALSE, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
    );
    CREATE TABLE school_profiles (
      id TEXT PRIMARY KEY, adminUserId TEXT REFERENCES users(id) ON DELETE SET NULL, schoolName TEXT NOT NULL,
      foundedYear INTEGER, location TEXT, website TEXT, motto TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
    );
    CREATE TABLE classes (
      id TEXT PRIMARY KEY, schoolId TEXT REFERENCES school_profiles(id) ON DELETE SET NULL,
      name TEXT NOT NULL, section TEXT, gradeLevel TEXT,
      teacherId TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
    );
    INSERT INTO users VALUES ('legacy-user', 'legacy@example.org', 'hash', 'Legacy User', 0, '2025-01-01', '2025-01-01');
    INSERT INTO classes VALUES ('legacy-class', NULL, 'Legacy Class', NULL, '8', NULL, '2025-01-01', '2025-01-01');
  `);
  legacyDb.close();

  try {
    const db = initializeDatabase(directory);
    assert.deepEqual(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all(), [
      { version: 1 }, { version: 2 }, { version: 3 }, { version: 4 },
    ]);
    assert.equal((db.prepare('SELECT email FROM users WHERE id = ?').get('legacy-user') as { email: string }).email, 'legacy@example.org');
    assert.equal((db.prepare('SELECT name FROM classes WHERE id = ?').get('legacy-class') as { name: string }).name, 'Legacy Class');
    assert.ok((db.prepare('PRAGMA table_info(school_profiles)').all() as { name: string }[]).some((column) => column.name === 'institutionalEmailVerifiedAt'));
    db.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
