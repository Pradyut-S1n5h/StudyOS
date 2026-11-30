import os

out = "/data/user/0/com.vscodroid/files/home/StudyOS/server.ts"

# Read the existing server.ts
with open(out, "r") as f:
    existing = f.read()

# The new code to append
new_code = """

// ===== DATABASE SETUP =====
const dbPath = path.join(configDirectory, 'studyos.db');

import('better-sqlite3').then(({ default: Database }) => {
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Users table
  db.exec("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, passwordHash TEXT NOT NULL, name TEXT NOT NULL, isDemo BOOLEAN DEFAULT FALSE, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL)");

  // User profiles table
  db.exec("CREATE TABLE IF NOT EXISTS user_profiles (userId TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, classGrade TEXT, goals TEXT, examDate TEXT, dailyStudyTime INTEGER DEFAULT 60, areasOfNeed TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL)");

  // Subjects table
  db.exec("CREATE TABLE IF NOT EXISTS subjects (id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, code TEXT, color TEXT NOT NULL, icon TEXT NOT NULL, description TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL)");

  // Chapters table
  db.exec("CREATE TABLE IF NOT EXISTS chapters (id TEXT PRIMARY KEY, subjectId TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, title TEXT NOT NULL, description TEXT, orderNum INTEGER DEFAULT 0, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL)");

  // Materials table
  db.exec("CREATE TABLE IF NOT EXISTS materials (id TEXT PRIMARY KEY, subjectId TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, chapterId TEXT REFERENCES chapters(id) ON DELETE SET NULL, title TEXT NOT NULL, sourceType TEXT NOT NULL DEFAULT 'pasted', content TEXT, fileName TEXT, characterCount INTEGER DEFAULT 0, wordCount INTEGER DEFAULT 0, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL)");

  // Quizzes table
  db.exec("CREATE TABLE IF NOT EXISTS quizzes (id TEXT PRIMARY KEY, materialId TEXT REFERENCES materials(id) ON DELETE SET NULL, subjectId TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, chapterId TEXT REFERENCES chapters(id) ON DELETE SET NULL, title TEXT NOT NULL, difficulty TEXT NOT NULL DEFAULT 'medium', createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL)");

  // Quiz attempts table
  db.exec("CREATE TABLE IF NOT EXISTS quiz_attempts (id TEXT PRIMARY KEY, quizId TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE, subjectId TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, chapterId TEXT REFERENCES chapters(id) ON DELETE SET NULL, score INTEGER NOT NULL, totalQuestions INTEGER NOT NULL, percentage REAL NOT NULL, timeSpentSeconds INTEGER NOT NULL, completedAt TEXT NOT NULL, weakConceptsIdentified TEXT DEFAULT '[]', answers TEXT NOT NULL DEFAULT '[]')");

  console.log('[StudyOS] Database tables initialized.');
});
"""

# Append the new code
with open(out, "w") as f:
    f.write(existing + new_code)

print("Added database setup code, new length:", len(existing + new_code))