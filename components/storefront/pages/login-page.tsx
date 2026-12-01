'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, ShieldCheck, Truck, Undo2 } from 'lucide-react';
import { BrandMark } from '@/components/ui/brand-mark';
import { RouteLink } from '@/components/ui/route-link';
import { useUi } from '@/components/providers/app-providers';
import { useCustomer } from '@/lib/hooks/use-customer';
import { api } from '@/lib/api/client';
import { errorMessage, isUnauthorized } from '@/lib/api/errors';

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '';

type GoogleAccounts = {
  accounts: {
    id: {
      initialize: (config: { client_id: string; callback: (response: { credential?: string }) => void; ux_mode?: 'popup' | 'redirect'; auto_select?: boolean }) => void;
      renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
      cancel: () => void;
    };
  };
};
const google = () => (window as unknown as { google?: GoogleAccounts }).google;

export function LoginPage({ returnTo = null }: { returnTo?: string | null }) {
  // `returnTo` was validated on the server (lib/return-to.ts): a same-site path that is never /login.
  const destination = returnTo ?? '/account';
  const { transition: onTransition, notify } = useUi();
  const router = useRouter();
  const { customer, setCustomer } = useCustomer();
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [verified, setVerified] = useState(false);
  const [ready, setReady] = useState(false);
  const buttonHost = useRef<HTMLDivElement | null>(null);
  const inFlight = useRef(false);

  // Already signed in → go straight to the account area. The cached customer can be stale, so confirm with the server first.
  useEffect(() => {
    if (!customer || verified) return;
    let live = true;
    api.auth.me().then(() => { if (live) router.replace(destination); }).catch(error => { if (live && isUnauthorized(error)) setCustomer(null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer, verified, router, destination]);

  const signIn = useCallback(async (credential: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setAuthError('');
    try {
      const session = await api.auth.googleSignIn(credential);
      setCustomer(session.customer);
      setVerified(true);
      notify('Signed in.');
      if (returnTo) router.replace(returnTo);
    } catch (error) {
      setAuthError(errorMessage(error));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [notify, returnTo, router, setCustomer]);

  /** Google Identity Services: load the SDK, then render the official button and (once) the One Tap prompt. */
  useEffect(() => {
    if (!CLIENT_ID) { setAuthError('Google sign-in is not configured for this store yet.'); return; }
    let live = true;
    const start = () => {
      const sdk = google();
      if (!live || !sdk || !buttonHost.current) return false;
      sdk.accounts.id.initialize({ client_id: CLIENT_ID, callback: response => { if (response.credential) void signIn(response.credential); }, ux_mode: 'popup', auto_select: false });
      sdk.accounts.id.renderButton(buttonHost.current, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'center', width: 320 });
      setReady(true);
      return true;
    };
    if (start()) return () => { google()?.accounts.id.cancel(); };
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => { if (live) start(); };
    script.onerror = () => { if (live) setAuthError('Google sign-in could not load. Check your connection and try again.'); };
    document.head.appendChild(script);
    return () => { live = false; google()?.accounts.id.cancel(); };
  }, [signIn]);

  return (
    <main className="auth-shell">
      <section className="auth-story">
        <div className="auth-story-top">
          <RouteLink href="/" className="auth-brand" onClick={onTransition} aria-label="SRM home"><BrandMark /></RouteLink>
          <RouteLink href="/collections/all" className="auth-browse" onClick={onTransition}>BROWSE THE SHOP <ArrowRight size={14} /></RouteLink>
        </div>

        <div className="auth-story-copy">
          <span className="auth-eyebrow">MEMBERS’ ENTRY</span>
          <h1>Your wardrobe,<br /><em>remembered.</em></h1>
          <p>One sign-in keeps your orders, saved pieces and delivery details together — on every device, every visit.</p>
        </div>

        <ul className="auth-perks">
          <li><Truck size={16} /><span><strong>Order tracking</strong> that follows the parcel, not your inbox.</span></li>
          <li><Undo2 size={16} /><span><strong>Returns in one tap</strong> from your order history.</span></li>
          <li><Check size={16} /><span><strong>Saved favourites</strong> waiting where you left them.</span></li>
        </ul>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          {verified ? (
            <div className="auth-done">
              <span className="auth-check"><Check size={22} /></span>
              <span className="auth-eyebrow">YOU’RE IN</span>
              <h2>Welcome to SRM.</h2>
              <p>Your orders and saved details are ready in your account.</p>
              <RouteLink href="/collections/all" className="btn btn-primary" onClick={onTransition}>START BROWSING <ArrowRight size={16} /></RouteLink>
            </div>
          ) : (
            <>
              <span className="auth-eyebrow">SIGN IN OR CREATE ACCOUNT</span>
              <h2>Continue with Google</h2>
              <p className="auth-lede">No passwords to remember. We only receive your name and e-mail address.</p>

              <div className="auth-google" ref={buttonHost} data-ready={ready} aria-busy={!ready} />

              {!ready && !authError && <p className="auth-hint" role="status">Preparing secure sign-in…</p>}
              {authError && <p className="form-error-banner" role="alert">{authError}</p>}
              {busy && <p className="auth-hint" role="status">Signing you in…</p>}

              <p className="auth-terms">By continuing you agree to our <RouteLink href="/policies/terms" onClick={onTransition}>terms</RouteLink> and <RouteLink href="/policies/privacy" onClick={onTransition}>privacy policy</RouteLink>.</p>
            </>
          )}

          <div className="auth-security"><ShieldCheck size={15} /><span>Google verifies you; SRM never sees a password.</span></div>
        </div>
      </section>
    </main>
  );
}
