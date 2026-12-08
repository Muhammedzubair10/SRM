-- ─────────────────────────────────────────────────────────────────────────────
-- 0024 — the amount that actually arrived for a UPI payment
--
-- A manual scan-and-pay flow has no gateway to confirm the total. The admin types the amount seen on the bank statement; if it is short,
-- the approval is refused instead of confirming an order that was underpaid.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.payments
  add column if not exists amount_received numeric(10,2),
  add column if not exists amount_mismatch boolean not null default false;

comment on column public.payments.amount_received is 'What the admin saw land in the account, for manual UPI verification';
comment on column public.payments.amount_mismatch is 'True when the customer paid less than the order total';
