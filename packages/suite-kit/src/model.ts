// What the app switcher shows, as plain functions (no DOM), so every rule is unit-tested.

export type Env = 'prod' | 'test';
export type Lang = 'de' | 'en';

export interface QuickAction {
  key: string;
  label_de: string;
  label_en: string;
  /** path or hash appended to the app's base URL */
  path: string;
}

/** One row of the Konto's `my_apps()`. */
export interface SuiteApp {
  key: string;
  name: string;
  description_de?: string;
  description_en?: string;
  url_prod: string;
  url_test: string;
  quick_actions?: QuickAction[];
  sort?: number;
  /** true when one of the person's active companies holds an active licence for the app */
  licensed: boolean;
}

export interface Tile {
  key: string;
  /** short name under the icon, e.g. "Projects" */
  label: string;
  title: string;
  href: string;
  current: boolean;
}

export interface QuickLink {
  key: string;
  label: string;
  href: string;
}

export const KONTO_URL: Record<Env, string> = {
  prod: 'https://konto.parto.at',
  test: 'https://test-konto.parto.at',
};

/** Where "more Parto apps" leads: the suite page of the website. */
export const SUITE_PAGE_URL = 'https://www.parto.at/professional-suite';

/** Joins a base URL and an app path ("/x", "#y", "/#z") without doubling slashes. */
export function joinUrl(base: string, path = ''): string {
  if (!path) return base;
  const b = base.replace(/\/+$/, '');
  if (path.startsWith('#')) return `${b}/${path}`;
  return `${b}/${path.replace(/^\/+/, '')}`;
}

export function appUrl(app: Pick<SuiteApp, 'url_prod' | 'url_test'>, env: Env, path?: string): string {
  return joinUrl(env === 'test' ? app.url_test : app.url_prod, path);
}

/** "Parto Projects" → "Projects": the suite name is in the panel header already. */
export function shortName(name: string): string {
  return name.replace(/^Parto\s+/i, '') || name;
}

function bySort(a: SuiteApp, b: SuiteApp): number {
  return (a.sort ?? 100) - (b.sort ?? 100) || a.key.localeCompare(b.key);
}

/**
 * Tiles: the licensed apps in suite order, then the Parto Konto. The current app is always shown, even if the
 * licence ran out a moment ago, so the person never loses the way back.
 */
export function tiles(apps: SuiteApp[], current: string, env: Env, lang: Lang): Tile[] {
  const shown = apps.filter((a) => a.licensed || a.key === current).sort(bySort);
  const list: Tile[] = shown.map((a) => ({
    key: a.key,
    label: shortName(a.name),
    title: (lang === 'de' ? a.description_de : a.description_en) || a.name,
    href: appUrl(a, env),
    current: a.key === current,
  }));
  list.push({
    key: 'konto',
    label: 'Parto Konto',
    title: lang === 'de' ? 'Profil, Firma, Nutzer und Lizenzen' : 'Profile, company, users and licences',
    href: KONTO_URL[env],
    current: current === 'konto',
  });
  return list;
}

/** Up to `max` quick actions: the current app's first, then the other licensed apps' in suite order. */
export function quickLinks(apps: SuiteApp[], current: string, env: Env, lang: Lang, max = 4): QuickLink[] {
  const licensed = apps.filter((a) => a.licensed || a.key === current).sort(bySort);
  const ordered = [...licensed.filter((a) => a.key === current), ...licensed.filter((a) => a.key !== current)];
  const out: QuickLink[] = [];
  for (const app of ordered) {
    for (const q of app.quick_actions ?? []) {
      if (out.length >= max) return out;
      out.push({ key: `${app.key}:${q.key}`, label: lang === 'de' ? q.label_de : q.label_en, href: appUrl(app, env, q.path) });
    }
  }
  return out;
}

/** True when the company has apps it is not licensed for, so the "more apps" line makes sense. */
export function hasMore(apps: SuiteApp[]): boolean {
  return apps.some((a) => !a.licensed);
}

export const TEXT = {
  de: { open: 'Parto-Apps', suite: 'Parto Professional Suite', quick: 'Schnell erstellen', more: 'Weitere Parto-Apps kennenlernen', error: 'Apps konnten nicht geladen werden.', loading: 'Lädt …' },
  en: { open: 'Parto apps', suite: 'Parto Professional Suite', quick: 'Quick create', more: 'Discover more Parto apps', error: 'Could not load the apps.', loading: 'Loading …' },
} as const;
