-- Shared app settings (e.g. customer WhatsApp message style) + per-worker Urdu letters.
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
create policy sel_staff on public.app_settings for select to authenticated using (public.is_staff());
create policy all_owner on public.app_settings for all to authenticated using (public.is_owner()) with check (public.is_owner());

alter table public.profiles add column urdu_script text not null default 'arabic'
  check (urdu_script in ('arabic', 'roman'));
