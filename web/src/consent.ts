// What the consent page does with an OAuth authorization request (Supabase OAuth 2.1 server).
// Pure function so the rules are tested without a browser.
//
// Parto's own apps (their client ids are in public.apps) are approved without asking: for the person it is one
// suite, and a consent screen between two Parto apps would only confuse. Any other client gets a real
// consent screen. Today no other clients are registered; the rule is there for the day one is.

export interface AuthorizationDetails {
  authorization_id: string;
  client: { id?: string; client_id?: string; name?: string; client_name?: string; uri?: string };
  redirect_uri?: string;
  scope?: string;
}

export interface AlreadyConsented {
  redirect_url: string;
}

export type ConsentStep =
  | { kind: 'login' }
  | { kind: 'mfa' }
  | { kind: 'redirect'; url: string }
  | { kind: 'approve'; authorizationId: string }
  | { kind: 'ask'; authorizationId: string; clientName: string; scopes: string[] }
  | { kind: 'error'; message: string };

export function clientIdOf(d: AuthorizationDetails): string {
  return d.client.client_id ?? d.client.id ?? '';
}

export function nextConsentStep(input: {
  authorizationId: string | null;
  signedIn: boolean;
  details?: AuthorizationDetails | AlreadyConsented | null;
  firstParty?: boolean;
  /** Two-factor session (see isStrong); the apps trust a Konto sign-in as two-factor, so it must be one. */
  strong?: boolean;
}): ConsentStep {
  if (!input.authorizationId) return { kind: 'error', message: 'missing authorization_id' };
  if (!input.signedIn) return { kind: 'login' };
  if (!input.strong) return { kind: 'mfa' };
  const d = input.details;
  if (!d) return { kind: 'error', message: 'authorization request not found or expired' };
  if ('redirect_url' in d) return { kind: 'redirect', url: d.redirect_url };
  if (input.firstParty) return { kind: 'approve', authorizationId: d.authorization_id };
  return {
    kind: 'ask',
    authorizationId: d.authorization_id,
    clientName: d.client.client_name ?? d.client.name ?? clientIdOf(d),
    scopes: (d.scope ?? 'email').split(/\s+/).filter(Boolean),
  };
}

/**
 * Where to send the person after signing in: back to the page that asked (only same-origin paths, so the
 * login page can never be used to bounce someone to a foreign site).
 */
export function safeNext(next: string | null | undefined): string {
  if (!next) return '/';
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/';
  return next;
}

/**
 * Whether the Konto session counts as two-factor: a code was entered (aal2) or it came from "Sign in with
 * Microsoft" (amr method oauth; Microsoft asks the company's own second step). Projects counts every OAuth
 * sign-in as two-factor (strong_signin), so the Konto only signs people in to the apps with such a session.
 */
export function isStrong(aal: { currentLevel?: string | null; currentAuthenticationMethods?: (string | { method: string })[] } | null | undefined): boolean {
  if (!aal) return false;
  return aal.currentLevel === 'aal2' ||
    !!aal.currentAuthenticationMethods?.some((m) => (typeof m === 'string' ? m : m.method) === 'oauth');
}
