'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Eye, EyeOff, Loader2 } from 'lucide-react';
import { BrandMark } from '@/components/ui/brand-mark';
import { RouteLink } from '@/components/ui/route-link';
import { useUi } from '@/components/providers/app-providers';
import { useCustomer } from '@/lib/hooks/use-customer';
import { api } from '@/lib/api/client';
import { errorMessage, fieldMessage } from '@/lib/api/errors';

/** Where a reset link lands: one password field, one confirmation, then the customer is signed in on the new password. */
export function ResetPasswordPage({ token }: { token: string | null }) {
  const router = useRouter();
  const { transition } = useUi();
  const { setCustomer } = useCustomer();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    if (!token) setError('This link is missing its token. Ask for a new reset email.');
  }, [token]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (inFlight.current || !token) return;
    setError('');
    if (password.length < 8) { setError('Use at least 8 characters for your password.'); return; }
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    inFlight.current = true;
    setBusy(true);
    try {
      await api.auth.resetPassword({ token, password });
      const me = await api.auth.me(undefined, { forwardCookies: true }).catch(() => null);
      if (me) setCustomer(me);
      setDone(true);
    } catch (failure) {
      setError(fieldMessage(failure, 'password') || errorMessage(failure));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <main className="auth-shell">
      <section className="auth-story">
        <div className="auth-story-top">
          <BrandMark />
          <RouteLink href="/collections/all" className="auth-browse" onClick={transition}>Keep browsing <ArrowRight size={14} /></RouteLink>
        </div>
        <div className="auth-story-copy">
          <span className="auth-eyebrow">Account security</span>
          <h1>Pick something only you would know.</h1>
          <p>A good password is long, and it is not a word from the dictionary.</p>
        </div>
        <ul className="auth-perks">
          <li><Check size={15} /> The link works once and expires after 30 minutes.</li>
          <li><Check size={15} /> Signing in elsewhere stops working once you change it.</li>
        </ul>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          {done ? (
            <div className="auth-done">
              <span className="auth-check"><Check size={22} /></span>
              <span className="auth-eyebrow">ALL SET</span>
              <h2>Password changed.</h2>
              <p>You are signed in with the new password. Any other device has been signed out.</p>
              <button type="button" className="btn btn-primary" onClick={() => router.push('/account')}>Go to your account <ArrowRight size={16} /></button>
            </div>
          ) : (
            <>
              <h2>Choose a new password</h2>
              <p className="auth-lede">Enter it twice so we know it is the one you meant.</p>
              <form className="auth-form" onSubmit={submit} noValidate>
                <label className="auth-field">
                  <span>New password</span>
                  <span className="auth-password">
                    <input type={reveal ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={72} placeholder="At least 8 characters" />
                    <button type="button" onClick={() => setReveal(value => !value)} aria-label={reveal ? 'Hide password' : 'Show password'}>{reveal ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                  </span>
                </label>
                <label className="auth-field">
                  <span>Repeat it</span>
                  <input type={reveal ? 'text' : 'password'} value={confirm} onChange={event => setConfirm(event.target.value)} autoComplete="new-password" maxLength={72} placeholder="Same password again" />
                </label>
                {error && <p className="form-error-banner" role="alert">{error}</p>}
                <button className="btn btn-primary auth-submit" type="submit" disabled={busy || !token}>
                  {busy ? <><Loader2 size={15} className="spin" /> PLEASE WAITâ€¦</> : <>SAVE PASSWORD <ArrowRight size={15} /></>}
                </button>
              </form>
              <RouteLink href="/login" className="auth-back" onClick={transition}>Back to sign in</RouteLink>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
