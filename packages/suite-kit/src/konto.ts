// Reads the switcher's app list from the Parto Konto.
// The access token is the one the app received when the person signed in through the Konto
// (Supabase returns it as `session.provider_token` after `signInWithOAuth({ provider: 'custom:parto' })`).
import type { Env, SuiteApp } from './model';

export interface KontoConfig {
  /** Konto project URL, e.g. https://ndqxtmitezkiyfhmdein.supabase.co */
  url: string;
  /** the Konto's publishable (anon) key: public by design, RLS protects the data */
  publishableKey: string;
}

/** The Konto projects per environment. Test and production may later be two projects. */
export const KONTO: Record<Env, KontoConfig> = {
  test: { url: 'https://ndqxtmitezkiyfhmdein.supabase.co', publishableKey: 'sb_publishable_Cqfh12fktKBWpMkHgiHVDw_yqBF8pij' },
  prod: { url: 'https://ndqxtmitezkiyfhmdein.supabase.co', publishableKey: 'sb_publishable_Cqfh12fktKBWpMkHgiHVDw_yqBF8pij' },
};

export async function fetchMyApps(cfg: KontoConfig, accessToken: string, fetchImpl: typeof fetch = fetch): Promise<SuiteApp[]> {
  const res = await fetchImpl(`${cfg.url.replace(/\/+$/, '')}/rest/v1/rpc/my_apps`, {
    method: 'POST',
    headers: {
      apikey: cfg.publishableKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  if (!res.ok) throw new Error(`Konto answered ${res.status}`);
  const rows = (await res.json()) as SuiteApp[];
  return rows.map((r) => ({ ...r, quick_actions: Array.isArray(r.quick_actions) ? r.quick_actions : [] }));
}
