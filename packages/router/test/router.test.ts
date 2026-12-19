import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { compile, createStore } from "@maera-js/core";
import { createRouter } from "../src/index.js";

function setup(initialUrl = "http://localhost/") {
  const window = new Window({ url: initialUrl });
  const doc = window.document as unknown as Document;
  const root = doc.createElement("div") as unknown as HTMLElement;
  root.id = "maera-root";
  doc.body.appendChild(root);
  return { window, doc, root };
}

function makeResponse(html: string, status = 200, url?: string) {
  if (url) {
    return {
      ok: status >= 200 && status < 300,
      status,
      url,
      text: async () => html,
    } as unknown as Response;
  }
  return new Response(html, { status, headers: { "Content-Type": "text/html" } });
}

const YAML_A = `
app:
  title: Page A
sources:
  dev:
    type: mock
    interval: 50
    min: 10
    max: 20
widgets:
  - type: stat
    bind: dev.value
`;

const YAML_B = `
app:
  title: Page B
sources:
  dev:
    type: mock
    interval: 50
    min: 10
    max: 20
widgets:
  - type: stat
    bind: dev.value
`;

const YAML_C = `
app:
  title: Page C
sources:
  other:
    type: mock
    interval: 50
    min: 0
    max: 5
widgets:
  - type: stat
    bind: other.value
`;

function astOf(yaml: string) {
  const res = compile(yaml);
  assert.ok(res.ok);
  if (!res.ok) throw new Error("compile failed");
  return res.ast;
}

function makePage(ast: any, title: string) {
  return `<!doctype html><html><head><title>${title}</title></head><body><div id="maera-root"></div><script id="__MAERA_DATA__">${JSON.stringify(ast)}</script></body></html>`;
}

test("createRouter exposes methods", (t) => {
  const { root } = setup();
  const router = createRouter(root);
  t.after(() => router.destroy());
  assert.equal(typeof router.push, "function");
  assert.equal(typeof router.replace, "function");
  assert.equal(typeof router.prefetch, "function");
  assert.equal(typeof router.destroy, "function");
});

test("push swaps AST, updates title/history, and resets scroll", async (t) => {
  const { root, window } = setup();
  const astA = astOf(YAML_A);
  const pageA = makePage(astA, "Page A");
  const scrollCalls: Array<[number, number]> = [];
  (window as any).scrollTo = (x: number, y: number) => scrollCalls.push([x, y]);
  const fetchImpl = async () => makeResponse(pageA);
  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  await router.push("/a.html");
  assert.equal((root as any).querySelector(".maera-title")?.textContent, "Page A");
  assert.equal(window.document.title, "Page A");
  assert.equal(window.history.length, 2);
  assert.deepEqual(scrollCalls, [[0, 0]]);
  router.destroy();
});

test("click interception triggers push", async (t) => {
  const { root, doc, window } = setup();
  const astA = astOf(YAML_A);
  const pageA = makePage(astA, "Page A");
  const fetchImpl = async () => makeResponse(pageA);
  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  const a = doc.createElement("a") as HTMLAnchorElement;
  a.href = "/a.html";
  a.textContent = "go";
  doc.body.appendChild(a);
  const ev = new (window as any).MouseEvent("click", { bubbles: true, cancelable: true });
  a.dispatchEvent(ev);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(window.document.title, "Page A");
  router.destroy();
});

test("ignores target _blank, download, anchor", async (t) => {
  const { root, doc, window } = setup();
  const astA = astOf(YAML_A);
  const pageA = makePage(astA, "Page A");
  let calls = 0;
  const fetchImpl = async () => { calls++; return makeResponse(pageA); };
  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  const a1 = doc.createElement("a") as HTMLAnchorElement;
  a1.href = "/a.html"; a1.target = "_blank"; doc.body.appendChild(a1);
  const a2 = doc.createElement("a") as HTMLAnchorElement;
  a2.href = "/a.html"; a2.setAttribute("download", ""); doc.body.appendChild(a2);
  const a3 = doc.createElement("a") as HTMLAnchorElement;
  a3.href = "#section"; doc.body.appendChild(a3);
  for (const a of [a1, a2, a3]) {
    const ev = new (window as any).MouseEvent("click", { bubbles: true, cancelable: true });
    a.dispatchEvent(ev);
  }
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(calls, 0);
  router.destroy();
});

