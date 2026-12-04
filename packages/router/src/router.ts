import { mount, type MountHandle, type MountOptions } from "@maera-js/ui";
import { createStore, startSources, type maeraAST, type Store, type SourceRunner, type SourceRunnerOptions } from "@maera-js/core";

export interface RouterOptions {
  root?: HTMLElement | string | null;
  container?: HTMLElement | string | null;
  el?: HTMLElement | string | null;
  target?: HTMLElement | string | null;
  store?: Store;
  fetch?: typeof globalThis.fetch;
  sourceOptions?: SourceRunnerOptions;
  onError?: (source: string, error: unknown) => void;
  theme?: string;
}

export interface CachedPage {
  url: string;
  html: string;
  title: string;
  ast: maeraAST | null;
  doc: Document;
}

interface FetchResult {
  page: CachedPage;
  cacheable: boolean;
  is404: boolean;
}

const MAX_CACHE_ENTRIES = 50;
const DANGEROUS_TAGS = "script, iframe, object, embed";
const URL_ATTRS = new Set(["href", "src", "xlink:href", "action", "formaction", "poster", "data", "srcset"]);

function isElementLike(v: unknown): v is HTMLElement {
  return !!v && typeof v === "object" && typeof (v as HTMLElement).appendChild === "function" && typeof (v as HTMLElement).ownerDocument !== "undefined";
}

function resolveRoot(opts: RouterOptions, fallbackDoc: Document): HTMLElement {
  const candidates: unknown[] = [opts.root, opts.container, opts.el, opts.target];
  for (const c of candidates) {
    if (c == null) continue;
    if (typeof c === "string") {
      const found = fallbackDoc.querySelector(c);
      if (found instanceof HTMLElement) return found;
      const byId = fallbackDoc.getElementById(c.replace(/^#/, ""));
      if (byId instanceof HTMLElement) return byId;
    } else if (isElementLike(c)) {
      return c;
    }
  }
  let root = fallbackDoc.getElementById("maera-root");
  if (root instanceof HTMLElement) return root;
  root = fallbackDoc.createElement("div");
  root.id = "maera-root";
  fallbackDoc.body.appendChild(root);
  return root;
}

function normalizeAst(input: unknown): maeraAST | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  if (o.app && Array.isArray(o.widgets) && o.sources && typeof o.sources === "object") {
    return o as unknown as maeraAST;
  }
  for (const key of ["ast", "data", "maera", "payload", "result"]) {
    if (o[key] != null) {
      const r = normalizeAst(o[key]);
      if (r) return r;
    }
  }
  return null;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = canonicalize(record[key]);
    }
    return sorted;
  }
  return value;
}

function sourceSignature(name: string, def: unknown): string {
  try {
    return `${name}:${JSON.stringify(canonicalize(def))}`;
  } catch {
    return `${name}:${String(def)}`;
  }
}

function isDangerousUrlValue(raw: string): boolean {
  // eslint-disable-next-line no-control-regex
  const normalized = raw.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  return normalized.startsWith("javascript:") || normalized.startsWith("data:") || normalized.startsWith("vbscript:");
}

function extractSafeStaticHtml(doc: Document): string {
  const srcRoot = doc.getElementById("maera-root") ?? doc.body;
  if (!srcRoot) return "";
  const clone = srcRoot.cloneNode(true) as Element;
  for (const el of Array.from(clone.querySelectorAll(DANGEROUS_TAGS))) {
    el.remove();
  }
  for (const el of [clone, ...Array.from(clone.querySelectorAll("*"))]) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on")) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (URL_ATTRS.has(name)) {
        if (name === "srcset") {
          const hasUnsafe = attr.value.split(",").some((part: string) => isDangerousUrlValue(part.trim().split(/\s+/)[0] ?? ""));
          if (hasUnsafe) el.removeAttribute(attr.name);
        } else if (isDangerousUrlValue(attr.value)) {
          el.removeAttribute(attr.name);
        }
      }
    }
  }
  return clone.innerHTML;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

