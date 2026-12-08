import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Application, NextFunction, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import nodemailer from 'nodemailer';
import type { StudyOSDatabase } from './database';

type UserRole = 'student' | 'parent' | 'school_owner' | 'school_admin' | 'teacher' | 'platform_admin';
type AuthenticatedRequest = Request & {
  auth: { id: string; email: string; name: string; role: UserRole; schoolId?: string };
  sessionCsrfHash: string;
};

const SESSION_COOKIE = 'studyos_session';
const CSRF_COOKIE = 'studyos_csrf';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ACTION_TTL_MS = 60 * 60 * 1000;
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const authAttempts = new Map<string, { count: number; resetAt: number }>();
const dummyPasswordHash = '$2b$12$C6UzMDM.H6dfI/f/IKcEe.2yf3.T3kCM3ItVN7bvJ5n3Xm5QpH5e';

function hash(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function makeToken() {
  return randomBytes(32).toString('base64url');
}

function now() {
  return new Date().toISOString();
}

function validEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function stringField(value: unknown, maximum: number, minimum = 1): value is string {
  return typeof value === 'string' && value.trim().length >= minimum && value.trim().length <= maximum;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function actionUrl(baseUrl: string, parameter: string, token: string) {
  const url = new URL(baseUrl);
  url.searchParams.set(parameter, token);
  return url.toString();
}

function createMailer() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, MAIL_FROM } = process.env;
  const port = Number(SMTP_PORT);
  if (!SMTP_HOST || !Number.isInteger(port) || port < 1 || port > 65535 || !SMTP_USER || !SMTP_PASSWORD || !MAIL_FROM) {
    throw new Error('Email delivery is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, and MAIL_FROM.');
  }
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  });
}

async function sendActionEmail(to: string, subject: string, description: string, url: string) {
  const mailer = createMailer();
  await mailer.sendMail({
    from: process.env.MAIL_FROM,
    to,
    subject,
    text: `${description}\n\nContinue securely: ${url}\n\nIf you did not request this, you can ignore this message.`,
  });
}

function cookieOptions(req: Request, maxAge = SESSION_TTL_MS) {
  const crossSite = new URL(process.env.APP_BASE_URL || `${req.protocol}://${req.get('host')}`).hostname !== req.hostname;
  const secure = req.secure || process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure,
    sameSite: (crossSite ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
    maxAge,
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
  };
}

function setCsrfCookie(req: Request, res: Response, token: string) {
  const options = cookieOptions(req, SESSION_TTL_MS);
  res.cookie(CSRF_COOKIE, token, { ...options, httpOnly: false });
}

function authRateLimit(req: Request, res: Response, next: NextFunction) {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const timestamp = Date.now();
  const current = authAttempts.get(key);
  if (current && current.resetAt > timestamp && current.count >= 12) {
    res.setHeader('Retry-After', Math.ceil((current.resetAt - timestamp) / 1000));
    res.status(429).json({ error: 'Too many authentication attempts. Try again later.' });
    return;
  }
  if (!current || current.resetAt <= timestamp) authAttempts.set(key, { count: 1, resetAt: timestamp + AUTH_WINDOW_MS });
  else current.count += 1;
  next();
}

function emailRateLimit(req: Request, res: Response, next: NextFunction) {
  const email = req.body?.email ?? req.body?.adminEmail;
  const key = `${req.ip || req.socket.remoteAddress || 'unknown'}:${typeof email === 'string' ? email.trim().toLowerCase() : ''}`;
  const timestamp = Date.now();
  const current = authAttempts.get(key);
  if (current && current.resetAt > timestamp && current.count >= 5) {
    res.setHeader('Retry-After', Math.ceil((current.resetAt - timestamp) / 1000));
    res.status(429).json({ error: 'Too many requests for this account. Try again later.' });
    return;
  }
  if (!current || current.resetAt <= timestamp) authAttempts.set(key, { count: 1, resetAt: timestamp + AUTH_WINDOW_MS });
  else current.count += 1;
  next();
}

function requireCsrf(db: StudyOSDatabase, allowAnonymous = false) {
  return (req: Request, res: Response, next: NextFunction) => {
    const cookieToken = req.cookies?.[CSRF_COOKIE];
    const headerToken = req.get('x-csrf-token');
    if (typeof cookieToken !== 'string' || typeof headerToken !== 'string' || !safeEqual(cookieToken, headerToken)) {
      res.status(403).json({ error: 'Request verification failed. Refresh the page and retry.' });
      return;
    }

    const sessionToken = req.cookies?.[SESSION_COOKIE];
    if (!sessionToken && allowAnonymous) {
      next();
      return;
    }
    if (typeof sessionToken !== 'string') {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const session = db.prepare(`
      SELECT csrfHash FROM sessions
      WHERE tokenHash = ? AND revokedAt IS NULL AND expiresAt > ?
    `).get(hash(sessionToken), now()) as { csrfHash: string } | undefined;
    if (!session || !safeEqual(session.csrfHash, hash(cookieToken))) {
      res.status(403).json({ error: 'Request verification failed. Refresh the page and retry.' });
      return;
    }
    next();
  };
}

function requireUser(db: StudyOSDatabase, roles?: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string') {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const user = db.prepare(`
      SELECT u.id, u.email, u.name, u.role, u.emailVerified, u.disabled, s.id AS sessionId, s.csrfHash
      FROM sessions s JOIN users u ON u.id = s.userId
      WHERE s.tokenHash = ? AND s.revokedAt IS NULL AND s.expiresAt > ? AND u.isDemo = 0
    `).get(hash(token), now()) as {
      id: string; email: string; name: string; role: UserRole; emailVerified: number;
      disabled: number; sessionId: string; csrfHash: string;
    } | undefined;
    if (!user || user.disabled) {
      res.clearCookie(SESSION_COOKIE, cookieOptions(req));
      res.status(401).json({ error: 'Session is invalid or expired. Sign in again.' });
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before continuing.' });
      return;
    }
    if (roles && !roles.includes(user.role)) {
      res.status(403).json({ error: 'Your account does not have permission to perform this action.' });
      return;
    }
    (req as AuthenticatedRequest).auth = { id: user.id, email: user.email, name: user.name, role: user.role };
    (req as AuthenticatedRequest).sessionCsrfHash = user.csrfHash;
    next();
  };
}

function asyncRoute(handler: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next);
  };
}

function audit(db: StudyOSDatabase, actorId: string | null, action: string, resourceType: string, resourceId?: string, schoolId?: string) {
  db.prepare(`
    INSERT INTO audit_logs (id, actorUserId, action, resourceType, resourceId, schoolId, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), actorId, action, resourceType, resourceId ?? null, schoolId ?? null, now());
}

function createActionToken(db: StudyOSDatabase, table: 'email_verifications' | 'password_resets', userId: string, ttlMs: number) {
  const token = makeToken();
  db.prepare(`INSERT INTO ${table} (id, userId, tokenHash, expiresAt, createdAt) VALUES (?, ?, ?, ?, ?)`)
    .run(randomUUID(), userId, hash(token), new Date(Date.now() + ttlMs).toISOString(), now());
  return token;
}

