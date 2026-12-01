import { describe, expect, it } from 'vitest';
import { appUrl, hasMore, joinUrl, quickLinks, shortName, tiles, type SuiteApp } from '../src/model';

const apps: SuiteApp[] = [
  { key: 'payload', name: 'Parto Payload', url_prod: 'https://payload.parto.at', url_test: 'https://payload.parto.at', sort: 40, licensed: true,
    quick_actions: [{ key: 'csv', label_de: 'CSV prüfen', label_en: 'Check CSV', path: '/' }] },
  { key: 'projects', name: 'Parto Projects', description_de: 'Zeit', url_prod: 'https://projects.parto.at', url_test: 'https://test-projects.parto.at', sort: 10, licensed: true,
    quick_actions: [
      { key: 'time', label_de: 'Zeit buchen', label_en: 'Log time', path: '/#new=time' },
      { key: 'offer', label_de: 'Angebot', label_en: 'Offer', path: '/#new=offer' },
    ] },
  { key: 'punchout', name: 'Parto Punchout', url_prod: 'https://punchout.parto.at', url_test: 'https://punchout.parto.at', sort: 20, licensed: false,
    quick_actions: [{ key: 'catalog', label_de: 'Katalog', label_en: 'Catalog', path: '/portal/catalog' }] },
];

describe('urls', () => {
  it('joins paths and hashes without double slashes', () => {
    expect(joinUrl('https://a.at/', '/x')).toBe('https://a.at/x');
    expect(joinUrl('https://a.at', '#new=time')).toBe('https://a.at/#new=time');
    expect(joinUrl('https://a.at/admin/', '')).toBe('https://a.at/admin/');
  });
  it('uses the test address in test builds', () => {
    expect(appUrl(apps[1], 'test')).toBe('https://test-projects.parto.at');
    expect(appUrl(apps[1], 'prod', '/#new=time')).toBe('https://projects.parto.at/#new=time');
  });
  it('drops the suite prefix from names', () => {
    expect(shortName('Parto Projects')).toBe('Projects');
    expect(shortName('Other')).toBe('Other');
  });
});

describe('tiles', () => {
  it('shows licensed apps in suite order, then the Konto', () => {
    const t = tiles(apps, 'projects', 'prod', 'de');
    expect(t.map((x) => x.key)).toEqual(['projects', 'payload', 'konto']);
    expect(t.find((x) => x.current)?.key).toBe('projects');
    expect(t.at(-1)?.href).toBe('https://konto.parto.at');
  });
  it('never hides the current app, even without a licence', () => {
    expect(tiles(apps, 'punchout', 'test', 'en').map((x) => x.key)).toEqual(['projects', 'punchout', 'payload', 'konto']);
  });
  it('points the Konto to its test address in test builds', () => {
    expect(tiles([], '', 'test', 'de')[0].href).toBe('https://test-konto.parto.at');
  });
});

describe('quick links', () => {
  it('puts the current app first, skips unlicensed apps and stops at the maximum', () => {
    const q = quickLinks(apps, 'payload', 'prod', 'de', 2);
    expect(q.map((x) => x.key)).toEqual(['payload:csv', 'projects:time']);
    expect(q[1].href).toBe('https://projects.parto.at/#new=time');
  });
  it('uses the language of the page', () => {
    expect(quickLinks(apps, 'projects', 'prod', 'en')[0].label).toBe('Log time');
  });
});

it('offers more apps only when something is not licensed', () => {
  expect(hasMore(apps)).toBe(true);
  expect(hasMore(apps.filter((a) => a.licensed))).toBe(false);
});