test("popstate swaps page content without adding history entry", async (t) => {
  const { root, window } = setup();
  const pageA = makePage(astOf(YAML_A), "Page A");
  const pageB = makePage(astOf(YAML_B), "Page B");
  const fetchImpl = async (url: string) => {
    if (url.includes("b.html")) return makeResponse(pageB);
    return makeResponse(pageA);
  };
  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  await router.push("/a.html");
  await router.push("/b.html");
  assert.equal(window.document.title, "Page B");
  const lenBefore = window.history.length;

  window.location.href = "http://localhost/a.html";
  window.dispatchEvent(new (window as any).PopStateEvent("popstate"));
  await new Promise((r) => setTimeout(r, 50));

  assert.equal(window.document.title, "Page A");
  assert.equal((root as any).querySelector(".maera-title")?.textContent, "Page A");
  assert.equal(window.history.length, lenBefore);
  router.destroy();
});

test("static fallback (no data script) renders without error", async (t) => {
  const { root } = setup();
  const html = `<!doctype html><html><head><title>Static</title></head><body><div id="maera-root"><p>hello static</p></div></body></html>`;
  const fetchImpl = async () => makeResponse(html);
  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  await router.push("/static.html");
  assert.ok((root as any).innerHTML.includes("hello static"));
  assert.equal((root as any).ownerDocument.title, "Static");
  router.destroy();
});

test("404 fallback fetches /404.html, preserves requested URL, and is not cached", async (t) => {
  const { root, window } = setup();
  const notFoundHtml = `<!doctype html><html><head><title>Not Found</title></head><body><div id="maera-root"><p>404 page</p></div></body></html>`;
  let missingFetches = 0;
  const fetchImpl = async (url: string) => {
    if (url.includes("404.html")) return makeResponse(notFoundHtml);
    missingFetches++;
    return makeResponse("nope", 404);
  };
  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  await router.push("/missing.html");
  assert.ok((root as any).innerHTML.includes("404 page"));
  assert.equal(window.location.pathname, "/missing.html");
  await router.push("/missing.html");
  assert.equal(missingFetches, 2, "404 responses should not be cached");
  router.destroy();
});

test("shared source pool keeps identical source running", async (t) => {
  const { root } = setup();
  const pageA = makePage(astOf(YAML_A), "Page A");
  const pageB = makePage(astOf(YAML_B), "Page B");
  const fetchImpl = async (url: string) => {
    if (url.includes("b.html")) return makeResponse(pageB);
    return makeResponse(pageA);
  };
  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  await router.push("/a.html");
  const store = router.store;
  await new Promise((r) => setTimeout(r, 120));
  const before = store.history("dev").length;
  assert.ok(before >= 1);
  await router.push("/b.html");
  await new Promise((r) => setTimeout(r, 120));
  const after = store.history("dev").length;
  assert.ok(after > before, "shared source should keep running");
  router.destroy();
});

test("shared source pool stops unused source", async (t) => {
  const { root } = setup();
  const pageA = makePage(astOf(YAML_A), "Page A");
  const pageC = makePage(astOf(YAML_C), "Page C");
  const fetchImpl = async (url: string) => {
    if (url.includes("c.html")) return makeResponse(pageC);
    return makeResponse(pageA);
  };
  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  await router.push("/a.html");
  const store = router.store;
  await new Promise((r) => setTimeout(r, 80));
  await router.push("/c.html");
  const devAtSwitch = store.history("dev").length;
  await new Promise((r) => setTimeout(r, 120));
  const devAfter = store.history("dev").length;
  const otherHistory = store.history("other").length;
  assert.ok(otherHistory >= 1, "new source should be running");
  assert.equal(devAfter, devAtSwitch, "unused source should stop producing entries");
  router.destroy();
});

test("prefetch caches and normalizes hash", async (t) => {
  const { root } = setup();
  const pageA = makePage(astOf(YAML_A), "Page A");
  let calls = 0;
  const fetchImpl = async () => { calls++; return makeResponse(pageA); };
  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  await router.prefetch("/a.html#top");
  const first = calls;
  await router.push("/a.html#bottom");
  assert.equal(calls, first, "push should reuse cached page regardless of hash");
  router.destroy();
});

