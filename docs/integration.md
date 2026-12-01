# Connecting an app to the Parto Konto

Each Parto app keeps its own Supabase project and its own data. It only trusts the Konto for *who* someone is
and *which companies and apps* they have.

## Sign-in

1. In the app's Supabase project: Authentication › Providers › **New provider** › *Auto-discovery (OIDC)*:
   - identifier `custom:parto`
   - issuer `https://ndqxtmitezkiyfhmdein.supabase.co/auth/v1`
   - client id and secret from the Konto (docs/setup.md step 3); the secret is typed in the dashboard only
   - scopes `openid email profile`
2. In the app: a button "Mit Parto Konto anmelden":

   ```ts
   await supabase.auth.signInWithOAuth({ provider: 'custom:parto', options: { redirectTo: location.origin } });
   ```

   Someone already signed in to the Konto comes straight back signed in (the consent page approves Parto's own
   apps without asking). Accounts are matched by verified e-mail, like the Microsoft sign-in in Projects today.
3. Keep `session.provider_token` (the Konto access token) for the switcher. It is valid for one hour; when it is
   gone, the switcher shows the app's own entry plus the Konto, and the next sign-in brings it back.

> To verify on test before building more: that Supabase returns `provider_token` for `custom:` providers, and
> how the desktop and Android apps of Projects pass the redirect (they use the system browser today).

## App switcher

```ts
import { defineAppSwitcher, fetchMyApps, KONTO } from '@parto/suite-kit';

defineAppSwitcher();
const el = document.querySelector('parto-app-switcher')!;   // <parto-app-switcher current="projects" env="test" lang="de">
el.loader = () => fetchMyApps(KONTO.test, providerToken);
```

React: render `<parto-app-switcher current="projects" env={env} lang={lang} ref={...} />` and set `loader` on the
ref. The element lives in a shadow root, so the app's CSS does not reach it.

Place: top right, left of the notifications/user menu, same in every app.

## Company and licences

`my_apps()` returns for each app `licensed` and `org_ids` (the person's active companies holding the licence).
An app that wants to enforce the licence on its own side keeps `parto_org_id` on its company row and checks it
against `org_ids` at sign-in. Business data never goes to the Konto.
