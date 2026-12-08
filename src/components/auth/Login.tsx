import React, { useEffect, useState } from 'react';
import { platformRequest } from '../../services/api';
import { useAuth, type Portal } from './AuthContext';

type CurriculumEntry = {
  boardId: string;
  boardName: string;
  countryCode: string;
  curriculumName: string;
};

const fieldClass = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white';

export const Login: React.FC = () => {
  const { login, register, isLoading } = useAuth();
  const [portal, setPortal] = useState<Portal>('student');
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>(() =>
    new URL(window.location.href).searchParams.has('resetPassword') ? 'reset' : 'login');
  const [resetToken, setResetToken] = useState(() => new URL(window.location.href).searchParams.get('resetPassword') || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [curricula, setCurricula] = useState<CurriculumEntry[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const update = (key: string, value: string) => setValues((current) => ({ ...current, [key]: value }));
  const countryCode = values.countryCode || 'IN';

  useEffect(() => {
    if (portal !== 'school' || mode !== 'register') return;
    void platformRequest<{ curricula: CurriculumEntry[] }>(`/api/curricula?countryCode=${encodeURIComponent(countryCode)}`)
      .then(({ curricula: entries }) => setCurricula(entries))
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Curriculum catalogue is unavailable.'));
  }, [countryCode, mode, portal]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const verificationToken = url.searchParams.get('verifyEmail');
    const institutionToken = url.searchParams.get('verifyInstitution');
    const guardianToken = url.searchParams.get('guardianConsent');
    const token = verificationToken || institutionToken || guardianToken;
    if (!token) return;
    const endpoint = verificationToken ? '/api/auth/email/verify'
      : institutionToken ? '/api/auth/email/verify-institution'
      : '/api/auth/guardian/consent';
    setBusy(true);
    void platformRequest<{ message?: string }>(endpoint, 'POST', { token })
      .then((result) => {
        setMessage(result.message || 'The requested verification has been completed.');
        url.searchParams.delete('verifyEmail');
        url.searchParams.delete('verifyInstitution');
        url.searchParams.delete('guardianConsent');
        window.history.replaceState({}, '', url);
      })
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Verification could not be completed.'))
      .finally(() => setBusy(false));
  }, []);

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      await login(email, password);
      const token = new URL(window.location.href).searchParams.get('acceptInvitation');
      if (token) {
        await platformRequest('/api/auth/invitations/accept', 'POST', { token });
        const url = new URL(window.location.href);
        url.searchParams.delete('acceptInvitation');
        window.history.replaceState({}, '', url);
      }
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to sign in.');
    }
  };

  const handleRegister = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (portal === 'student') {
        await register({
          type: 'student', name: values.name || '', email, password,
          ageBand: (values.ageBand || '18_plus') as 'under_13' | '13_15' | '16_17' | '18_plus',
          ...(values.guardianEmail ? { guardianEmail: values.guardianEmail } : {}),
        });
      } else if (portal === 'parent') {
        await register({ type: 'parent', name: values.name || '', email, password });
      } else {
        await register({
          type: 'school', schoolName: values.schoolName || '', countryCode,
          address: values.address || '', institutionalEmail: values.institutionalEmail || '',
          adminName: values.adminName || '', adminEmail: email, password,
          boardId: values.boardId || '',
          ...(values.website ? { website: values.website } : {}),
          ...(values.registrationDetails ? { registrationDetails: values.registrationDetails } : {}),
        });
      }
      setMessage('Registration received. Check your email to verify your account and complete any required review.');
      setMode('login');
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Registration could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (resetToken) {
        const result = await platformRequest<{ message: string }>('/api/auth/password/reset', 'POST', { token: resetToken, password });
        setMessage(result.message);
        setResetToken('');
        const url = new URL(window.location.href);
        url.searchParams.delete('resetPassword');
        window.history.replaceState({}, '', url);
      } else {
        const result = await platformRequest<{ message: string }>('/api/auth/password/forgot', 'POST', { email });
        setMessage(result.message);
      }
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Password recovery could not be requested.');
    } finally {
      setBusy(false);
    }
  };

  const portalOptions: { id: Portal; label: string }[] = [
    { id: 'student', label: 'Student' }, { id: 'parent', label: 'Parent' }, { id: 'school', label: 'School' },
  ];

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#0B0F19] p-4 text-slate-100">
      <section className="w-full max-w-xl space-y-6">
        <header className="text-center">
          <h1 className="text-3xl font-bold">StudyOS</h1>
          <p className="mt-2 text-sm text-slate-400">Secure learning and academic progress</p>
        </header>
        <nav className="grid grid-cols-3 gap-2" aria-label="Choose your portal">
          {portalOptions.map((option) => (
            <button key={option.id} type="button" onClick={() => { setPortal(option.id); setError(''); }}
              className={`rounded-lg px-3 py-2 text-sm ${portal === option.id ? 'bg-cyan-700 text-white' : 'bg-slate-800 text-slate-300'}`}>
              {option.label} Portal
            </button>
          ))}
        </nav>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
          <h2 className="mb-1 text-xl font-semibold">
            {mode === 'register' ? `Create ${portal === 'school' ? 'school' : portal} account` : mode === 'reset' ? 'Recover password' : `Sign in to ${portal} portal`}
          </h2>
          {error && <p role="alert" className="my-4 rounded-lg border border-red-900 bg-red-950/50 p-3 text-sm text-red-300">{error}</p>}
          {message && <p role="status" className="my-4 rounded-lg border border-emerald-900 bg-emerald-950/40 p-3 text-sm text-emerald-300">{message}</p>}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <label className="block text-sm text-slate-300">Email
                <input className={`${fieldClass} mt-1`} type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
              </label>
              <label className="block text-sm text-slate-300">Password
                <input className={`${fieldClass} mt-1`} type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
              </label>
              <button disabled={isLoading} className="w-full rounded-lg bg-cyan-600 px-4 py-2.5 font-medium disabled:opacity-50">
                {isLoading ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="mt-5 space-y-4">
              {portal === 'school' ? (
                <>
                  <label className="block text-sm text-slate-300">Official school name<input className={`${fieldClass} mt-1`} required maxLength={200} value={values.schoolName || ''} onChange={(event) => update('schoolName', event.target.value)} /></label>
                  <label className="block text-sm text-slate-300">Country code<input className={`${fieldClass} mt-1`} required minLength={2} maxLength={2} value={countryCode} onChange={(event) => update('countryCode', event.target.value.toUpperCase())} /></label>
                  <label className="block text-sm text-slate-300">School address<textarea className={`${fieldClass} mt-1`} required minLength={5} maxLength={500} value={values.address || ''} onChange={(event) => update('address', event.target.value)} /></label>
                  <label className="block text-sm text-slate-300">Institutional email<input className={`${fieldClass} mt-1`} type="email" required value={values.institutionalEmail || ''} onChange={(event) => update('institutionalEmail', event.target.value)} /></label>
                  <label className="block text-sm text-slate-300">Administrator full name<input className={`${fieldClass} mt-1`} required value={values.adminName || ''} onChange={(event) => update('adminName', event.target.value)} /></label>
                  <label className="block text-sm text-slate-300">Administrator email<input className={`${fieldClass} mt-1`} type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
                  <label className="block text-sm text-slate-300">Curriculum/board<select className={`${fieldClass} mt-1`} required value={values.boardId || ''} onChange={(event) => update('boardId', event.target.value)}><option value="">Select a board</option>{[...new Map(curricula.map((entry) => [entry.boardId, entry])).values()].map((entry) => <option key={entry.boardId} value={entry.boardId}>{entry.boardName}</option>)}</select></label>
                  <label className="block text-sm text-slate-300">Website (optional)<input className={`${fieldClass} mt-1`} type="url" pattern="https://.*" value={values.website || ''} onChange={(event) => update('website', event.target.value)} /></label>
                  <label className="block text-sm text-slate-300">Institution registration details (optional)<textarea className={`${fieldClass} mt-1`} maxLength={500} value={values.registrationDetails || ''} onChange={(event) => update('registrationDetails', event.target.value)} /></label>
                </>
              ) : (
                <>
                  <label className="block text-sm text-slate-300">Full name<input className={`${fieldClass} mt-1`} required value={values.name || ''} onChange={(event) => update('name', event.target.value)} /></label>
                  <label className="block text-sm text-slate-300">Email<input className={`${fieldClass} mt-1`} type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
                  {portal === 'student' && <>
                    <label className="block text-sm text-slate-300">Age range<select className={`${fieldClass} mt-1`} value={values.ageBand || '18_plus'} onChange={(event) => update('ageBand', event.target.value)}><option value="under_13">Under 13</option><option value="13_15">13–15</option><option value="16_17">16–17</option><option value="18_plus">18 or older</option></select></label>
                    {values.ageBand && values.ageBand !== '18_plus' && <label className="block text-sm text-slate-300">Parent/guardian email<input className={`${fieldClass} mt-1`} type="email" required value={values.guardianEmail || ''} onChange={(event) => update('guardianEmail', event.target.value)} /></label>}
                  </>}
                </>
              )}
              <label className="block text-sm text-slate-300">Password (at least 12 characters)<input className={`${fieldClass} mt-1`} type="password" minLength={12} autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
              <button disabled={busy} className="w-full rounded-lg bg-cyan-600 px-4 py-2.5 font-medium disabled:opacity-50">{busy ? 'Submitting…' : 'Create account'}</button>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handlePasswordReset} className="mt-5 space-y-4">
              {resetToken
                ? <label className="block text-sm text-slate-300">New password (at least 12 characters)<input className={`${fieldClass} mt-1`} type="password" minLength={12} autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
                : <label className="block text-sm text-slate-300">Account email<input className={`${fieldClass} mt-1`} type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>}
              <button disabled={busy} className="w-full rounded-lg bg-cyan-600 px-4 py-2.5 font-medium disabled:opacity-50">{resetToken ? 'Update password' : 'Send recovery email'}</button>
            </form>
          )}

          <div className="mt-5 flex justify-center gap-4 text-sm">
            {mode === 'login' ? <>
              <button type="button" className="text-cyan-400 hover:underline" onClick={() => setMode('register')}>Create an account</button>
              <button type="button" className="text-cyan-400 hover:underline" onClick={() => setMode('reset')}>Forgot password?</button>
            </> : <button type="button" className="text-cyan-400 hover:underline" onClick={() => { setMode('login'); setError(''); }}>Back to sign in</button>}
          </div>
          <p className="mt-6 text-center text-xs text-slate-500">School accounts remain pending until institutional email and supporting evidence are reviewed by a StudyOS administrator.</p>
        </div>
      </section>
    </main>
  );
};