test("replace uses replaceState", async (t) => {
  const { root, window } = setup();
  const pageA = makePage(astOf(YAML_A), "Page A");
  const fetchImpl = async () => makeResponse(pageA);
  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  const beforeLen = window.history.length;
  await router.replace("/a.html");
  assert.equal(window.history.length, beforeLen);
  router.destroy();
});

test("destroy stops listeners and clears only internal store", async (t) => {
  // Internal store cleared
  const s1 = setup();
  let calls = 0;
  const pageA = makePage(astOf(YAML_A), "Page A");
  const r1 = createRouter(s1.root, { fetch: async () => { calls++; return makeResponse(pageA); } });
  t.after(() => r1.destroy());
  await r1.push("/a.html");
  r1.store.set("dev", { value: 42 });
  assert.ok(r1.store.get("dev"));
  r1.destroy();
  assert.equal(r1.store.get("dev"), undefined, "internal store should be cleared on destroy");

  // Listeners removed after destroy
  const callsBefore = calls;
  const a = s1.doc.createElement("a") as HTMLAnchorElement;
  a.href = "/a.html";
  s1.doc.body.appendChild(a);
  a.dispatchEvent(new (s1.window as any).MouseEvent("click", { bubbles: true, cancelable: true }));
  s1.window.dispatchEvent(new (s1.window as any).PopStateEvent("popstate"));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(calls, callsBefore, "destroyed router must ignore click and popstate");
  r1.destroy();

  // External injected store NOT cleared
  const s2 = setup();
  const externalStore = createStore();
  externalStore.set("ext", { value: 99 });
  const r2 = createRouter(s2.root, { store: externalStore, fetch: async () => makeResponse(pageA) });
  r2.destroy();
  assert.deepEqual(externalStore.get("ext"), { value: 99 }, "external store must not be cleared on destroy");
});

test("race condition: fast push supersedes slow push and aborts previous request", async (t) => {
  const { root, window } = setup();
  const pageA = makePage(astOf(YAML_A), "Page A");
  const pageB = makePage(astOf(YAML_B), "Page B");
  let abortedA = false;
  let resolveA!: (res: Response) => void;
  const fetchImpl = (url: string, init?: RequestInit) => {
    if (url.includes("a.html")) {
      init?.signal?.addEventListener("abort", () => { abortedA = true; });
      return new Promise<Response>((resolve) => {
        resolveA = resolve;
      });
    }
    return Promise.resolve(makeResponse(pageB));
  };

  const errors: unknown[] = [];
  const router = createRouter(root, { fetch: fetchImpl as any, onError: (_s, e) => errors.push(e) });
  t.after(() => router.destroy());
  const pA = router.push("/a.html");
  const pB = router.push("/b.html");
  await pB;
  assert.equal(abortedA, true, "slow navigation fetch should be aborted");
  assert.equal(window.document.title, "Page B");

  // Resolve late slow response after B already finished
  resolveA(makeResponse(pageA));
  await pA;
  assert.equal(window.document.title, "Page B", "stale slow response must not overwrite newer page");
  assert.equal(errors.length, 0, "aborted navigation must not trigger onError");
  router.destroy();
});

test("race condition: popstate during in-flight push is not dropped and aborts push", async (t) => {
  const { root, window } = setup();
  const pageA = makePage(astOf(YAML_A), "Page A");
  const pageC = makePage(astOf(YAML_C), "Page C");
  let abortedA = false;
  let resolveA!: (res: Response) => void;

  const fetchImpl = (url: string, init?: RequestInit) => {
    if (url.includes("a.html")) {
      init?.signal?.addEventListener("abort", () => { abortedA = true; });
      return new Promise<Response>((resolve) => { resolveA = resolve; });
    }
    return Promise.resolve(makeResponse(pageC));
  };

  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  const pA = router.push("/a.html");
  window.location.href = "http://localhost/c.html";
  window.dispatchEvent(new (window as any).PopStateEvent("popstate"));
  await new Promise((r) => setTimeout(r, 50));

  assert.equal(abortedA, true, "popstate should abort in-flight push");
  assert.equal(window.document.title, "Page C");
  resolveA(makeResponse(pageA));
  await pA;
  assert.equal(window.document.title, "Page C");
  router.destroy();
});

