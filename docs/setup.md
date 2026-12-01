# Setting up the Parto Konto (test)

What Manuel does once in the dashboards. Nothing here needs a secret in chat or in the repository: every
secret is typed into the dashboard only.

Supabase project: **parto-konto** (`ndqxtmitezkiyfhmdein`, Ireland, organisation "Parto Org"). There is one Konto
for test and production (Manuel, 1 Dec 2026: no external customers yet): `konto.parto.at` is the main address,
`test-konto.parto.at` the same site with a TEST badge.
The schema is in `supabase/migrations/` and already applied (1 Dec 2026).

## 1. Asymmetric signing keys (needed for ID tokens)

Supabase dashboard › parto-konto › Project Settings › **JWT Keys** › create a new **ECC (P-256)** or **RSA** standby
key and rotate to it. OpenID Connect ID tokens fail as long as the project signs with the old shared secret.

## 2. Turn on the OAuth 2.1 server

Authentication › **OAuth Server** (beta): enable it.
- Site URL (Authentication › URL Configuration): `https://konto.parto.at`
- Authorization path: `/oauth/consent`
- Redirect URLs: `https://konto.parto.at/**`, `https://test-konto.parto.at/**`, `http://localhost:5173/**`

## 3. Register one OAuth client per app and environment

Authentication › OAuth Apps › **Add client** (confidential: the app's Supabase exchanges the code on its server, so it keeps the secret; the secret goes only into that app's provider settings, never into chat or the repo):

| Client name | Redirect URI | stored in |
| --- | --- | --- |
| Parto Projects | `https://bvqwfdhrqrsnxnxvmzgn.supabase.co/auth/v1/callback` (production cloud) | `client_id_prod` |
| Parto Projects Test | `https://hwtqoaxsgsoxlnwdurfl.supabase.co/auth/v1/callback` (test cloud) | `client_id_test` |
| Parto Punchout | `https://hdmaovysifytteuuzwup.supabase.co/auth/v1/callback` | `client_id_prod` |
| Parto Plugins | `https://zjuvqkjshnzmeljijvjh.supabase.co/auth/v1/callback` | `client_id_prod` |

(The apps sign in with Supabase's own "custom OIDC provider", so the redirect goes to each app's Supabase
project, not to the app.) Then store the client ids so the consent page knows them as Parto's own apps:

```sql
update public.apps set client_id_test = '<client id>' where key = 'projects';
```

## 4. Sign-in methods of the Konto

- Email: on, **confirm email** on, minimum password length 10, leaked-password protection on.
- **Azure (Microsoft)**: its own app registration **"Parto Konto"** in Azure (multitenant, platform *Web*,
  redirect URI `https://ndqxtmitezkiyfhmdein.supabase.co/auth/v1/callback`, optional claims `email` and `xms_edov`
  as in professional-diary docs/microsoft-signin.md). The old registration "Professional Diary" stays unchanged
  for Projects. Paste client id and secret in Authentication › Providers › Azure; tenant URL empty (any company).
  Until the publisher is verified (MPN id of Parto GmbH), an admin of each customer tenant has to approve the
  app once – on the go-live list.
- MFA: TOTP on.
- Open sign-up: **on** (people create an account, the company stays *pending* until Parto approves it).

## 5. Parto admin

After signing in once on test-konto.parto.at, make yourself platform admin in the SQL editor:

```sql
insert into public.platform_admins (user_id)
select id from auth.users where email = '<your e-mail>';
-- approve your company with the apps it should see
select public.platform_approve_org('<org id>', array['projects', 'punchout', 'plugins', 'payload']);
```

(The approve call checks `is_platform_admin()` for the signed-in user, so in the SQL editor run the
`update public.orgs …` / `insert into public.org_apps …` statements directly instead; an admin page in the Konto
follows.)

## 6. Hosting test-konto.parto.at

Cloudflare Pages, new project from this repository:
- Build command `npm ci && npm run build -w web`, output directory `web/dist`, Node 22.
- Custom domains `konto.parto.at` and `test-konto.parto.at` (CNAME → `parto-konto.pages.dev` at the DNS of parto.at).
- `web/public/_redirects` sends every path to the single page; `web/public/_headers` sets the security headers.
