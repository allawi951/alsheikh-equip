-- 008: several machines in one booking. Each machine stays its own bookings row (so the per-machine
-- overlap rule, availability and per-machine reports keep working); rows of one booking share group_id.
-- Additive only: existing bookings keep group_id null.
alter table public.bookings add column if not exists group_id uuid;
create index if not exists bookings_group_id_idx on public.bookings (group_id) where group_id is not null;