test("lifecycle: .maera -> static/404 -> .maera stops and restarts sources cleanly", async (t) => {
  const { root } = setup();
  const pageA = makePage(astOf(YAML_A), "Page A");
  const pageC = makePage(astOf(YAML_C), "Page C");
  const staticHtml = `<!doctype html><html><head><title>Static</title></head><body><div id="maera-root"><p>static</p></div></body></html>`;

  const fetchImpl = async (url: string) => {
    if (url.includes("/a.html")) return makeResponse(pageA);
    if (url.includes("/c.html")) return makeResponse(pageC);
    return makeResponse(staticHtml);
  };

  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  await router.push("/a.html");
  await new Promise((r) => setTimeout(r, 120));
  assert.ok(router.store.history("dev").length >= 1);

  await router.push("/static.html");
  const devAtStatic = router.store.history("dev").length;
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(router.store.history("dev").length, devAtStatic, "sources must stop on static page");
  assert.ok((root as any).innerHTML.includes("static"));

  await router.push("/c.html");
  await new Promise((r) => setTimeout(r, 120));
  assert.ok(router.store.history("other").length >= 1, "new maera page sources must start cleanly");
  router.destroy();
});

test("security: validates URLs, cross-origin res.url, file: protocol, and sanitizes static HTML", async (t) => {
  const { root, doc, window } = setup();
  let fetchCalls = 0;
  const errors: unknown[] = [];

  const dirtyStatic = `<!doctype html><html><head><title>Dirty</title></head><body><div id="maera-root" data-theme="dark"><style>.err{color:red}</style><p class="msg" data-theme="dark" onclick="alert(1)">Safe</p><a id="badlink" href="javascript:alert(1)">bad</a><img src="data:text/html,<script>alert(1)</script>" onerror="alert(2)"><script>window.__pwned=true</script><iframe src="https://evil.example"></iframe><object data="https://evil.example"></object></div></body></html>`;

  const fetchImpl = async (url: string) => {
    fetchCalls++;
    if (url.includes("redirect.html")) {
      return makeResponse("<html><body>redirected</body></html>", 200, "https://evil.example/phish");
    }
    return makeResponse(dirtyStatic);
  };

  const router = createRouter(root, { fetch: fetchImpl as any, onError: (_s, e) => errors.push(e) });
  t.after(() => router.destroy());

  // Reject javascript: and external origin in push/replace/prefetch
  await router.push("javascript:alert(1)");
  await router.replace("https://evil.example/a");
  await assert.rejects(() => router.prefetch("https://evil.example/a"));
  assert.equal(fetchCalls, 0);
  assert.equal(errors.length, 2);

  // Reject cross-origin res.url redirect
  await router.push("/redirect.html");
  assert.equal(errors.length, 3);

  // Static HTML sanitization preserves <style>, class, data-theme, removes dangerous tags/attrs
  await router.push("/dirty.html");
  const html = (root as any).innerHTML as string;
  assert.ok(html.includes("<style>.err{color:red}</style>"), "preserves <style>");
  assert.ok(html.includes('class="msg"'), "preserves class");
  assert.ok(html.includes('data-theme="dark"'), "preserves data-theme");
  assert.ok(!html.includes("<script"), "strips <script>");
  assert.ok(!html.includes("<iframe"), "strips <iframe>");
  assert.ok(!html.includes("<object"), "strips <object>");
  assert.ok(!html.includes("onclick"), "strips onclick");
  assert.ok(!html.includes("onerror"), "strips onerror");
  assert.ok(!html.includes("javascript:"), "strips javascript: href");
  assert.ok(!html.includes("data:text/html"), "strips data: src");

  // Reject cross-origin click (router must not preventDefault or call fetch)
  const callsBeforeExt = fetchCalls;
  const extLink = doc.createElement("a") as HTMLAnchorElement;
  extLink.href = "https://evil.example/x";
  doc.body.appendChild(extLink);
  const extEv = new (window as any).MouseEvent("click", { bubbles: true, cancelable: true });
  extLink.dispatchEvent(extEv);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(extEv.defaultPrevented, false);
  assert.equal(fetchCalls, callsBeforeExt);
  router.destroy();

  // file: protocol does not intercept link clicks
  const fileSetup = setup("file:///C:/app/index.html");
  let fileFetchCalls = 0;
  const fileRouter = createRouter(fileSetup.root, { fetch: async () => { fileFetchCalls++; return makeResponse(""); } });
  const fileLink = fileSetup.doc.createElement("a") as HTMLAnchorElement;
  fileLink.href = "other.html";
  fileSetup.doc.body.appendChild(fileLink);
  const fileEv = new (fileSetup.window as any).MouseEvent("click", { bubbles: true, cancelable: true });
  fileLink.dispatchEvent(fileEv);
  assert.equal(fileEv.defaultPrevented, false);
  assert.equal(fileFetchCalls, 0);
  fileRouter.destroy();
});

