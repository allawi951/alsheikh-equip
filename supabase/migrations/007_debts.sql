-- 007: establishment debts & loans (additive only: new table + nullable link column)
create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments(id),
  direction text not null check (direction in ('payable', 'receivable')), -- payable = we owe; receivable = owed to us
  party text not null,
  title text,
  amount numeric(14,2) not null check (amount > 0),
  start_date date not null default current_date,
  due_date date,
  installment numeric(14,2),
  notes text,
  closed boolean not null default false,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.debts enable row level security;
create policy all_owner on public.debts for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- movements that receive/repay a loan are linked to it and kept out of profit
alter table public.transactions add column if not exists debt_id uuid references public.debts(id) on delete set null;
create index if not exists transactions_debt_id_idx on public.transactions (debt_id) where debt_id is not null;
