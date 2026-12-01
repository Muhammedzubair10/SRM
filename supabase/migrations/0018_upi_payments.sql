-- ─────────────────────────────────────────────────────────────────────────────
-- 0018 — UPI (scan-and-pay) checkout
--
-- There is no payment provider in the loop: the customer pays from their own UPI app to the shop's VPA, then submits the transaction
-- reference (UTR) and, optionally, a screenshot. The order stays `pending_payment` with `payment_status = 'pending_verification'` until an
-- admin checks the money arrived. The UTR is unique across the shop so one payment cannot be claimed twice. Idempotent: safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.store_settings
  add column if not exists upi_enabled    boolean not null default false,
  add column if not exists upi_vpa        text    not null default '',
  add column if not exists upi_payee_name text    not null default '';

alter table public.payments
  add column if not exists utr               text,
  add column if not exists proof_path        text,
  add column if not exists submitted_at      timestamptz,
  add column if not exists verified_at       timestamptz,
  add column if not exists verified_by       uuid references public.admin_users(id) on delete set null,
  add column if not exists verification_note text;

-- One UTR can only ever settle one order, whatever the case or spacing the customer typed.
create unique index if not exists payments_utr_unique on public.payments (upper(regexp_replace(utr, '\s', '', 'g'))) where utr is not null;

-- `orders.payment_status` is a CHECK, not an enum: add the manual-review state by rebuilding the constraint under whatever name it has.
do $$
declare name text;
begin
  for name in
    select conname from pg_constraint
    where conrelid = 'public.orders'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%payment_status%'
  loop
    execute format('alter table public.orders drop constraint %I', name);
  end loop;
  alter table public.orders add constraint orders_payment_status_check
    check (payment_status in ('unpaid', 'pending', 'pending_verification', 'paid', 'failed', 'cod_pending', 'refunded'));
end $$;

-- Screenshots of the payment confirmation. Private: only the server (service role) reads them, and admins get short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 3145728, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

comment on column public.payments.utr is 'UPI transaction reference the customer typed; unique across the shop';
comment on column public.payments.proof_path is 'Object path in the private payment-proofs bucket, when the customer attached a screenshot';

-- ── Manual UPI approval ──────────────────────────────────────────────────────
-- `transition_order` does not allow pending_payment → confirmed (that hop used to be the provider's job), so verification gets its own small,
-- auditable function: it records who approved the money and writes the same status-history row every other transition writes.
create or replace function public.confirm_upi_payment(p_order uuid, p_actor uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  o orders%rowtype;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'not_found'; end if;
  if o.payment_method <> 'upi' then raise exception 'not_upi_order'; end if;
  if o.payment_status = 'paid' then
    return; -- idempotent: a second click changes nothing
  end if;
  if o.status = 'cancelled' then raise exception 'order_cancelled'; end if;

  update orders set
    payment_status = 'paid',
    status = case when o.status = 'pending_payment' then 'confirmed' else o.status end,
    updated_at = now()
  where id = p_order;

  insert into order_status_history (order_id, from_status, to_status, actor_type, actor_id, note)
  values (p_order, o.status, case when o.status = 'pending_payment' then 'confirmed' else o.status end, 'admin', p_actor,
          coalesce(p_note, 'UPI payment verified'));
end $$;
