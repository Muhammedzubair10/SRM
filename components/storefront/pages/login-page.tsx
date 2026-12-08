'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Eye, EyeOff, Loader2 } from 'lucide-react';
import { BrandMark } from '@/components/ui/brand-mark';
import { RouteLink } from '@/components/ui/route-link';
import { useUi } from '@/components/providers/app-providers';
import { useCustomer } from '@/lib/hooks/use-customer';
import { useStorefrontData } from '@/components/providers/storefront-data';
import { api } from '@/lib/api/client';
import { errorMessage, fieldMessage, isUnauthorized } from '@/lib/api/errors';
import { emailProblem, normaliseEmail } from '@/lib/email-rules';

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '';
type Mode = 'signin' | 'signup' | 'forgot';

type GoogleAccounts = {
  accounts: { id: { initialize: (config: Record<string, unknown>) => void; renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void; cancel: () => void } };
};
const google = () => (window as unknown as { google?: GoogleAccounts }).google;

function ForgotPanel({ email, setEmail, busy, error, sent, onSubmit, onBack }: {
  email: string; setEmail: (value: string) => void; busy: boolean; error: string; sent: boolean;
  onSubmit: (event: React.FormEvent) => void; onBack: () => void;
}) {
  if (sent) {
    return (
      <div className="auth-done">
        <span className="auth-check"><Check size={22} /></span>
        <span className="auth-eyebrow">CHECK YOUR INBOX</span>
        <h2>Reset link sent.</h2>
        <p>
          If <strong>{email}</strong> has an account, a link to choose a new password is on its way. It works once and expires in 30 minutes.
        </p>
        <p className="auth-hint">Nothing arrived? Check the spam folder, then try again.</p>
        <button type="button" className="btn btn-primary" onClick={onBack}>Back to sign in <ArrowRight size={16} /></button>
      </div>
    );
  }

  return (
    <>
      <h2>Forgot your password?</h2>
      <p className="auth-lede">Enter the Gmail address on your account and we will email you a link to choose a new password.</p>
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        <label className="auth-field">
          <span>Email address</span>
          <input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" maxLength={254} placeholder="you@gmail.com" autoFocus />
        </label>
        {error && <p className="form-error-banner" role="alert">{error}</p>}
        <button className="btn btn-primary auth-submit" type="submit" disabled={busy}>
          {busy ? <><Loader2 size={15} className="spin" /> PLEASE WAIT…</> : <>SEND RESET LINK <ArrowRight size={15} /></>}
        </button>
      </form>
      <button type="button" className="auth-back" onClick={onBack}>Back to sign in</button>
    </>
  );
}

