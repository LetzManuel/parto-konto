// <parto-app-switcher>: the grid button + panel shown top right in every Parto Professional app.
// Framework-free custom element in a shadow root, so React, Next.js and the plain JS apps use the same thing
// and the host app's CSS cannot break it.
//
//   <parto-app-switcher current="projects" env="test" lang="de"></parto-app-switcher>
//   el.loader = () => fetchMyApps(KONTO.test, providerToken);   // or: el.apps = [...]
import { projectsIcon, punchoutIcon, pluginsIcon, payloadIcon } from './icons';
import { hasMore, quickLinks, SUITE_PAGE_URL, TEXT, tiles, type Env, type Lang, type SuiteApp } from './model';

const ICONS: Record<string, string> = {
  projects: projectsIcon,
  punchout: punchoutIcon,
  plugins: pluginsIcon,
  payload: payloadIcon,
};

// Person in a ring: the Konto, drawn in the same line style as the app icons.
const KONTO_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 4 90 90"><path d="M80.28,47.14 A33,33 0 1 1 54.86,21.72" fill="none" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="round"/><circle cx="48" cy="44" r="9" fill="none" stroke="#FFFFFF" stroke-width="3"/><path d="M32 70 Q48 52 64 70" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/><circle cx="76" cy="20" r="5" fill="#9AA7BD"/></svg>';

const GRID_ICON =
  '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">' +
  [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => `<rect x="${2 + 6 * i}" y="${2 + 6 * j}" width="4" height="4" rx="1"/>`)).join('') +
  '</svg>';

const STYLE = `
:host { position: relative; display: inline-block; font-family: inherit; --navy: #162945; --line: #d9dde5; --accent: #2f6fd6; }
button.grid { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 50%;
  border: 0; background: transparent; color: inherit; cursor: pointer; fill: currentColor; }
button.grid:hover, button.grid[aria-expanded="true"] { background: rgba(127,127,127,.18); }
button.grid:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.panel { position: absolute; right: 0; top: calc(100% + 8px); z-index: 2147483000; width: 360px; max-width: calc(100vw - 16px);
  background: #fff; color: #1d2433; border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 8px 24px rgba(22,41,69,.18);
  padding: 14px 16px 10px; box-sizing: border-box; }
.panel[hidden] { display: none; }
h2 { margin: 0 0 10px; font-size: 11px; letter-spacing: .06em; font-weight: 600; color: #5b6475; text-transform: uppercase; }
.tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin: 0 0 8px; padding: 0; list-style: none; }
.tiles a { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px 4px 8px; border-radius: 8px;
  text-decoration: none; color: inherit; font-size: 13px; border-bottom: 3px solid transparent; }
.tiles a:hover { background: #f2f4f8; }
.tiles a[aria-current="page"] { border-bottom-color: var(--accent); }
.icon { width: 44px; height: 44px; border-radius: 10px; background: var(--navy); display: flex; align-items: center; justify-content: center; }
.icon svg { width: 36px; height: 36px; }
.quick { border-top: 1px solid var(--line); padding-top: 10px; margin-top: 4px; }
.quick ul { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin: 0; padding: 0; list-style: none; }
.quick a { display: flex; flex-direction: column; align-items: center; gap: 4px; text-decoration: none; color: inherit; font-size: 12px;
  padding: 6px 2px; border-radius: 8px; text-align: center; }
.quick a:hover { background: #f2f4f8; }
.plus { width: 26px; height: 26px; border-radius: 50%; border: 1px solid #9aa3b2; display: flex; align-items: center; justify-content: center; font-size: 18px; line-height: 1; }
.more { display: block; border-top: 1px solid var(--line); margin-top: 8px; padding-top: 10px; font-size: 13px; color: var(--accent); text-decoration: none; }
.msg { font-size: 13px; color: #5b6475; padding: 8px 0; }
`;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

export class PartoAppSwitcher extends HTMLElement {
  static get observedAttributes() { return ['current', 'env', 'lang']; }