export class Router {
  readonly #options: RouterOptions;
  #doc: Document;
  #win: Window & typeof globalThis;
  #root: HTMLElement;
  #store: Store;
  #ownsStore: boolean;
  #runners: Map<string, SourceRunner> = new Map();
  #mount: MountHandle | null = null;
  #cache: Map<string, CachedPage> = new Map();
  #prefetchCache: Map<string, Promise<FetchResult>> = new Map();
  #destroyed = false;
  #navToken = 0;
  #navController: AbortController | null = null;
  #sourceOpts: SourceRunnerOptions;
  #fetchImpl: typeof globalThis.fetch;
  #clickHandler: (e: Event) => void;
  #popHandler: () => void;

  constructor(rootOrOptions?: HTMLElement | string | RouterOptions | null, options?: RouterOptions) {
    let opts: RouterOptions;
    if (typeof rootOrOptions === "string" || isElementLike(rootOrOptions)) {
      opts = { ...(options ?? {}), root: rootOrOptions };
    } else if (rootOrOptions && typeof rootOrOptions === "object") {
      opts = { ...(rootOrOptions as RouterOptions), ...(options ?? {}) };
    } else {
      opts = { ...(options ?? {}) };
    }

    this.#options = opts;
    const docCandidate = isElementLike(opts.root ?? opts.container ?? opts.el ?? opts.target)
      ? (opts.root ?? opts.container ?? opts.el ?? opts.target) as HTMLElement
      : null;
    const baseDoc = docCandidate?.ownerDocument ?? (typeof document !== "undefined" ? document : null);
    if (!baseDoc) {
      throw new Error("Router membutuhkan document.");
    }
    this.#doc = baseDoc;
    this.#win = (baseDoc.defaultView ?? (typeof window !== "undefined" ? window : null)) as Window & typeof globalThis;
    if (!this.#win) throw new Error("Router membutuhkan window.");
    this.#root = resolveRoot(opts, this.#doc);
    this.#ownsStore = !opts.store;
    this.#store = opts.store ?? createStore();
    this.#sourceOpts = opts.sourceOptions ?? {};
    if (opts.onError) {
      const prev = this.#sourceOpts.onError;
      this.#sourceOpts = { ...this.#sourceOpts, onError: (s, e) => { opts.onError?.(s, e); prev?.(s, e); } };
    }
    this.#fetchImpl = opts.fetch ?? this.#win.fetch?.bind(this.#win) ?? globalThis.fetch?.bind(globalThis);

    this.#clickHandler = (e: Event) => this.#onClick(e);
    this.#popHandler = () => this.#onPopState();
    this.#doc.addEventListener("click", this.#clickHandler, true);
    this.#win.addEventListener("popstate", this.#popHandler);
  }

  get store(): Store {
    return this.#store;
  }

  get root(): HTMLElement {
    return this.#root;
  }

  #validateUrl(rawUrl: string): URL | null {
    if (this.#win.location.protocol === "file:") return null;
    let parsed: URL;
    try {
      parsed = new URL(rawUrl, this.#win.location.href);
    } catch {
      return null;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.origin !== this.#win.location.origin) return null;
    return parsed;
  }

  #validateResponseUrl(resUrl: string | undefined): string | null {
    if (!resUrl) return null;
    const validated = this.#validateUrl(resUrl);
    if (!validated) {
      throw new Error(`Redirect lintas origin atau protokol tidak diizinkan: ${resUrl}`);
    }
    return validated.href;
  }

  #cacheKey(url: string): string {
    const parsed = new URL(url, this.#win.location.href);
    parsed.hash = "";
    return parsed.href;
  }

  #setCache(key: string, page: CachedPage): void {
    if (this.#cache.has(key)) {
      this.#cache.delete(key);
    } else if (this.#cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.#cache.keys().next().value;
      if (oldest !== undefined) this.#cache.delete(oldest);
    }
    this.#cache.set(key, page);
  }

  #onClick(e: Event): void {
    if (this.#destroyed) return;
    if (this.#win.location.protocol === "file:") return;
    const target = e.target as Node | null;
    let a: HTMLAnchorElement | null = null;
    let cur: Node | null = target;
    while (cur && cur !== this.#doc) {
      if (cur.nodeName === "A") { a = cur as HTMLAnchorElement; break; }
      cur = cur.parentNode;
    }
    if (!a) return;
    const hrefAttr = a.getAttribute("href");
    if (!hrefAttr) return;
    if (a.target === "_blank") return;
    if (a.hasAttribute("download")) return;
    if (hrefAttr.trim().startsWith("#")) return;
    const url = this.#validateUrl(hrefAttr);
    if (!url) return;
    if (url.hash && url.pathname === this.#win.location.pathname && url.search === this.#win.location.search) return;
    e.preventDefault();
    void this.push(url.href);
  }

  #onPopState(): void {
    if (this.#destroyed) return;
    void this.#navigate(this.#win.location.href, "none");
  }

  async #fetchAndCache(url: string, signal?: AbortSignal): Promise<FetchResult> {
    const key = this.#cacheKey(url);
    const cached = this.#cache.get(key);
    if (cached) {
      this.#setCache(key, cached);
      return { page: cached, cacheable: true, is404: false };
    }
    const existing = this.#prefetchCache.get(key);
    if (existing) return existing;

    const p = this.#doFetch(key, signal);
    this.#prefetchCache.set(key, p);
    try {
      const result = await p;
      if (result.cacheable && !signal?.aborted && !this.#destroyed) {
        this.#setCache(key, result.page);
      }
      return result;
    } finally {
      this.#prefetchCache.delete(key);
    }
  }

  async #doFetch(url: string, signal?: AbortSignal): Promise<FetchResult> {
    const res = await this.#fetchImpl(url, signal ? { signal } : undefined);
    let html: string;
    let finalUrl = url;
    let is404 = false;

    if (!res.ok) {
      if (res.status !== 404) {
        throw new Error(`HTTP ${res.status} saat memuat ${url}`);
      }
      is404 = true;
      try {
        const fb = await this.#fetchImpl("/404.html", signal ? { signal } : undefined);
        this.#validateResponseUrl(fb.url);
        html = fb.ok ? await fb.text() : await res.text();
      } catch (err) {
        if (isAbortError(err)) throw err;
        html = await res.text().catch(() => "");
      }
    } else {
      const validatedResUrl = this.#validateResponseUrl(res.url);
      if (validatedResUrl) finalUrl = validatedResUrl;
      html = await res.text();
    }

    const DP = (this.#win as any).DOMParser ?? (globalThis as any).DOMParser;
    const doc: Document = new DP().parseFromString(html, "text/html");
    const script = doc.querySelector("script#__MAERA_DATA__");
    let ast: maeraAST | null = null;
    if (script && script.textContent && script.textContent.trim()) {
      const text = script.textContent.trim();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error("Data __MAERA_DATA__ tidak valid: gagal parse JSON.");
      }
      ast = normalizeAst(parsed);
      if (!ast) {
        throw new Error("Data __MAERA_DATA__ tidak valid: struktur AST tidak dikenali.");
      }
    }
    const title = (doc.title && doc.title.trim()) || ast?.app?.title || url;
    return {
      page: { url: finalUrl, html, title, ast, doc },
      cacheable: res.ok,
      is404,
    };
  }

  #scrollAfterNavigation(target: URL): void {
    if (target.hash) {
      const rawId = target.hash.slice(1);
      let id = rawId;
      try { id = decodeURIComponent(rawId); } catch { /* keep raw */ }
      const el = id ? this.#doc.getElementById(id) : null;
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView();
        return;
      }
    }
    this.#win.scrollTo?.(0, 0);
  }

  async #navigate(url: string, mode: "push" | "replace" | "none"): Promise<void> {
    if (this.#destroyed) return;
    const token = ++this.#navToken;
    this.#navController?.abort();
    const controller = new AbortController();
    this.#navController = controller;

    try {
      const target = this.#validateUrl(url);
      if (!target) {
        throw new Error(`URL navigasi tidak diizinkan: ${url}`);
      }

      const { page, is404 } = await this.#fetchAndCache(target.href, controller.signal);
      if (token !== this.#navToken || this.#destroyed) return;

      this.#syncSources(page.ast ?? { sources: {} });
      this.#mount?.destroy();
      if (page.ast) {
        this.#mount = mount(this.#root, page.ast, {
          store: this.#store,
          manageSources: false,
          theme: this.#options.theme,
          onError: this.#options.onError,
        } as MountOptions);
      } else {
        this.#mount = null;
        this.#root.innerHTML = extractSafeStaticHtml(page.doc);
      }

      this.#doc.title = page.title;
      const historyUrl = is404 ? target.href : (target.hash ? `${page.url.split("#")[0]}${target.hash}` : page.url);
      if (mode === "push") {
        this.#win.history.pushState({ maera: true }, "", historyUrl);
        this.#scrollAfterNavigation(target);
      } else if (mode === "replace") {
        this.#win.history.replaceState({ maera: true }, "", historyUrl);
        this.#scrollAfterNavigation(target);
      }
    } catch (e) {
      if (token !== this.#navToken || this.#destroyed || controller.signal.aborted || isAbortError(e)) {
        return;
      }
      this.#options.onError?.("router", e);
    } finally {
      if (this.#navController === controller) {
        this.#navController = null;
      }
    }
  }

  #syncSources(ast: Pick<maeraAST, "sources">): void {
    const newSigs = new Set<string>();
    const toStart: Array<{ sig: string; name: string; def: unknown }> = [];
    const sources = (ast.sources ?? {}) as Record<string, unknown>;
    for (const [name, def] of Object.entries(sources)) {
      const sig = sourceSignature(name, def);
      newSigs.add(sig);
      if (!this.#runners.has(sig)) toStart.push({ sig, name, def });
    }
    for (const [sig, runner] of [...this.#runners.entries()]) {
      if (!newSigs.has(sig)) {
        try { runner.stop(); } catch { /* ignore */ }
        this.#runners.delete(sig);
      }
    }
    for (const item of toStart) {
      const mini = { sources: { [item.name]: item.def } } as unknown as Pick<maeraAST, "sources">;
      const runner = startSources(mini as maeraAST, this.#store, this.#sourceOpts);
      this.#runners.set(item.sig, runner);
    }
  }

  push(url: string): Promise<void> {
    return this.#navigate(url, "push");
  }

  replace(url: string): Promise<void> {
    return this.#navigate(url, "replace");
  }

  async prefetch(url: string): Promise<CachedPage> {
    const target = this.#validateUrl(url);
    if (!target) {
      throw new Error(`URL prefetch tidak diizinkan: ${url}`);
    }
    const { page } = await this.#fetchAndCache(target.href);
    return page;
  }

  destroy(): void {
    if (this.#destroyed) return;
    this.#destroyed = true;
    this.#navToken++;
    this.#navController?.abort();
    this.#navController = null;
    this.#doc.removeEventListener("click", this.#clickHandler, true);
    this.#win.removeEventListener("popstate", this.#popHandler);
    try { this.#mount?.destroy(); } catch { /* ignore */ }
    this.#mount = null;
    for (const runner of this.#runners.values()) {
      try { runner.stop(); } catch { /* ignore */ }
    }
    this.#runners.clear();
    if (this.#ownsStore) {
      this.#store.clear();
    }
    this.#cache.clear();
    this.#prefetchCache.clear();
  }
}

export function createRouter(rootOrOptions?: HTMLElement | string | RouterOptions | null, options?: RouterOptions): Router {
  return new Router(rootOrOptions, options);
}

export const MaeraRouter = Router;
export const createMaeraRouter = createRouter;
export const initRouter = createRouter;
export const startRouter = createRouter;

export default createRouter;
