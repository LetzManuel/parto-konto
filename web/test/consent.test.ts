import { describe, expect, it } from 'vitest';
import { isStrong, nextConsentStep, safeNext } from '../src/consent';
import { envFor } from '../src/config';

const details = { authorization_id: 'a1', client: { client_id: 'c1', client_name: 'Parto Projects' }, scope: 'openid email profile' };

describe('consent page', () => {
  it('sends people who are not signed in to the login first', () => {
    expect(nextConsentStep({ authorizationId: 'a1', signedIn: false })).toEqual({ kind: 'login' });
  });
  it('fails without an authorization id', () => {
    expect(nextConsentStep({ authorizationId: null, signedIn: true }).kind).toBe('error');
  });
  it('follows an earlier consent straight back to the app', () => {
    expect(nextConsentStep({ authorizationId: 'a1', signedIn: true, strong: true, details: { redirect_url: 'https://x/cb?code=1' } }))
      .toEqual({ kind: 'redirect', url: 'https://x/cb?code=1' });
  });
  it('approves Parto apps without a consent screen', () => {
    expect(nextConsentStep({ authorizationId: 'a1', signedIn: true, strong: true, details, firstParty: true }))
      .toEqual({ kind: 'approve', authorizationId: 'a1' });
  });
  it('asks for any other client and lists the scopes', () => {
    expect(nextConsentStep({ authorizationId: 'a1', signedIn: true, strong: true, details, firstParty: false }))
      .toEqual({ kind: 'ask', authorizationId: 'a1', clientName: 'Parto Projects', scopes: ['openid', 'email', 'profile'] });
  });
  it('asks for the second factor before signing anyone in to an app', () => {
    expect(nextConsentStep({ authorizationId: 'a1', signedIn: true, strong: false, details, firstParty: true })).toEqual({ kind: 'mfa' });
  });
  it('counts a code (aal2) or a Microsoft sign-in as two-factor, a password alone not', () => {
    expect(isStrong({ currentLevel: 'aal2', currentAuthenticationMethods: [{ method: 'password' }, { method: 'totp' }] })).toBe(true);
    expect(isStrong({ currentLevel: 'aal1', currentAuthenticationMethods: [{ method: 'oauth' }] })).toBe(true);
    expect(isStrong({ currentLevel: 'aal1', currentAuthenticationMethods: [{ method: 'password' }] })).toBe(false);
    expect(isStrong(null)).toBe(false);
  });
  it('reports an unknown or expired request', () => {
    expect(nextConsentStep({ authorizationId: 'a1', signedIn: true, strong: true, details: null }).kind).toBe('error');
  });
});

describe('safeNext', () => {
  it('keeps same-origin paths', () => {
    expect(safeNext('/oauth/consent?authorization_id=1')).toBe('/oauth/consent?authorization_id=1');
  });
  it('refuses anything that could leave the site', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '', null]) {
      expect(safeNext(bad)).toBe('/');
    }
  });
});

it('treats only konto.parto.at as production', () => {
  expect(envFor('konto.parto.at')).toBe('prod');
  expect(envFor('test-konto.parto.at')).toBe('test');
  expect(envFor('localhost')).toBe('test');
});
