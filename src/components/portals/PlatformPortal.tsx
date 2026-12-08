import React, { useEffect, useState } from 'react';
import { platformRequest } from '../../services/api';
import type { AuthUser } from '../auth/AuthContext';

type Child = { id: string; name: string; email: string; grade?: string; curriculum?: string; board?: string };
type ProgressData = {
  progress: { activityType: string; status: string; score: number | null; createdAt: string; subject: string | null; topic: string | null }[];
  assessments: { title: string; score: number | null; maximumScore: number | null; completedAt: string }[];
};
type School = {
  id: string; schoolName: string; countryCode: string; address: string;
  institutionalEmail: string; institutionalEmailVerifiedAt: string | null;
  verificationStatus: 'pending' | 'approved' | 'rejected';
};
type SchoolClass = { id: string; name: string; section: string | null; gradeLevel: string; studentCount: number };
type ClassProgress = { students: { id: string; name: string; activities: number; averageScore: number | null; lastActivity: string | null }[] };
type VerificationRecord = {
  id: string; schoolId: string; institutionId: string | null; evidenceDescription: string; createdAt: string;
  schoolName: string; countryCode: string; address: string; institutionalEmail: string;
  institutionalEmailVerifiedAt: string | null; administratorEmail: string;
};
type StudentPrivacy = { sharingEnabled: number; guardianConsentAt: string | null; ageBand: string };

const inputClass = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white';
const panelClass = 'rounded-xl border border-slate-800 bg-slate-900/70 p-5';

function Feedback({ error, message }: { error: string; message: string }) {
  return <>
    {error && <p role="alert" className="rounded-lg border border-red-900 bg-red-950/50 p-3 text-sm text-red-300">{error}</p>}
    {message && <p role="status" className="rounded-lg border border-emerald-900 bg-emerald-950/40 p-3 text-sm text-emerald-300">{message}</p>}
  </>;
}

