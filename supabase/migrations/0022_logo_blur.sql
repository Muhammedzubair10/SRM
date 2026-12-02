-- ─────────────────────────────────────────────────────────────────────────────
-- 0022 — hiding a supplier's brand mark on product photography
--
-- A person draws boxes over the mark in the admin; the server renders a blurred derivative and deletes the untouched file from the public bucket.
-- The original is kept in a private bucket so the operation can be repeated (a different blur strength, another mask) without asking the owner
-- to find the photo again. `logo_blur_runs` is the audit trail: which file, which boxes, what came out.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.logo_blur_runs (
  id          uuid primary key default gen_random_uuid(),
  source_path text,
  output_path text not null,
  masks       jsonb not null default '[]',
  width       integer,
  height      integer,
  created_by  uuid references public.admin_users(id) on delete set null,
  created_at  timestamptz not null default now()
);

create index if not exists logo_blur_runs_created_idx on public.logo_blur_runs (created_at desc);

-- Originals live here, private: the service role can read them, the storefront cannot.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media-originals', 'media-originals', false, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do nothing;

comment on table public.logo_blur_runs is 'One row per logo-blur render: the boxes drawn, and the file that replaced the original';
