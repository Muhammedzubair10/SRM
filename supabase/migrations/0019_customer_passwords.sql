-- ─────────────────────────────────────────────────────────────────────────────
-- 0019 — e-mail + password accounts for customers
--
-- Google sign-in stays, but an account that people understand needs a normal sign-up: name, e-mail, password. Only an scrypt hash and its salt
-- are stored; the password itself never reaches the database or a log. Idempotent: safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.customers add column if not exists password_hash text;
alter table public.customers add column if not exists last_login_at timestamptz;

-- Fast customer lists in the admin (newest first, and "how many joined this month").
create index if not exists customers_created_idx on public.customers (created_at desc);

comment on column public.customers.password_hash is 'scrypt hash and salt, formatted as scrypt$<salt hex>$<hash hex>; null when the account only uses Google';
