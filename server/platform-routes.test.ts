import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { initializeDatabase } from './database';
import { registerPlatformRoutes } from './platform-routes';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const timestamp = new Date().toISOString();
const expiresAt = new Date(Date.now() + 60_000).toISOString();
const directory = mkdtempSync(path.join(tmpdir(), 'studyos-platform-test-'));
const db = initializeDatabase(directory);
const app = express();
app.use(express.json(), cookieParser());
registerPlatformRoutes(app, db, async () => ({ text: 'test response' }));

const parentId = randomUUID();
const ownStudentId = randomUUID();
const otherParentId = randomUUID();
const otherStudentId = randomUUID();
const adminId = randomUUID();
const otherSchoolOwnerId = randomUUID();
const schoolId = randomUUID();
const otherSchoolId = randomUUID();
const sessions = new Map<string, { token: string; csrf: string }>();

function insertUser(id: string, email: string, role: string) {
  db.prepare(`
    INSERT INTO users (id, email, passwordHash, name, createdAt, updatedAt, role, emailVerified, isDemo)
    VALUES (?, ?, 'not-used', ?, ?, ?, ?, 1, 0)
  `).run(id, email, email.split('@')[0], timestamp, timestamp, role);
}

function addSession(id: string) {
  const token = randomUUID();
  const csrf = randomUUID();
  db.prepare(`
    INSERT INTO sessions (id, userId, tokenHash, csrfHash, expiresAt, createdAt)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), id, hash(token), hash(csrf), expiresAt, timestamp);
  sessions.set(id, { token, csrf });
}

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

before(async () => {
  insertUser(parentId, 'parent@example.org', 'parent');
  insertUser(ownStudentId, 'child@example.org', 'student');
  insertUser(otherParentId, 'other-parent@example.org', 'parent');
  insertUser(otherStudentId, 'other-child@example.org', 'student');
  insertUser(adminId, 'reviewer@example.org', 'school_owner');
  insertUser(otherSchoolOwnerId, 'other-school-owner@example.org', 'school_owner');
  db.prepare('INSERT INTO parent_profiles (id, userId, name, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)')
    .run(randomUUID(), parentId, 'Parent', timestamp, timestamp);
  db.prepare('INSERT INTO parent_profiles (id, userId, name, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)')
    .run(randomUUID(), otherParentId, 'Other Parent', timestamp, timestamp);
  for (const id of [ownStudentId, otherStudentId]) {
    db.prepare(`
      INSERT INTO student_profiles (userId, ageBand, sharingEnabled, createdAt, updatedAt)
      VALUES (?, '18_plus', 1, ?, ?)
    `).run(id, timestamp, timestamp);
  }
  for (const [parent, student] of [[parentId, ownStudentId], [otherParentId, otherStudentId]]) {
    db.prepare(`
      INSERT INTO parent_student_links
        (id, parentUserId, studentUserId, status, parentConsentAt, studentConsentAt, createdAt, updatedAt)
      VALUES (?, ?, ?, 'active', ?, ?, ?, ?)
    `).run(randomUUID(), parent, student, timestamp, timestamp, timestamp, timestamp);
    db.prepare(`
      INSERT INTO learning_progress (id, studentUserId, activityType, status, metadata, createdAt)
      VALUES (?, ?, 'lesson', 'completed', '{}', ?)
    `).run(randomUUID(), student, timestamp);
  }
  for (const id of [parentId, ownStudentId, adminId]) addSession(id);
  db.prepare(`
    INSERT INTO subscriptions (id, ownerUserId, planId, status, createdAt, updatedAt)
    VALUES (?, ?, 'student-free', 'active', ?, ?)
  `).run(randomUUID(), ownStudentId, timestamp, timestamp);

  const boardId = 'board-cbse-in';
  db.prepare(`
    INSERT INTO school_profiles
      (id, adminUserId, schoolName, createdAt, updatedAt, countryCode, address, boardId, institutionalEmail, verificationStatus)
    VALUES (?, ?, 'Test School', ?, ?, 'IN', 'Address', ?, 'office@example.org', 'pending')
  `).run(schoolId, adminId, timestamp, timestamp, boardId);
  db.prepare(`
    INSERT INTO school_staff (id, schoolId, userId, role, status, createdAt)
    VALUES (?, ?, ?, 'owner', 'active', ?)
  `).run(randomUUID(), schoolId, adminId, timestamp);
  db.prepare(`
    INSERT INTO verification_records
      (id, schoolId, submittedByUserId, institutionId, evidenceDescription, status, createdAt)
    VALUES (?, ?, ?, 'REG-12345', 'Verified registration documents submitted for review.', 'pending', ?)
  `).run(randomUUID(), schoolId, adminId, timestamp);
  db.prepare(`
    INSERT INTO subscriptions (id, ownerUserId, schoolId, planId, status, createdAt, updatedAt)
    VALUES (?, ?, ?, 'school-pilot', 'pending', ?, ?)
  `).run(randomUUID(), adminId, schoolId, timestamp, timestamp);
  db.prepare(`
    INSERT INTO school_profiles
      (id, adminUserId, schoolName, createdAt, updatedAt, countryCode, address, boardId, institutionalEmail, institutionalEmailVerifiedAt, verificationStatus)
    VALUES (?, ?, 'Other School', ?, ?, 'IN', 'Other address', ?, 'other@example.org', ?, 'approved')
  `).run(otherSchoolId, otherSchoolOwnerId, timestamp, timestamp, boardId, timestamp);
  db.prepare(`
    INSERT INTO school_staff (id, schoolId, userId, role, status, createdAt)
    VALUES (?, ?, ?, 'owner', 'active', ?)
  `).run(randomUUID(), otherSchoolId, otherSchoolOwnerId, timestamp);

  process.env.PLATFORM_ADMIN_EMAILS = 'reviewer@example.org';
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  db.close();
  rmSync(directory, { recursive: true, force: true });
});

async function request(pathname: string, userId?: string, method = 'GET', body?: unknown) {
  const session = userId ? sessions.get(userId) : undefined;
  return fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(session ? {
        Cookie: `studyos_session=${session.token}; studyos_csrf=${session.csrf}`,
        'X-CSRF-Token': session.csrf,
      } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

test('protected routes reject anonymous requests and parent progress is tenant-scoped', async () => {
  const unauthenticated = await request('/api/parents/me/children');
  assert.equal(unauthenticated.status, 401);

  const allowed = await request(`/api/parents/me/children/${ownStudentId}/progress`, parentId);
  assert.equal(allowed.status, 200);
  const ownData = await allowed.json() as { progress: { studentUserId?: string }[] };
  assert.equal(ownData.progress.length, 1);

  const denied = await request(`/api/parents/me/children/${otherStudentId}/progress`, parentId);
  assert.equal(denied.status, 404);
});

test('student assessment records persist and free plans cannot select premium curricula', async () => {
  const saved = await request('/api/students/me/assessments', ownStudentId, 'POST', {
    title: 'Biology assessment', assessmentType: 'quiz', score: 4, maximumScore: 5,
    durationSeconds: 120, metadata: { subject: 'Biology' },
  });
  assert.equal(saved.status, 201);

  const parentProgress = await request(`/api/parents/me/children/${ownStudentId}/progress`, parentId);
  const data = await parentProgress.json() as { assessments: { title: string; score: number }[] };
  assert.equal(data.assessments[0].title, 'Biology assessment');
  assert.equal(data.assessments[0].score, 4);

  const premiumCurriculum = await request('/api/student/curriculum', ownStudentId, 'PUT', {
    versionId: 'version-curriculum-board-ib-global', grade: 'Grade 8', subjectIds: [],
  });
  assert.equal(premiumCurriculum.status, 403);
});

test('school approval requires verified institutional email and substantive reviewer notes', async () => {
  const response = await request(`/api/admin/schools/${schoolId}/review`, adminId, 'POST', {
    status: 'approved',
    notes: 'Reviewed official registration record and verified institution identity.',
  });
  assert.equal(response.status, 409);

  db.prepare('UPDATE school_profiles SET institutionalEmailVerifiedAt = ? WHERE id = ?').run(timestamp, schoolId);
  const approved = await request(`/api/admin/schools/${schoolId}/review`, adminId, 'POST', {
    status: 'approved',
    notes: 'Reviewed official registration record and verified institution identity.',
  });
  assert.equal(approved.status, 200);
  assert.equal((db.prepare('SELECT status FROM subscriptions WHERE schoolId = ?').get(schoolId) as { status: string }).status, 'active');
});

test('school class progress is scoped to the signed-in school', async () => {
  const createClassResponse = await request('/api/schools/me/classes', adminId, 'POST', {
    name: 'Grade 8', gradeLevel: '8',
  });
  assert.equal(createClassResponse.status, 201);
  const { id: ownClassId } = await createClassResponse.json() as { id: string };
  const otherClassId = randomUUID();
  db.prepare(`
    INSERT INTO classes (id, schoolId, name, gradeLevel, createdAt, updatedAt)
    VALUES (?, ?, 'Other class', '8', ?, ?)
  `).run(otherClassId, otherSchoolId, timestamp, timestamp);

  const ownProgress = await request(`/api/schools/me/classes/${ownClassId}/progress`, adminId);
  assert.equal(ownProgress.status, 200);
  const crossSchool = await request(`/api/schools/me/classes/${otherClassId}/progress`, adminId);
  assert.equal(crossSchool.status, 404);
});