test("sourceSignature ignores key order and restarts source when config changes", async (t) => {
  const { root } = setup();
  const ast1 = astOf(YAML_A);
  // Same config as YAML_A, but keys in reversed order
  const ast2 = {
    app: { title: "Page A2" },
    sources: {
      dev: { mode: "random", max: 20, min: 10, interval: 50, type: "mock" },
    },
    widgets: [{ type: "stat", bind: "dev.value" }],
  };
  // Same source name "dev", but different config range [100, 200]
  const ast3 = {
    app: { title: "Page A3" },
    sources: {
      dev: { type: "mock", mode: "random", interval: 40, min: 100, max: 200 },
    },
    widgets: [{ type: "stat", bind: "dev.value" }],
  };

  const fetchImpl = async (url: string) => {
    if (url.includes("2.html")) return makeResponse(makePage(ast2, "Page A2"));
    if (url.includes("3.html")) return makeResponse(makePage(ast3, "Page A3"));
    return makeResponse(makePage(ast1, "Page A1"));
  };

  const router = createRouter(root, { fetch: fetchImpl as any });
  t.after(() => router.destroy());
  await router.push("/1.html");
  await new Promise((r) => setTimeout(r, 120));
  const before = router.store.history("dev").length;
  assert.ok(before >= 1);

  await router.push("/2.html");
  await new Promise((r) => setTimeout(r, 120));
  const afterSame = router.store.history("dev").length;
  assert.ok(afterSame > before, "source with reordered keys must keep running");

  await router.push("/3.html");
  await new Promise((r) => setTimeout(r, 120));
  const latest = router.store.get("dev") as { value?: number } | undefined;
  assert.ok(latest && typeof latest.value === "number" && latest.value >= 100, "changed source config must restart runner");
  router.destroy();
});

test("HTTP 500, corrupt __MAERA_DATA__, and network failure call onError without caching", async (t) => {
  const { root, window } = setup();
  const errors: unknown[] = [];
  let mode: "500" | "corrupt" | "network" | "ok" = "500";
  let calls = 0;
  const validPage = makePage(astOf(YAML_A), "Recovered");

  const fetchImpl = async () => {
    calls++;
    if (mode === "500") return makeResponse("<p>Internal Server Error</p>", 500);
    if (mode === "corrupt") return makeResponse(`<html><head><title>Bad</title></head><body><div id="maera-root">fallback</div><script id="__MAERA_DATA__">{corrupt json</script></body></html>`);
    if (mode === "network") throw new Error("network down");
    return makeResponse(validPage);
  };

  const router = createRouter(root, { fetch: fetchImpl as any, onError: (_s, e) => errors.push(e) });
  t.after(() => router.destroy());

  await router.push("/err.html");
  assert.equal(errors.length, 1);
  assert.ok(!(root as any).innerHTML.includes("Internal Server Error"), "500 body must not be rendered");

  mode = "corrupt";
  await router.push("/err.html");
  assert.equal(errors.length, 2, "corrupt __MAERA_DATA__ must throw to onError");
  assert.ok(!(root as any).innerHTML.includes("fallback"), "corrupt __MAERA_DATA__ must not fall back to raw HTML");

  mode = "network";
  await router.push("/err.html");
  assert.equal(errors.length, 3, "network failure must call onError");

  mode = "ok";
  await router.push("/err.html");
  assert.equal(calls, 4, "failed responses must not be cached");
  assert.equal(window.document.title, "Recovered");
  router.destroy();
});
