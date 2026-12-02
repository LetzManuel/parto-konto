// konto.parto.at: sign-in, the person's companies and apps, invitations, and the OAuth consent page that signs
// people in to the other Parto apps. Plain TypeScript, one small page per path.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { defineAppSwitcher, tiles, type PartoAppSwitcher, type SuiteApp } from '@parto/suite-kit';
import { ENV, KONTO_CFG } from './config';
import { isStrong, nextConsentStep, safeNext, clientIdOf, type AuthorizationDetails, type AlreadyConsented } from './consent';
import { LANG, T } from './i18n';
import './style.css';

const sb: SupabaseClient = createClient(KONTO_CFG.url, KONTO_CFG.publishableKey, {
  auth: { flowType: 'pkce', persistSession: true, detectSessionInUrl: true },
});
defineAppSwitcher();

const app = document.getElementById('app')!;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

function shell(inner: string, signedIn: boolean) {
  app.innerHTML = `
    <header class="bar">
      <a class="brand" href="/">parto <b>konto</b></a>
      ${ENV === 'test' ? '<span class="env">TEST</span>' : ''}
      <span class="grow"></span>
      ${signedIn ? `<parto-app-switcher current="konto" env="${ENV}" lang="${LANG}"></parto-app-switcher>
        <button class="link" id="signout">${T.signOut}</button>` : ''}
    </header>
    <main>${inner}</main>`;
  document.getElementById('signout')?.addEventListener('click', async () => {
    await sb.auth.signOut();
    location.href = '/login';
  });
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  shell(`<p class="error">${T.error} ${esc(msg)}</p><p><a href="/">${T.back}</a></p>`, false);
}

// ------------------------------------------------------------------ login
async function loginPage() {
  const next = safeNext(new URLSearchParams(location.search).get('next'));
  shell(`
    <section class="card narrow">
      <h1>${T.signIn}</h1>
      <button class="primary wide" id="ms">${T.microsoft}</button>
      <p class="or">${T.or}</p>
      <form id="pw">
        <label>${T.email}<input type="email" name="email" required autocomplete="username"></label>
        <label>${T.password}<input type="password" name="password" required minlength="10" autocomplete="current-password"></label>
        <button class="primary wide">${T.signIn}</button>
        <p class="error" id="err" hidden>${T.signInFailed}</p>
      </form>
    </section>`, false);
  document.getElementById('ms')!.addEventListener('click', () =>
    sb.auth.signInWithOAuth({
      provider: 'azure',
      options: { scopes: 'email openid profile', redirectTo: `${location.origin}${next}` },
    }));
  document.getElementById('pw')!.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target as HTMLFormElement);
    const { error } = await sb.auth.signInWithPassword({ email: String(f.get('email')), password: String(f.get('password')) });
    if (error) document.getElementById('err')!.hidden = false;
    else location.href = next;
  });
}

// ------------------------------------------------------------------ overview
interface OrgRow { id: string; name: string; status: string }
interface MemberRow { org_id: string; user_id: string; role: string }

