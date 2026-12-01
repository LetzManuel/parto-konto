-- New Supabase projects no longer give the API roles table rights by default (only REFERENCES, TRIGGER,
-- TRUNCATE), so every right the app needs is granted here explicitly. RLS still decides which rows.
-- TRUNCATE ignores RLS, so it and the other leftovers are taken away from the API roles.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke all on all tables in schema public from anon;

grant select, insert, update, delete on public.apps to authenticated;          -- writes: platform admins (policy)
grant select, update on public.orgs to authenticated;                         -- create via request_org()
grant select, update, delete on public.org_members to authenticated;          -- join via accept_invite()
grant select, insert, update, delete on public.org_apps to authenticated;      -- writes: platform admins (policy)
grant delete on public.invitations to authenticated;                          -- select: columns without token_hash
grant select on public.platform_admins to authenticated;
