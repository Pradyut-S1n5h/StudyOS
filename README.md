# StudyOS — AI-Powered Personalized Student Operating System

> **Learn smarter. Plan better. Remember longer.**

StudyOS is a comprehensive, production-grade student productivity and cognitive learning platform designed to solve fragmented student workflows. Instead of juggling notes across one app, flashcards in another, quiz tools elsewhere, and calendars in a fourth, StudyOS merges these into a single unified operating system powered by the **Study Intelligence Engine**.

---

## 🚀 The Core Product Principle: Study Intelligence Engine

StudyOS implements the continuous, measurable learning cycle:

$$\text{STUDY MATERIAL} \longrightarrow \text{UNDERSTANDING} \longrightarrow \text{PRACTICE} \longrightarrow \text{PERFORMANCE ANALYSIS} \longrightarrow \text{SPACED REVISION} \longrightarrow \text{RETESTING}$$

### Key Intelligence Engine Capabilities:
1. **Measured Accuracy Tracking**: Calculates actual concept accuracy from diagnostic quiz questions, distinguishing measured scores from estimated mastery.
2. **Deterministic Spaced Repetition**: Concepts missed repeatedly reset to 1-day intervals; passing concepts advance to 3 days, and repeatedly mastered concepts (≥90% over multiple sessions) advance to 7 and 14 days.
3. **Adaptive Prioritization**: Cross-references impending task deadlines (within 48h) with identified weak concepts to flag actionable, urgent recommendations.
4. **Missed-Questions Vault**: Automatically archives every question answered incorrectly during diagnostics, providing 1-click targeted re-tests.

---

## 🌟 Key Application Sections

### 1. Dashboard
- **Personalized Header**: Study streak momentum tracker, daily goal progress, and one-click quick actions.
- **Adaptive Intelligence Feed**: Real-time recommendations prioritized by urgency (weak concept reviews, spaced recalls due today, deadline prep).
- **Weekly Focus Velocity**: True measured focus minutes bar chart over the last 7 days.
- **Priority Tasks & Weak Topics Radar**: Real-time summary of upcoming deadlines and topics needing attention.

### 2. My Library
- **Subject & Chapter Management**: Create, customize, color-code, and manage subjects and chapters.
- **Material Ingestion**: Paste lecture notes, or upload `.txt`, `.md`, or selectable-text `.pdf` documents with bounded client-side extraction. Scanned/image-only PDFs are not supported; OCR text must be pasted or uploaded separately.
- **Instant Study Lab Launchers**: Jump straight from any material into "Generate Notes", "Create Quiz", or "Ask Questions".

### 3. Study Planner
- **Full Task Lifecycle**: Subject, chapter, due date, estimated minutes, priority (High/Medium/Low), and completion status.
- **Filters**: Filter by Due Today, Upcoming, Completed, Subject, or Priority.
- **AI Smart Schedule Assistant**: Analyzes pending tasks, deadlines, and weak concepts to formulate an actionable, realistic daily study timetable.

### 4. AI Study Lab
- **Notes Generator**: Configurable styles including *Quick Revision*, *Detailed Academic Explanation*, *Key Definitions & Terminology*, *Formulas & Concepts*, and *Common Misconceptions*. Includes copy and save-to-library features.
- **Multi-Depth Explanation Mode**: Switch between *Beginner (ELI5 analogies)*, *Standard collegiate*, *Advanced (mechanisms & math)*, and *Step-by-Step* breakdowns.
- **Grounded Q&A**: Retrieves relevant passages from the active material and cites their original character offsets. Unsupported questions are identified instead of receiving fabricated citations.
- **Diagnostic Quiz Generator**: Generates balanced 3, 4, or 6-question quizzes (MCQ and AI-evaluated Short Answer) in both *Test Mode* (timed submission) and *Practice Mode* (instant feedback).

### 5. Revision Center
- **Spaced Recall Queue**: Lists concepts due for review today based on measured forgetting curves.
- **Active Recall Flashcards**: Interactive 3D flip card deck with SM-2-inspired spaced repetition ratings (*Again*, *Hard*, *Good*, *Easy*).
- **Missed-Questions Vault**: Permanent record of every mistake made across quizzes, explaining the error and offering immediate practice.
- **Targeted Concept Retesting**: 1-click launch of focused quizzes for weak topics.

### 6. Performance Analytics
- **Verified Study Time**: Distinguishes between actual focus timer minutes and estimated task durations.
- **Quiz Accuracy Trajectory**: Chronological quiz score trends.
- **Subject Mastery Breakdown**: Subject-by-subject accuracy, completed tasks, and recorded study time.
- **Mastery Matrix**: Detailed concept breakdown showing mistake counts, accuracy, and mastery status.

### 7. Integrated Focus Timer
- Live Stopwatch/Pomodoro focus timer accessible from anywhere in the app.
- Logs actual focused minutes directly into the verified study session database.

---

## 🛠️ Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Canvas Confetti |
| **Backend** | Node.js, Express, tsx |
| **AI Integration** | Google GenAI SDK (`@google/genai`), Gemini 3.8 Flash by default |
| **Persistence** | SQLite for accounts, sessions, curriculum metadata, consent, school administration, subscriptions, and progress; existing study library remains browser-local |

---

## Account portals and platform backend