async function homePage(userId: string) {
  const [{ data: apps, error: e1 }, { data: orgs, error: e2 }, { data: members, error: e3 }] = await Promise.all([
    sb.rpc('my_apps'),
    sb.from('orgs').select('id, name, status').order('name'),
    sb.from('org_members').select('org_id, user_id, role'),
  ]);
  if (e1 || e2 || e3) return fail(e1 ?? e2 ?? e3);
  const appList = (apps ?? []) as SuiteApp[];
  const appTiles = tiles(appList, 'konto', ENV, LANG).filter((t) => t.key !== 'konto');
  const myRole = (org: string) => ((members ?? []) as MemberRow[]).find((m) => m.org_id === org && m.user_id === userId)?.role;

  const orgHtml = ((orgs ?? []) as OrgRow[]).map((o) => {
    const role = myRole(o.id);
    const state = o.status === 'pending' ? ` · <em>${T.pending}</em>` : o.status === 'suspended' ? ` · <em>${T.suspended}</em>` : '';
    const count = ((members ?? []) as MemberRow[]).filter((m) => m.org_id === o.id).length;
    const invite = role === 'admin' && o.status === 'active'
      ? `<form class="invite" data-org="${o.id}"><input type="email" name="email" required placeholder="${T.email}">
           <button>${T.inviteSend}</button></form><p class="invite-out" data-out="${o.id}" hidden></p>`
      : '';
    return `<li><b>${esc(o.name)}</b> · ${role === 'admin' ? T.admin : T.member}${state} · ${T.members}: ${count}${invite}</li>`;
  }).join('');

  shell(`
    <section class="card">
      <h1>${T.myApps}</h1>
      ${appTiles.length
        ? `<ul class="apps">${appTiles.map((t) => `<li><a href="${esc(t.href)}">${esc(t.label)}</a><small>${esc(t.title)}</small></li>`).join('')}</ul>`
        : `<p>${T.noApps}</p>`}
    </section>
    <section class="card">
      <h2>${T.myCompanies}</h2>
      <ul class="orgs">${orgHtml}</ul>
      <form id="neworg" class="row"><input name="name" required minlength="2" maxlength="120" placeholder="${T.companyName}">
        <button>${T.requestCompany}</button></form>
      <p id="requested" hidden>${T.requested}</p>
    </section>`, true);
  const sw = document.querySelector('parto-app-switcher') as PartoAppSwitcher | null;
  if (sw) sw.apps = appList;

  document.getElementById('neworg')!.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const name = String(new FormData(ev.target as HTMLFormElement).get('name'));
    const { error } = await sb.rpc('request_org', { p_name: name });
    if (error) return fail(error);
    await homePage(userId);
    document.getElementById('requested')!.hidden = false;
  });
  document.querySelectorAll<HTMLFormElement>('form.invite').forEach((form) =>
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const org = form.dataset.org!;
      const email = String(new FormData(form).get('email'));
      const { data: token, error } = await sb.rpc('invite_member', { p_org: org, p_email: email, p_role: 'member' });
      if (error) return fail(error);
      const out = document.querySelector<HTMLElement>(`[data-out="${org}"]`)!;
      out.innerHTML = `${T.inviteLink}<br><code>${esc(`${location.origin}/invite?token=${token}`)}</code>`;
      out.hidden = false;
      form.reset();
    }));
}

// ------------------------------------------------------------------ invitation
async function invitePage() {
  const token = new URLSearchParams(location.search).get('token') ?? '';
  shell(`<section class="card narrow"><h1>${T.acceptInvite}</h1><button class="primary" id="accept">${T.acceptInvite}</button></section>`, true);
  document.getElementById('accept')!.addEventListener('click', async () => {
    const { error } = await sb.rpc('accept_invite', { p_token: token });
    if (error) return fail(error);
    shell(`<section class="card narrow"><p>${T.inviteAccepted}</p><p><a href="/">${T.back}</a></p></section>`, true);
  });
}