  private _apps: SuiteApp[] | null = null;
  private _loader: (() => Promise<SuiteApp[]>) | null = null;
  private _state: 'idle' | 'loading' | 'error' = 'idle';
  private _open = false;
  private readonly root: ShadowRoot;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    this.onDocClick = this.onDocClick.bind(this);
    this.onKey = this.onKey.bind(this);
  }

  get current(): string { return this.getAttribute('current') ?? ''; }
  get env(): Env { return this.getAttribute('env') === 'test' ? 'test' : 'prod'; }
  get lang(): Lang { return this.getAttribute('lang') === 'en' ? 'en' : 'de'; }

  /** Set the list directly (e.g. an app that already has it) … */
  set apps(v: SuiteApp[] | null) { this._apps = v; this._state = 'idle'; this.render(); }
  get apps(): SuiteApp[] | null { return this._apps; }
  /** … or give a loader; it runs the first time the panel opens and again after an error. */
  set loader(fn: (() => Promise<SuiteApp[]>) | null) { this._loader = fn; this._apps = null; this._state = 'idle'; }

  get open(): boolean { return this._open; }

  connectedCallback() { this.render(); }
  disconnectedCallback() { this.listen(false); }
  attributeChangedCallback() { this.render(); }

  toggle(force?: boolean) {
    this._open = force ?? !this._open;
    this.listen(this._open);
    if (this._open && !this._apps && this._loader && this._state !== 'loading') void this.load();
    this.render();
    // focus stays on the button; the panel follows it in the tab order
    if (this._open) (this.root.querySelector('button.grid') as HTMLElement | null)?.focus();
  }

  private async load() {
    this._state = 'loading';
    this.render();
    try {
      this._apps = await this._loader!();
      this._state = 'idle';
    } catch {
      this._state = 'error';
    }
    this.render();
  }

  private listen(on: boolean) {
    if (on) {
      document.addEventListener('click', this.onDocClick, true);
      document.addEventListener('keydown', this.onKey);
    } else {
      document.removeEventListener('click', this.onDocClick, true);
      document.removeEventListener('keydown', this.onKey);
    }
  }

  private onDocClick(e: Event) {
    if (!e.composedPath().includes(this)) this.toggle(false);
  }

  private onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && this._open) {
      this.toggle(false);
      (this.root.querySelector('button.grid') as HTMLElement | null)?.focus();
    }
  }

  private render() {
    const t = TEXT[this.lang];
    let body: string;
    if (this._state === 'loading') body = `<p class="msg">${t.loading}</p>`;
    else if (this._state === 'error') body = `<p class="msg">${t.error}</p>`;
    else {
      const apps = this._apps ?? [];
      const tileHtml = tiles(apps, this.current, this.env, this.lang)
        .map((x) => `<li><a href="${esc(x.href)}" title="${esc(x.title)}" data-key="${esc(x.key)}"${x.current ? ' aria-current="page"' : ''}>` +
          `<span class="icon">${x.key === 'konto' ? KONTO_ICON : ICONS[x.key] ?? ''}</span>${esc(x.label)}</a></li>`)
        .join('');
      const quick = quickLinks(apps, this.current, this.env, this.lang);
      const quickHtml = quick.length
        ? `<div class="quick"><h2>${t.quick}</h2><ul>${quick.map((q) => `<li><a href="${esc(q.href)}" data-key="${esc(q.key)}"><span class="plus" aria-hidden="true">+</span>${esc(q.label)}</a></li>`).join('')}</ul></div>`
        : '';
      const more = hasMore(apps) ? `<a class="more" href="${SUITE_PAGE_URL}" target="_blank" rel="noopener">${t.more} →</a>` : '';
      body = `<ul class="tiles">${tileHtml}</ul>${quickHtml}${more}`;
    }
    this.root.innerHTML =
      `<style>${STYLE}</style>` +
      `<button class="grid" type="button" aria-haspopup="true" aria-expanded="${this._open}" aria-label="${t.open}" title="${t.open}">${GRID_ICON}</button>` +
      // Closed = no panel at all: a hidden heading would still be found by the host page's tools and tests
      // (e.g. Playwright pierces the shadow root and takes it for the page title).
      (this._open ? `<div class="panel" role="region" aria-label="${t.suite}"><h2>${t.suite}</h2>${body}</div>` : '');
    this.root.querySelector('button.grid')!.addEventListener('click', () => this.toggle());
  }
}

/** Registers the element once; safe to call from several bundles. */
export function defineAppSwitcher(tag = 'parto-app-switcher') {
  if (!customElements.get(tag)) customElements.define(tag, PartoAppSwitcher);
}