export function PrivacyControls({ isStudent = false }: { isStudent?: boolean }) {
  const [privacy, setPrivacy] = useState<StudentPrivacy | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isStudent) return;
    void platformRequest<{ privacy: StudentPrivacy }>('/api/student/me/privacy')
      .then(({ privacy: record }) => setPrivacy(record))
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Privacy settings could not be loaded.'));
  }, [isStudent]);

  const setSharing = async (enabled: boolean) => {
    setError('');
    try {
      await platformRequest('/api/student/me/sharing', 'PATCH', { enabled });
      setPrivacy((current) => current ? { ...current, sharingEnabled: enabled ? 1 : 0 } : current);
      setMessage(`Parent progress sharing ${enabled ? 'enabled' : 'disabled'}.`);
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Sharing permission could not be updated.');
    }
  };

  const exportData = async () => {
    setError('');
    try {
      const exported = await platformRequest('/api/privacy/export');
      const objectUrl = URL.createObjectURL(new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' }));
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = 'studyos-data-export.json';
      anchor.click();
      URL.revokeObjectURL(objectUrl);
      setMessage('Your account data export has been downloaded.');
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Data export could not be completed.');
    }
  };

  const deleteAccount = async () => {
    const password = window.prompt('Enter your password to permanently delete your StudyOS account and associated data.');
    if (!password) return;
    setBusy(true);
    setError('');
    try {
      await platformRequest('/api/privacy/delete-account', 'POST', { password });
      window.location.reload();
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Account deletion could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  return <section className={panelClass}>
    <h2 className="text-lg font-semibold">Privacy and consent</h2>
    {isStudent && privacy && <label className="mt-3 flex items-start gap-3 text-sm text-slate-300">
      <input type="checkbox" className="mt-1" checked={privacy.sharingEnabled === 1}
        disabled={privacy.ageBand !== '18_plus' && !privacy.guardianConsentAt}
        onChange={(event) => void setSharing(event.target.checked)} />
      <span>Allow linked parents/guardians to view my learning progress. You can turn this off at any time.
        {privacy.ageBand !== '18_plus' && !privacy.guardianConsentAt && <span className="block text-amber-300">Guardian consent is required before sharing can be enabled.</span>}
      </span>
    </label>}
    <div className="mt-4 flex flex-wrap gap-3">
      <button className="rounded-lg border border-slate-700 px-3 py-2 text-sm" onClick={() => void exportData()}>Download my data</button>
      <button disabled={busy} className="rounded-lg border border-red-900 px-3 py-2 text-sm text-red-300 disabled:opacity-50" onClick={() => void deleteAccount()}>Delete account and data</button>
    </div>
    <div className="mt-3"><Feedback error={error} message={message} /></div>
  </section>;
}

export function CurriculumPicker({ userId }: { userId: string }) {
  const [country, setCountry] = useState('IN');
  const [entries, setEntries] = useState<Record<string, unknown>[]>([]);
  const [subjects, setSubjects] = useState<{ id: string; name: string; grade: string; completeness: string }[]>([]);
  const [versionId, setVersionId] = useState('');
  const [grade, setGrade] = useState('');
  const [subjectIds, setSubjectIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    void Promise.all([
      platformRequest<{ curricula: Record<string, unknown>[]; notice: string }>(`/api/curricula?countryCode=${encodeURIComponent(country)}`),
      platformRequest<{ selection: { versionId: string; grade: string; subjectIds: string[] } | null }>('/api/student/curriculum'),
    ]).then(([catalog, current]) => {
      setEntries(catalog.curricula);
      setNotice(catalog.notice);
      if (current.selection) {
        setVersionId(current.selection.versionId);
        setGrade(current.selection.grade);
        setSubjectIds(current.selection.subjectIds);
      }
    }).catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Curriculum data could not be loaded.'));
  }, [country, userId]);

  useEffect(() => {
    if (!versionId) {
      setSubjects([]);
      return;
    }
    void platformRequest<{ subjects: { id: string; name: string; grade: string; completeness: string }[] }>(`/api/curricula/${encodeURIComponent(versionId)}`)
      .then(({ subjects: records }) => setSubjects(records))
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Subjects could not be loaded.'));
  }, [versionId]);

  const versions = entries.filter((entry) => entry.countryCode === country || entry.countryCode === 'ZZ');
  const grades = [...new Set(subjects.map((subject) => subject.grade))];
  const visibleSubjects = subjects.filter((subject) => subject.grade === grade);

  const save = async () => {
    setError('');
    setMessage('');
    try {
      await platformRequest('/api/student/curriculum', 'PUT', { versionId, grade, subjectIds });
      setMessage('Curriculum selection saved.');
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Curriculum selection could not be saved.');
    }
  };

  return <section className={panelClass} aria-labelledby="curriculum-heading">
    <h2 id="curriculum-heading" className="text-xl font-semibold">Curriculum selection</h2>
    <p className="mt-1 text-sm text-slate-400">Choose your education system and academic year. Catalogue entries without verified subjects remain marked incomplete.</p>
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      <label className="text-sm text-slate-300">Country code
        <input className={`${inputClass} mt-1`} value={country} maxLength={2} onChange={(event) => setCountry(event.target.value.toUpperCase())} />
      </label>
      <label className="text-sm text-slate-300">Board and curriculum version
        <select className={`${inputClass} mt-1`} value={versionId} onChange={(event) => setVersionId(event.target.value)}>
          <option value="">Select a curriculum</option>
          {versions.map((entry) => <option key={String(entry.versionId)} value={String(entry.versionId)}>
            {String(entry.boardName)} — {String(entry.curriculumName)} ({String(entry.academicYear)})
          </option>)}
        </select>
      </label>
      <label className="text-sm text-slate-300">Grade / academic level
        <select className={`${inputClass} mt-1`} value={grade} onChange={(event) => setGrade(event.target.value)} disabled={!versionId}>
          <option value="">Select a grade</option>
          {(grades.length ? grades : ['Unspecified']).map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
    </div>
    {visibleSubjects.length > 0 && <fieldset className="mt-4">
      <legend className="mb-2 text-sm text-slate-300">Subjects</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {visibleSubjects.map((subject) => <label key={subject.id} className="flex items-center gap-2 rounded-lg bg-slate-950 p-3 text-sm">
          <input type="checkbox" checked={subjectIds.includes(subject.id)} onChange={(event) => setSubjectIds((current) =>
            event.target.checked ? [...current, subject.id] : current.filter((id) => id !== subject.id))} />
          <span>{subject.name}{subject.completeness !== 'mapped' && <span className="ml-2 text-amber-300">mapping incomplete</span>}</span>
        </label>)}
      </div>
    </fieldset>}
    <p className="mt-4 text-xs text-amber-300">{notice}</p>
    <Feedback error={error} message={message} />
    <button className="mt-4 rounded-lg bg-cyan-700 px-4 py-2 text-sm font-medium disabled:opacity-50" onClick={() => void save()} disabled={!versionId || !grade}>Save selection</button>
  </section>;
}

function ParentDashboard() {
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedChild, setSelectedChild] = useState('');
  const [progress, setProgress] = useState<ProgressData | null>(null);
  const [studentEmail, setStudentEmail] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const refreshChildren = () => platformRequest<{ children: Child[] }>('/api/parents/me/children')
    .then(({ children: linked }) => {
      setChildren(linked);
      setSelectedChild((current) => current || linked[0]?.id || '');
    });

  useEffect(() => {
    void refreshChildren().catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Children could not be loaded.'));
  }, []);

  useEffect(() => {
    if (!selectedChild) { setProgress(null); return; }
    void platformRequest<ProgressData>(`/api/parents/me/children/${encodeURIComponent(selectedChild)}/progress`)
      .then(setProgress)
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Progress could not be loaded.'));
  }, [selectedChild]);

  const invite = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      const result = await platformRequest<{ message: string }>('/api/parents/me/invitations', 'POST', { studentEmail });
      setMessage(result.message);
      setStudentEmail('');
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Student invitation could not be sent.');
    }
  };

  const generateReport = async () => {
    if (!selectedChild) return;
    setError('');
    try {
      const report = await platformRequest<{ content: string }>(`/api/parents/me/children/${encodeURIComponent(selectedChild)}/reports`, 'POST', {});
      setMessage(report.content);
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Progress report could not be generated.');
    }
  };

  return <main className="min-h-screen bg-[#0B0F19] p-4 text-slate-100 sm:p-8">
    <div className="mx-auto max-w-5xl space-y-6">
      <header><h1 className="text-3xl font-bold">Parent Portal</h1><p className="mt-1 text-slate-400">Progress is available only for students who accepted your invitation and enabled sharing.</p></header>
      <Feedback error={error} message={message} />
      <section className={panelClass}>
        <h2 className="text-lg font-semibold">Link a student</h2>
        <form className="mt-3 flex flex-col gap-3 sm:flex-row" onSubmit={(event) => void invite(event)}>
          <input className={inputClass} type="email" required placeholder="Student account email" value={studentEmail} onChange={(event) => setStudentEmail(event.target.value)} />
          <button className="shrink-0 rounded-lg bg-cyan-700 px-4 py-2">Send consent invitation</button>
        </form>
      </section>
      <section className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Linked children</h2>
          <select className={inputClass + ' max-w-sm'} value={selectedChild} onChange={(event) => setSelectedChild(event.target.value)}>
            <option value="">Select a child</option>{children.map((child) => <option key={child.id} value={child.id}>{child.name}</option>)}
          </select>
        </div>
        {children.length === 0 ? <p className="mt-4 text-sm text-slate-400">No linked students yet.</p> : selectedChild && <>
          {children.filter((child) => child.id === selectedChild).map((child) => <p key={child.id} className="mt-3 text-sm text-slate-400">{child.grade || 'Grade not selected'} · {child.curriculum || 'Curriculum not selected'} · {child.board || 'Board not selected'}</p>)}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-slate-950 p-4"><p className="text-sm text-slate-400">Activities</p><p className="mt-1 text-2xl font-semibold">{progress?.progress.length ?? '—'}</p></div>
            <div className="rounded-lg bg-slate-950 p-4"><p className="text-sm text-slate-400">Completed</p><p className="mt-1 text-2xl font-semibold">{progress?.progress.filter((item) => item.status === 'completed').length ?? '—'}</p></div>
            <div className="rounded-lg bg-slate-950 p-4"><p className="text-sm text-slate-400">Assessments</p><p className="mt-1 text-2xl font-semibold">{progress?.assessments.length ?? '—'}</p></div>
          </div>
          <button className="mt-4 rounded-lg border border-cyan-800 px-4 py-2 text-sm" onClick={() => void generateReport()}>Generate progress report</button>
          <ul className="mt-4 divide-y divide-slate-800">{progress?.progress.map((item, index) => <li key={`${item.createdAt}-${index}`} className="py-3 text-sm">
            <span className="font-medium">{item.activityType}</span> · {item.status}{item.subject ? ` · ${item.subject}` : ''}{item.topic ? ` / ${item.topic}` : ''}{item.score !== null ? ` · ${item.score}%` : ''}
            <time className="ml-2 text-slate-500">{new Date(item.createdAt).toLocaleDateString()}</time>
          </li>)}</ul>
        </>}
      </section>
      <PrivacyControls />
    </div>
  </main>;
}

