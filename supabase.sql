-- Run once in the Supabase SQL editor. One row per person holds their whole bag.
create table public.user_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.user_data enable row level security;
create policy "own row" on public.user_data for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- the server stamps the time, so phones with wrong clocks cannot win a sync
create function public.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger touch before insert or update on public.user_data
  for each row execute function public.touch();
-- lets a signed-in person delete their own account (this also deletes their saved row)
create function public.delete_my_account() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
-- newer projects do not grant API roles access to tables made in the SQL editor
grant select, insert, update, delete on public.user_data to authenticated;