export function LoginPage({ returnTo = null }: { returnTo?: string | null }) {
  const destination = returnTo ?? '/account';
  // A policy page only becomes a link once the owner has published it.
  const { legalPages } = useStorefrontData();
  const termsPage = legalPages.find(page => page.slug === 'terms') ?? null;
  const privacyPage = legalPages.find(page => page.slug === 'privacy') ?? null;
  const { transition: onTransition, notify } = useUi();
  const router = useRouter();
  const { customer, setCustomer } = useCustomer();
  const [mode, setMode] = useState<Mode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  /** Set when Google created the account: the customer still has to choose the name the shop will use. */
  const [googlePending, setGooglePending] = useState<{ email: string; name: string } | null>(null);
  const [googleName, setGoogleName] = useState('');
  const googleHost = useRef<HTMLDivElement | null>(null);
  const inFlight = useRef(false);

  // Already signed in â†’ straight to the account area, after the server confirms the cached customer is still valid.
  useEffect(() => {
    if (!customer || created) return;
    let live = true;
    api.auth.me().then(() => { if (live) router.replace(destination); }).catch(failure => { if (live && isUnauthorized(failure)) setCustomer(null); });
    return () => { live = false; };
  }, [customer, created, router, destination, setCustomer]);

  const finish = useCallback((customerName: string | null, isNew: boolean) => {
    setCreated(customerName || email.split('@')[0]);
    notify(isNew ? 'Account created. Welcome to SRM.' : 'Signed in.');
    if (returnTo) router.replace(returnTo);
  }, [email, notify, returnTo, router]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    setError('');
    if (mode === 'signup' && name.trim().length < 2) { setError('Please enter your name.'); return; }
    if (mode === 'signup' && password.length < 8) { setError('Use at least 8 characters for your password.'); return; }
    const address = normaliseEmail(email);
    if (mode === 'forgot') {
      inFlight.current = true; setBusy(true);
      try {
        await api.auth.forgotPassword(address);
        setResetSent(true);
      } catch (failure) {
        setError(errorMessage(failure));
      } finally {
        inFlight.current = false; setBusy(false);
      }
      return;
    }
    const addressProblem = emailProblem(address);
    if (addressProblem) { setError(addressProblem); return; }
    if (!password) { setError('Enter your password.'); return; }
    inFlight.current = true; setBusy(true);
    try {
      const result = mode === 'signup'
        ? await api.auth.signup({ name: name.trim(), email: address, password })
        : await api.auth.login({ email: address, password });
      setCustomer(result.customer);
      finish(result.customer.name ?? null, mode === 'signup');
    } catch (failure) {
      setError(fieldMessage(failure, 'email') || errorMessage(failure));
    } finally {
      inFlight.current = false; setBusy(false);
    }
  };

  const signInWithGoogle = useCallback(async (credential: string) => {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try {
      const session = await api.auth.googleSignIn(credential);
      setCustomer(session.customer);
      if (session.created) {
        // New account: keep the customer here and ask for the name, rather than accepting Google's display name.
        setGooglePending({ email: session.customer.email, name: session.customer.name ?? '' });
        setGoogleName(session.customer.name ?? '');
        setMode('signup');
        setBusy(false);
        inFlight.current = false;
        return;
      }
      finish(session.customer.name ?? null, false);
    } catch (failure) { setError(errorMessage(failure)); }
    finally { inFlight.current = false; setBusy(false); }
  }, [finish, setCustomer]);

  useEffect(() => {
    if (!CLIENT_ID) return;
    let live = true;
    const start = () => {
      const sdk = google();
      if (!live || !sdk || !googleHost.current) return false;
      // `locale` is what stops Google translating the button into the browser's language ("ä½¿ç”¨ Google ç»§ç»­" on a Chinese-locale machine).
      sdk.accounts.id.initialize({ client_id: CLIENT_ID, locale: 'en', callback: (response: { credential?: string }) => { if (response.credential) void signInWithGoogle(response.credential); }, ux_mode: 'popup', auto_select: false });
      sdk.accounts.id.renderButton(googleHost.current, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'center', width: 320, locale: 'en' });
      setGoogleReady(true);
      return true;
    };
    if (start()) return () => { google()?.accounts.id.cancel(); };

    // One script, however many times this effect runs: a second copy re-initialises the SDK and can fire the callback twice.
    const existing = document.querySelector<HTMLScriptElement>('script[src*="accounts.google.com/gsi/client"]');
    if (existing) {
      const onLoad = () => { if (live) start(); };
      existing.addEventListener('load', onLoad);
      const poll = window.setInterval(() => { if (start() || !live) window.clearInterval(poll); }, 150);
      return () => { live = false; window.clearInterval(poll); existing.removeEventListener('load', onLoad); google()?.accounts.id.cancel(); };
    }

    const script = document.createElement('script');
    // `hl=en` keeps the button label English even when the visitor's browser is set to another language.
    script.src = 'https://accounts.google.com/gsi/client?hl=en';
    script.async = true;
    script.onload = () => { if (live) start(); };
    document.head.appendChild(script);
    return () => { live = false; google()?.accounts.id.cancel(); };
  }, [signInWithGoogle]);

  /** Completes a Google sign-up once the customer has typed the name they want. */
  const completeGoogle = useCallback(async (event: React.FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    const name = googleName.trim();
    if (name.length < 2) { setError('Please enter the name we should use.'); return; }
    inFlight.current = true; setBusy(true); setError('');
    try {
      const customer = await api.auth.updateName(name);
      setCustomer(customer);
      setGooglePending(null);
      setCreated(name);
      notify('Account created. Welcome to SRM.');
      if (returnTo) router.replace(returnTo);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      inFlight.current = false; setBusy(false);
    }
  }, [googleName, notify, returnTo, router, setCustomer]);

  const switchMode = (next: Mode) => { setMode(next); setError(''); };

  return (
    <main className="auth-shell">
      <section className="auth-story">
        <div className="auth-story-top">
          <RouteLink href="/" className="auth-brand" onClick={onTransition} aria-label="SRM home"><BrandMark /></RouteLink>
          <RouteLink href="/collections/all" className="auth-browse" onClick={onTransition}>BROWSE THE SHOP <ArrowRight size={14} /></RouteLink>
        </div>

        <div className="auth-story-copy">
          <span className="auth-eyebrow">MEMBERS’ ACCOUNT</span>
          <h1>Your wardrobe,<br /><em>remembered.</em></h1>
          <p>One account keeps your orders, saved pieces and delivery details together — on every device, every visit.</p>
        </div>

        <ul className="auth-perks">
          <li><Check size={16} /><span><strong>Order tracking</strong> that follows the parcel, not your inbox.</span></li>
          <li><Check size={16} /><span><strong>Faster checkout</strong> with your details saved.</span></li>
          <li><Check size={16} /><span><strong>Saved favourites</strong> waiting where you left them.</span></li>
        </ul>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          {created ? (
            <div className="auth-done">
              <span className="auth-check"><Check size={22} /></span>
              <span className="auth-eyebrow">YOU’RE IN</span>
              <h2>Welcome, {created}.</h2>
              <p>Your account is ready. Orders, saved pieces and delivery details will stay here.</p>
              <RouteLink href="/collections/all" className="btn btn-primary" onClick={onTransition}>Start browsing <ArrowRight size={16} /></RouteLink>
            </div>
          ) : mode === 'forgot' ? (
            <ForgotPanel
              email={email}
              setEmail={setEmail}
              busy={busy}
              error={error}
              sent={resetSent}
              onSubmit={submit}
              onBack={() => { setMode('signin'); setError(''); setResetSent(false); }}
            />
          ) : (
            <>
              {googlePending ? (
                <>
                  <h2>One last step</h2>
                  <p className="auth-lede">Signed in with Google as <strong>{googlePending.email}</strong>. Choose the name we should use on your account.</p>
                  <form className="auth-form" onSubmit={completeGoogle} noValidate>
                    <label className="auth-field">
                      <span>Your name</span>
                      <input value={googleName} onChange={event => setGoogleName(event.target.value)} autoComplete="name" maxLength={120} placeholder="e.g. Asha Rao" autoFocus />
                    </label>
                    {error && <p className="form-error-banner" role="alert">{error}</p>}
                    <button className="btn btn-primary auth-submit" type="submit" disabled={busy}>
                      {busy ? <><Loader2 size={15} className="spin" /> PLEASE WAIT…</> : <>Create account <ArrowRight size={15} /></>}
                    </button>
                    <button type="button" className="auth-back" onClick={() => { setGooglePending(null); setError(''); }}>Use a different account</button>
                  </form>
                </>
              ) : (
              <>
              <div className="auth-tabs" role="tablist" aria-label="Account">
                <button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'active' : ''} onClick={() => switchMode('signin')}>Sign in</button>
                <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'active' : ''} onClick={() => switchMode('signup')}>Create account</button>
              </div>

              <h2>{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h2>
              <p className="auth-lede">{mode === 'signin' ? 'Sign in to see your orders and saved pieces.' : 'It takes a moment. You only need a name, an email and a password.'}</p>

              <form className="auth-form" onSubmit={submit} noValidate>
                {mode === 'signup' && (
                  <label className="auth-field">
                    <span>Your name</span>
                    <input value={name} onChange={event => setName(event.target.value)} autoComplete="name" maxLength={120} placeholder="e.g. Asha Rao" />
                  </label>
                )}
                <label className="auth-field">
                  <span>Email address</span>
                  <input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" maxLength={254} placeholder="you@example.com" />
                </label>
                <label className="auth-field">
                  <span>Password</span>
                  <span className="auth-password">
                    <input type={reveal ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} maxLength={72} placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'} />
                    <button type="button" onClick={() => setReveal(value => !value)} aria-label={reveal ? 'Hide password' : 'Show password'}>{reveal ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                  </span>
                </label>

                {mode === 'signin' && <button type="button" className="auth-forgot" onClick={() => { setMode('forgot'); setError(''); setResetSent(false); }}>Forgot password?</button>}

                {error && <p className="form-error-banner" role="alert">{error}</p>}

                <button className="btn btn-primary auth-submit" type="submit" disabled={busy}>
                  {busy ? <><Loader2 size={15} className="spin" /> PLEASE WAIT…</> : mode === 'signin' ? <>SIGN IN <ArrowRight size={15} /></> : <>CREATE ACCOUNT <ArrowRight size={15} /></>}
                </button>
              </form>

              <div className="auth-divider"><span>or</span></div>
              <div className="auth-google" ref={googleHost} data-ready={googleReady} aria-busy={!googleReady} />
              {!googleReady && CLIENT_ID && <p className="auth-hint" role="status">Loading Google sign-in…</p>}
              {googleReady && <p className="auth-hint">If the Google window stays blank, close it and use the form above.</p>}

              <p className="auth-terms">
                {/* A policy page only becomes a link once the owner has published it; until then the words stand as plain text rather
                    than pointing at a 404. */}
                {mode === 'signup' ? 'By creating an account you agree to our ' : 'By signing in you agree to our '}
                {termsPage ? <RouteLink href={`/policies/${termsPage.slug}`} onClick={onTransition}>terms</RouteLink> : 'terms'} and{' '}
                {privacyPage ? <RouteLink href={`/policies/${privacyPage.slug}`} onClick={onTransition}>privacy policy</RouteLink> : 'privacy policy'}.
              </p>
              </>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
