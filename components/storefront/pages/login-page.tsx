'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, Mail, ShieldCheck } from 'lucide-react';
import { BrandMark } from '@/components/ui/brand-mark';
import { SmartImage } from '@/components/ui/smart-image';
import { RouteLink } from '@/components/ui/route-link';
import { Footer } from '@/components/storefront/footer';
import { useUi } from '@/components/providers/app-providers';
import { useStorefrontData } from '@/components/providers/storefront-data';
import { useCustomer } from '@/lib/hooks/use-customer';
import { api } from '@/lib/api/client';
import { errorMessage, isUnauthorized } from '@/lib/api/errors';

/** Must match OTP_CODE_LENGTH on the server (6 digits by default). */
const OTP_LENGTH = 6;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function LoginPage({ returnTo = null }: { returnTo?: string | null }) {
  // `returnTo` was validated on the server (lib/return-to.ts): a same-site path that is never /login.
  const destination = returnTo ?? '/account';
  const { legalPages } = useStorefrontData();
  const { transition: onTransition, notify } = useUi();
  const router = useRouter();
  const { customer, setCustomer } = useCustomer();
  const [requestId, setRequestId] = useState('');
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [email, setEmail] = useState('');
  const [otpStep, setOtpStep] = useState(false);
  const [otp, setOtp] = useState(Array<string>(OTP_LENGTH).fill(''));
  const [verified, setVerified] = useState(false);
  /** Seconds until Resend is available again. It only starts after a code was really sent (never after a failure). */
  const [cooldown, setCooldown] = useState(0);
  const [resentTo, setResentTo] = useState('');
  const inFlight = useRef(false);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  // Already signed in → go straight to the account area.
  // The cached customer can be stale (expired or revoked session), and a protected page would bounce straight back here, so confirm with the server first.
  useEffect(() => {
    if (!customer || otpStep || verified) return;
    let live = true;
    api.auth.me().then(() => { if (live) router.replace(destination); }).catch(error => { if (live && isUnauthorized(error)) setCustomer(null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer, otpStep, verified, router, destination]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  const requestCode = async (resend = false) => {
    if (inFlight.current) return; // a request is already running: a second click does nothing
    inFlight.current = true;
    setBusy(true); setAuthError(''); setResentTo('');
    try {
      const result = await api.auth.requestOtp(email);
      setRequestId(result.requestId);
      setOtpStep(true);
      setCooldown(result.resendAfterSeconds); // only reached when the provider accepted the send / resend
      if (resend) setResentTo(email);
      notify(resend ? 'Verification code resent.' : 'Verification code sent.');
    } catch (error) {
      setAuthError(errorMessage(error));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const sendOtp = (event: FormEvent) => { event.preventDefault(); if (busy) return; if (!EMAIL_PATTERN.test(email.trim())) { setAuthError('Enter a valid email address.'); return; } void requestCode(); };
  const verify = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!otp.every(digit => digit !== '')) { notify(`Enter all ${OTP_LENGTH} digits to continue.`); return; }
    setBusy(true); setAuthError('');
    try {
      const session = await api.auth.verifyOtp({ requestId, email: email.trim(), code: otp.join('') });
      setCustomer(session.customer);
      setVerified(true);
      notify('Signed in.');
      if (returnTo) router.replace(returnTo);
    } catch (error) {
      setAuthError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return <><main className="login-page"><div className="login-editorial"><SmartImage src="/images/campaign/menswear-portrait-framed.webp" alt="Editorial campaign model wearing modern menswear" eager /><div className="login-editorial-shade" /><div className="login-editorial-copy"><span className="eyebrow">THE EVERYDAY, ELEVATED</span><h1>Wear what's<br /><em>next.</em></h1><p>Discover considered essentials and a more personal kind of style.</p><span className="editorial-bottom">SRM / SRM</span></div></div><div className="login-panel-wrap"><div className="login-panel">{verified ? <div className="login-success"><div className="success-mark"><Check size={24} /></div><span className="eyebrow">YOU'RE IN</span><h2>Welcome to SRM.</h2><p>You're signed in. Your orders and saved details are in your account.</p><RouteLink href="/collections/all" className="button button-dark" onClick={onTransition}>START EXPLORING <ArrowRight size={16} /></RouteLink></div> : <><div className="login-brand"><BrandMark /><span className="eyebrow">YOUR STYLE, YOUR SPACE</span></div><h2>{otpStep ? 'One last step.' : 'Good to have you here.'}</h2><p>{otpStep ? `Enter the ${OTP_LENGTH}-digit code sent to ${email}.` : 'Sign in or create an account to keep your favourites, orders and details in one place.'}</p><form onSubmit={sendOtp} hidden={otpStep}><label htmlFor="email-address">EMAIL ADDRESS</label><div className="mobile-number-field"><span><Mail size={14} /></span><input id="email-address" autoComplete="email" type="email" inputMode="email" maxLength={254} required value={email} onChange={e => setEmail(e.target.value.trim())} placeholder="you@example.com" /></div>{authError && !otpStep && <p className="form-error-banner" role="alert">{authError}</p>}<button className="button button-dark login-submit" type="submit" disabled={busy}>{busy ? 'SENDING…' : 'SEND CODE'} <ArrowRight size={16} /></button>{legalPages.length > 0 && <div className="login-terms">By continuing, you agree to our {legalPages.map((page, index) => <span key={page.slug}>{index > 0 && ' and '}<RouteLink href={`/policies/${page.slug}`} onClick={onTransition}>{page.title}</RouteLink></span>)}.</div>}</form>{otpStep && <form onSubmit={verify}><label>ENTER VERIFICATION CODE</label><div className="otp-fields">{otp.map((digit, index) => <input key={index} ref={el => { inputs.current[index] = el; }} value={digit} maxLength={1} inputMode="numeric" aria-label={`Verification code digit ${index + 1}`} onChange={e => { const next = [...otp]; next[index] = e.target.value.replace(/\D/g, '').slice(-1); setOtp(next); if (next[index] && index < OTP_LENGTH - 1) inputs.current[index + 1]?.focus(); }} onKeyDown={e => { if (e.key === 'Backspace' && !otp[index] && index > 0) inputs.current[index - 1]?.focus(); }} />)}</div>{authError && <p className="form-error-banner" role="alert">{authError}</p>}<button className="button button-dark login-submit" type="submit" disabled={busy}>{busy ? 'VERIFYING…' : 'VERIFY & CONTINUE'} <ArrowRight size={16} /></button><button className="text-link otp-back" type="button" onClick={() => { setOtpStep(false); setCooldown(0); setResentTo(''); setOtp(Array<string>(OTP_LENGTH).fill('')); }}>CHANGE EMAIL ADDRESS</button>{resentTo && <p className="otp-status" role="status">A new code was sent to {resentTo}.</p>}<button className="text-link otp-resend" type="button" onClick={() => void requestCode(true)} disabled={busy || cooldown > 0}>{busy ? 'WORKING…' : cooldown > 0 ? `RESEND CODE IN ${cooldown}S` : 'RESEND CODE'}</button></form>}<div className="login-security"><ShieldCheck size={16} /><span>Your details stay private and secure.</span></div></>}</div><div className="login-back-link"><RouteLink href="/" onClick={onTransition}><ArrowLeft size={15} /> BACK TO SHOP</RouteLink></div></div></main><Footer /></>;
}