function SchoolDashboard({ user }: { user: AuthUser }) {
  const [school, setSchool] = useState<School | null>(null);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [className, setClassName] = useState('');
  const [gradeLevel, setGradeLevel] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<'teacher' | 'administrator'>('teacher');
  const [staffClassId, setStaffClassId] = useState('');
  const [classId, setClassId] = useState('');
  const [classProgress, setClassProgress] = useState<ClassProgress | null>(null);
  const [verificationId, setVerificationId] = useState('');
  const [evidence, setEvidence] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const refresh = () => Promise.all([
    platformRequest<{ school: School }>('/api/schools/me'),
    platformRequest<{ classes: SchoolClass[] }>('/api/schools/me/classes'),
  ]).then(([schoolResult, classResult]) => {
    setSchool(schoolResult.school);
    setClasses(classResult.classes);
    setClassId((current) => current || classResult.classes[0]?.id || '');
  });

  useEffect(() => {
    void refresh().catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'School information could not be loaded.'));
  }, []);

  const createClass = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      await platformRequest('/api/schools/me/classes', 'POST', { name: className, gradeLevel });
      setClassName('');
      setGradeLevel('');
      await refresh();
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Class could not be created.');
    }
  };

  const inviteStudent = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      const result = await platformRequest<{ message: string }>(`/api/schools/me/classes/${encodeURIComponent(classId)}/invitations`, 'POST', { email: inviteEmail });
      setMessage(result.message);
      setInviteEmail('');
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Student invitation could not be sent.');
    }
  };

  const inviteStaff = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      const result = await platformRequest<{ message: string }>('/api/schools/me/staff/invitations', 'POST', {
        email: staffEmail, role: staffRole, ...(staffRole === 'teacher' ? { classId: staffClassId } : {}),
      });
      setMessage(result.message);
      setStaffEmail('');
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Staff invitation could not be sent.');
    }
  };

  const submitVerification = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      const result = await platformRequest<{ message: string }>('/api/schools/me/verification', 'POST', { institutionId: verificationId, evidenceDescription: evidence });
      setMessage(result.message);
      await refresh();
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Verification evidence could not be submitted.');
    }
  };

  const resendInstitutionVerification = async () => {
    setError('');
    setMessage('');
    try {
      const result = await platformRequest<{ message: string }>('/api/schools/me/institution-email/resend', 'POST', {});
      setMessage(result.message);
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Institutional email verification could not be sent.');
    }
  };

  const viewClassProgress = async (id: string) => {
    setError('');
    try {
      const result = await platformRequest<ClassProgress>(`/api/schools/me/classes/${encodeURIComponent(id)}/progress`);
      setClassId(id);
      setClassProgress(result);
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Class progress could not be loaded.');
    }
  };

  return <main className="min-h-screen bg-[#0B0F19] p-4 text-slate-100 sm:p-8">
    <div className="mx-auto max-w-5xl space-y-6">
      <header><h1 className="text-3xl font-bold">School Portal</h1><p className="mt-1 text-slate-400">Signed in as {user.name}. School data is isolated by your authorized membership.</p></header>
      <Feedback error={error} message={message} />
      {school && <section className={panelClass}>
        <h2 className="text-xl font-semibold">{school.schoolName}</h2>
        <p className="mt-1 text-sm text-slate-400">{school.countryCode} · {school.address}</p>
        <p className="mt-2 text-sm">Verification: <span className={school.verificationStatus === 'approved' ? 'text-emerald-300' : 'text-amber-300'}>{school.verificationStatus}</span></p>
        {!school.institutionalEmailVerifiedAt && <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-amber-300"><span>Verify {school.institutionalEmail} before submitting evidence.</span><button className="rounded border border-amber-900 px-3 py-1" onClick={() => void resendInstitutionVerification()}>Resend verification email</button></div>}
      </section>}
      <PrivacyControls />
      {school && school.verificationStatus !== 'approved' && school.institutionalEmailVerifiedAt && <section className={panelClass}>
        <h2 className="text-lg font-semibold">Submit institutional verification evidence</h2>
        <form className="mt-3 space-y-3" onSubmit={(event) => void submitVerification(event)}>
          <label className="block text-sm text-slate-300">Institution registration identifier<input className={`${inputClass} mt-1`} required minLength={4} maxLength={120} value={verificationId} onChange={(event) => setVerificationId(event.target.value)} /></label>
          <label className="block text-sm text-slate-300">Supporting evidence description<textarea className={`${inputClass} mt-1`} required minLength={20} maxLength={2000} value={evidence} onChange={(event) => setEvidence(event.target.value)} /></label>
          <button className="rounded-lg bg-cyan-700 px-4 py-2">Submit for human review</button>
        </form>
      </section>}
      {school?.verificationStatus === 'approved' && <>
        <section className={panelClass}>
          <h2 className="text-lg font-semibold">Create a class</h2>
          <form className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => void createClass(event)}>
            <input className={inputClass} required placeholder="Class name" value={className} onChange={(event) => setClassName(event.target.value)} />
            <input className={inputClass} required placeholder="Grade / level" value={gradeLevel} onChange={(event) => setGradeLevel(event.target.value)} />
            <button className="rounded-lg bg-cyan-700 px-4 py-2">Create</button>
          </form>
        </section>
        <section className={panelClass}>
          <h2 className="text-lg font-semibold">Classes</h2>
          {classes.length === 0 ? <p className="mt-3 text-sm text-slate-400">No classes have been created.</p> : <ul className="mt-3 divide-y divide-slate-800">{classes.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span>{item.name} · {item.gradeLevel} <span className="text-slate-400">({item.studentCount} students)</span></span><button className="rounded border border-cyan-900 px-3 py-1 text-cyan-300" onClick={() => void viewClassProgress(item.id)}>View progress</button></li>)}</ul>}
          {classProgress && <div className="mt-4 border-t border-slate-800 pt-4">
            <h3 className="font-medium">Class progress</h3>
            {classProgress.students.length === 0 ? <p className="mt-2 text-sm text-slate-400">No students have accepted an invitation to this class.</p> : <ul className="mt-2 divide-y divide-slate-800">{classProgress.students.map((student) => <li key={student.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><span>{student.name}</span><span className="text-slate-400">{student.activities} activities · {student.averageScore === null ? 'No assessment score' : `${Math.round(student.averageScore)}% average`} · {student.lastActivity ? new Date(student.lastActivity).toLocaleDateString() : 'No activity'}</span></li>)}</ul>}
          </div>}
        </section>
        {classes.length > 0 && <section className={panelClass}>
          <h2 className="text-lg font-semibold">Invite a student</h2>
          <form className="mt-3 flex flex-col gap-3 sm:flex-row" onSubmit={(event) => void inviteStudent(event)}>
            <select className={inputClass} value={classId} onChange={(event) => setClassId(event.target.value)}>{classes.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.gradeLevel}</option>)}</select>
            <input className={inputClass} type="email" required placeholder="Student email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} />
            <button className="rounded-lg bg-cyan-700 px-4 py-2">Invite</button>
          </form>
        </section>}
        {user.role !== 'teacher' && <section className={panelClass}>
          <h2 className="text-lg font-semibold">Invite staff</h2>
          <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={(event) => void inviteStaff(event)}>
            <input className={inputClass} type="email" required placeholder="Teacher or administrator email" value={staffEmail} onChange={(event) => setStaffEmail(event.target.value)} />
            <select className={inputClass} value={staffRole} onChange={(event) => setStaffRole(event.target.value as 'teacher' | 'administrator')}>
              <option value="teacher">Teacher</option><option value="administrator">Administrator</option>
            </select>
            {staffRole === 'teacher' && <select className={inputClass} required value={staffClassId} onChange={(event) => setStaffClassId(event.target.value)}>
              <option value="">Assign teacher to a class</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.gradeLevel}</option>)}
            </select>}
            <button disabled={staffRole === 'teacher' && classes.length === 0} className="rounded-lg bg-cyan-700 px-4 py-2 disabled:opacity-50">Invite staff</button>
          </form>
        </section>}
      </>}
    </div>
  </main>;
}

