/** Full KapsApp runs in a tab-local session; production storage is never changed. */
export const DEMO_PREFIX = '/presentation-demo';
export function isPresentationDemo(): boolean {
  return typeof window !== 'undefined' &&
    (window.location.pathname === DEMO_PREFIX || window.location.pathname.startsWith(DEMO_PREFIX + '/'));
}

export function getAppShareUrl(route = '/'): string {
  return window.location.origin + (isPresentationDemo() ? DEMO_PREFIX : '') + route;
}

export function demoRequestUrl(input: string, origin: string): string {
  const url = new URL(input, origin);
  if ((url.origin === origin || /^(www\.|ws\.)?kapsapp\.online$/.test(url.hostname)) &&
      /^\/(api|uploads|media)(\/|$)/.test(url.pathname)) {
    url.protocol = new URL(origin).protocol;
    url.host = new URL(origin).host;
    url.pathname = DEMO_PREFIX + url.pathname;
  }
  return url.href;
}

export async function preparePresentationDemo(): Promise<void> {
  if (!isPresentationDemo()) return;
  const originalFetch = window.fetch.bind(window);
  const response = await originalFetch(DEMO_PREFIX + '/api/presentation-demo/session', {cache: 'no-store', signal: AbortSignal.timeout(12000)});
  if (!response.ok) throw new Error('Demo inactive');
  const state = await response.json();
  if (!state.active || typeof state.generation !== 'string') throw new Error('Demo inactive');

  const store = window.sessionStorage;
  const prefix = 'kaps-presentation:' + state.generation + ':';
  for (const key of Object.keys(store)) {
    if (key.startsWith('kaps-presentation:') && !key.startsWith(prefix)) store.removeItem(key);
  }
  const keys = () => Object.keys(store).filter(k => k.startsWith(prefix));
  const methods: Storage = {
    get length() { return keys().length; },
    key: i => keys()[i]?.slice(prefix.length) ?? null,
    getItem: key => store.getItem(prefix + key),
    setItem: (key, value) => store.setItem(prefix + key, String(value)),
    removeItem: key => store.removeItem(prefix + key),
    clear: () => keys().forEach(k => store.removeItem(k)),
  };
  const tabStorage = new Proxy(methods, {
    get(target, key) { return key in target || typeof key !== 'string' ? Reflect.get(target, key) : target.getItem(key); },
    set(target, key, value) { target.setItem(String(key), value); return true; },
    deleteProperty(target, key) { target.removeItem(String(key)); return true; },
    ownKeys: () => keys().map(k => k.slice(prefix.length)),
    getOwnPropertyDescriptor: () => ({configurable: true, enumerable: true}),
  });
  Object.defineProperty(window, 'localStorage', {value: tabStorage, configurable: true});
  window.fetch = (input, init) => {
    const raw = input instanceof Request ? input.url : String(input);
    const target = demoRequestUrl(raw, location.origin);
    const request = input instanceof Request ? new Request(target, input) : target;
    return originalFetch(request, {...init, credentials: 'omit'});
  };
  const setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function(name, value) {
    if (name === 'src' || (name === 'href' && this.tagName === 'A')) {
      if (/^\/(uploads|media|api)(\/|$)/.test(value)) value = DEMO_PREFIX + value;
    }
    return setAttribute.call(this, name, value);
  };
  for (const prototype of [HTMLImageElement.prototype, HTMLMediaElement.prototype, HTMLSourceElement.prototype]) {
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'src');
    if (!descriptor?.set) continue;
    Object.defineProperty(prototype, 'src', {...descriptor, set(value: string) {
      descriptor.set!.call(this, /^\/(uploads|media|api)(\/|$)/.test(value) ? DEMO_PREFIX + value : value);
    }});
  }
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(this: XMLHttpRequest, method: string, url: string | URL, ...args: any[]) {
    return (open as any).call(this, method, demoRequestUrl(String(url), location.origin), ...args);
  } as typeof XMLHttpRequest.prototype.open;
  // Uploaded media is isolated too (img/video/download requests do not use fetch).
  const rewriteMedia = (root: ParentNode) => root.querySelectorAll<HTMLElement>('[src],a[href]').forEach(element => {
    for (const attribute of ['src', 'href']) {
      const value = element.getAttribute(attribute);
      if (value && /^\/(uploads|media|api)(\/|$)/.test(value))
        element.setAttribute(attribute, DEMO_PREFIX + value);
    }
  });
  new MutationObserver(() => rewriteMedia(document)).observe(document.documentElement, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'href'],
  });
  const banner = document.createElement('div');
  banner.textContent = 'DENEME MODU · Arkadaşlarınla ortak, geçici ortam';
  banner.setAttribute('role', 'status');
  banner.style.cssText = 'position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:9999;background:#fbbf24;color:#172033;padding:2px 12px;border-radius:0 0 8px 8px;font:700 11px system-ui;pointer-events:none;white-space:nowrap';
  document.body.appendChild(banner);
  const expire = () => {
    banner.textContent = 'DENEME SONA ERDİ · Ana siteye dönmek için buraya dokun';
    banner.style.pointerEvents = 'auto'; banner.style.cursor = 'pointer';
    banner.onclick = () => window.location.assign('/');
    // Replace the application to stop mutations/reconnect attempts after expiry.
    window.dispatchEvent(new Event('presentation-demo-ended'));
    tabStorage.clear();
  };
  const check = setInterval(async () => {
    try {
      const res = await originalFetch(DEMO_PREFIX + '/api/presentation-demo/session', {cache: 'no-store'});
      const latest = res.ok ? await res.json() : null;
      if (!latest?.active || latest.generation !== state.generation) { clearInterval(check); expire(); }
    } catch { /* Network outages can recover; never fall back to production. */ }
  }, 5000);
}
