# Parto Konto

One account for the Parto Professional Suite (Projects, Punchout, Plugins, Payload): sign-in with single
sign-on, companies, members, licences per app, and the shared app switcher.

**Rule: share identity, never business data.** Every app keeps its own database; the Konto only answers who
someone is and which apps their company may use. Concept: https://claude.ai/artifact/XVE62B53Rz8unZ1CfiqHDK

![App switcher](docs/app-switcher.png)

## Layout

```
supabase/migrations/   schema of the Konto project (parto-konto, ndqxtmitezkiyfhmdein, Ireland)
supabase/tests/        plain-Postgres stand-in for Supabase + the tenant isolation test
packages/suite-kit/    <parto-app-switcher> web component + fetchMyApps(), used by every app
web/                   konto.parto.at: sign-in, my apps and companies, invitations, OAuth consent page
docs/setup.md          dashboard steps (OAuth server, clients, Microsoft, hosting)
docs/integration.md    how an app signs in through the Konto and shows the switcher
```

## Commands

```bash
npm ci
npm run typecheck
npm test                       # suite-kit + web unit tests
npm run build
TEST_DATABASE_URL=postgres://postgres@localhost:5432/konto_test npm run test:db   # disposable DB only
npm run dev                    # http://localhost:5173 against the test project
```

## How sign-in works

1. An app (its own Supabase project) offers "Mit Parto Konto anmelden" = custom OIDC provider `custom:parto`.
2. The Konto's OAuth 2.1 server sends the person to `/oauth/consent` here. Not signed in → `/login`, back after.
3. The session must be two-factor (authenticator code, or Microsoft sign-in): `/mfa` sets the code up on first
   use. Projects counts every OAuth sign-in as two-factor (`strong_signin`), so the Konto never hands out less.
4. For Parto's own apps (client ids in `public.apps`) the page approves at once; anything else gets a consent screen.
5. The app gets the person's verified e-mail and the Konto access token; with it the switcher reads `my_apps()`.

Companies start as *pending* and only Parto approves them (`platform_approve_org`). Licences (`org_apps`) are
written only by platform admins; the user limit counts members plus open invitations.
