-- Parto Konto: one account for the Parto Professional Suite.
-- The Konto knows people, companies (orgs), memberships and licences per app. It signs people in to every
-- app (Supabase OAuth 2.1 / OpenID Connect server); the apps keep their business data in their own projects.
-- Rule: share identity, never business data (suite concept, Manuel 1 Dec 2026).

-- ---------------------------------------------------------------- apps (catalogue, readable by every user)
create table public.apps (
  key            text primary key check (key ~ '^[a-z][a-z0-9-]{1,30}$'),
  name           text not null,
  description_de text not null default '',
  description_en text not null default '',
  url_prod       text not null,
  url_test       text not null,
  -- OAuth client ids registered in this project (Authentication › OAuth Apps), one per environment.
  -- Only these clients are approved without a consent screen (first-party apps).
  client_id_prod text,
  client_id_test text,
  -- quick actions for the switcher: [{ "key": "time", "label_de": "Zeit buchen", "label_en": "Log time", "path": "/#new=time" }]
  quick_actions  jsonb not null default '[]'::jsonb,
  sort           int not null default 100,
  -- 'live' apps can be licensed; 'hidden' ones are not shown at all.
  status         text not null default 'live' check (status in ('live', 'hidden'))
);

insert into public.apps (key, name, description_de, description_en, url_prod, url_test, sort, quick_actions) values
  ('projects', 'Parto Projects', 'Zeit, Angebote, Rechnungen, Projekte', 'Time, offers, invoices, projects',
   'https://projects.parto.at', 'https://test-projects.parto.at', 10,
   '[{"key":"time","label_de":"Zeit buchen","label_en":"Log time","path":"/#new=time"},{"key":"offer","label_de":"Angebot","label_en":"Offer","path":"/#new=offer"}]'),
  ('punchout', 'Parto Punchout', 'Kataloge für Ariba und Coupa', 'Catalogs for Ariba and Coupa',
   'https://punchout.parto.at', 'https://punchout.parto.at', 20,
   '[{"key":"catalog","label_de":"Katalog","label_en":"Catalog","path":"/portal/catalog"}]'),
  ('plugins', 'Parto Plugins', 'Erweiterungen für Coupa', 'Extensions for Coupa',
   'https://plugins.parto.at/admin/', 'https://plugins.parto.at/admin/', 30, '[]'),
  ('payload', 'Parto Payload', 'Coupa-Importdateien prüfen', 'Check Coupa import files',
   'https://payload.parto.at', 'https://payload.parto.at', 40,
   '[{"key":"csv","label_de":"CSV prüfen","label_en":"Check CSV","path":"/"}]');

-- ---------------------------------------------------------------- companies, members, licences
create table public.orgs (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(btrim(name)) between 2 and 120),
  -- new companies wait for Parto's approval (pending → active); suspended keeps data but signs nobody in
  status       text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  approved_at  timestamptz,
  suspended_at timestamptz
);

create table public.org_members (
  org_id     uuid not null references public.orgs(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null default 'member' check (role in ('admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index org_members_user on public.org_members (user_id);

-- one row per company and app = a licence; only Parto (platform admins) writes these
create table public.org_apps (
  org_id      uuid not null references public.orgs(id) on delete cascade,
  app_key     text not null references public.apps(key),
  active      boolean not null default true,
  max_users   int check (max_users is null or max_users > 0),
  valid_until date,
  updated_at  timestamptz not null default now(),
  primary key (org_id, app_key)
);

create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.orgs(id) on delete cascade,
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role        text not null default 'member' check (role in ('admin', 'member')),
  -- only the SHA-256 of the secret link token is stored
  token_hash  text not null unique,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null
);
create index invitations_org on public.invitations (org_id);

-- Parto staff who approve companies and switch licences. Filled by hand in the SQL editor.
create table public.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- helpers (security definer, fixed search_path)
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins p where p.user_id = (select auth.uid()));
$$;

create or replace function public.is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_members m join public.orgs o on o.id = m.org_id
                 where m.org_id = p_org and m.user_id = (select auth.uid()) and o.status <> 'suspended');
$$;

create or replace function public.is_org_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_members m join public.orgs o on o.id = m.org_id
                 where m.org_id = p_org and m.user_id = (select auth.uid()) and m.role = 'admin'
                   and o.status = 'active');
$$;

-- ---------------------------------------------------------------- row level security
alter table public.apps            enable row level security;
alter table public.orgs            enable row level security;
alter table public.org_members     enable row level security;
alter table public.org_apps        enable row level security;
alter table public.invitations     enable row level security;
alter table public.platform_admins enable row level security;

create policy apps_read on public.apps for select to authenticated using (status = 'live');
create policy apps_admin on public.apps for all to authenticated
  using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

create policy orgs_read on public.orgs for select to authenticated
  using ((select public.is_member(id)) or (select public.is_platform_admin()));
-- name changes by the company's admins; status only through the platform functions below
create policy orgs_admin_update on public.orgs for update to authenticated
  using ((select public.is_org_admin(id))) with check ((select public.is_org_admin(id)));

create policy members_read on public.org_members for select to authenticated
  using ((select public.is_member(org_id)) or (select public.is_platform_admin()));
create policy members_admin_update on public.org_members for update to authenticated
  using ((select public.is_org_admin(org_id))) with check ((select public.is_org_admin(org_id)));
create policy members_admin_delete on public.org_members for delete to authenticated
  using ((select public.is_org_admin(org_id)) and user_id <> (select auth.uid()));

create policy org_apps_read on public.org_apps for select to authenticated
  using ((select public.is_member(org_id)) or (select public.is_platform_admin()));
create policy org_apps_platform on public.org_apps for all to authenticated
  using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

