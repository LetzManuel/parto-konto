import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { defineAppSwitcher, PartoAppSwitcher } from '../src/switcher';
import { fetchMyApps } from '../src/konto';
import type { SuiteApp } from '../src/model';

const apps: SuiteApp[] = [
  { key: 'projects', name: 'Parto Projects', url_prod: 'https://projects.parto.at', url_test: 'https://test-projects.parto.at', licensed: true, sort: 10,
    quick_actions: [{ key: 'time', label_de: 'Zeit buchen', label_en: 'Log time', path: '/#new=time' }] },
  { key: 'plugins', name: 'Parto <b>Plugins</b>', url_prod: 'https://plugins.parto.at/admin/', url_test: 'https://plugins.parto.at/admin/', licensed: true, sort: 30 },
  { key: 'punchout', name: 'Parto Punchout', url_prod: 'https://punchout.parto.at', url_test: 'https://punchout.parto.at', licensed: false, sort: 20 },
];

function mount(attrs: Record<string, string>) {
  const el = document.createElement('parto-app-switcher') as PartoAppSwitcher;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.append(el);
  return el;
}
const one = (el: PartoAppSwitcher, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement;
const all = (el: PartoAppSwitcher, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];

beforeAll(() => defineAppSwitcher());
afterEach(() => { document.body.innerHTML = ''; });

describe('<parto-app-switcher>', () => {
  it('opens on click and shows licensed apps, the Konto and the current app marked', () => {
    const el = mount({ current: 'projects', env: 'test', lang: 'de' });
    el.apps = apps;
    expect(el.shadowRoot!.querySelector('.panel')).toBeNull();
    one(el, 'button.grid').click();
    expect(one(el, 'button.grid').getAttribute('aria-expanded')).toBe('true');
    const links = all(el, '.tiles a');
    expect(links.map((a) => a.dataset.key)).toEqual(['projects', 'plugins', 'konto']);
    expect(links[0].getAttribute('aria-current')).toBe('page');
    expect(links[0].getAttribute('href')).toBe('https://test-projects.parto.at');
    expect(one(el, '.quick a').getAttribute('href')).toBe('https://test-projects.parto.at/#new=time');
    expect(one(el, '.more')).not.toBeNull();
  });

  it('escapes names from the server', () => {
    const el = mount({ current: 'projects' });
    el.apps = apps;
    el.toggle(true);
    expect(el.shadowRoot!.querySelector('.tiles b')).toBeNull();
    expect(all(el, '.tiles a')[1].textContent).toBe('<b>Plugins</b>');
  });

  it('closes on Escape and on a click outside', () => {
    const el = mount({ current: 'projects' });
    el.apps = apps;
    el.toggle(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(el.open).toBe(false);
    el.toggle(true);
    document.body.click();
    expect(el.open).toBe(false);
  });

  it('loads through the loader, shows an error when it fails and retries on the next open', async () => {
    const el = mount({ current: 'projects', lang: 'en' });
    const loader = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(apps);
    el.loader = loader;
    el.toggle(true);
    await vi.waitFor(() => expect(one(el, '.msg').textContent).toBe('Could not load the apps.'));
    el.toggle(false);
    el.toggle(true);
    await vi.waitFor(() => expect(all(el, '.tiles a')).toHaveLength(3));
    el.toggle(false);
    el.toggle(true);
    expect(loader).toHaveBeenCalledTimes(2);
  });
});

describe('fetchMyApps', () => {
  it('calls the Konto RPC with the access token and normalises quick actions', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify([{ ...apps[0], quick_actions: null }]), { status: 200 }));
    const rows = await fetchMyApps({ url: 'https://k.supabase.co/', publishableKey: 'pk' }, 'tok', fetchImpl as unknown as typeof fetch);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://k.supabase.co/rest/v1/rpc/my_apps');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(init.headers.apikey).toBe('pk');
    expect(rows[0].quick_actions).toEqual([]);
  });
  it('throws on an error answer', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('no', { status: 401 }));
    await expect(fetchMyApps({ url: 'https://k', publishableKey: '' }, 't', fetchImpl as unknown as typeof fetch)).rejects.toThrow('401');
  });
});
