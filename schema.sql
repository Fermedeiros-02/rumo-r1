-- Rumo à R1: cole no SQL Editor do Supabase e clique em Run.
create table if not exists public.itens (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  tipo text not null,
  dados jsonb not null,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.itens enable row level security;
drop policy if exists "cada um ve o seu" on public.itens;
create policy "cada um ve o seu" on public.itens for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on public.itens from anon;
grant select, insert, update, delete on public.itens to authenticated;