create policy invitations_read on public.invitations for select to authenticated
  using ((select public.is_org_admin(org_id)) or (select public.is_platform_admin()));
create policy invitations_admin_delete on public.invitations for delete to authenticated
  using ((select public.is_org_admin(org_id)));

create policy platform_admins_self on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));

-- the token hash never leaves the database
-- (a column revoke does nothing while the table grant exists, so grant the other columns only)
revoke select on public.invitations from authenticated, anon;
grant select (id, org_id, email, role, created_by, created_at, expires_at, accepted_at, accepted_by)
  on public.invitations to authenticated;
-- writes only through the functions below
revoke insert, update on public.invitations from authenticated, anon;
revoke insert on public.orgs, public.org_members from authenticated, anon;
revoke all on public.platform_admins from anon;

-- ---------------------------------------------------------------- functions the web app calls
-- A signed-in person asks for a new company. It stays 'pending' until Parto approves it.
create or replace function public.request_org(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'not signed in'; end if;
  if (select count(*) from public.orgs where created_by = (select auth.uid()) and status = 'pending') >= 3 then
    raise exception 'too many open requests';
  end if;
  insert into public.orgs (name, created_by) values (btrim(p_name), (select auth.uid())) returning id into v_id;
  insert into public.org_members (org_id, user_id, role) values (v_id, (select auth.uid()), 'admin');
  return v_id;
end $$;

-- Parto approves a company and sets its first licences.
create or replace function public.platform_approve_org(p_org uuid, p_apps text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'not allowed'; end if;
  update public.orgs set status = 'active', approved_at = now(), suspended_at = null where id = p_org;
  insert into public.org_apps (org_id, app_key)
    select p_org, a from unnest(p_apps) a
    on conflict (org_id, app_key) do update set active = true, updated_at = now();
end $$;

create or replace function public.platform_suspend_org(p_org uuid, p_suspend boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'not allowed'; end if;
  update public.orgs
     set status = case when p_suspend then 'suspended' else 'active' end,
         suspended_at = case when p_suspend then now() else null end
   where id = p_org;
end $$;

-- An admin invites a colleague. Returns the raw token once; only its hash is stored.
-- The user limit counts members + open invitations against the smallest max_users of the company's licences.
create or replace function public.invite_member(p_org uuid, p_email text, p_role text default 'member') returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text; v_limit int; v_used int;
begin
  if not public.is_org_admin(p_org) then raise exception 'not allowed'; end if;
  select min(max_users) into v_limit from public.org_apps where org_id = p_org and active;
  select (select count(*) from public.org_members where org_id = p_org)
       + (select count(*) from public.invitations where org_id = p_org and accepted_at is null and expires_at > now())
    into v_used;
  if v_limit is not null and v_used >= v_limit then raise exception 'user limit reached'; end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.invitations (org_id, email, role, token_hash, created_by)
    values (p_org, lower(btrim(p_email)), coalesce(p_role, 'member'),
            encode(extensions.digest(v_token, 'sha256'), 'hex'), (select auth.uid()));
  return v_token;
end $$;

-- The invited person accepts with the token; the e-mail of the signed-in account must match the invitation.
create or replace function public.accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_inv public.invitations; v_email text;
begin
  select lower(email) into v_email from auth.users where id = (select auth.uid());
  if v_email is null then raise exception 'not signed in'; end if;
  select * into v_inv from public.invitations
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and accepted_at is null and expires_at > now()
   for update;
  if v_inv.id is null then raise exception 'invitation not valid'; end if;
  if v_inv.email <> v_email then raise exception 'invitation is for another e-mail address'; end if;
  insert into public.org_members (org_id, user_id, role) values (v_inv.org_id, (select auth.uid()), v_inv.role)
    on conflict (org_id, user_id) do nothing;
  update public.invitations set accepted_at = now(), accepted_by = (select auth.uid()) where id = v_inv.id;
  return v_inv.org_id;
end $$;

-- What the app switcher shows: every live app with the companies of the caller that hold an active licence.
-- Works with a normal Konto session and with the OAuth access token an app received (same JWT, plus client_id).
create or replace function public.my_apps() returns table (
  key text, name text, description_de text, description_en text, url_prod text, url_test text,
  quick_actions jsonb, sort int, licensed boolean, org_ids uuid[]
)
language sql stable security definer set search_path = '' as $$
  select a.key, a.name, a.description_de, a.description_en, a.url_prod, a.url_test, a.quick_actions, a.sort,
         coalesce(bool_or(oa.org_id is not null), false) as licensed,
         coalesce(array_agg(oa.org_id) filter (where oa.org_id is not null), '{}') as org_ids
    from public.apps a
    left join (public.org_apps oa
               join public.orgs o on o.id = oa.org_id and o.status = 'active'
               join public.org_members m on m.org_id = oa.org_id and m.user_id = (select auth.uid()))
      on oa.app_key = a.key and oa.active and (oa.valid_until is null or oa.valid_until >= current_date)
   where a.status = 'live'
   group by a.key
   order by a.sort, a.key;
$$;

-- Is this OAuth client one of Parto's own apps? The consent page approves those without asking.
create or replace function public.is_first_party_client(p_client text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.apps where p_client in (client_id_prod, client_id_test));
$$;

revoke execute on all functions in schema public from anon, public;
grant execute on function public.request_org(text), public.platform_approve_org(uuid, text[]),
  public.platform_suspend_org(uuid, boolean), public.invite_member(uuid, text, text), public.accept_invite(text),
  public.my_apps(), public.is_first_party_client(text),
  public.is_platform_admin(), public.is_member(uuid), public.is_org_admin(uuid)
  to authenticated;
