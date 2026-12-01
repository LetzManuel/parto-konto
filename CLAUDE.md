# Parto Konto – notes for Claude

Central account of the Parto Professional Suite (decided by Manuel, 1 Dec 2026: one Konto with SSO, separate data
per app, stay on Supabase EU). Talk to Manuel in German or English.

- **Never put business data into the Konto.** Only people, companies, memberships, licences, invitations.
- Supabase project `parto-konto` (`ndqxtmitezkiyfhmdein`, eu-west-1). Migrations in `supabase/migrations/`
  (timestamped, append only). Every table has RLS; writes that need checks go through `security definer`
  functions with `search_path = ''`. Licences (`org_apps`) are written only by platform admins.
- After any schema change run `npm run test:db` against a disposable Postgres (CI does it) and extend
  `supabase/tests/isolation_test.sql` for every new table or function a member could misuse.
- `packages/suite-kit` is framework-free (custom element + plain functions) because Projects (React/Vite),
  Punchout (Next.js) and Plugins/Payload (plain JS) all embed it. Keep it small; icons come from
  `packages/suite-kit/icons/*.svg` via `npm run icons -w packages/suite-kit`.
- Never type, store or print passwords, tokens or secrets. The publishable key in `suite-kit/src/konto.ts` is
  public by design.
- Run `npm run typecheck`, `npm test` and `npm run build` before every push.
- Comments explain *why*, in English. Commit messages: short English summary line + body.