function SchoolReviewDashboard({ user }: { user: AuthUser }) {
  const [records, setRecords] = useState<VerificationRecord[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');

  const refresh = () => platformRequest<{ records: VerificationRecord[] }>('/api/admin/schools/verifications')
    .then(({ records: pending }) => setRecords(pending));

  useEffect(() => {
    void refresh().catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'School review queue could not be loaded.'));
  }, []);

  const review = async (schoolId: string, status: 'approved' | 'rejected') => {
    setBusy(schoolId);
    setError('');
    setMessage('');
    try {
      const result = await platformRequest<{ status: string }>(`/api/admin/schools/${encodeURIComponent(schoolId)}/review`, 'POST', {
        status, notes: notes[schoolId] || '',
      });
      setMessage(`School ${result.status}.`);
      await refresh();
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'School review could not be saved.');
    } finally {
      setBusy('');
    }
  };

  return <main className="min-h-screen bg-[#0B0F19] p-4 text-slate-100 sm:p-8">
    <div className="mx-auto max-w-5xl space-y-6">
      <header><h1 className="text-3xl font-bold">School Verification Review</h1><p className="mt-1 text-slate-400">Reviewer account: {user.email}. Confirm institutional identity and supporting evidence before approval.</p></header>
      <Feedback error={error} message={message} />
      {records.length === 0 && <section className={panelClass}><p className="text-sm text-slate-400">No school verification submissions are waiting for review.</p></section>}
      {records.map((record) => <section key={record.id} className={panelClass}>
        <h2 className="text-xl font-semibold">{record.schoolName}</h2>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-slate-500">School</dt><dd>{record.countryCode} · {record.address}</dd></div>
          <div><dt className="text-slate-500">Administrator</dt><dd>{record.administratorEmail}</dd></div>
          <div><dt className="text-slate-500">Institutional email</dt><dd>{record.institutionalEmail} · {record.institutionalEmailVerifiedAt ? 'verified' : 'not verified'}</dd></div>
          <div><dt className="text-slate-500">Registration identifier</dt><dd>{record.institutionId || 'Not provided'}</dd></div>
        </dl>
        <p className="mt-3 whitespace-pre-wrap text-sm text-slate-300">{record.evidenceDescription}</p>
        <label className="mt-4 block text-sm text-slate-300">Review notes (required, at least 20 characters for approval)
          <textarea className={`${inputClass} mt-1`} minLength={20} maxLength={1000} value={notes[record.schoolId] || ''} onChange={(event) => setNotes((current) => ({ ...current, [record.schoolId]: event.target.value }))} />
        </label>
        <div className="mt-3 flex gap-3">
          <button disabled={busy === record.schoolId || !record.institutionalEmailVerifiedAt || (notes[record.schoolId] || '').trim().length < 20}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm disabled:opacity-40" onClick={() => void review(record.schoolId, 'approved')}>Approve school</button>
          <button disabled={busy === record.schoolId || (notes[record.schoolId] || '').trim().length < 1}
            className="rounded-lg border border-red-900 px-4 py-2 text-sm text-red-300 disabled:opacity-40" onClick={() => void review(record.schoolId, 'rejected')}>Reject</button>
        </div>
      </section>)}
    </div>
  </main>;
}

export function PlatformPortal({ user }: { user: AuthUser }) {
  if (user.platformAdmin) return <SchoolReviewDashboard user={user} />;
  if (user.role === 'parent') return <ParentDashboard />;
  if (user.role === 'school_owner' || user.role === 'school_admin' || user.role === 'teacher') return <SchoolDashboard user={user} />;
  return null;
}