// ------------------------------------------------------------------ OAuth consent (authorization path)
async function consentPage(signedIn: boolean) {
  const authorizationId = new URLSearchParams(location.search).get('authorization_id');
  let details: AuthorizationDetails | AlreadyConsented | null = null;
  let firstParty = false;
  let strong = false;
  if (signedIn) strong = isStrong((await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data);
  if (authorizationId && signedIn && strong) {
    const { data, error } = await sb.auth.oauth.getAuthorizationDetails(authorizationId);
    if (error) return fail(error);
    details = data as AuthorizationDetails | AlreadyConsented;
    if (details && !('redirect_url' in details)) {
      const { data: fp } = await sb.rpc('is_first_party_client', { p_client: clientIdOf(details) });
      firstParty = fp === true;
    }
  }
  const step = nextConsentStep({ authorizationId, signedIn, details, firstParty, strong });
  switch (step.kind) {
    case 'login':
      location.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    case 'mfa':
      location.replace(`/mfa?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    case 'redirect':
      location.replace(step.url);
      return;
    case 'approve': {
      shell(`<p>${T.signingIn}</p>`, false);
      const { data, error } = await sb.auth.oauth.approveAuthorization(step.authorizationId);
      if (error) return fail(error);
      location.replace((data as { redirect_url: string }).redirect_url);
      return;
    }
    case 'ask':
      shell(`
        <section class="card narrow">
          <h1>${T.consentTitle}</h1>
          <p><b>${esc(step.clientName)}</b> ${T.consentText}</p>
          <ul>${step.scopes.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
          <div class="row"><button class="primary" id="allow">${T.allow}</button><button id="deny">${T.deny}</button></div>
        </section>`, true);
      document.getElementById('allow')!.addEventListener('click', async () => {
        const { data, error } = await sb.auth.oauth.approveAuthorization(step.authorizationId);
        if (error) return fail(error);
        location.replace((data as { redirect_url: string }).redirect_url);
      });
      document.getElementById('deny')!.addEventListener('click', async () => {
        const { data, error } = await sb.auth.oauth.denyAuthorization(step.authorizationId);
        if (error) return fail(error);
        location.replace((data as { redirect_url: string }).redirect_url);
      });
      return;
    case 'error':
      return fail(step.message);
  }
}

// ------------------------------------------------------------------ second step (TOTP)
// Set up on first use, then asked whenever an app sign-in needs it. The secret stays between Supabase and the
// person's authenticator app; it is shown once for typing in by hand and never stored here.
async function mfaPage() {
  const next = safeNext(new URLSearchParams(location.search).get('next'));
  if (isStrong((await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data)) return location.replace(next);
  const { data: f, error } = await sb.auth.mfa.listFactors();
  if (error) return fail(error);
  let factorId = f?.totp?.find((x) => x.status === 'verified')?.id ?? null;
  let setup = '';
  if (!factorId) {
    // An unfinished setup would block a new one.
    for (const x of f?.all ?? []) if (x.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: x.id });
    const { data: e, error: e2 } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Parto Konto' });
    if (e2 || !e) return fail(e2 ?? 'enroll');
    factorId = e.id;
    setup = `<p>${T.mfaSetup}</p>
      <img class="qr" alt="QR" src="${esc(e.totp.qr_code)}">
      <p class="hint">${T.mfaSecret} <code>${esc(e.totp.secret)}</code></p>`;
  }
  shell(`
    <section class="card narrow">
      <h1>${T.mfaTitle}</h1>
      <p class="hint">${T.mfaWhy}</p>
      ${setup}
      <form id="code">
        <label>${T.mfaCode}<input name="code" inputmode="numeric" autocomplete="one-time-code" required pattern="[0-9 ]{6,7}"></label>
        <button class="primary wide">${T.mfaGo}</button>
        <p class="error" id="err" hidden>${T.mfaWrong}</p>
      </form>
    </section>`, true);
  document.getElementById('code')!.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = String(new FormData(ev.target as HTMLFormElement).get('code')).replace(/\s/g, '');
    const { error: v } = await sb.auth.mfa.challengeAndVerify({ factorId: factorId!, code });
    if (v) document.getElementById('err')!.hidden = false;
    else location.replace(next);
  });
}

// ------------------------------------------------------------------ router
async function route() {
  const { data } = await sb.auth.getSession();
  const user = data.session?.user ?? null;
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/oauth/consent') return consentPage(!!user);
  if (path === '/login') return user ? location.replace(safeNext(new URLSearchParams(location.search).get('next'))) : loginPage();
  if (!user) return location.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
  if (path === '/invite') return invitePage();
  if (path === '/mfa') return mfaPage();
  return homePage(user.id);
}

route().catch(fail);