The Express service uses SQLite migrations at startup (`migrations/`) for student, parent, and school accounts; opaque server-side sessions; email verification and password recovery; parent/student consent and linking; school staff, classes and invitations; curriculum selections; progress records; plans; and audit events. Passwords are bcrypt-hashed, session cookies are HTTP-only, and mutating requests use CSRF tokens. Parent/student and school/class routes enforce authorization on the server.

Local SQLite data lives in `STUDYOS_DATA_DIR` (default: `~/.studyos`; the supplied `.env.example` uses `./.studyos-data`). This directory is deliberately Git-ignored because it contains personal account data and an encryption key. Create an owner-only snapshot outside the repository with `npm run backup:data`; by default it is written to `~/.studyos-backups/`, including the database and any encrypted AI configuration/key files. Set `STUDYOS_BACKUP_DIR` to another private path outside the repository if needed. Store or copy that snapshot to a separately secured backup service for protection against workspace loss.

`npm run dev` and `npm start` check installed packages against the lockfile before startup and run `npm ci` if packages are missing or out of sync. On clean installs, use `npm ci` directly.

The parent portal requires an accepted student invitation and enabled sharing. The student can disable sharing, export their account data, or request account deletion. School registrations remain pending: the administrator and institutional emails must be verified, evidence must be submitted, and a platform reviewer must approve the request with review notes before school management features are enabled. Add reviewer email addresses using `PLATFORM_ADMIN_EMAILS`.

The curriculum catalogue contains sourced board/curriculum metadata, not a complete international syllabus. Entries without verified subject/topic mappings are explicitly marked incomplete. Do not infer syllabus details from catalogue names. An administrator can add curriculum records using the protected `/api/admin/curriculum/*` endpoints.

**Current persistence boundary:** identity, consent, school data, curriculum selections, and server-recorded AI learning activities are in SQLite. The existing personal library, planner, quiz attempts, and study timer data are still stored in that user's browser and are not yet synchronized to the backend. School/parent dashboards therefore show only records that have actually been recorded by backend endpoints.

Subscriptions are centralized in `plan_catalog`. The free plans are assigned at registration; premium plan prices are intentionally unset. The subscription endpoint only creates a pending record and does not provide checkout. No premium access is granted until a real payment integration and verified provider webhook are configured. School pilot access becomes active only after school approval.

These features do not establish legal compliance. Have counsel review child-consent, retention, access/deletion, cross-border transfer, GDPR, India's DPDP requirements, and applicable school/child privacy rules before production use.

### Email, secrets, and deployment

SMTP is required for registration verification, password reset, guardian consent, and invitations. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `MAIL_FROM` with a real email provider. Set `APP_BASE_URL` to the public frontend URL so links return to the application. Do not put credentials in frontend variables.

The backend runs on Express and SQLite (not Cloudflare Workers/D1). Deploy it to Render or another persistent Node.js host with a persistent disk mounted at `STUDYOS_DATA_DIR`; versioned migrations run automatically on startup. For Render, configure the variables in `render.yaml` and the service dashboard. For GitHub Pages, set the Actions secret `VITE_API_URL` to the backend origin and set `ALLOWED_ORIGIN` on the backend to the exact Pages origin. Set `PLATFORM_ADMIN_EMAILS` to a comma-separated allowlist of verified reviewer/admin accounts. Configure `COOKIE_DOMAIN` only when the frontend and backend share a registrable domain; cross-site cookie restrictions in browsers can prevent session cookies when using unrelated domains such as GitHub Pages and a separate backend host. A same-site custom domain/reverse proxy is recommended.

SQLite is single-host storage and is appropriate for the current deployment shape, not a horizontally scaled multi-instance service. Keep the mounted data directory private and backed up. `PAYMENT_WEBHOOK_SECRET` is only a webhook-verification foundation; it is not a payment checkout integration.

AI inference requires a valid Google AI API key. Configure it through **Settings → AI Configuration** or the optional server-side `GEMINI_API_KEY`; the key is encrypted on the server with AES-256-GCM and is not returned to the browser. The AI receives the student's stored curriculum selection and sourced learning-objective mappings. When the catalogue is incomplete, it is instructed not to claim curriculum alignment. Provider usage, quota, and billing are controlled by Google.

## ⚙️ Environment Variables

Copy `.env.example` to `.env` for local server configuration. The example contains placeholders only.

```bash
cp .env.example .env
```

`VITE_API_URL` is a frontend build-time value. SMTP, `APP_BASE_URL`, `ALLOWED_ORIGIN`, `PLATFORM_ADMIN_EMAILS`, and `STUDYOS_DATA_DIR` are backend settings. Never expose SMTP, payment, or AI provider secrets through `VITE_*` variables.

---

## 💻 Local Development

```bash
# Install dependencies (also checked automatically by npm run dev / npm start)
npm install

# Run full-stack development server
npm run dev

# Make a private snapshot of the local database and AI settings
npm run backup:data

# Build for production
npm run build

# Run production server
npm run start
```

---

## Validation

Run `npm test` for deterministic storage, mastery, and planner checks, `npm run lint` for TypeScript validation, and `npm run build` for a production bundle. SMTP delivery and provider checkout require external credentials and must be tested in their configured environments. AI-backed workflows require a valid Google AI API key; the application does not substitute generated learning content when that service is unavailable.
