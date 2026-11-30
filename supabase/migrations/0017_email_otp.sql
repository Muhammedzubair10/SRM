-- ─────────────────────────────────────────────────────────────────────────────
-- 0017 — customer sign-in by e-mailed code (Resend) instead of SMS OTP (MSG91)
--
-- Customers are now identified by their e-mail address; the phone number becomes optional profile data that the checkout still collects.
-- `otp_requests` keeps the same shape and gains `email`, so the request → verify flow (single-use requestId, hashed code, attempt counter,
-- short TTL) is unchanged. Idempotent: safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── customers: e-mail is the login identity ──
alter table public.customers alter column phone drop not null;
alter table public.customers add column if not exists email_verified_at timestamptz;

-- One account per address, case-insensitively. Partial index so legacy rows with a NULL e-mail stay valid.
create unique index if not exists customers_email_unique on public.customers (lower(email)) where email is not null;

-- ── otp_requests: address-bound, single-use, hashed code ──
alter table public.otp_requests alter column phone drop not null;
alter table public.otp_requests add column if not exists email text;
alter table public.otp_requests add column if not exists consumed_at timestamptz;
create index if not exists otp_email_idx on public.otp_requests (email, created_at desc);

comment on column public.otp_requests.code_hash is 'sha256("<request id>:<code>") — the plaintext code is never stored';
comment on column public.otp_requests.email is 'Address the code was e-mailed to; /auth/otp/verify must match it';
