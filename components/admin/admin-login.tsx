'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { BrandMark } from '@/components/ui/brand-mark';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

/**
 * Admin sign-in. Credentials are verified by the backend, which sets an HttpOnly session cookie
 * (via the same-origin proxy). Nothing is checked, stored or hard-coded in the browser.
 */
export function AdminLogin({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [mfaStep, setMfaStep] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const finish = () => { router.replace(next); router.refresh(); };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (mfaStep) {
        await api.admin.auth.verifyMfa(code.trim());
        finish();
      } else {
        const result = await api.admin.auth.login(email.trim(), password);
        if (result.mfaRequired) setMfaStep(true); else finish();
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="admin-login-page">
      <div className="admin-login-aside">
        <div className="admin-login-logo"><BrandMark /></div>
        <div className="admin-aside-copy">
          <span className="eyebrow">SRM store console</span>
          <h1>Orders, money and<br />the catalogue in one place.</h1>
          <p>Sign in to check payments, read orders and keep the shop current.</p>
        </div>
        <div className="admin-aside-foot"><span>SRM store console</span><span>Owner access</span></div>
      </div>

      <div className="admin-login-form-wrap">
        <div className="admin-login-form">
          <span className="eyebrow">Admin sign-in</span>
          <h2>Sign in</h2>
          <p>Use the admin email and password for this store.</p>
          <form onSubmit={submit}>
            {!mfaStep ? (
              <>
                <label>Admin email<input type="email" autoComplete="username" value={email} onChange={event => { setEmail(event.target.value); setError(''); }} required maxLength={254} /></label>
                <label>Password
                  <div className="password-input">
                    <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={event => { setPassword(event.target.value); setError(''); }} required maxLength={256} />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? 'Hide' : 'Show'}</button>
                  </div>
                </label>
              </>
            ) : (
              <label>Verification code<input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={event => { setCode(event.target.value.replace(/\D/g, '')); setError(''); }} required placeholder="6 digits" /></label>
            )}
            {error && <p className="admin-login-error" role="alert">{error}</p>}
            <button className="admin-primary-btn admin-login-submit" type="submit" disabled={busy}>
              {busy ? 'Signing in…' : mfaStep ? 'Verify' : 'Sign in'} <ArrowRight size={16} />
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
