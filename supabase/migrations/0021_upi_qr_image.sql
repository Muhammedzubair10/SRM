-- ─────────────────────────────────────────────────────────────────────────────
-- 0021 — the shop can use its own UPI QR image
--
-- Some banks and UPI apps hand the merchant a QR image (or the merchant wants a branded one). When this holds a URL, the confirmation screen
-- shows that image instead of drawing a code from the VPA. The generated code remains the fallback and still carries the exact amount.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.store_settings add column if not exists upi_qr_url text not null default '';

comment on column public.store_settings.upi_qr_url is 'Optional uploaded UPI QR image; when empty the storefront draws a QR from upi_vpa and the order total';
