-- ─────────────────────────────────────────────────────────────────────────────
-- 0023 — "forgot password" for customer accounts
--
-- A reset link is single-use and short-lived: only the SHA-256 of the token is stored, so a database dump cannot be used to take over an account.
-- Using it also drops every existing session for that customer.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.customer_password_resets (
  token_hash  text primary key,
  customer_id uuid not null references public.customers(id) on delete cascade,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists customer_password_resets_customer_idx on public.customer_password_resets (customer_id, created_at desc);

comment on table public.customer_password_resets is 'Single-use password reset tokens; only the sha256 of the token is stored';