function addPlanSubscription(
  db: StudyOSDatabase,
  ownerUserId: string,
  planId: string,
  status: 'active' | 'pending',
  schoolId?: string,
) {
  const timestamp = now();
  db.prepare(`
    INSERT INTO subscriptions (id, ownerUserId, schoolId, planId, status, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), ownerUserId, schoolId ?? null, planId, status, timestamp, timestamp);
}

function activePlan(db: StudyOSDatabase, ownerUserId: string, schoolId?: string) {
  return db.prepare(`
    SELECT p.id, p.limitsJson, p.featuresJson
    FROM subscriptions s JOIN plan_catalog p ON p.id = s.planId
    WHERE s.status = 'active' AND (s.currentPeriodEnd IS NULL OR s.currentPeriodEnd > ?)
      AND ((? IS NULL AND s.ownerUserId = ?) OR (? IS NOT NULL AND s.schoolId = ?))
    ORDER BY s.createdAt DESC LIMIT 1
  `).get(now(), schoolId ?? null, ownerUserId, schoolId ?? null, schoolId ?? null) as
    { id: string; limitsJson: string; featuresJson: string } | undefined;
}

function planLimit(plan: { limitsJson: string } | undefined, key: string) {
  const value = Number(JSON.parse(plan?.limitsJson ?? '{}')[key]);
  return Number.isFinite(value) && value >= 0 ? (value === 0 ? Number.POSITIVE_INFINITY : value) : 0;
}

function schoolRole(db: StudyOSDatabase, userId: string, schoolId: string) {
  return db.prepare(`
    SELECT role FROM school_staff WHERE userId = ? AND schoolId = ? AND status = 'active'
  `).get(userId, schoolId) as { role: 'owner' | 'administrator' | 'teacher' } | undefined;
}

function activeSchoolForUser(db: StudyOSDatabase, userId: string) {
  return db.prepare(`
    SELECT s.id, s.schoolName, s.verificationStatus, st.role
    FROM school_staff st JOIN school_profiles s ON s.id = st.schoolId
    WHERE st.userId = ? AND st.status = 'active'
    ORDER BY st.createdAt LIMIT 1
  `).get(userId) as { id: string; schoolName: string; verificationStatus: string; role: string } | undefined;
}

function isPlatformAdmin(email: string) {
  return (process.env.PLATFORM_ADMIN_EMAILS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}

export function registerPlatformRoutes(
  app: Application,
  db: StudyOSDatabase,
  generateAiContent: (prompt: string) => Promise<{ text?: string }>,
) {
  const csrf = requireCsrf(db);
  const anonymousCsrf = requireCsrf(db, true);

  app.use('/api/ai', (req, res, next) => {
    requireUser(db)(req, res, (error?: unknown) => {
      if (error) {
        next(error);
        return;
      }
      const auth = (req as AuthenticatedRequest).auth;
      req.headers['x-studyos-user-id'] = auth.id;
      if ((req.path === '/config' && ['PUT', 'DELETE'].includes(req.method)) ||
          req.path === '/diagnostics') {
        if (!isPlatformAdmin(auth.email)) {
          res.status(403).json({ error: 'Platform administrator permission is required to manage the shared AI provider.' });
          return;
        }
      } else if (req.path === '/config') {
        next();
        return;
      } else if (auth.role !== 'student') {
        res.status(403).json({ error: 'Student account access is required for AI learning tools.' });
        return;
      } else {
        const entitlement = db.prepare(`
          SELECT p.featuresJson, p.limitsJson FROM subscriptions s JOIN plan_catalog p ON p.id = s.planId
          WHERE s.ownerUserId = ? AND s.status = 'active'
            AND (s.currentPeriodEnd IS NULL OR s.currentPeriodEnd > ?)
          ORDER BY s.createdAt DESC LIMIT 1
        `).get(auth.id, now()) as { featuresJson: string; limitsJson: string } | undefined;
        const features = entitlement ? JSON.parse(entitlement.featuresJson) as Record<string, unknown> : {};
        if (features.aiTools !== true) {
          res.status(403).json({ error: 'AI learning tools require an active plan that includes AI access.' });
          return;
        }
        const monthlyLimit = Number(JSON.parse(entitlement?.limitsJson ?? '{}').aiGenerationsPerMonth ?? 0);
        const monthStart = new Date();
        monthStart.setUTCDate(1);
        monthStart.setUTCHours(0, 0, 0, 0);
        const monthlyUsage = (db.prepare(`
          SELECT COUNT(*) AS count FROM learning_progress
          WHERE studentUserId = ? AND activityType LIKE 'ai_%' AND createdAt >= ?
        `).get(auth.id, monthStart.toISOString()) as { count: number }).count;
        if (!Number.isFinite(monthlyLimit) || monthlyLimit <= monthlyUsage) {
          res.status(429).json({ error: 'Your active plan has reached its monthly AI generation limit.' });
          return;
        }
        const activityType = `ai_${req.path.split('/').filter(Boolean).join('_').replace(/[^a-z0-9_]/gi, '').slice(0, 80)}`;
        res.once('finish', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) return;
          try {
            db.prepare(`
              INSERT INTO learning_progress
                (id, studentUserId, activityType, status, metadata, createdAt)
              VALUES (?, ?, ?, 'completed', '{}', ?)
            `).run(randomUUID(), auth.id, activityType, now());
          } catch (error) {
            console.error('[StudyOS] AI learning activity could not be recorded.', error);
          }
        });
      }
      next();
    });
  });

  app.get('/api/auth/csrf', (req, res) => {
    const token = makeToken();
    setCsrfCookie(req, res, token);
    res.json({ csrfToken: token });
  });

  app.post('/api/auth/register/student', authRateLimit, emailRateLimit, anonymousCsrf, asyncRoute(async (req, res) => {
    const { name, email, password, ageBand, guardianEmail } = req.body ?? {};
    if (!stringField(name, 120, 2) || !validEmail(email) || !stringField(password, 200, 12) ||
        !['under_13', '13_15', '16_17', '18_plus'].includes(ageBand) ||
        (ageBand !== '18_plus' && !validEmail(guardianEmail))) {
      res.status(400).json({ error: 'Provide a name, valid email, password of at least 12 characters, age band, and guardian email when under 18.' });
      return;
    }
    let token = '';
    let guardianToken: string | undefined;
    const userId = randomUUID();
    const timestamp = now();
    try {
      const passwordHash = await bcrypt.hash(password, 12);
      db.transaction(() => {
        db.prepare(`
          INSERT INTO users (id, email, passwordHash, name, createdAt, updatedAt, role, emailVerified)
          VALUES (?, ?, ?, ?, ?, ?, 'student', 0)
        `).run(userId, email.toLowerCase(), passwordHash, name.trim(), timestamp, timestamp);
        db.prepare(`
          INSERT INTO student_profiles (userId, ageBand, guardianEmail, sharingEnabled, createdAt, updatedAt)
          VALUES (?, ?, ?, 0, ?, ?)
        `).run(userId, ageBand, ageBand === '18_plus' ? null : guardianEmail.toLowerCase(), timestamp, timestamp);
        addPlanSubscription(db, userId, 'student-free', 'active');
        token = createActionToken(db, 'email_verifications', userId, ACTION_TTL_MS);
        if (ageBand !== '18_plus') {
          guardianToken = makeToken();
          db.prepare(`
            INSERT INTO parent_student_consent (id, studentUserId, guardianEmail, consentType, tokenHash, expiresAt, createdAt)
            VALUES (?, ?, ?, 'guardian', ?, ?, ?)
          `).run(randomUUID(), userId, guardianEmail.toLowerCase(), hash(guardianToken), new Date(Date.now() + 7 * ACTION_TTL_MS).toISOString(), timestamp);
        }
      })();
    } catch (error) {
      if (error instanceof Error && error.message.includes('UNIQUE constraint failed')) {
        res.status(409).json({ error: 'An account already exists for that email.' });
        return;
      }
      throw error;
    }
    try {
      await sendActionEmail(email.toLowerCase(), 'Verify your StudyOS email', 'Verify your email address within one hour.', actionUrl(process.env.APP_BASE_URL || 'http://localhost:3000', 'verifyEmail', token!));
      if (guardianToken) {
        await sendActionEmail(guardianEmail.toLowerCase(), 'Guardian consent for StudyOS', 'A student has requested guardian consent for an account and student-data sharing.', actionUrl(process.env.APP_BASE_URL || 'http://localhost:3000', 'guardianConsent', guardianToken));
      }
    } catch (error) {
      console.error('[StudyOS] Student registration email delivery failed.');
      res.status(503).json({ error: error instanceof Error ? error.message : 'Email delivery failed. Configure SMTP and request verification again.' });
      return;
    }
    res.status(202).json({ message: 'Check the provided email addresses to verify the account and complete any required guardian consent.' });
  }));

  app.post('/api/auth/register/parent', authRateLimit, emailRateLimit, anonymousCsrf, asyncRoute(async (req, res) => {
    const { name, email, password } = req.body ?? {};
    if (!stringField(name, 120, 2) || !validEmail(email) || !stringField(password, 200, 12)) {
      res.status(400).json({ error: 'Provide your full name, a valid email address, and a password of at least 12 characters.' });
      return;
    }
    const timestamp = now();
    const userId = randomUUID();
    let token = '';
    try {
      const passwordHash = await bcrypt.hash(password, 12);
      db.transaction(() => {
        db.prepare(`
          INSERT INTO users (id, email, passwordHash, name, createdAt, updatedAt, role, emailVerified)
          VALUES (?, ?, ?, ?, ?, ?, 'parent', 0)
        `).run(userId, email.toLowerCase(), passwordHash, name.trim(), timestamp, timestamp);
        db.prepare(`
          INSERT INTO parent_profiles (id, userId, name, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)
        `).run(randomUUID(), userId, name.trim(), timestamp, timestamp);
        addPlanSubscription(db, userId, 'parent-free', 'active');
        token = createActionToken(db, 'email_verifications', userId, ACTION_TTL_MS);
      })();
    } catch (error) {
      if (error instanceof Error && error.message.includes('UNIQUE constraint failed')) {
        res.status(409).json({ error: 'An account already exists for that email.' });
        return;
      }
      throw error;
    }
    try {
      await sendActionEmail(email.toLowerCase(), 'Verify your StudyOS parent account', 'Verify your parent account email address within one hour.', actionUrl(process.env.APP_BASE_URL || 'http://localhost:3000', 'verifyEmail', token!));
    } catch (error) {
      console.error('[StudyOS] Parent registration email delivery failed.');
      res.status(503).json({ error: error instanceof Error ? error.message : 'Email delivery failed. Configure SMTP and request verification again.' });
      return;
    }
    res.status(202).json({ message: 'Check your email to verify your parent account.' });
  }));

  app.post('/api/auth/register/school', authRateLimit, emailRateLimit, anonymousCsrf, asyncRoute(async (req, res) => {
    const { schoolName, countryCode, address, institutionalEmail, adminName, adminEmail, password, boardId, website, registrationDetails } = req.body ?? {};
    if (!stringField(schoolName, 200, 2) || !stringField(countryCode, 2, 2) || !stringField(address, 500, 5) ||
        !validEmail(institutionalEmail) || !stringField(adminName, 120, 2) || !validEmail(adminEmail) ||
        !stringField(password, 200, 12) || !stringField(boardId, 120) ||
        (website !== undefined && (!stringField(website, 300) || !/^https:\/\//i.test(website))) ||
        (registrationDetails !== undefined && !stringField(registrationDetails, 500))) {
      res.status(400).json({ error: 'Provide the school name, country, address, institutional and administrator emails, administrator name, password, and curriculum board. Website must use HTTPS.' });
      return;
    }
    const board = db.prepare("SELECT id FROM curriculum_boards WHERE id = ? AND countryCode IN (?, 'ZZ') AND active = 1")
      .get(boardId, countryCode.toUpperCase());
    if (!board) {
      res.status(400).json({ error: 'Select an active curriculum board for the school country.' });
      return;
    }
    const timestamp = now();
    const userId = randomUUID();
    const schoolId = randomUUID();
    let token = '';
    let institutionToken = '';
    try {
      const passwordHash = await bcrypt.hash(password, 12);
      db.transaction(() => {
        db.prepare(`
          INSERT INTO users (id, email, passwordHash, name, createdAt, updatedAt, role, emailVerified)
          VALUES (?, ?, ?, ?, ?, ?, 'school_owner', 0)
        `).run(userId, adminEmail.toLowerCase(), passwordHash, adminName.trim(), timestamp, timestamp);
        db.prepare(`
          INSERT INTO school_profiles (
            id, adminUserId, schoolName, location, website, createdAt, updatedAt,
            countryCode, address, boardId, institutionalEmail, registrationDetails, verificationStatus
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
        `).run(schoolId, userId, schoolName.trim(), address.trim(), website ?? null, timestamp, timestamp,
          countryCode.toUpperCase(), address.trim(), boardId, institutionalEmail.toLowerCase(), registrationDetails?.trim() ?? null);
        db.prepare(`
          INSERT INTO school_staff (id, schoolId, userId, role, status, createdAt)
          VALUES (?, ?, ?, 'owner', 'active', ?)
        `).run(randomUUID(), schoolId, userId, timestamp);
        token = createActionToken(db, 'email_verifications', userId, ACTION_TTL_MS);
        institutionToken = makeToken();
        db.prepare(`
          INSERT INTO institution_email_verifications (id, schoolId, tokenHash, expiresAt, createdAt)
          VALUES (?, ?, ?, ?, ?)
        `).run(randomUUID(), schoolId, hash(institutionToken), new Date(Date.now() + ACTION_TTL_MS).toISOString(), timestamp);
        db.prepare('INSERT INTO school_curricula (schoolId, boardId, createdAt) VALUES (?, ?, ?)')
          .run(schoolId, boardId, timestamp);
        addPlanSubscription(db, userId, 'school-pilot', 'pending', schoolId);
      })();
    } catch (error) {
      if (error instanceof Error && error.message.includes('UNIQUE constraint failed')) {
        res.status(409).json({ error: 'An account already exists for that administrator email.' });
        return;
      }
      throw error;
    }
    try {
      await sendActionEmail(adminEmail.toLowerCase(), 'Verify your StudyOS school administrator email', 'Verify your administrator email. School status remains pending until institutional review is approved.', actionUrl(process.env.APP_BASE_URL || 'http://localhost:3000', 'verifyEmail', token));
      await sendActionEmail(institutionalEmail.toLowerCase(), 'Verify your school institutional email', 'Confirm that this institution email address belongs to the school. School approval still requires a separate review.', actionUrl(process.env.APP_BASE_URL || 'http://localhost:3000', 'verifyInstitution', institutionToken));
    } catch (error) {
      console.error('[StudyOS] School registration email delivery failed.');
      res.status(503).json({ error: error instanceof Error ? error.message : 'Email delivery failed. Configure SMTP and request verification again.' });
      return;
    }
    res.status(202).json({ message: 'Verify the administrator email. School status remains pending until approved by a platform reviewer.' });
  }));

  app.post('/api/auth/email/verify', authRateLimit, anonymousCsrf, (req, res) => {
    const token = req.body?.token;
    if (!stringField(token, 200, 32)) {
      res.status(400).json({ error: 'A valid verification token is required.' });
      return;
    }
    const verification = db.prepare(`
      SELECT id, userId FROM email_verifications
      WHERE tokenHash = ? AND usedAt IS NULL AND expiresAt > ?
    `).get(hash(token), now()) as { id: string; userId: string } | undefined;
    if (!verification) {
      res.status(400).json({ error: 'This verification link is invalid or expired. Request a new one.' });
      return;
    }
    db.transaction(() => {
      db.prepare('UPDATE email_verifications SET usedAt = ? WHERE id = ?').run(now(), verification.id);
      db.prepare('UPDATE users SET emailVerified = 1, updatedAt = ? WHERE id = ?').run(now(), verification.userId);
      audit(db, verification.userId, 'email.verified', 'user', verification.userId);
    })();
    res.json({ verified: true, message: 'Email verified. You can now sign in.' });
  });

  app.post('/api/auth/email/verify-institution', authRateLimit, anonymousCsrf, (req, res) => {
    const token = req.body?.token;
    if (!stringField(token, 200, 32)) {
      res.status(400).json({ error: 'A valid institutional email verification token is required.' });
      return;
    }
    const verification = db.prepare(`
      SELECT id, schoolId FROM institution_email_verifications
      WHERE tokenHash = ? AND usedAt IS NULL AND expiresAt > ?
    `).get(hash(token), now()) as { id: string; schoolId: string } | undefined;
    if (!verification) {
      res.status(400).json({ error: 'This institutional email link is invalid or expired.' });
      return;
    }
    db.transaction(() => {
      const timestamp = now();
      db.prepare('UPDATE institution_email_verifications SET usedAt = ? WHERE id = ?').run(timestamp, verification.id);
      db.prepare('UPDATE school_profiles SET institutionalEmailVerifiedAt = ?, updatedAt = ? WHERE id = ?')
        .run(timestamp, timestamp, verification.schoolId);
      audit(db, null, 'school.institution_email.verified', 'school', verification.schoolId);
    })();
    res.json({ verified: true, message: 'Institutional email confirmed. Human school verification is still pending.' });
  });

  app.post('/api/auth/email/resend', authRateLimit, emailRateLimit, anonymousCsrf, asyncRoute(async (req, res) => {
    const email = req.body?.email;
    if (!validEmail(email)) {
      res.status(400).json({ error: 'A valid email address is required.' });
      return;
    }
    const user = db.prepare('SELECT id, emailVerified FROM users WHERE email = ? COLLATE NOCASE')
      .get(email) as { id: string; emailVerified: number } | undefined;
    if (!user || user.emailVerified) {
      res.status(202).json({ message: 'If that account needs verification, a new link will be sent.' });
      return;
    }
    const token = createActionToken(db, 'email_verifications', user.id, ACTION_TTL_MS);
    try {
      await sendActionEmail(email.toLowerCase(), 'Verify your StudyOS email', 'Verify your email address within one hour.', actionUrl(process.env.APP_BASE_URL || 'http://localhost:3000', 'verifyEmail', token));
    } catch (error) {
      console.error('[StudyOS] Verification email resend failed.');
      res.status(503).json({ error: error instanceof Error ? error.message : 'Email delivery failed.' });
      return;
    }
    res.status(202).json({ message: 'If that account needs verification, a new link will be sent.' });
  }));

  app.post('/api/auth/password/forgot', authRateLimit, emailRateLimit, anonymousCsrf, asyncRoute(async (req, res) => {
    const email = req.body?.email;
    if (!validEmail(email)) {
      res.status(400).json({ error: 'A valid email address is required.' });
      return;
    }
    const user = db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE AND disabled = 0')
      .get(email) as { id: string } | undefined;
    if (user) {
      const token = createActionToken(db, 'password_resets', user.id, ACTION_TTL_MS);
      try {
        await sendActionEmail(email.toLowerCase(), 'Reset your StudyOS password', 'This password reset link expires in one hour.', actionUrl(process.env.APP_BASE_URL || 'http://localhost:3000', 'resetPassword', token));
      } catch (error) {
        console.error('[StudyOS] Password reset email delivery failed.');
        res.status(503).json({ error: error instanceof Error ? error.message : 'Email delivery failed.' });
        return;
      }
    }
    res.status(202).json({ message: 'If an account exists for that address, password reset instructions will be sent.' });
  }));

  app.post('/api/auth/password/reset', authRateLimit, anonymousCsrf, asyncRoute(async (req, res) => {
    const { token, password } = req.body ?? {};
    if (!stringField(token, 200, 32) || !stringField(password, 200, 12)) {
      res.status(400).json({ error: 'A valid reset token and password of at least 12 characters are required.' });
      return;
    }
    const reset = db.prepare(`
      SELECT id, userId FROM password_resets WHERE tokenHash = ? AND usedAt IS NULL AND expiresAt > ?
    `).get(hash(token), now()) as { id: string; userId: string } | undefined;
    if (!reset) {
      res.status(400).json({ error: 'This password reset link is invalid or expired.' });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 12);
    db.transaction(() => {
      const timestamp = now();
      db.prepare('UPDATE users SET passwordHash = ?, updatedAt = ? WHERE id = ?').run(passwordHash, timestamp, reset.userId);
      db.prepare('UPDATE password_resets SET usedAt = ? WHERE id = ?').run(timestamp, reset.id);
      db.prepare('UPDATE sessions SET revokedAt = ? WHERE userId = ? AND revokedAt IS NULL').run(timestamp, reset.userId);
      audit(db, reset.userId, 'password.reset', 'user', reset.userId);
    })();
    res.json({ reset: true, message: 'Password updated. Sign in with your new password.' });
  }));

  app.post('/api/auth/login', authRateLimit, anonymousCsrf, asyncRoute(async (req, res) => {
    const { email, password } = req.body ?? {};
    if (!validEmail(email) || !stringField(password, 200, 1)) {
      res.status(400).json({ error: 'Enter a valid email address and password.' });
      return;
    }
    const user = db.prepare(`
      SELECT id, email, name, role, passwordHash, emailVerified, disabled
      FROM users WHERE email = ? COLLATE NOCASE AND isDemo = 0
    `).get(email) as {
      id: string; email: string; name: string; role: UserRole; passwordHash: string;
      emailVerified: number; disabled: number;
    } | undefined;
    const matches = await bcrypt.compare(password, user?.passwordHash ?? dummyPasswordHash);
    if (!user || !matches || user.disabled) {
      res.status(401).json({ error: 'Email or password is incorrect.' });
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before signing in.' });
      return;
    }
    const csrfToken = req.cookies?.[CSRF_COOKIE];
    if (typeof csrfToken !== 'string') {
      res.status(403).json({ error: 'Refresh the page before signing in.' });
      return;
    }
    const sessionToken = makeToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
    db.prepare(`
      INSERT INTO sessions (id, userId, tokenHash, csrfHash, expiresAt, createdAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), user.id, hash(sessionToken), hash(csrfToken), expiresAt, now());
    res.cookie(SESSION_COOKIE, sessionToken, cookieOptions(req));
    setCsrfCookie(req, res, csrfToken);
    audit(db, user.id, 'auth.login', 'user', user.id);
    const school = ['school_owner', 'school_admin', 'teacher'].includes(user.role) ? activeSchoolForUser(db, user.id) : undefined;
    res.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      school: school ?? null,
      platformAdmin: isPlatformAdmin(user.email),
    });
  }));

  app.post('/api/auth/logout', csrf, (req, res) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (typeof token === 'string') {
      db.prepare('UPDATE sessions SET revokedAt = ? WHERE tokenHash = ? AND revokedAt IS NULL').run(now(), hash(token));
    }
    res.clearCookie(SESSION_COOKIE, cookieOptions(req));
    res.clearCookie(CSRF_COOKIE, { ...cookieOptions(req), httpOnly: false });
    res.json({ loggedOut: true });
  });

  app.get('/api/auth/me', requireUser(db), (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const school = ['school_owner', 'school_admin', 'teacher'].includes(auth.role) ? activeSchoolForUser(db, auth.id) : undefined;
    res.json({ user: auth, school: school ?? null, platformAdmin: isPlatformAdmin(auth.email) });
  });

  app.post('/api/auth/guardian/consent', authRateLimit, anonymousCsrf, (req, res) => {
    const token = req.body?.token;
    if (!stringField(token, 200, 32)) {
      res.status(400).json({ error: 'A valid guardian consent token is required.' });
      return;
    }
    const record = db.prepare(`
      SELECT id, studentUserId, guardianEmail FROM parent_student_consent
      WHERE tokenHash = ? AND consentType = 'guardian' AND consentedAt IS NULL AND expiresAt > ?
    `).get(hash(token), now()) as { id: string; studentUserId: string; guardianEmail: string } | undefined;
    if (!record) {
      res.status(400).json({ error: 'This guardian consent link is invalid or expired.' });
      return;
    }
    db.transaction(() => {
      const timestamp = now();
      db.prepare('UPDATE parent_student_consent SET consentedAt = ? WHERE id = ?').run(timestamp, record.id);
      db.prepare('UPDATE student_profiles SET guardianConsentAt = ?, sharingEnabled = 1, updatedAt = ? WHERE userId = ?')
        .run(timestamp, timestamp, record.studentUserId);
      audit(db, null, 'student.guardian_consent', 'student', record.studentUserId);
    })();
    res.json({ consented: true, message: 'Guardian consent recorded.' });
  });

  app.post('/api/auth/invitations/accept', requireUser(db, ['student', 'teacher']), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const token = req.body?.token;
    if (!stringField(token, 200, 32)) {
      res.status(400).json({ error: 'A valid invitation token is required.' });
      return;
    }
    const invitation = db.prepare(`
      SELECT * FROM invitations
      WHERE tokenHash = ? AND acceptedAt IS NULL AND revokedAt IS NULL AND expiresAt > ?
    `).get(hash(token), now()) as {
      id: string; type: string; inviterUserId: string; inviteeEmail: string;
      schoolId: string | null; classId: string | null; role: string | null;
    } | undefined;
    if (!invitation || invitation.inviteeEmail.toLowerCase() !== auth.email.toLowerCase()) {
      res.status(404).json({ error: 'Invitation not found, expired, or addressed to another account.' });
      return;
    }
    const student = db.prepare('SELECT ageBand, guardianConsentAt FROM student_profiles WHERE userId = ?')
      .get(auth.id) as { ageBand: string; guardianConsentAt: string | null } | undefined;
    if (['parent_student', 'class_student'].includes(invitation.type) &&
        (auth.role !== 'student' || !student)) {
      res.status(403).json({ error: 'This invitation must be accepted by an account with a student profile.' });
      return;
    }
    if ((invitation.type === 'parent_student' || invitation.type === 'class_student') &&
        student && student.ageBand !== '18_plus' && !student.guardianConsentAt) {
      res.status(403).json({ error: 'Guardian consent must be recorded before this student link or enrollment can be accepted.' });
      return;
    }
    if (invitation.type === 'school_staff' || invitation.type === 'class_student') {
      const schoolId = invitation.schoolId;
      const school = schoolId ? db.prepare('SELECT verificationStatus FROM school_profiles WHERE id = ?')
        .get(schoolId) as { verificationStatus: string } | undefined : undefined;
      if (!school || school.verificationStatus !== 'approved') {
        res.status(403).json({ error: 'The school must be approved before this invitation can be accepted.' });
        return;
      }
      const plan = activePlan(db, invitation.inviterUserId, schoolId ?? undefined);
      if (invitation.type === 'school_staff') {
        const teacherLimit = planLimit(plan, 'teachers');
        const teacherCount = (db.prepare(`
          SELECT COUNT(*) AS count FROM school_staff WHERE schoolId = ? AND role = 'teacher' AND status = 'active'
        `).get(schoolId) as { count: number }).count;
        if (!plan || (invitation.role === 'teacher' && teacherCount >= teacherLimit)) {
          res.status(403).json({ error: 'The school plan no longer allows additional teacher accounts.' });
          return;
        }
      } else {
        const classRow = invitation.classId ? db.prepare('SELECT id FROM classes WHERE id = ? AND schoolId = ?')
          .get(invitation.classId, schoolId) : undefined;
        const studentLimit = planLimit(plan, 'students');
        const studentCount = (db.prepare(`
          SELECT COUNT(DISTINCT ce.studentUserId) AS count FROM class_enrollments ce
          JOIN classes c ON c.id = ce.classId WHERE c.schoolId = ? AND ce.status = 'active'
        `).get(schoolId) as { count: number }).count;
        const alreadyEnrolled = (db.prepare(`
          SELECT 1 FROM class_enrollments ce JOIN classes c ON c.id = ce.classId
          WHERE c.schoolId = ? AND ce.studentUserId = ? AND ce.status = 'active'
        `).get(schoolId, auth.id));
        if (!classRow || !plan || (!alreadyEnrolled && studentCount >= studentLimit)) {
          res.status(403).json({ error: 'The class or school plan no longer allows this student enrollment.' });
          return;
        }
      }
    }
    db.transaction(() => {
      const timestamp = now();
      if (invitation.type === 'parent_student') {
        db.prepare(`
          INSERT INTO parent_student_links (id, parentUserId, studentUserId, status, parentConsentAt, studentConsentAt, createdAt, updatedAt)
          VALUES (?, ?, ?, 'active', ?, ?, ?, ?)
          ON CONFLICT(parentUserId, studentUserId) DO UPDATE SET
            status = 'active', studentConsentAt = excluded.studentConsentAt, updatedAt = excluded.updatedAt
        `).run(randomUUID(), invitation.inviterUserId, auth.id, timestamp, timestamp, timestamp, timestamp);
      } else if (invitation.type === 'school_staff' && invitation.schoolId) {
        const role = invitation.role === 'administrator' ? 'administrator' : 'teacher';
        db.prepare(`
          INSERT INTO school_staff (id, schoolId, userId, role, status, createdAt)
          VALUES (?, ?, ?, ?, 'active', ?)
          ON CONFLICT(schoolId, userId) DO UPDATE SET role = excluded.role, status = 'active'
        `).run(randomUUID(), invitation.schoolId, auth.id, role, timestamp);
        db.prepare("UPDATE users SET role = ? WHERE id = ? AND role = 'student'").run(role === 'teacher' ? 'teacher' : 'school_admin', auth.id);
        if (invitation.classId && role === 'teacher') {
          db.prepare('INSERT OR IGNORE INTO teacher_class_access (teacherUserId, classId, createdAt) VALUES (?, ?, ?)')
            .run(auth.id, invitation.classId, timestamp);
        }
      } else if (invitation.type === 'class_student' && invitation.classId) {
        db.prepare(`
          INSERT INTO class_enrollments (id, classId, studentUserId, status, createdAt)
          VALUES (?, ?, ?, 'active', ?)
          ON CONFLICT(classId, studentUserId) DO UPDATE SET status = 'active'
        `).run(randomUUID(), invitation.classId, auth.id, timestamp);
      }
      db.prepare('UPDATE invitations SET acceptedAt = ? WHERE id = ?').run(timestamp, invitation.id);
      db.prepare(`
        INSERT INTO notifications (id, userId, type, title, message, createdAt)
        VALUES (?, ?, 'invitation.accepted', 'Invitation accepted', 'An invited account accepted an invitation.', ?)
      `).run(randomUUID(), invitation.inviterUserId, timestamp);
      audit(db, auth.id, 'invitation.accepted', 'invitation', invitation.id, invitation.schoolId ?? undefined);
    })();
    res.json({ accepted: true });
  });

  app.get('/api/curricula', (req, res) => {
    const countryCode = typeof req.query.countryCode === 'string' ? req.query.countryCode.toUpperCase() : undefined;
    const rows = db.prepare(`
      SELECT b.id AS boardId, b.countryCode, b.name AS boardName, b.educationSystem, b.sourceUrl AS boardSourceUrl,
        c.id AS curriculumId, c.name AS curriculumName, c.academicStructure,
        v.id AS versionId, v.version, v.academicYear, v.sourceUrl, v.completeness,
        (SELECT COUNT(*) FROM curriculum_subjects cs WHERE cs.versionId = v.id) AS subjectCount
      FROM curriculum_boards b
      JOIN curricula c ON c.boardId = b.id AND c.active = 1
      JOIN curriculum_versions v ON v.curriculumId = c.id
      WHERE b.active = 1 AND (? IS NULL OR b.countryCode = ? OR b.countryCode = 'ZZ')
      ORDER BY b.countryCode, b.name, c.name, v.academicYear DESC
    `).all(countryCode ?? null, countryCode ?? null);
    res.json({
      curricula: rows,
      notice: 'Catalogue entries marked metadata_only do not include a verified subject or topic map. Do not treat them as a complete syllabus.',
    });
  });

  app.get('/api/curricula/:versionId', (req, res) => {
    const version = db.prepare(`
      SELECT v.id AS versionId, v.version, v.academicYear, v.validFrom, v.validTo, v.sourceUrl, v.completeness,
        c.id AS curriculumId, c.name AS curriculumName, c.academicStructure,
        b.id AS boardId, b.name AS boardName, b.countryCode, b.sourceUrl AS boardSourceUrl
      FROM curriculum_versions v JOIN curricula c ON c.id = v.curriculumId
      JOIN curriculum_boards b ON b.id = c.boardId WHERE v.id = ?
    `).get(req.params.versionId);
    if (!version) {
      res.status(404).json({ error: 'Curriculum version not found.' });
      return;
    }
    const subjects = db.prepare(`
      SELECT id, code, name, grade, level, sourceUrl, completeness
      FROM curriculum_subjects WHERE versionId = ? ORDER BY grade, name
    `).all(req.params.versionId);
    res.json({ version, subjects });
  });

  app.put('/api/student/curriculum', requireUser(db, ['student']), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const { versionId, grade, subjectIds } = req.body ?? {};
    if (!stringField(versionId, 120) || !stringField(grade, 50) || !Array.isArray(subjectIds) ||
        subjectIds.length > 30 || subjectIds.some((id: unknown) => !stringField(id, 120))) {
      res.status(400).json({ error: 'Select a curriculum version, grade, and valid subject list.' });
      return;
    }
    const version = db.prepare(`
      SELECT v.id, b.id AS boardId FROM curriculum_versions v
      JOIN curricula c ON c.id = v.curriculumId JOIN curriculum_boards b ON b.id = c.boardId
      WHERE v.id = ?
    `).get(versionId) as { id: string; boardId: string } | undefined;
    if (!version) {
      res.status(404).json({ error: 'Curriculum version not found.' });
      return;
    }
    const plan = activePlan(db, auth.id);
    const features = plan ? JSON.parse(plan.featuresJson) as Record<string, unknown> : {};
    if (!plan || (version.boardId !== 'board-cbse-in' && features.premiumCurricula !== true)) {
      res.status(403).json({ error: 'This curriculum requires an active plan that includes premium curriculum access.' });
      return;
    }
    const validIds = subjectIds.length
      ? new Set((db.prepare(`SELECT id FROM curriculum_subjects WHERE versionId = ? AND grade = ?`)
        .all(versionId, grade.trim()) as { id: string }[]).map((row) => row.id))
      : new Set<string>();
    if (subjectIds.some((id: string) => !validIds.has(id))) {
      res.status(400).json({ error: 'A selected subject does not belong to this curriculum version and grade.' });
      return;
    }
    db.prepare(`
      INSERT INTO student_curriculum_selections (studentUserId, versionId, grade, subjectIds, updatedAt)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(studentUserId) DO UPDATE SET
        versionId = excluded.versionId, grade = excluded.grade,
        subjectIds = excluded.subjectIds, updatedAt = excluded.updatedAt
    `).run(auth.id, versionId, grade.trim(), JSON.stringify(subjectIds), now());
    audit(db, auth.id, 'curriculum.selected', 'curriculum_version', versionId);
    res.json({ saved: true });
  });

  app.get('/api/student/curriculum', requireUser(db, ['student']), (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const selection = db.prepare(`
      SELECT s.studentUserId, s.grade, s.subjectIds, s.updatedAt,
        v.id AS versionId, v.version, v.academicYear, v.completeness,
        c.name AS curriculumName, b.name AS boardName, b.countryCode, v.sourceUrl
      FROM student_curriculum_selections s JOIN curriculum_versions v ON v.id = s.versionId
      JOIN curricula c ON c.id = v.curriculumId JOIN curriculum_boards b ON b.id = c.boardId
      WHERE s.studentUserId = ?
    `).get(auth.id) as ({ subjectIds: string } & Record<string, unknown>) | undefined;
    if (!selection) {
      res.json({ selection: null });
      return;
    }
    const subjectIds = JSON.parse(selection.subjectIds) as string[];
    const subjects = subjectIds.length
      ? db.prepare(`SELECT id, name, grade, sourceUrl, completeness FROM curriculum_subjects WHERE id IN (${subjectIds.map(() => '?').join(',')})`).all(...subjectIds)
      : [];
    res.json({ selection: { ...selection, subjectIds, subjects } });
  });

  app.post('/api/admin/curriculum/boards', requireUser(db), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    if (!isPlatformAdmin(auth.email)) {
      res.status(403).json({ error: 'Platform administrator permission is required.' });
      return;
    }
    const { id, countryCode, name, educationSystem, sourceUrl } = req.body ?? {};
    if (!stringField(id, 120) || !/^[A-Z]{2}$/.test(countryCode) || !stringField(name, 200) ||
        !stringField(educationSystem, 80) || (sourceUrl !== null && sourceUrl !== undefined && !/^https:\/\//i.test(sourceUrl))) {
      res.status(400).json({ error: 'Provide a board ID, ISO alpha-2 country code, name, system, and optional HTTPS source URL.' });
      return;
    }
    const timestamp = now();
    db.prepare(`
      INSERT INTO curriculum_boards (id, countryCode, name, educationSystem, sourceUrl, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id.trim(), countryCode, name.trim(), educationSystem.trim(), sourceUrl ?? null, timestamp, timestamp);
    audit(db, auth.id, 'curriculum.board.created', 'curriculum_board', id.trim());
    res.status(201).json({ created: true });
  });

  app.post('/api/admin/curriculum/versions', requireUser(db), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    if (!isPlatformAdmin(auth.email)) {
      res.status(403).json({ error: 'Platform administrator permission is required.' });
      return;
    }
    const { id, boardId, name, academicStructure, version, academicYear, sourceUrl } = req.body ?? {};
    if (!stringField(id, 120) || !stringField(boardId, 120) || !stringField(name, 200) ||
        !stringField(academicStructure, 300) || !stringField(version, 80) || !stringField(academicYear, 40) ||
        !stringField(sourceUrl, 500) || !/^https:\/\//i.test(sourceUrl)) {
      res.status(400).json({ error: 'Provide a curriculum and version with an academic year and official HTTPS source URL.' });
      return;
    }
    const timestamp = now();
    const curriculumId = `curriculum-${id.trim()}`;
    db.transaction(() => {
      db.prepare(`
        INSERT INTO curricula (id, boardId, name, academicStructure, sourceUrl, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(curriculumId, boardId, name.trim(), academicStructure.trim(), sourceUrl, timestamp, timestamp);
      db.prepare(`
        INSERT INTO curriculum_versions (id, curriculumId, version, academicYear, sourceUrl, completeness, createdAt)
        VALUES (?, ?, ?, ?, ?, 'incomplete', ?)
      `).run(id.trim(), curriculumId, version.trim(), academicYear.trim(), sourceUrl, timestamp);
    })();
    audit(db, auth.id, 'curriculum.version.created', 'curriculum_version', id.trim());
    res.status(201).json({ created: true, completeness: 'incomplete' });
  });

  app.post('/api/admin/curriculum/subjects', requireUser(db), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    if (!isPlatformAdmin(auth.email)) {
      res.status(403).json({ error: 'Platform administrator permission is required.' });
      return;
    }
    const { id, versionId, code, name, grade, level, sourceUrl } = req.body ?? {};
    if (!stringField(id, 120) || !stringField(versionId, 120) || !stringField(name, 160) ||
        !stringField(grade, 50) || (level !== undefined && !stringField(level, 80)) ||
        !stringField(sourceUrl, 500) || !/^https:\/\//i.test(sourceUrl)) {
      res.status(400).json({ error: 'Subject entries require a source-backed name, grade, and HTTPS source URL.' });
      return;
    }
    db.prepare(`
      INSERT INTO curriculum_subjects (id, versionId, code, name, grade, level, sourceUrl, completeness, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'incomplete', ?)
    `).run(id.trim(), versionId, typeof code === 'string' ? code.trim() : null, name.trim(), grade.trim(),
      typeof level === 'string' ? level.trim() : null, sourceUrl, now());
    audit(db, auth.id, 'curriculum.subject.created', 'curriculum_subject', id.trim());
    res.status(201).json({ created: true, completeness: 'incomplete' });
  });

  app.post('/api/admin/curriculum/topics', requireUser(db), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    if (!isPlatformAdmin(auth.email)) {
      res.status(403).json({ error: 'Platform administrator permission is required.' });
      return;
    }
    const { id, subjectId, code, title, learningObjective, sourceUrl } = req.body ?? {};
    if (!stringField(id, 120) || !stringField(subjectId, 120) || !stringField(title, 200) ||
        !stringField(learningObjective, 2000) || !stringField(sourceUrl, 500) || !/^https:\/\//i.test(sourceUrl)) {
      res.status(400).json({ error: 'Topic mappings require a sourced title, explicit learning objective, and HTTPS source URL.' });
      return;
    }
    db.transaction(() => {
      db.prepare(`
        INSERT INTO curriculum_topics (id, subjectId, code, title, learningObjective, sourceUrl, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id.trim(), subjectId, typeof code === 'string' ? code.trim() : null, title.trim(), learningObjective.trim(), sourceUrl, now());
      db.prepare(`
        UPDATE curriculum_subjects SET completeness = 'mapped' WHERE id = ?
      `).run(subjectId);
      db.prepare(`
        UPDATE curriculum_versions SET completeness = 'mapped'
        WHERE id = (SELECT versionId FROM curriculum_subjects WHERE id = ?)
          AND NOT EXISTS (
            SELECT 1 FROM curriculum_subjects cs
            WHERE cs.versionId = curriculum_versions.id AND cs.completeness != 'mapped'
          )
      `).run(subjectId);
    })();
    audit(db, auth.id, 'curriculum.topic.created', 'curriculum_topic', id.trim());
    res.status(201).json({ created: true });
  });

  const parentAuth = requireUser(db, ['parent']);
  app.post('/api/parents/me/invitations', parentAuth, csrf, asyncRoute(async (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const studentEmail = req.body?.studentEmail;
    if (!validEmail(studentEmail)) {
      res.status(400).json({ error: 'Enter the student account email address.' });
      return;
    }
    const plan = activePlan(db, auth.id);
    const childLimit = planLimit(plan, 'children');
    const currentChildren = (db.prepare(`
      SELECT COUNT(DISTINCT studentUserId) AS count FROM parent_student_links
      WHERE parentUserId = ? AND status IN ('active', 'pending')
    `).get(auth.id) as { count: number }).count;
    const outstandingInvitations = (db.prepare(`
      SELECT COUNT(*) AS count FROM invitations
      WHERE inviterUserId = ? AND type = 'parent_student' AND acceptedAt IS NULL
        AND revokedAt IS NULL AND expiresAt > ?
    `).get(auth.id, now()) as { count: number }).count;
    if (!plan || currentChildren + outstandingInvitations >= childLimit) {
      res.status(403).json({ error: 'Your active parent plan has reached its linked-child limit.' });
      return;
    }
    const student = db.prepare(`
      SELECT u.id, u.email, sp.sharingEnabled, sp.guardianConsentAt
      FROM users u JOIN student_profiles sp ON sp.userId = u.id
      WHERE u.email = ? COLLATE NOCASE AND u.role = 'student' AND u.disabled = 0
    `).get(studentEmail) as { id: string; email: string; sharingEnabled: number; guardianConsentAt: string | null } | undefined;
    if (!student) {
      res.status(404).json({ error: 'No eligible student account was found for that email.' });
      return;
    }
    if (!student.sharingEnabled) {
      res.status(403).json({ error: 'The student has not enabled parent progress sharing.' });
      return;
    }
    if (db.prepare(`
      SELECT 1 FROM parent_student_links WHERE parentUserId = ? AND studentUserId = ? AND status = 'active'
      UNION ALL
      SELECT 1 FROM invitations WHERE inviterUserId = ? AND inviteeEmail = ? AND type = 'parent_student'
        AND acceptedAt IS NULL AND revokedAt IS NULL AND expiresAt > ? LIMIT 1
    `).get(auth.id, student.id, auth.id, student.email, now())) {
      res.status(409).json({ error: 'A link or invitation already exists for this student.' });
      return;
    }
    const token = makeToken();
    const timestamp = now();
    db.prepare(`
      INSERT INTO invitations (id, type, inviterUserId, inviteeEmail, tokenHash, expiresAt, createdAt)
      VALUES (?, 'parent_student', ?, ?, ?, ?, ?)
    `).run(randomUUID(), auth.id, student.email, hash(token), new Date(Date.now() + 7 * ACTION_TTL_MS).toISOString(), timestamp);
    try {
      await sendActionEmail(student.email, 'A parent requested StudyOS progress access', 'Review and accept this request while signed in to StudyOS. Your guardian must have completed any required consent.', actionUrl(process.env.APP_BASE_URL || 'http://localhost:3000', 'acceptInvitation', token));
    } catch (error) {
      console.error('[StudyOS] Parent linking invitation email failed.');
      res.status(503).json({ error: error instanceof Error ? error.message : 'Invitation email could not be sent.' });
      return;
    }
    audit(db, auth.id, 'parent.link.invited', 'student', student.id);
    res.status(202).json({ message: 'A secure consent invitation has been sent to the student.' });
  }));

  app.get('/api/parents/me/children', parentAuth, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const children = db.prepare(`
      SELECT u.id, u.name, u.email, l.studentConsentAt, l.createdAt AS linkedAt,
        scs.grade, cv.academicYear, c.name AS curriculum, b.name AS board
      FROM parent_student_links l JOIN users u ON u.id = l.studentUserId
      JOIN student_profiles sp ON sp.userId = u.id AND sp.sharingEnabled = 1
      LEFT JOIN student_curriculum_selections scs ON scs.studentUserId = u.id
      LEFT JOIN curriculum_versions cv ON cv.id = scs.versionId
      LEFT JOIN curricula c ON c.id = cv.curriculumId
      LEFT JOIN curriculum_boards b ON b.id = c.boardId
      WHERE l.parentUserId = ? AND l.status = 'active'
      ORDER BY u.name
    `).all(auth.id);
    res.json({ children });
  });

  app.get('/api/parents/me/children/:studentId/progress', parentAuth, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const link = db.prepare(`
      SELECT 1 FROM parent_student_links l JOIN student_profiles sp ON sp.userId = l.studentUserId
      WHERE l.parentUserId = ? AND l.studentUserId = ? AND l.status = 'active' AND sp.sharingEnabled = 1
    `).get(auth.id, req.params.studentId);
    if (!link) {
      res.status(404).json({ error: 'Student not found or progress sharing is not enabled.' });
      return;
    }
    const progress = db.prepare(`
      SELECT p.id, p.activityType, p.status, p.score, p.durationSeconds, p.metadata, p.createdAt,
        cs.name AS subject, ct.title AS topic
      FROM learning_progress p
      LEFT JOIN curriculum_subjects cs ON cs.id = p.curriculumSubjectId
      LEFT JOIN curriculum_topics ct ON ct.id = p.topicId
      WHERE p.studentUserId = ? ORDER BY p.createdAt DESC LIMIT 200
    `).all(req.params.studentId);
    const assessments = db.prepare(`
      SELECT id, title, assessmentType, score, maximumScore, completedAt, metadata
      FROM assessments WHERE studentUserId = ? ORDER BY completedAt DESC LIMIT 100
    `).all(req.params.studentId);
    res.json({ progress, assessments });
  });

  app.post('/api/parents/me/children/:studentId/reports', parentAuth, csrf, asyncRoute(async (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const plan = activePlan(db, auth.id);
    const features = plan ? JSON.parse(plan.featuresJson) as Record<string, unknown> : {};
    if (!plan || features.reports !== true) {
      res.status(403).json({ error: 'Progress reports require an active parent plan that includes reports.' });
      return;
    }
    const link = db.prepare(`
      SELECT 1 FROM parent_student_links l JOIN student_profiles sp ON sp.userId = l.studentUserId
      WHERE l.parentUserId = ? AND l.studentUserId = ? AND l.status = 'active' AND sp.sharingEnabled = 1
    `).get(auth.id, req.params.studentId);
    if (!link) {
      res.status(404).json({ error: 'Student not found or progress sharing is not enabled.' });
      return;
    }
    const progress = db.prepare(`
      SELECT activityType, status, score, createdAt FROM learning_progress
      WHERE studentUserId = ? ORDER BY createdAt DESC LIMIT 100
    `).all(req.params.studentId);
    const assessments = db.prepare(`
      SELECT title, assessmentType, score, maximumScore, completedAt FROM assessments
      WHERE studentUserId = ? ORDER BY completedAt DESC LIMIT 50
    `).all(req.params.studentId);
    if (progress.length === 0 && assessments.length === 0) {
      res.status(409).json({ error: 'There is not enough recorded learning activity to generate a progress report.' });
      return;
    }
    let reportText: string;
    try {
      const report = await generateAiContent(`Generate a factual, supportive parent progress summary using only this recorded activity. Do not invent grades, causes, or recommendations unsupported by the records. Note missing data explicitly.\n\nACTIVITY:\n${JSON.stringify({ progress, assessments })}`);
      if (!report.text?.trim()) throw new Error('The configured AI provider returned an empty report.');
      reportText = report.text.trim();
    } catch (error) {
      res.status(503).json({ error: error instanceof Error ? error.message : 'The configured AI service could not generate a report.' });
      return;
    }
    const id = randomUUID();
    db.prepare(`
      INSERT INTO ai_reports (id, studentUserId, requestedByUserId, reportType, content, createdAt)
      VALUES (?, ?, ?, 'parent_progress', ?, ?)
    `).run(id, req.params.studentId, auth.id, reportText, now());
    audit(db, auth.id, 'progress.report.generated', 'ai_report', id);
    res.status(201).json({ id, content: reportText });
  }));

  app.patch('/api/student/me/sharing', requireUser(db, ['student']), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const enabled = req.body?.enabled;
    if (typeof enabled !== 'boolean') {
      res.status(400).json({ error: 'Sharing permission must be true or false.' });
      return;
    }
    const profile = db.prepare('SELECT ageBand, guardianConsentAt FROM student_profiles WHERE userId = ?')
      .get(auth.id) as { ageBand: string; guardianConsentAt: string | null } | undefined;
    if (!profile) {
      res.status(404).json({ error: 'Student profile not found.' });
      return;
    }
    if (profile.ageBand !== '18_plus' && !profile.guardianConsentAt && enabled) {
      res.status(403).json({ error: 'Guardian consent is required before progress sharing can be enabled.' });
      return;
    }
    db.prepare('UPDATE student_profiles SET sharingEnabled = ?, updatedAt = ? WHERE userId = ?')
      .run(enabled ? 1 : 0, now(), auth.id);
    db.prepare(`
      UPDATE parent_student_links SET status = ?, updatedAt = ?
      WHERE studentUserId = ? AND status IN ('active', 'revoked')
    `).run(enabled ? 'active' : 'revoked', now(), auth.id);
    audit(db, auth.id, enabled ? 'student.sharing.enabled' : 'student.sharing.disabled', 'student', auth.id);
    res.json({ sharingEnabled: enabled });
  });

  app.post('/api/students/me/progress', requireUser(db, ['student']), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const { activityType, status, score, durationSeconds, curriculumSubjectId, topicId, metadata } = req.body ?? {};
    if (!stringField(activityType, 80) || !['started', 'completed'].includes(status) ||
        (score !== undefined && (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100)) ||
        (durationSeconds !== undefined && (!Number.isInteger(durationSeconds) || durationSeconds < 0 || durationSeconds > 86400)) ||
        (metadata !== undefined && !isRecord(metadata))) {
      res.status(400).json({ error: 'Activity progress contains invalid values.' });
      return;
    }
    const selection = db.prepare('SELECT versionId, subjectIds FROM student_curriculum_selections WHERE studentUserId = ?')
      .get(auth.id) as { versionId: string; subjectIds: string } | undefined;
    if (curriculumSubjectId && (!selection || !(JSON.parse(selection.subjectIds) as string[]).includes(curriculumSubjectId))) {
      res.status(400).json({ error: 'Progress subject is not part of the selected curriculum.' });
      return;
    }
    if (topicId) {
      const topic = db.prepare(`
        SELECT ct.id FROM curriculum_topics ct JOIN curriculum_subjects cs ON cs.id = ct.subjectId
        WHERE ct.id = ? AND cs.versionId = ?
      `).get(topicId, selection?.versionId);
      if (!topic) {
        res.status(400).json({ error: 'Progress topic is not part of the selected curriculum.' });
        return;
      }
    }
    const id = randomUUID();
    db.prepare(`
      INSERT INTO learning_progress (
        id, studentUserId, curriculumSubjectId, topicId, activityType, status, score,
        durationSeconds, metadata, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, auth.id, curriculumSubjectId ?? null, topicId ?? null, activityType.trim(), status,
      score ?? null, durationSeconds ?? null, JSON.stringify(metadata ?? {}), now());
    res.status(201).json({ id });
  });

  app.post('/api/students/me/assessments', requireUser(db, ['student']), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const { title, assessmentType, score, maximumScore, durationSeconds, metadata } = req.body ?? {};
    if (!stringField(title, 200) || !['quiz', 'test', 'practice'].includes(assessmentType) ||
        typeof score !== 'number' || !Number.isFinite(score) || score < 0 ||
        typeof maximumScore !== 'number' || !Number.isFinite(maximumScore) || maximumScore <= 0 || score > maximumScore ||
        (durationSeconds !== undefined && (!Number.isInteger(durationSeconds) || durationSeconds < 0 || durationSeconds > 86400)) ||
        (metadata !== undefined && (!isRecord(metadata) || JSON.stringify(metadata).length > 2000))) {
      res.status(400).json({ error: 'Assessment details are invalid.' });
      return;
    }
    const assessmentId = randomUUID();
    const timestamp = now();
    db.transaction(() => {
      db.prepare(`
        INSERT INTO assessments (id, studentUserId, title, assessmentType, score, maximumScore, completedAt, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(assessmentId, auth.id, title.trim(), assessmentType, score, maximumScore, timestamp, JSON.stringify(metadata ?? {}));
      db.prepare(`
        INSERT INTO learning_progress
          (id, studentUserId, activityType, status, score, durationSeconds, metadata, createdAt)
        VALUES (?, ?, ?, 'completed', ?, ?, ?, ?)
      `).run(randomUUID(), auth.id, assessmentType, Math.round((score / maximumScore) * 100),
        durationSeconds ?? null, JSON.stringify(metadata ?? {}), timestamp);
      audit(db, auth.id, 'assessment.completed', 'assessment', assessmentId);
    })();
    res.status(201).json({ id: assessmentId, saved: true });
  });

  app.get('/api/schools/me', requireUser(db, ['school_owner', 'school_admin', 'teacher']), (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const school = activeSchoolForUser(db, auth.id);
    if (!school) {
      res.status(404).json({ error: 'School membership not found.' });
      return;
    }
    const profile = db.prepare(`
      SELECT id, schoolName, countryCode, address, institutionalEmail, website,
        institutionalEmailVerifiedAt, registrationDetails, verificationStatus, createdAt, updatedAt
      FROM school_profiles WHERE id = ?
    `).get(school.id);
    res.json({
      school: profile,
      role: school.role,
      counts: {
        classes: (db.prepare('SELECT COUNT(*) AS count FROM classes WHERE schoolId = ?').get(school.id) as { count: number }).count,
        students: (db.prepare(`
          SELECT COUNT(DISTINCT ce.studentUserId) AS count FROM class_enrollments ce
          JOIN classes c ON c.id = ce.classId WHERE c.schoolId = ? AND ce.status = 'active'
        `).get(school.id) as { count: number }).count,
        staff: (db.prepare("SELECT COUNT(*) AS count FROM school_staff WHERE schoolId = ? AND status = 'active'").get(school.id) as { count: number }).count,
      },
    });
  });

  app.post('/api/schools/me/institution-email/resend', requireUser(db, ['school_owner']), csrf, asyncRoute(async (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const school = activeSchoolForUser(db, auth.id);
    if (!school || school.role !== 'owner') {
      res.status(404).json({ error: 'School owner account not found.' });
      return;
    }
    const profile = db.prepare(`
      SELECT institutionalEmail, institutionalEmailVerifiedAt FROM school_profiles WHERE id = ?
    `).get(school.id) as { institutionalEmail: string; institutionalEmailVerifiedAt: string | null };
    if (profile.institutionalEmailVerifiedAt) {
      res.status(409).json({ error: 'The institutional email is already verified.' });
      return;
    }
    const token = makeToken();
    const timestamp = now();
    db.prepare(`
      INSERT INTO institution_email_verifications (id, schoolId, tokenHash, expiresAt, createdAt)
      VALUES (?, ?, ?, ?, ?)
    `).run(randomUUID(), school.id, hash(token), new Date(Date.now() + ACTION_TTL_MS).toISOString(), timestamp);
    try {
      await sendActionEmail(profile.institutionalEmail, 'Verify your school institutional email', 'Confirm that this institution email address belongs to your school. School approval still requires a separate review.', actionUrl(process.env.APP_BASE_URL || 'http://localhost:3000', 'verifyInstitution', token));
    } catch (error) {
      console.error('[StudyOS] Institutional email verification resend failed.');
      res.status(503).json({ error: error instanceof Error ? error.message : 'Institutional email could not be sent.' });
      return;
    }
    res.status(202).json({ message: 'A new institutional email verification link has been sent.' });
  }));

  app.post('/api/schools/me/verification', requireUser(db, ['school_owner']), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const school = activeSchoolForUser(db, auth.id);
    const { institutionId, evidenceDescription } = req.body ?? {};
    if (!school || school.role !== 'owner') {
      res.status(404).json({ error: 'School owner account not found.' });
      return;
    }
    if (!stringField(institutionId, 120, 4) || !stringField(evidenceDescription, 2000, 20)) {
      res.status(400).json({ error: 'Provide the institution registration identifier and a description of supporting evidence.' });
      return;
    }
    const schoolRecord = db.prepare(`
      SELECT institutionalEmailVerifiedAt, verificationStatus FROM school_profiles WHERE id = ?
    `).get(school.id) as { institutionalEmailVerifiedAt: string | null; verificationStatus: string };
    if (!schoolRecord.institutionalEmailVerifiedAt) {
      res.status(403).json({ error: 'Verify the institutional email before submitting school evidence.' });
      return;
    }
    if (schoolRecord.verificationStatus === 'approved') {
      res.status(409).json({ error: 'This school is already approved.' });
      return;
    }
    db.transaction(() => {
      const timestamp = now();
      db.prepare(`
        INSERT INTO verification_records
          (id, schoolId, submittedByUserId, institutionId, evidenceDescription, status, createdAt)
        VALUES (?, ?, ?, ?, ?, 'pending', ?)
      `).run(randomUUID(), school.id, auth.id, institutionId.trim(), evidenceDescription.trim(), timestamp);
      db.prepare('UPDATE school_profiles SET verificationStatus = ?, updatedAt = ? WHERE id = ?')
        .run('pending', timestamp, school.id);
      audit(db, auth.id, 'school.verification.submitted', 'school', school.id, school.id);
    })();
    res.status(202).json({ status: 'pending', message: 'Evidence submitted for human review.' });
  });

  app.post('/api/schools/me/classes', requireUser(db, ['school_owner', 'school_admin']), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const school = activeSchoolForUser(db, auth.id);
    if (!school || school.verificationStatus !== 'approved') {
      res.status(403).json({ error: 'An approved school account is required to manage classes.' });
      return;
    }
    const { name, section, gradeLevel, versionId } = req.body ?? {};
    if (!stringField(name, 120) || !stringField(gradeLevel, 50) ||
        (section !== undefined && !stringField(section, 40)) ||
        (versionId !== undefined && !stringField(versionId, 120))) {
      res.status(400).json({ error: 'Provide a class name and grade; section and curriculum version are optional.' });
      return;
    }
    if (versionId && !db.prepare('SELECT id FROM curriculum_versions WHERE id = ?').get(versionId)) {
      res.status(400).json({ error: 'Select an available curriculum version.' });
      return;
    }
    if (versionId && !db.prepare(`
      SELECT 1 FROM curriculum_versions v
      JOIN curricula c ON c.id = v.curriculumId
      JOIN school_curricula sc ON sc.boardId = c.boardId
      WHERE v.id = ? AND sc.schoolId = ?
    `).get(versionId, school.id)) {
      res.status(400).json({ error: 'The curriculum version must belong to a board selected by this school.' });
      return;
    }
    const plan = activePlan(db, auth.id, school.id);
    const classLimit = planLimit(plan, 'classes');
    const classCount = (db.prepare('SELECT COUNT(*) AS count FROM classes WHERE schoolId = ?')
      .get(school.id) as { count: number }).count;
    if (!plan || classCount >= classLimit) {
      res.status(403).json({ error: 'Your active school plan has reached its class limit.' });
      return;
    }
    const id = randomUUID();
    const timestamp = now();
    db.prepare(`
      INSERT INTO classes (id, schoolId, name, section, gradeLevel, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, school.id, name.trim(), section?.trim() ?? null, gradeLevel.trim(), timestamp, timestamp);
    if (versionId) {
      db.prepare(`
        CREATE TABLE IF NOT EXISTS class_curricula (
          classId TEXT PRIMARY KEY REFERENCES classes(id) ON DELETE CASCADE,
          versionId TEXT NOT NULL REFERENCES curriculum_versions(id),
          updatedAt TEXT NOT NULL
        )
      `).run();
      db.prepare('INSERT INTO class_curricula (classId, versionId, updatedAt) VALUES (?, ?, ?)')
        .run(id, versionId, timestamp);
    }
    audit(db, auth.id, 'school.class.created', 'class', id, school.id);
    res.status(201).json({ id, name: name.trim(), section: section ?? null, gradeLevel: gradeLevel.trim() });
  });

  app.get('/api/schools/me/classes', requireUser(db, ['school_owner', 'school_admin', 'teacher']), (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const school = activeSchoolForUser(db, auth.id);
    if (!school) {
      res.status(404).json({ error: 'School membership not found.' });
      return;
    }
    const isManager = school.role === 'owner' || school.role === 'administrator';
    const classes = db.prepare(`
      SELECT c.id, c.name, c.section, c.gradeLevel, cc.versionId,
        (SELECT COUNT(*) FROM class_enrollments e WHERE e.classId = c.id AND e.status = 'active') AS studentCount
      FROM classes c LEFT JOIN class_curricula cc ON cc.classId = c.id
      WHERE c.schoolId = ? AND (? = 1 OR EXISTS (
        SELECT 1 FROM teacher_class_access tca WHERE tca.classId = c.id AND tca.teacherUserId = ?
      )) ORDER BY c.name
    `).all(school.id, isManager ? 1 : 0, auth.id);
    res.json({ classes, verificationStatus: school.verificationStatus });
  });

  app.post('/api/schools/me/classes/:classId/invitations', requireUser(db, ['school_owner', 'school_admin', 'teacher']), csrf, asyncRoute(async (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const school = activeSchoolForUser(db, auth.id);
    if (!school || school.verificationStatus !== 'approved') {
      res.status(403).json({ error: 'An approved school account is required to invite members.' });
      return;
    }
    const classRow = db.prepare('SELECT id FROM classes WHERE id = ? AND schoolId = ?').get(req.params.classId, school.id);
    if (!classRow) {
      res.status(404).json({ error: 'Class not found in your school.' });
      return;
    }
    if (school.role === 'teacher' && !db.prepare('SELECT 1 FROM teacher_class_access WHERE teacherUserId = ? AND classId = ?').get(auth.id, req.params.classId)) {
      res.status(403).json({ error: 'You are not assigned to manage this class.' });
      return;
    }
    const inviteeEmail = req.body?.email;
    if (!validEmail(inviteeEmail)) {
      res.status(400).json({ error: 'Enter a valid student email address.' });
      return;
    }
    const plan = activePlan(db, auth.id, school.id);
    const studentLimit = planLimit(plan, 'students');
    const enrollmentCount = (db.prepare(`
      SELECT COUNT(DISTINCT studentUserId) AS count FROM class_enrollments
      WHERE classId IN (SELECT id FROM classes WHERE schoolId = ?) AND status = 'active'
    `).get(school.id) as { count: number }).count;
    const pendingInvitations = (db.prepare(`
      SELECT COUNT(*) AS count FROM invitations
      WHERE schoolId = ? AND type = 'class_student' AND acceptedAt IS NULL AND expiresAt > ?
    `).get(school.id, now()) as { count: number }).count;
    if (!plan || enrollmentCount + pendingInvitations >= studentLimit) {
      res.status(403).json({ error: 'Your active school plan has reached its student limit.' });
      return;
    }
    const token = makeToken();
    const timestamp = now();
    db.prepare(`
      INSERT INTO invitations (id, type, inviterUserId, inviteeEmail, schoolId, classId, tokenHash, expiresAt, createdAt)
      VALUES (?, 'class_student', ?, ?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), auth.id, inviteeEmail.toLowerCase(), school.id, req.params.classId,
      hash(token), new Date(Date.now() + 7 * ACTION_TTL_MS).toISOString(), timestamp);
    try {
      await sendActionEmail(inviteeEmail.toLowerCase(), `Invitation to join ${school.schoolName} on StudyOS`, 'Verify your email, sign in as a student, and accept this class invitation.', actionUrl(process.env.APP_BASE_URL || 'http://localhost:3000', 'acceptInvitation', token));
    } catch (error) {
      console.error('[StudyOS] Student class invitation email failed.');
      res.status(503).json({ error: error instanceof Error ? error.message : 'Invitation email could not be sent.' });
      return;
    }
    audit(db, auth.id, 'school.student.invited', 'class', req.params.classId, school.id);
    res.status(202).json({ message: 'A class invitation has been sent.' });
  }));

  app.post('/api/schools/me/staff/invitations', requireUser(db, ['school_owner', 'school_admin']), csrf, asyncRoute(async (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const school = activeSchoolForUser(db, auth.id);
    if (!school || school.verificationStatus !== 'approved') {
      res.status(403).json({ error: 'An approved school account is required to invite staff.' });
      return;
    }
    const { email, role, classId } = req.body ?? {};
    if (!validEmail(email) || !['teacher', 'administrator'].includes(role) ||
        (classId !== undefined && !stringField(classId, 120))) {
      res.status(400).json({ error: 'Provide a valid staff email, role, and optional class assignment.' });
      return;
    }
    const plan = activePlan(db, auth.id, school.id);
    const teacherLimit = planLimit(plan, 'teachers');
    const staffCount = (db.prepare(`
      SELECT COUNT(*) AS count FROM school_staff WHERE schoolId = ? AND role = 'teacher' AND status = 'active'
    `).get(school.id) as { count: number }).count;
    const pendingTeacherInvites = (db.prepare(`
      SELECT COUNT(*) AS count FROM invitations
      WHERE schoolId = ? AND type = 'school_staff' AND role = 'teacher'
        AND acceptedAt IS NULL AND revokedAt IS NULL AND expiresAt > ?
    `).get(school.id, now()) as { count: number }).count;
    if (!plan || (role === 'teacher' && staffCount + pendingTeacherInvites >= teacherLimit)) {
      res.status(403).json({ error: 'Your active school plan has reached its teacher limit.' });
      return;
    }
    if (role === 'teacher' && !stringField(classId, 120)) {
      res.status(400).json({ error: 'Assign a teacher invitation to one of this school’s classes.' });
      return;
    }
    if (classId && !db.prepare('SELECT id FROM classes WHERE id = ? AND schoolId = ?').get(classId, school.id)) {
      res.status(400).json({ error: 'Class assignment must belong to this school.' });
      return;
    }
    const token = makeToken();
    const timestamp = now();
    db.prepare(`
      INSERT INTO invitations (id, type, inviterUserId, inviteeEmail, schoolId, classId, role, tokenHash, expiresAt, createdAt)
      VALUES (?, 'school_staff', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), auth.id, email.toLowerCase(), school.id, classId ?? null, role,
      hash(token), new Date(Date.now() + 7 * ACTION_TTL_MS).toISOString(), timestamp);
    try {
      await sendActionEmail(email.toLowerCase(), `Staff invitation from ${school.schoolName}`, 'Create and verify a StudyOS account, then accept this invitation.', actionUrl(process.env.APP_BASE_URL || 'http://localhost:3000', 'acceptInvitation', token));
    } catch (error) {
      console.error('[StudyOS] Staff invitation email failed.');
      res.status(503).json({ error: error instanceof Error ? error.message : 'Invitation email could not be sent.' });
      return;
    }
    audit(db, auth.id, 'school.staff.invited', 'invitation', undefined, school.id);
    res.status(202).json({ message: 'A staff invitation has been sent.' });
  }));

  app.get('/api/schools/me/classes/:classId/progress', requireUser(db, ['school_owner', 'school_admin', 'teacher']), (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const school = activeSchoolForUser(db, auth.id);
    if (!school || school.verificationStatus !== 'approved') {
      res.status(403).json({ error: 'An approved school account is required to view class progress.' });
      return;
    }
    const classRow = db.prepare('SELECT id FROM classes WHERE id = ? AND schoolId = ?').get(req.params.classId, school.id);
    if (!classRow) {
      res.status(404).json({ error: 'Class not found in your school.' });
      return;
    }
    if (school.role === 'teacher' && !db.prepare('SELECT 1 FROM teacher_class_access WHERE teacherUserId = ? AND classId = ?').get(auth.id, req.params.classId)) {
      res.status(403).json({ error: 'You are not assigned to manage this class.' });
      return;
    }
    const students = db.prepare(`
      SELECT u.id, u.name, COUNT(DISTINCT p.id) AS activities,
        AVG(p.score) AS averageScore, MAX(p.createdAt) AS lastActivity
      FROM class_enrollments ce JOIN users u ON u.id = ce.studentUserId
      LEFT JOIN learning_progress p ON p.studentUserId = u.id
      WHERE ce.classId = ? AND ce.status = 'active'
      GROUP BY u.id, u.name ORDER BY u.name
    `).all(req.params.classId);
    res.json({ students });
  });

  app.post('/api/admin/schools/:schoolId/review', requireUser(db), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    if (!isPlatformAdmin(auth.email)) {
      res.status(403).json({ error: 'Platform administrator permission is required.' });
      return;
    }
    const { status, notes } = req.body ?? {};
    if (!['approved', 'rejected'].includes(status) ||
        (notes !== undefined && !stringField(notes, 1000)) ||
        (status === 'approved' && !stringField(notes, 1000, 20))) {
      res.status(400).json({ error: 'Choose approved or rejected. Approval requires substantive review notes.' });
      return;
    }
    const school = db.prepare(`
      SELECT id, institutionalEmailVerifiedAt FROM school_profiles WHERE id = ?
    `).get(req.params.schoolId) as { id: string; institutionalEmailVerifiedAt: string | null } | undefined;
    if (!school) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    const record = db.prepare(`
      SELECT id, institutionId, evidenceDescription FROM verification_records
      WHERE schoolId = ? AND status = 'pending'
      ORDER BY createdAt DESC LIMIT 1
    `).get(req.params.schoolId) as { id: string; institutionId: string | null; evidenceDescription: string } | undefined;
    if (!record) {
      res.status(409).json({ error: 'No pending verification request exists for this school.' });
      return;
    }
    if (status === 'approved' &&
        (!school.institutionalEmailVerifiedAt || !record.institutionId || record.evidenceDescription.trim().length < 20)) {
      res.status(409).json({ error: 'Institutional email and substantive registration evidence must be verified before approval.' });
      return;
    }
    db.transaction(() => {
      const timestamp = now();
      db.prepare('UPDATE school_profiles SET verificationStatus = ?, updatedAt = ? WHERE id = ?')
        .run(status, timestamp, req.params.schoolId);
      if (status === 'rejected') {
        db.prepare(`
          UPDATE subscriptions SET status = 'canceled', updatedAt = ?
          WHERE schoolId = ? AND planId = 'school-pilot' AND status = 'active'
        `).run(timestamp, req.params.schoolId);
      }
      db.prepare(`
        UPDATE verification_records SET status = ?, reviewedByUserId = ?, reviewNotes = ?, reviewedAt = ?
        WHERE id = ?
      `).run(status, auth.id, typeof notes === 'string' ? notes.trim() : null, timestamp, record.id);
      db.prepare(`
        UPDATE subscriptions SET status = ?, updatedAt = ?
        WHERE schoolId = ? AND status = 'pending' AND planId = 'school-pilot'
      `).run(status === 'approved' ? 'active' : 'canceled', timestamp, req.params.schoolId);
      const owner = db.prepare('SELECT adminUserId FROM school_profiles WHERE id = ?')
        .get(req.params.schoolId) as { adminUserId: string | null };
      if (owner.adminUserId) {
        db.prepare(`
          INSERT INTO notifications (id, userId, type, title, message, createdAt)
          VALUES (?, ?, 'school.verification', ?, ?, ?)
        `).run(randomUUID(), owner.adminUserId, `School verification ${status}`, notes?.trim() || `Your school verification was ${status}.`, timestamp);
      }
      audit(db, auth.id, `school.verification.${status}`, 'school', req.params.schoolId);
    })();
    res.json({ status });
  });

  app.get('/api/admin/schools/verifications', requireUser(db), (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    if (!isPlatformAdmin(auth.email)) {
      res.status(403).json({ error: 'Platform administrator permission is required.' });
      return;
    }
    const records = db.prepare(`
      SELECT vr.id, vr.schoolId, vr.institutionId, vr.evidenceDescription, vr.createdAt,
        sp.schoolName, sp.countryCode, sp.address, sp.institutionalEmail,
        sp.institutionalEmailVerifiedAt, u.email AS administratorEmail
      FROM verification_records vr
      JOIN school_profiles sp ON sp.id = vr.schoolId
      JOIN users u ON u.id = vr.submittedByUserId
      WHERE vr.status = 'pending'
      ORDER BY vr.createdAt
    `).all();
    res.json({ records });
  });

  app.get('/api/notifications', requireUser(db), (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const notifications = db.prepare(`
      SELECT id, type, title, message, readAt, createdAt
      FROM notifications WHERE userId = ? ORDER BY createdAt DESC LIMIT 100
    `).all(auth.id);
    res.json({ notifications });
  });

  app.get('/api/student/me/privacy', requireUser(db, ['student']), (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const privacy = db.prepare(`
      SELECT ageBand, guardianEmail, guardianConsentAt, sharingEnabled, updatedAt
      FROM student_profiles WHERE userId = ?
    `).get(auth.id);
    res.json({ privacy });
  });

  app.get('/api/privacy/export', requireUser(db), (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const exported = {
      user: db.prepare('SELECT id, email, name, role, emailVerified, createdAt, updatedAt FROM users WHERE id = ?').get(auth.id),
      parentProfile: db.prepare('SELECT name, phone, createdAt, updatedAt FROM parent_profiles WHERE userId = ?').get(auth.id) ?? null,
      studentProfile: db.prepare('SELECT ageBand, guardianEmail, guardianConsentAt, sharingEnabled, createdAt, updatedAt FROM student_profiles WHERE userId = ?').get(auth.id) ?? null,
      parentLinks: db.prepare('SELECT studentUserId, status, parentConsentAt, studentConsentAt, createdAt, updatedAt FROM parent_student_links WHERE parentUserId = ? OR studentUserId = ?').all(auth.id, auth.id),
      schoolMemberships: db.prepare('SELECT schoolId, role, status, createdAt FROM school_staff WHERE userId = ?').all(auth.id),
      progress: db.prepare('SELECT * FROM learning_progress WHERE studentUserId = ?').all(auth.id),
      assessments: db.prepare('SELECT * FROM assessments WHERE studentUserId = ?').all(auth.id),
      subscriptions: db.prepare('SELECT id, schoolId, planId, status, currentPeriodStart, currentPeriodEnd, createdAt, updatedAt FROM subscriptions WHERE ownerUserId = ?').all(auth.id),
      notifications: db.prepare('SELECT id, type, title, message, readAt, createdAt FROM notifications WHERE userId = ?').all(auth.id),
      auditEvents: db.prepare('SELECT action, resourceType, resourceId, createdAt FROM audit_logs WHERE actorUserId = ?').all(auth.id),
    };
    audit(db, auth.id, 'privacy.export', 'user', auth.id);
    res.json({ exportedAt: now(), data: exported });
  });

  app.post('/api/privacy/delete-account', requireUser(db), csrf, asyncRoute(async (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const password = req.body?.password;
    if (!stringField(password, 200, 1)) {
      res.status(400).json({ error: 'Confirm your password to request account deletion.' });
      return;
    }
    const user = db.prepare('SELECT passwordHash FROM users WHERE id = ?').get(auth.id) as { passwordHash: string } | undefined;
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      res.status(403).json({ error: 'Password confirmation failed.' });
      return;
    }
    db.transaction(() => {
      audit(db, auth.id, 'privacy.account_deleted', 'user', auth.id);
      db.prepare('DELETE FROM school_profiles WHERE adminUserId = ?').run(auth.id);
      db.prepare('DELETE FROM users WHERE id = ?').run(auth.id);
    })();
    res.clearCookie(SESSION_COOKIE, cookieOptions(req));
    res.clearCookie(CSRF_COOKIE, { ...cookieOptions(req), httpOnly: false });
    res.json({ deleted: true });
  }));

  app.get('/api/plans', (_req, res) => {
    const planRows = db.prepare(`
      SELECT id, audience, name, priceMinor, currency, billingInterval, limitsJson, featuresJson
      FROM plan_catalog WHERE active = 1 ORDER BY audience, name
    `).all() as Record<string, unknown>[];
    const plans = planRows.map((plan) => ({
      ...plan,
      limits: JSON.parse(String(plan.limitsJson)),
      features: JSON.parse(String(plan.featuresJson)),
    }));
    res.json({ plans });
  });

  app.get('/api/subscriptions/me', requireUser(db), (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    db.prepare(`
      UPDATE subscriptions SET status = 'expired', updatedAt = ?
      WHERE status = 'active' AND currentPeriodEnd IS NOT NULL AND currentPeriodEnd <= ?
    `).run(now(), now());
    const subscriptionRows = db.prepare(`
      SELECT s.id, s.status, s.currentPeriodStart, s.currentPeriodEnd, p.id AS planId,
        p.audience, p.name, p.priceMinor, p.currency, p.limitsJson, p.featuresJson
      FROM subscriptions s JOIN plan_catalog p ON p.id = s.planId
      WHERE s.ownerUserId = ? OR s.schoolId IN (
        SELECT schoolId FROM school_staff WHERE userId = ? AND status = 'active'
      ) ORDER BY s.createdAt DESC
    `).all(auth.id, auth.id) as Record<string, unknown>[];
    const subscriptions = subscriptionRows.map((subscription) => ({
      ...subscription,
      limits: JSON.parse(String(subscription.limitsJson)),
      features: JSON.parse(String(subscription.featuresJson)),
    }));
    res.json({ subscriptions });
  });

  app.post('/api/subscriptions', requireUser(db), csrf, (req, res) => {
    const auth = (req as AuthenticatedRequest).auth;
    const planId = req.body?.planId;
    if (!stringField(planId, 120)) {
      res.status(400).json({ error: 'Select an available plan.' });
      return;
    }
    const plan = db.prepare('SELECT id, audience FROM plan_catalog WHERE id = ? AND active = 1')
      .get(planId) as { id: string; audience: string } | undefined;
    if (!plan) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const audienceMatches = plan.audience === 'student' ? auth.role === 'student'
      : plan.audience === 'parent' ? auth.role === 'parent'
      : ['school_owner', 'school_admin'].includes(auth.role);
    if (!audienceMatches) {
      res.status(403).json({ error: 'This plan is not available for your account type.' });
      return;
    }
    const school = plan.audience === 'school' ? activeSchoolForUser(db, auth.id) : undefined;
    if (plan.audience === 'school' && (!school || school.role !== 'owner')) {
      res.status(403).json({ error: 'Only a school owner can manage the school subscription.' });
      return;
    }
    const id = randomUUID();
    const timestamp = now();
    db.prepare(`
      INSERT INTO subscriptions (id, ownerUserId, schoolId, planId, status, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, 'pending', ?, ?)
    `).run(id, auth.id, school?.id ?? null, planId, timestamp, timestamp);
    audit(db, auth.id, 'subscription.created', 'subscription', id, school?.id);
    res.status(201).json({ id, status: 'pending', message: 'Payment provider checkout must complete before plan entitlements are activated.' });
  });

  app.post('/api/billing/webhooks/:provider', (req, res) => {
    const secret = process.env.PAYMENT_WEBHOOK_SECRET;
    const signature = req.get('x-studyos-signature');
    if (!secret || !signature || !Buffer.isBuffer(req.body)) {
      res.status(503).json({ error: 'Payment webhook is not configured for this deployment.' });
      return;
    }
    const expected = createHmac('sha256', secret).update(req.body).digest('hex');
    if (!safeEqual(signature, expected)) {
      res.status(401).json({ error: 'Payment webhook signature is invalid.' });
      return;
    }
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(req.body.toString('utf8')) as Record<string, unknown>;
    } catch {
      res.status(400).json({ error: 'Payment webhook body is invalid JSON.' });
      return;
    }
    const { subscriptionId, providerPaymentId, amountMinor, currency, status } = event;
    if (!stringField(subscriptionId, 120) || !stringField(providerPaymentId, 200) ||
        !Number.isInteger(amountMinor) || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency) ||
        !['succeeded', 'failed', 'refunded'].includes(String(status))) {
      res.status(400).json({ error: 'Payment webhook payload is incomplete or invalid.' });
      return;
    }
    const subscription = db.prepare(`
      SELECT s.id, s.planId, p.priceMinor, p.currency FROM subscriptions s
      JOIN plan_catalog p ON p.id = s.planId WHERE s.id = ?
    `).get(subscriptionId) as { id: string; planId: string; priceMinor: number | null; currency: string | null } | undefined;
    if (!subscription) {
      res.status(404).json({ error: 'Subscription not found.' });
      return;
    }
    if (subscription.priceMinor === null || subscription.priceMinor !== amountMinor || subscription.currency !== currency) {
      res.status(400).json({ error: 'Payment amount or currency does not match the configured plan.' });
      return;
    }
    const provider = String(req.params.provider);
    db.transaction(() => {
      const paymentId = randomUUID();
      db.prepare(`
        INSERT INTO payments (id, subscriptionId, provider, providerPaymentId, amountMinor, currency, status, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(provider, providerPaymentId) DO UPDATE SET status = excluded.status
      `).run(paymentId, subscription.id, provider, providerPaymentId, amountMinor, currency, status, now());
      db.prepare(`
        UPDATE subscriptions SET status = ?, updatedAt = ?
        WHERE id = ? AND status IN ('pending', 'active', 'past_due')
      `).run(status === 'succeeded' ? 'active' : status === 'failed' ? 'past_due' : 'canceled', now(), subscription.id);
    })();
    res.json({ received: true });
  });

  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    const cookieToken = req.cookies?.[CSRF_COOKIE];
    const headerToken = req.get('x-csrf-token');
    if (typeof cookieToken !== 'string' || typeof headerToken !== 'string' || !safeEqual(cookieToken, headerToken)) {
      res.status(403).json({ error: 'Request verification failed. Refresh the page and retry.' });
      return;
    }
    const sessionToken = req.cookies?.[SESSION_COOKIE];
    if (typeof sessionToken === 'string') {
      const session = db.prepare(`
        SELECT csrfHash FROM sessions WHERE tokenHash = ? AND revokedAt IS NULL AND expiresAt > ?
      `).get(hash(sessionToken), now()) as { csrfHash: string } | undefined;
      if (!session || !safeEqual(session.csrfHash, hash(cookieToken))) {
        res.status(403).json({ error: 'Request verification failed. Refresh the page and retry.' });
        return;
      }
    }
    next();
  });

  app.get('/api/_platform/status', (_req, res) => {
    res.json({ database: 'sqlite', migrations: db.prepare('SELECT version, appliedAt FROM schema_migrations ORDER BY version').all() });
  });
}
