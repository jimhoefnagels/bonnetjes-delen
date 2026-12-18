-- Bonnetjes delen: databaseschema voor Supabase
-- Plak dit volledige bestand in Supabase → SQL Editor → New query → Run.
-- Het mag gerust opnieuw uitgevoerd worden.

-- ---------- tabellen ----------

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default '',
  created_at timestamptz not null default now()
);

-- Een groep = een vriendenkring of familie die samen kosten deelt.
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  join_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_by uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  name text not null,
  members uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  name text not null,
  date date,
  fams uuid[] not null default '{}',
  heads jsonb not null default '{}',
  closed boolean not null default false,
  created_by uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  event_id uuid not null references public.events on delete cascade,
  shop text not null default '',
  date date,
  paid_by uuid references public.families on delete set null,
  total numeric(10,2),
  items jsonb not null default '[]',
  photo text,
  created_by uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

-- Telt hoeveel bonnetjes iemand liet uitlezen (limiet per dag in de Edge Function).
create table if not exists public.scan_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  at timestamptz not null default now()
);

create index if not exists families_group on public.families(group_id);
create index if not exists events_group on public.events(group_id);
create index if not exists receipts_group on public.receipts(group_id);
create index if not exists receipts_event on public.receipts(event_id);
create index if not exists members_user on public.group_members(user_id);
create index if not exists scan_log_user on public.scan_log(user_id, at);

-- ---------- hulpfuncties ----------

create or replace function public.is_member(g uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members where group_id = g and user_id = auth.uid())
$$;

create or replace function public.shares_group(u uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members a
    join public.group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = u)
$$;

-- Pad in de opslag is "<group_id>/<bestand>": enkel leden van die groep.
create or replace function public.member_of_path(p text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when split_part(p, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.is_member(split_part(p, '/', 1)::uuid) else false end
$$;

-- Profiel aanmaken bij registratie (naam uit het registratieformulier).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'name', ''), split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Een bonnetje moet bij een activiteit van dezelfde groep horen.
create or replace function public.check_receipt_group()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.events e where e.id = new.event_id and e.group_id = new.group_id) then
    raise exception 'Activiteit hoort niet bij deze groep';
  end if;
  if new.paid_by is not null and not exists (select 1 from public.families f where f.id = new.paid_by and f.group_id = new.group_id) then
    raise exception 'Gezin hoort niet bij deze groep';
  end if;
  return new;
end $$;

drop trigger if exists receipts_group_check on public.receipts;
create trigger receipts_group_check before insert or update on public.receipts
  for each row execute function public.check_receipt_group();

-- ---------- groepen maken en lid worden ----------

create or replace function public.create_group(p_name text)
returns public.groups language plpgsql security definer set search_path = '' as $$
declare g public.groups;
begin
  if auth.uid() is null then raise exception 'Niet aangemeld'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Geef de groep een naam'; end if;
  insert into public.groups (name, created_by) values (trim(p_name), auth.uid()) returning * into g;
  insert into public.group_members (group_id, user_id) values (g.id, auth.uid());
  return g;
end $$;

create or replace function public.join_group(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'Niet aangemeld'; end if;
  select id into gid from public.groups where join_code = upper(trim(p_code));
  if gid is null then raise exception 'Onbekende code'; end if;
  insert into public.group_members (group_id, user_id) values (gid, auth.uid()) on conflict do nothing;
  return gid;
end $$;

create or replace function public.new_join_code(g uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare c text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
begin
  if not public.is_member(g) then raise exception 'Geen lid van deze groep'; end if;
  update public.groups set join_code = c where id = g;
  return c;
end $$;

revoke all on function public.create_group(text), public.join_group(text), public.new_join_code(uuid) from public, anon;
grant execute on function public.create_group(text), public.join_group(text), public.new_join_code(uuid) to authenticated;

-- ---------- toegangsregels (row level security) ----------

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.families enable row level security;
alter table public.events enable row level security;
alter table public.receipts enable row level security;
alter table public.scan_log enable row level security;

drop policy if exists "profiel lezen" on public.profiles;
create policy "profiel lezen" on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_group(id));
drop policy if exists "eigen profiel" on public.profiles;
create policy "eigen profiel" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "groep lezen" on public.groups;
create policy "groep lezen" on public.groups for select to authenticated using (public.is_member(id));
drop policy if exists "groep hernoemen" on public.groups;
create policy "groep hernoemen" on public.groups for update to authenticated
  using (public.is_member(id)) with check (public.is_member(id));
drop policy if exists "groep verwijderen" on public.groups;
create policy "groep verwijderen" on public.groups for delete to authenticated using (created_by = auth.uid());

drop policy if exists "leden lezen" on public.group_members;
create policy "leden lezen" on public.group_members for select to authenticated using (public.is_member(group_id));
drop policy if exists "groep verlaten" on public.group_members;
create policy "groep verlaten" on public.group_members for delete to authenticated using (user_id = auth.uid());

do $$ declare t text; begin
  foreach t in array array['families', 'events', 'receipts'] loop
    execute format('drop policy if exists "leden" on public.%I', t);
    execute format('create policy "leden" on public.%I for all to authenticated using (public.is_member(group_id)) with check (public.is_member(group_id))', t);
  end loop;
end $$;

drop policy if exists "eigen scans" on public.scan_log;
create policy "eigen scans" on public.scan_log for select to authenticated using (user_id = auth.uid());
drop policy if exists "scan noteren" on public.scan_log;
create policy "scan noteren" on public.scan_log for insert to authenticated with check (user_id = auth.uid());

revoke all on public.profiles, public.groups, public.group_members, public.families, public.events, public.receipts, public.scan_log from anon;
grant select, update on public.profiles to authenticated;
grant select, update, delete on public.groups to authenticated;
grant select, delete on public.group_members to authenticated;
grant select, insert, update, delete on public.families, public.events, public.receipts to authenticated;
grant select, insert on public.scan_log to authenticated;

-- ---------- foto's van bonnetjes ----------

insert into storage.buckets (id, name, public) values ('bonnetjes', 'bonnetjes', false)
on conflict (id) do nothing;

drop policy if exists "bonnetjes lezen" on storage.objects;
create policy "bonnetjes lezen" on storage.objects for select to authenticated
  using (bucket_id = 'bonnetjes' and public.member_of_path(name));
drop policy if exists "bonnetjes opladen" on storage.objects;
create policy "bonnetjes opladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'bonnetjes' and public.member_of_path(name));
drop policy if exists "bonnetjes vervangen" on storage.objects;
create policy "bonnetjes vervangen" on storage.objects for update to authenticated
  using (bucket_id = 'bonnetjes' and public.member_of_path(name));
drop policy if exists "bonnetjes verwijderen" on storage.objects;
create policy "bonnetjes verwijderen" on storage.objects for delete to authenticated
  using (bucket_id = 'bonnetjes' and public.member_of_path(name));

-- ---------- live bijwerken ----------

do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['families', 'events', 'receipts', 'group_members'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
