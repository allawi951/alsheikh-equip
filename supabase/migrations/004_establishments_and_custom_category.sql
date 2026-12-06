-- Father's establishment (separate accounts) + free-text "other" category.
-- Applied to the live project as migration 20261206125702.
create table public.establishments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  is_main boolean not null default false,
  sort int not null default 100,
  created_at timestamptz not null default now()
);
create unique index establishments_one_main on public.establishments (is_main) where is_main;
insert into public.establishments(name, is_main, sort) values
  ('مؤسسة أحمد إبراهيم الشيخ علي', true, 1),
  ('مؤسسة الوالد', false, 2);

alter table public.establishments enable row level security;
create policy sel_staff on public.establishments for select to authenticated using (public.is_staff());
create policy all_owner on public.establishments for all to authenticated using (public.is_owner()) with check (public.is_owner());

alter table public.accounts add column establishment_id uuid references public.establishments(id) on delete restrict;
update public.accounts set establishment_id = (select id from public.establishments where is_main);
alter table public.accounts alter column establishment_id set not null;

insert into public.accounts(name, type, establishment_id)
select 'صندوق مؤسسة الوالد (كاش)', 'cash', id from public.establishments where not is_main;

alter table public.transactions
  add column establishment_id uuid references public.establishments(id) on delete restrict,
  add column to_establishment_id uuid references public.establishments(id) on delete restrict,
  add column custom_category text;

create or replace function public.tx_set_establishment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.establishment_id := (select establishment_id from accounts where id = new.account_id);
  new.to_establishment_id := case when new.to_account_id is null then null
    else (select establishment_id from accounts where id = new.to_account_id) end;
  return new;
end $$;
revoke execute on function public.tx_set_establishment() from public, anon, authenticated;
create trigger trg_tx_establishment before insert or update of account_id, to_account_id on public.transactions
for each row execute function public.tx_set_establishment();

update public.transactions t set account_id = account_id;
alter table public.transactions alter column establishment_id set not null;
create index on public.transactions (establishment_id);

create or replace view public.account_balances with (security_invoker = true) as
select a.id, a.name, a.type, a.bank_name, a.active, a.opening_balance,
  a.opening_balance
  + coalesce((select sum(case when t.kind = 'income' then t.amount
                              when t.kind = 'expense' then -t.amount
                              when t.kind = 'transfer' then -t.amount end)
              from transactions t where t.account_id = a.id), 0)
  + coalesce((select sum(t.amount) from transactions t where t.kind = 'transfer' and t.to_account_id = a.id), 0)
  as balance,
  a.establishment_id
from accounts a;

drop function public.staff_accounts();
create function public.staff_accounts()
returns table(id uuid, name text, type text, establishment_id uuid)
language sql stable security definer set search_path = public as $$
  select id, name, type, establishment_id from accounts where active and public.is_staff()
  order by case type when 'cash' then 0 when 'card' then 1 else 2 end, name;
$$;
revoke execute on function public.staff_accounts() from public, anon;
grant execute on function public.staff_accounts() to authenticated;
