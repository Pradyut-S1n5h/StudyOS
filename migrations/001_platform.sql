CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  passwordHash TEXT NOT NULL,
  name TEXT NOT NULL,
  isDemo INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student',
  emailVerified INTEGER NOT NULL DEFAULT 0,
  disabled INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS parent_profiles (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_profiles (
  userId TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  classGrade TEXT,
  goals TEXT,
  examDate TEXT,
  dailyStudyTime INTEGER DEFAULT 60,
  areasOfNeed TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS school_profiles (
  id TEXT PRIMARY KEY,
  adminUserId TEXT REFERENCES users(id) ON DELETE SET NULL,
  schoolName TEXT NOT NULL,
  foundedYear INTEGER,
  location TEXT,
  website TEXT,
  motto TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  countryCode TEXT NOT NULL,
  address TEXT NOT NULL,
  boardId TEXT REFERENCES curriculum_boards(id),
  institutionalEmail TEXT NOT NULL,
  institutionalEmailVerifiedAt TEXT,
  registrationDetails TEXT,
  verificationStatus TEXT NOT NULL DEFAULT 'pending'
    CHECK (verificationStatus IN ('pending', 'approved', 'rejected'))
);

CREATE TABLE IF NOT EXISTS teacher_profiles (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subjectSpecialization TEXT,
  hireDate TEXT,
  qualification TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS classes (
  id TEXT PRIMARY KEY,
  schoolId TEXT NOT NULL REFERENCES school_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  section TEXT,
  gradeLevel TEXT,
  teacherId TEXT REFERENCES teacher_profiles(id) ON DELETE SET NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT,
  color TEXT NOT NULL,
  icon TEXT NOT NULL,
  description TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  subjectId TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  orderNum INTEGER DEFAULT 0,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS materials (
  id TEXT PRIMARY KEY,
  subjectId TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  chapterId TEXT REFERENCES chapters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  sourceType TEXT NOT NULL DEFAULT 'pasted',
  content TEXT,
  fileName TEXT,
  characterCount INTEGER DEFAULT 0,
  wordCount INTEGER DEFAULT 0,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quizzes (
  id TEXT PRIMARY KEY,
  materialId TEXT REFERENCES materials(id) ON DELETE SET NULL,
  subjectId TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  chapterId TEXT REFERENCES chapters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'medium',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id TEXT PRIMARY KEY,
  quizId TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  subjectId TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  chapterId TEXT REFERENCES chapters(id) ON DELETE SET NULL,
  score INTEGER NOT NULL,
  totalQuestions INTEGER NOT NULL,
  percentage REAL NOT NULL,
  timeSpentSeconds INTEGER NOT NULL,
  completedAt TEXT NOT NULL,
  weakConceptsIdentified TEXT DEFAULT '[]',
  answers TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS school_student_relationships (
  id TEXT PRIMARY KEY,
  schoolId TEXT NOT NULL REFERENCES school_profiles(id) ON DELETE CASCADE,
  studentUserId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  gradeLevel TEXT,
  enrolledAt TEXT NOT NULL,
  UNIQUE(schoolId, studentUserId)
);

CREATE TABLE IF NOT EXISTS teacher_class_assignments (
  id TEXT PRIMARY KEY,
  teacherId TEXT NOT NULL REFERENCES teacher_profiles(id) ON DELETE CASCADE,
  classId TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  assignedAt TEXT NOT NULL,
  UNIQUE(teacherId, classId)
);

CREATE TABLE IF NOT EXISTS school_notifications (
  id TEXT PRIMARY KEY,
  schoolId TEXT REFERENCES school_profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT DEFAULT 'general',
  createdAt TEXT NOT NULL,
  readByAdmin INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporterUserId TEXT REFERENCES users(id) ON DELETE SET NULL,
  targetUserId TEXT REFERENCES users(id) ON DELETE SET NULL,
  reportType TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  createdAt TEXT NOT NULL,
  resolved INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS class_curricula (
  classId TEXT PRIMARY KEY REFERENCES classes(id) ON DELETE CASCADE,
  versionId TEXT NOT NULL REFERENCES curriculum_versions(id),
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tokenHash TEXT NOT NULL UNIQUE,
  csrfHash TEXT NOT NULL,
  expiresAt TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  revokedAt TEXT
);

CREATE TABLE IF NOT EXISTS email_verifications (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tokenHash TEXT NOT NULL UNIQUE,
  expiresAt TEXT NOT NULL,
  usedAt TEXT,
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tokenHash TEXT NOT NULL UNIQUE,
  expiresAt TEXT NOT NULL,
  usedAt TEXT,
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS student_profiles (
  userId TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  ageBand TEXT NOT NULL CHECK (ageBand IN ('under_13', '13_15', '16_17', '18_plus')),
  guardianEmail TEXT,
  guardianConsentAt TEXT,
  sharingEnabled INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS parent_student_links (
  id TEXT PRIMARY KEY,
  parentUserId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  studentUserId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'revoked')),
  parentConsentAt TEXT NOT NULL,
  studentConsentAt TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  UNIQUE(parentUserId, studentUserId)
);

CREATE TABLE IF NOT EXISTS school_staff (
  id TEXT PRIMARY KEY,
  schoolId TEXT NOT NULL REFERENCES school_profiles(id) ON DELETE CASCADE,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'administrator', 'teacher')),
  status TEXT NOT NULL CHECK (status IN ('invited', 'active', 'revoked')),
  createdAt TEXT NOT NULL,
  UNIQUE(schoolId, userId)
);

CREATE TABLE IF NOT EXISTS class_enrollments (
  id TEXT PRIMARY KEY,
  classId TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  studentUserId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('invited', 'active', 'withdrawn')),
  createdAt TEXT NOT NULL,
  UNIQUE(classId, studentUserId)
);

CREATE TABLE IF NOT EXISTS teacher_class_access (
  teacherUserId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  classId TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  createdAt TEXT NOT NULL,
  PRIMARY KEY(teacherUserId, classId)
);

CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('parent_student', 'school_staff', 'class_student')),
  inviterUserId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  inviteeEmail TEXT NOT NULL,
  schoolId TEXT REFERENCES school_profiles(id) ON DELETE CASCADE,
  classId TEXT REFERENCES classes(id) ON DELETE CASCADE,
  tokenHash TEXT NOT NULL UNIQUE,
  expiresAt TEXT NOT NULL,
  acceptedAt TEXT,
  revokedAt TEXT,
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS curriculum_boards (
  id TEXT PRIMARY KEY,
  countryCode TEXT NOT NULL,
  name TEXT NOT NULL,
  educationSystem TEXT NOT NULL,
  sourceUrl TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  UNIQUE(countryCode, name)
);

CREATE TABLE IF NOT EXISTS curricula (
  id TEXT PRIMARY KEY,
  boardId TEXT NOT NULL REFERENCES curriculum_boards(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  academicStructure TEXT NOT NULL DEFAULT 'unspecified',
  sourceUrl TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  UNIQUE(boardId, name)
);

CREATE TABLE IF NOT EXISTS curriculum_versions (
  id TEXT PRIMARY KEY,
  curriculumId TEXT NOT NULL REFERENCES curricula(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  academicYear TEXT NOT NULL,
  validFrom TEXT,
  validTo TEXT,
  sourceUrl TEXT,
  completeness TEXT NOT NULL CHECK (completeness IN ('metadata_only', 'incomplete', 'mapped')),
  createdAt TEXT NOT NULL,
  UNIQUE(curriculumId, version, academicYear)
);

CREATE TABLE IF NOT EXISTS curriculum_subjects (
  id TEXT PRIMARY KEY,
  versionId TEXT NOT NULL REFERENCES curriculum_versions(id) ON DELETE CASCADE,
  code TEXT,
  name TEXT NOT NULL,
  grade TEXT NOT NULL,
  level TEXT,
  sourceUrl TEXT,
  completeness TEXT NOT NULL CHECK (completeness IN ('incomplete', 'mapped')),
  createdAt TEXT NOT NULL,
  UNIQUE(versionId, name, grade)
);

CREATE TABLE IF NOT EXISTS curriculum_topics (
  id TEXT PRIMARY KEY,
  subjectId TEXT NOT NULL REFERENCES curriculum_subjects(id) ON DELETE CASCADE,
  code TEXT,
  title TEXT NOT NULL,
  learningObjective TEXT NOT NULL,
  sourceUrl TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  UNIQUE(subjectId, code)
);

CREATE TABLE IF NOT EXISTS student_curriculum_selections (
  studentUserId TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  versionId TEXT NOT NULL REFERENCES curriculum_versions(id),
  grade TEXT NOT NULL,
  subjectIds TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS learning_progress (
  id TEXT PRIMARY KEY,
  studentUserId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  curriculumSubjectId TEXT REFERENCES curriculum_subjects(id) ON DELETE SET NULL,
  topicId TEXT REFERENCES curriculum_topics(id) ON DELETE SET NULL,
  activityType TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('started', 'completed')),
  score REAL,
  durationSeconds INTEGER,
  metadata TEXT NOT NULL DEFAULT '{}',
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assessments (
  id TEXT PRIMARY KEY,
  studentUserId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  curriculumSubjectId TEXT REFERENCES curriculum_subjects(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  assessmentType TEXT NOT NULL,
  score REAL,
  maximumScore REAL,
  completedAt TEXT NOT NULL,
  metadata TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS ai_reports (
  id TEXT PRIMARY KEY,
  studentUserId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requestedByUserId TEXT NOT NULL REFERENCES users(id),
  reportType TEXT NOT NULL,
  content TEXT NOT NULL,
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plan_catalog (
  id TEXT PRIMARY KEY,
  audience TEXT NOT NULL CHECK (audience IN ('student', 'parent', 'school')),
  name TEXT NOT NULL,
  priceMinor INTEGER,
  currency TEXT,
  billingInterval TEXT,
  limitsJson TEXT NOT NULL DEFAULT '{}',
  featuresJson TEXT NOT NULL DEFAULT '{}',
  active INTEGER NOT NULL DEFAULT 1,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  UNIQUE(audience, name)
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  ownerUserId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  schoolId TEXT REFERENCES school_profiles(id) ON DELETE CASCADE,
  planId TEXT NOT NULL REFERENCES plan_catalog(id),
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'past_due', 'canceled', 'expired')),
  provider TEXT,
  providerSubscriptionId TEXT,
  currentPeriodStart TEXT,
  currentPeriodEnd TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  subscriptionId TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  providerPaymentId TEXT NOT NULL,
  amountMinor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded')),
  createdAt TEXT NOT NULL,
  UNIQUE(provider, providerPaymentId)
);

CREATE TABLE IF NOT EXISTS verification_records (
  id TEXT PRIMARY KEY,
  schoolId TEXT NOT NULL REFERENCES school_profiles(id) ON DELETE CASCADE,
  submittedByUserId TEXT NOT NULL REFERENCES users(id),
  institutionId TEXT,
  evidenceDescription TEXT NOT NULL,
  evidenceFileKey TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewedByUserId TEXT REFERENCES users(id),
  reviewNotes TEXT,
  createdAt TEXT NOT NULL,
  reviewedAt TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  readAt TEXT,
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actorUserId TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resourceType TEXT NOT NULL,
  resourceId TEXT,
  schoolId TEXT REFERENCES school_profiles(id) ON DELETE SET NULL,
  details TEXT NOT NULL DEFAULT '{}',
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS parent_student_consent (
  id TEXT PRIMARY KEY,
  studentUserId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parentUserId TEXT REFERENCES users(id) ON DELETE CASCADE,
  guardianEmail TEXT NOT NULL,
  consentType TEXT NOT NULL CHECK (consentType IN ('guardian', 'sharing')),
  tokenHash TEXT NOT NULL UNIQUE,
  expiresAt TEXT NOT NULL,
  consentedAt TEXT,
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS institution_email_verifications (
  id TEXT PRIMARY KEY,
  schoolId TEXT NOT NULL REFERENCES school_profiles(id) ON DELETE CASCADE,
  tokenHash TEXT NOT NULL UNIQUE,
  expiresAt TEXT NOT NULL,
  usedAt TEXT,
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS school_curricula (
  schoolId TEXT NOT NULL REFERENCES school_profiles(id) ON DELETE CASCADE,
  boardId TEXT NOT NULL REFERENCES curriculum_boards(id) ON DELETE CASCADE,
  createdAt TEXT NOT NULL,
  PRIMARY KEY(schoolId, boardId)
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_expiry ON sessions(userId, expiresAt);
CREATE INDEX IF NOT EXISTS idx_verification_token_expiry ON email_verifications(tokenHash, expiresAt);
CREATE INDEX IF NOT EXISTS idx_reset_token_expiry ON password_resets(tokenHash, expiresAt);
CREATE INDEX IF NOT EXISTS idx_parent_links_parent_status ON parent_student_links(parentUserId, status);
CREATE INDEX IF NOT EXISTS idx_parent_links_student_status ON parent_student_links(studentUserId, status);
CREATE INDEX IF NOT EXISTS idx_school_staff_user_status ON school_staff(userId, status);
CREATE INDEX IF NOT EXISTS idx_class_enrollments_student ON class_enrollments(studentUserId, status);
CREATE INDEX IF NOT EXISTS idx_teacher_class_access_teacher ON teacher_class_access(teacherUserId);
CREATE INDEX IF NOT EXISTS idx_curriculum_country ON curriculum_boards(countryCode, active);
CREATE INDEX IF NOT EXISTS idx_curricula_board ON curricula(boardId, active);
CREATE INDEX IF NOT EXISTS idx_curriculum_versions_year ON curriculum_versions(academicYear, completeness);
CREATE INDEX IF NOT EXISTS idx_progress_student_date ON learning_progress(studentUserId, createdAt);
CREATE INDEX IF NOT EXISTS idx_assessments_student_date ON assessments(studentUserId, completedAt);
CREATE INDEX IF NOT EXISTS idx_subscriptions_owner_status ON subscriptions(ownerUserId, status);
CREATE INDEX IF NOT EXISTS idx_verification_school_status ON verification_records(schoolId, status);
CREATE INDEX IF NOT EXISTS idx_notifications_user_date ON notifications(userId, createdAt);
CREATE INDEX IF NOT EXISTS idx_audit_school_date ON audit_logs(schoolId, createdAt);
