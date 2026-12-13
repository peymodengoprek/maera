import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { compile, createStore, startSources } from "@maera-js/core";
import { mount } from "../src/mount.js";

function setupDOM() {
  const window = new Window();
  const doc = window.document as unknown as Document;
  const container = doc.createElement("div") as unknown as HTMLElement;
  doc.body.appendChild(container);
  return { window, doc, container };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const YAML = `
app:
  title: Test Lifecycle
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

test("default mount(container, ast) stops source on destroy", async () => {
  const res = compile(YAML);
  assert.ok(res.ok);
  if (!res.ok) return;
  const { container } = setupDOM();
  const handle = mount(container, res.ast);
  await sleep(180);
  const before = handle.store.history("dev").length;
  assert.ok(before >= 2);
  handle.destroy();
  await sleep(140);
  const after = handle.store.history("dev").length;
  assert.equal(after, before);
  assert.equal(container.childElementCount, 0);
});

test("external store + manageSources:false keeps source running after destroy", async () => {
  const res = compile(YAML);
  assert.ok(res.ok);
  if (!res.ok) return;
  const { container } = setupDOM();
  const store = createStore();
  const runner = startSources(res.ast, store);
  const handle = mount(container, res.ast, { store, manageSources: false });
  assert.equal(handle.store, store);
  await sleep(180);
  const before = store.history("dev").length;
  assert.ok(before >= 2);
  handle.destroy();
  assert.equal(container.childElementCount, 0);
  await sleep(140);
  const after = store.history("dev").length;
  assert.ok(after > before, "source eksternal harus tetap berjalan");
  runner.stop();
});

test("manageSources:false does not start internal sources", async () => {
  const res = compile(YAML);
  assert.ok(res.ok);
  if (!res.ok) return;
  const { container } = setupDOM();
  const store = createStore();
  const handle = mount(container, res.ast, { store, manageSources: false });
  await sleep(180);
  assert.equal(store.history("dev").length, 0);
  handle.destroy();
});

test("backward-compat mount(ast, container) still works", async () => {
  const res = compile(YAML);
  assert.ok(res.ok);
  if (!res.ok) return;
  const { container } = setupDOM();
  const handle = mount(res.ast, container, { run: true });
  await sleep(120);
  assert.ok(handle.store.history("dev").length >= 1);
  handle.destroy();
});

test("mount dua kali menghasilkan satu #maera-styles, destroy pertama tetap mengholding, destroy kedua menghapus", () => {
  const { window, doc } = setupDOM();
  const container = doc.createElement("div") as unknown as HTMLElement;
  doc.body.appendChild(container);
  const container2 = doc.createElement("div") as unknown as HTMLElement;
  doc.body.appendChild(container2);
  
  const ast = compile(`
    app:
      title: Test
    sources:
      dev:
        type: mock
    widgets:
      - type: stat
        bind: dev.value
  `).ast;
  
  const handle1 = mount(container, ast);
  const handle2 = mount(container2, ast);
  
  const styleNodes = doc.querySelectorAll("#maera-styles");
  assert.equal(styleNodes.length, 1, "harus hanya satu style tag");
  
  handle1.destroy();
  assert.ok(doc.querySelector("#maera-styles"), "style tag harus masih ada setelah destroy pertama");
  
  handle2.destroy();
  assert.equal(doc.querySelectorAll("#maera-styles").length, 0, "style tag harus dihapus setelah destroy kedua");
});

test("UI-28: pemanggilan handle.destroy() dua kali berturut-turut bersifat idempoten tanpa throw", () => {
  const { container } = setupDOM();
  const res = compile(YAML);
  assert.ok(res.ok);
  if (!res.ok) return;

  const handle = mount(container, res.ast, { run: false });
  assert.doesNotThrow(() => {
    handle.destroy();
    handle.destroy();
  });
  assert.equal(container.childElementCount, 0);
});

test("UI-28: widget chart berhenti merespons pembaruan Store setelah handle.destroy()", () => {
  const { container } = setupDOM();
  const res = compile(`
    app:
      title: Chart Lifecycle
    sources:
      dev:
        type: mock
    widgets:
      - type: chart
        bind: dev.load
  `);
  assert.ok(res.ok);
  if (!res.ok) return;

  const store = createStore();
  const handle = mount(container, res.ast, { store, run: false });
  const line = container.querySelector<SVGElement>(".maera-chart-line")!;

  store.set("dev", { load: 10 });
  store.set("dev", { load: 20 });
  const dBefore = line.getAttribute("d");
  assert.match(dBefore ?? "", /^M/);

  handle.destroy();

  store.set("dev", { load: 99 });
  assert.equal(line.getAttribute("d"), dBefore, "chart line tidak boleh berubah setelah destroy()");
});