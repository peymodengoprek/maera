import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { compile, createStore, type maeraAST } from "@maera-js/core";
import * as uiIndex from "../src/index.js";
import { mount } from "../src/mount.js";
import { CSS } from "../src/styles.js";
import { registerWidget } from "../src/widgets.js";

function setupDOM() {
  const window = new Window();
  const doc = window.document as unknown as Document;
  const container = doc.createElement("div") as unknown as HTMLElement;
  doc.body.appendChild(container);
  return { window, doc, container };
}

// ---------------------------------------------------------------------------
// 1. Audit Kontras Warna WCAG 2.1 (>= 4.5:1)
// ---------------------------------------------------------------------------

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0]! + clean[0]!, 16),
      parseInt(clean[1]! + clean[1]!, 16),
      parseInt(clean[2]! + clean[2]!, 16),
    ];
  }
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs! + 0.7152 * gs! + 0.0722 * bs!;
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(...parseHex(hex1));
  const l2 = relativeLuminance(...parseHex(hex2));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractVar(block: string, varName: string): string {
  const m = block.match(new RegExp(`${varName}:\\s*(#[0-9a-fA-F]{3,6})`));
  if (!m?.[1]) throw new Error(`Variabel ${varName} tidak ditemukan di blok CSS.`);
  return m[1];
}

test("rasio kontras WCAG 2.1 >= 4.5:1 untuk semua status di tema terang dan gelap", () => {
  // Ambil blok tema terang (.maera { ... }) dan gelap (.maera[data-theme="dark"] { ... })
  const lightBlock = CSS.match(/\.maera\s*\{([^}]+)\}/)?.[1] ?? "";
  const darkBlock = CSS.match(/\.maera\[data-theme="dark"\]\s*\{([^}]+)\}/)?.[1] ?? "";

  assert.ok(lightBlock, "Blok tema terang harus ada di CSS");
  assert.ok(darkBlock, "Blok tema gelap harus ada di CSS");

  const lightSurface = extractVar(lightBlock, "--m-surface");
  const darkSurface = extractVar(darkBlock, "--m-surface");

  const statuses = ["--m-ok", "--m-info", "--m-warning", "--m-danger"] as const;

  for (const statusVar of statuses) {
    const lightColor = extractVar(lightBlock, statusVar);
    const lightRatio = contrastRatio(lightColor, lightSurface);
    assert.ok(
      lightRatio >= 4.5,
      `Tema terang: rasio kontras ${statusVar} (${lightColor}) vs ${lightSurface} adalah ${lightRatio.toFixed(2)}:1 (harus >= 4.5:1)`,
    );

    const darkColor = extractVar(darkBlock, statusVar);
    const darkRatio = contrastRatio(darkColor, darkSurface);
    assert.ok(
      darkRatio >= 4.5,
      `Tema gelap: rasio kontras ${statusVar} (${darkColor}) vs ${darkSurface} adalah ${darkRatio.toFixed(2)}:1 (harus >= 4.5:1)`,
    );
  }
});

// ---------------------------------------------------------------------------
// 2. Perubahan data-status & caption pada stat & chart (state: & steps:)
// ---------------------------------------------------------------------------

test("widget stat merespons kondisi state: dengan mengubah data-status dan caption", () => {
  const yaml = `
app:
  title: Test Stat State
sources:
  sensor:
    type: mock
widgets:
  - type: stat
    bind: sensor.temp
    state:
      threshold: 30
      above:
        text: Panas
        status: danger
      below:
        text: Normal
        status: ok
      equal:
        text: Pas
        status: info
`;
  const res = compile(yaml);
  assert.ok(res.ok, "YAML harus valid");
  if (!res.ok) return;

  const { container } = setupDOM();
  const store = createStore();
  const handle = mount(res.ast, container, { store, run: false });

  const card = container.querySelector<HTMLElement>('[data-type="stat"]')!;
  const caption = card.querySelector<HTMLElement>(".maera-caption")!;
  const valueEl = card.querySelector<HTMLElement>(".maera-stat-value")!;

  // Nilai awal undefined
  assert.equal(card.dataset["status"], undefined);
  assert.equal(caption.textContent, "");

  // Di bawah threshold (25 < 30) -> below (status: ok, text: Normal)
  store.set("sensor", { temp: 25 });
  assert.equal(valueEl.textContent, "25");
  assert.equal(card.dataset["status"], "ok");
  assert.equal(caption.textContent, "Normal");

  // Tepat di threshold (30 == 30) -> equal (status: info, text: Pas)
  store.set("sensor", { temp: 30 });
  assert.equal(valueEl.textContent, "30");
  assert.equal(card.dataset["status"], "info");
  assert.equal(caption.textContent, "Pas");

  // Di atas threshold (35 > 30) -> above (status: danger, text: Panas)
  store.set("sensor", { temp: 35 });
  assert.equal(valueEl.textContent, "35");
  assert.equal(card.dataset["status"], "danger");
  assert.equal(caption.textContent, "Panas");

  handle.destroy();
});

test("widget chart merespons evaluasi steps: dengan memperbarui data-status dan caption", () => {
  const yaml = `
app:
  title: Test Chart Steps
sources:
  sensor:
    type: mock
widgets:
  - type: chart
    bind: sensor.load
    steps:
      - at: 80
        text: Kritis
        status: danger
      - at: 50
        text: Waspada
        status: warning
      - text: Aman
`;
  const res = compile(yaml);
  assert.ok(res.ok, "YAML harus valid");
  if (!res.ok) return;

  const { container } = setupDOM();
  const store = createStore();
  const handle = mount(res.ast, container, { store, run: false });

  const card = container.querySelector<HTMLElement>('[data-type="chart"]')!;
  const caption = card.querySelector<HTMLElement>(".maera-caption")!;

  store.set("sensor", { load: 30 });
  assert.equal(card.dataset["status"], undefined);
  assert.equal(caption.textContent, "Aman");

  store.set("sensor", { load: 60 });
  assert.equal(card.dataset["status"], "warning");
  assert.equal(caption.textContent, "Waspada");

  store.set("sensor", { load: 90 });
  assert.equal(card.dataset["status"], "danger");
  assert.equal(caption.textContent, "Kritis");

  handle.destroy();
});

// ---------------------------------------------------------------------------
// 3. destroy() melepas seluruh subscription dan menghentikan runner
// ---------------------------------------------------------------------------

test("destroy() melepas seluruh subscription store dan mengosongkan container", () => {
  const yaml = `
app:
  title: Test Destroy
sources:
  dev:
    type: mock
    interval: 50
    min: 1
    max: 10
widgets:
  - type: stat
    bind: dev.val
  - type: chart
    bind: dev.val
`;
  const res = compile(yaml);
  assert.ok(res.ok, "YAML harus valid");
  if (!res.ok) return;

  const { container } = setupDOM();
  const store = createStore();
  const handle = mount(res.ast, container, { store, run: false });

  // Pastikan widget ter-render
  assert.equal(container.classList.contains("maera"), true);
  assert.equal(container.querySelectorAll(".maera-widget").length, 2);

  const statCard = container.querySelector<HTMLElement>('[data-type="stat"]')!;
  const statVal = statCard.querySelector<HTMLElement>(".maera-stat-value")!;

  store.set("dev", { val: 42 });
  assert.equal(statVal.textContent, "42");

  // Panggil destroy()
  handle.destroy();

  // Container dibersihkan
  assert.equal(container.children.length, 0);
  assert.equal(container.classList.contains("maera"), false);
  assert.equal(container.dataset["theme"], undefined);

  // Perubahan store setelah destroy() tidak boleh mempengaruhi elemen lama atau container
  store.set("dev", { val: 99 });
  assert.equal(statVal.textContent, "42", "Nilai elemen lama tidak boleh berubah setelah destroy()");
  assert.equal(container.children.length, 0, "Container harus tetap kosong");
});

test("destroy() menghentikan background source runner (mock polling)", async () => {
  const yaml = `
app:
  title: Test Runner Stop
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
  const res = compile(yaml);
  assert.ok(res.ok, "YAML harus valid");
  if (!res.ok) return;

  const { container } = setupDOM();
  const handle = mount(res.ast, container, { run: true });

  // Tunggu beberapa emisi dari mock source
  await new Promise((resolve) => setTimeout(resolve, 180));
  const countBefore = handle.store.history("dev").length;
  assert.ok(countBefore >= 2, `Emisi sebelum destroy minimal 2, aktual: ${countBefore}`);

  // Hentikan via destroy()
  handle.destroy();

  // Tunggu lagi dan pastikan tidak ada emisi baru setelah destroy()
  await new Promise((resolve) => setTimeout(resolve, 140));
  const countAfter = handle.store.history("dev").length;
  assert.equal(countAfter, countBefore, "Emisi tidak boleh bertambah setelah destroy()");
});

// ---------------------------------------------------------------------------
// 4. Grid row-span dan fluid container queries
// ---------------------------------------------------------------------------

test("kartu widget menerapkan rentang kolom (cols) dan baris (rows) sesuai AST", () => {
  const yaml = `
app:
  title: Test Grid Layout
sources:
  sensor:
    type: mock
widgets:
  - type: stat
    bind: sensor.temp
    cols: 4
  - type: chart
    bind: sensor.temp
    cols: 8
    rows: 2
`;
  const res = compile(yaml);
  assert.ok(res.ok, "YAML harus valid");
  if (!res.ok) return;

  const { container } = setupDOM();
  const store = createStore();
  const handle = mount(res.ast, container, { store, run: false });

  const statCard = container.querySelector<HTMLElement>('[data-type="stat"]')!;
  const chartCard = container.querySelector<HTMLElement>('[data-type="chart"]')!;

  const grid = container.querySelector<HTMLElement>(".maera-grid")!;
  assert.equal(grid.style.getPropertyValue("--m-columns"), "12");

  // Default rows: 1 pada stat (cols: 4)
  assert.equal(statCard.style.getPropertyValue("--m-cols"), "4");
  assert.equal(statCard.style.getPropertyValue("--m-rows"), "1");
  assert.equal(statCard.dataset["cols"], "4");
  assert.equal(statCard.dataset["rows"], "1");

  // rows: 2 pada chart (cols: 8)
  assert.equal(chartCard.style.getPropertyValue("--m-cols"), "8");
  assert.equal(chartCard.style.getPropertyValue("--m-rows"), "2");
  assert.equal(chartCard.dataset["cols"], "8");
  assert.equal(chartCard.dataset["rows"], "2");

  handle.destroy();
});

test("data-cols 7..12 tetap di-set agar container query dapat menimpanya", () => {
  const widths = [7, 8, 9, 10, 11, 12];
  const widgets = widths.map((n) => `  - type: stat\n    bind: sensor.temp\n    cols: ${n}\n`).join("");
  const res = compile(`app:\n  title: T\nsources:\n  sensor:\n    type: mock\nwidgets:\n${widgets}`);
  assert.ok(res.ok, "YAML harus valid");
  if (!res.ok) return;

  const { container } = setupDOM();
  const handle = mount(res.ast, container, { store: createStore(), run: false });

  for (const n of widths) {
    const card = container.querySelector<HTMLElement>(`[data-cols="${n}"]`);
    assert.ok(card, `kartu data-cols="${n}" harus ter-render`);
    assert.equal(card.style.getPropertyValue("--m-cols"), String(n));
    assert.match(CSS, new RegExp(`\\.maera-widget\\[data-cols="${n}"\\]`), `CSS harus punya aturan data-cols="${n}"`);
  }

  handle.destroy();
});

// ---------------------------------------------------------------------------
// 5. CSS & layout
// ---------------------------------------------------------------------------

test("CSS di styles.ts memuat aturan @container, grid-auto-rows: minmax(var(--m-row-height, 110px), auto), serta grid-auto-flow: row", () => {
  assert.match(CSS, /container-type:\s*inline-size/);
  assert.match(CSS, /grid-template-columns:\s*repeat\(var\(--m-columns,\s*12\),\s*minmax\(0,\s*1fr\)\)/);
  assert.match(CSS, /grid-auto-rows:\s*minmax\(var\(--m-row-height,\s*110px\),\s*auto\)/);
  assert.match(CSS, /grid-auto-flow:\s*row/);
  assert.match(CSS, /@container\s*\(max-width:\s*599px\)/);
  assert.match(CSS, /@container\s*\(min-width:\s*600px\)\s*and\s*\(max-width:\s*959px\)/);
  assert.match(CSS, /clamp\(/);
});

test("CSS chart memakai wrapper relatif dengan svg absolut tanpa batas kaku", () => {
  const chartBody = CSS.match(/\.maera-chart-body\s*\{([^}]+)\}/)?.[1] ?? "";
  const chartSvg = CSS.match(/\.maera-chart-svg\s*\{([^}]+)\}/)?.[1] ?? "";

  assert.match(chartBody, /position:\s*relative/);
  assert.match(chartBody, /flex:\s*1/);
  assert.match(chartBody, /min-height:\s*0/);
  assert.match(chartBody, /width:\s*100%/);
  assert.match(chartSvg, /position:\s*absolute/);
  assert.match(chartSvg, /inset:\s*0/);
  assert.match(chartSvg, /width:\s*100%/);
  assert.match(chartSvg, /height:\s*100%/);
  assert.doesNotMatch(chartSvg, /min-height/);
  assert.doesNotMatch(chartSvg, /max-(width|height)/);
});

test("CSS @container mobile menjaga min-height fallback chart body", () => {
  const mobile = CSS.match(/@container\s*\(max-width:\s*599px\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";

  assert.ok(mobile, "Blok @container (max-width: 599px) harus ada");
  assert.match(mobile, /\.maera-chart-body\s*\{[^}]*min-height:\s*56px/);
});

test("CSS konten widget beradaptasi lewat atribut data-rows", () => {
  assert.ok(CSS.includes('.maera-widget[data-rows="1"]'), "Aturan ringkas rows: 1 harus ada");
  assert.ok(
    CSS.includes('.maera-widget:not([data-rows="1"]) .maera-stat-value'),
    "Aturan adaptif rows >= 2 untuk .maera-stat-value harus ada",
  );
});

test("CSS resets html/body margin and .maera fills viewport height", () => {
  assert.match(CSS, /html,\s*body\s*\{[^}]*margin:\s*0/);
  assert.match(CSS, /\.maera\s*\{[^}]*min-height:\s*100vh/);
});

// ---------------------------------------------------------------------------
// 6. Render per tipe widget pada berbagai rows
// ---------------------------------------------------------------------------

test("stat dan chart ter-render bersih pada rows: 1 dan rows: 2", () => {
  const yaml = `
app:
  title: Test Widget Rows
sources:
  dev:
    type: mock
widgets:
  - type: stat
    bind: dev.value
    rows: 1
  - type: stat
    bind: dev.value
    rows: 2
  - type: chart
    bind: dev.value
    rows: 1
  - type: chart
    bind: dev.value
    rows: 2
`;
  const res = compile(yaml);
  assert.ok(res.ok, "YAML harus valid");
  if (!res.ok) return;

  const { container } = setupDOM();
  const store = createStore();
  store.set("dev", { value: 42 });
  const handle = mount(res.ast, container, { store, run: false });

  assert.equal(container.querySelectorAll(".maera-widget").length, 4);

  const expected: Record<string, string> = {
    stat: ".maera-stat-value",
    chart: ".maera-chart-body > .maera-chart-svg",
  };

  for (const [type, selector] of Object.entries(expected)) {
    for (const rows of ["1", "2"]) {
      const card = container.querySelector<HTMLElement>(`[data-type="${type}"][data-rows="${rows}"]`);
      assert.ok(card, `${type} rows: ${rows} harus ter-render`);
      assert.equal(card!.style.getPropertyValue("--m-rows"), rows);
      assert.equal(card!.dataset["rows"], rows);
      assert.equal(card!.querySelectorAll(".maera-unsupported").length, 0);
      assert.ok(card!.querySelector(selector), `${type} rows: ${rows} harus memiliki ${selector}`);
    }
  }

  handle.destroy();
});

// ---------------------------------------------------------------------------
// 7. Edge cases renderer chart
// ---------------------------------------------------------------------------

test("UI-24: renderer edge cases chart", () => {
  // 0 data points: chart renders with empty line/area and no NaN
  {
    const { container } = setupDOM();
    const res = compile(`
      app:
        title: Test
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
    const chartSvg = container.querySelector<SVGElement>(".maera-chart-svg");
    assert.ok(chartSvg, "chart SVG harus ter-render meski 0 data");
    const line = container.querySelector<SVGElement>(".maera-chart-line");
    const area = container.querySelector<SVGElement>(".maera-chart-area");
    assert.ok(line && area, "line & area harus ada");
    assert.equal(line.getAttribute("d"), "");
    assert.equal(area.getAttribute("d"), "");
    assert.ok(!/NaN/.test(line.getAttribute("d") ?? ""));
    assert.ok(!/NaN/.test(area.getAttribute("d") ?? ""));
    handle.destroy();
  }

  // 1 data point: chart shows single circle
  {
    const { container } = setupDOM();
    const res = compile(`
      app:
        title: Test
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
    store.set("dev", { load: 42 });
    const handle = mount(container, res.ast, { store, run: false });
    const chartSvg = container.querySelector<SVGElement>(".maera-chart-svg")!;
    const point = chartSvg.querySelector<SVGElement>("circle.maera-chart-point");
    assert.ok(point, "harus ada <circle> titik untuk 1 data");
    assert.equal(point.dataset["visible"], "true", "titik harus terlihat untuk 1 data");
    assert.equal(
      CSS.includes('.maera-chart-point[data-visible="false"]{display:none}'),
      true,
      "CSS harus menyembunyikan titik saat data-visible=false",
    );
    const line = chartSvg.querySelector<SVGElement>(".maera-chart-line")!;
    assert.ok(!/NaN/.test(line.getAttribute("d") ?? ""));
    handle.destroy();
  }

  // NaN/Infinity values: chart filters finite values and never produces NaN in d
  {
    const { container } = setupDOM();
    const res = compile(`
      app:
        title: Test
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
    store.set("dev", { load: NaN });
    store.set("dev", { load: Infinity });
    store.set("dev", { load: -Infinity });
    const handle = mount(container, res.ast, { store, run: false });
    const chartSvg = container.querySelector<SVGElement>(".maera-chart-svg")!;
    const line = chartSvg.querySelector<SVGElement>(".maera-chart-line")!;
    const area = chartSvg.querySelector<SVGElement>(".maera-chart-area")!;
    assert.equal(line.getAttribute("d"), "");
    assert.equal(area.getAttribute("d"), "");

    store.set("dev", { load: 10 });
    store.set("dev", { load: NaN });
    store.set("dev", { load: 20 });
    assert.match(line.getAttribute("d") ?? "", /^M/);
    assert.ok(!/NaN/.test(line.getAttribute("d") ?? ""));
    assert.ok(!/NaN/.test(area.getAttribute("d") ?? ""));
    handle.destroy();
  }

  // Flat line min === max & invalid points prop: chart renders cleanly without NaN
  {
    const { container } = setupDOM();
    const ast: maeraAST = {
      app: { title: "Test", theme: "light", columns: 12 },
      sources: { dev: { type: "mock", interval: 1000, min: 0, max: 10, line: null } },
      widgets: [
        {
          id: "w-chart-flat",
          type: "chart",
          bind: { s: "dev", p: ["load"] },
          cols: 6,
          rows: 2,
          props: { min: 5, max: 5, points: 1 },
          line: null,
        },
        {
          id: "w-chart-bad-points",
          type: "chart",
          bind: { s: "dev", p: ["load"] },
          cols: 6,
          rows: 2,
          props: { points: "invalid" },
          line: null,
        },
      ],
    };
    const store = createStore();
    store.set("dev", { load: 5 });
    store.set("dev", { load: 5 });
    store.set("dev", { load: 5 });
    const handle = mount(container, ast, { store, run: false });
    const lines = container.querySelectorAll<SVGElement>(".maera-chart-line");
    const areas = container.querySelectorAll<SVGElement>(".maera-chart-area");
    assert.equal(lines.length, 2);
    for (const line of lines) {
      assert.match(line.getAttribute("d") ?? "", /^M/);
      assert.ok(!/NaN/.test(line.getAttribute("d") ?? ""));
    }
    for (const area of areas) {
      assert.ok(!/NaN/.test(area.getAttribute("d") ?? ""));
    }
    handle.destroy();
  }
});

// ---------------------------------------------------------------------------
// 8. Error boundary & ekspor publik
// ---------------------------------------------------------------------------

test("UI-28: widget tak dikenal merender .maera-unsupported dan error boundary melindungi widget lain", () => {
  const { container } = setupDOM();
  registerWidget("throwing-widget-test" as never, () => {
    throw new Error("boom custom");
  });

  const ast = {
    app: { title: "Edge", theme: "light", columns: 12 },
    sources: { dev: { type: "mock", interval: 1000, min: 0, max: 10, line: null } },
    widgets: [
      { id: "w-unknown", type: "nonexistent-widget", cols: 4, rows: 1, props: {}, line: null },
      { id: "w-throws", type: "throwing-widget-test", cols: 4, rows: 1, props: {}, line: null },
      { id: "w-ok", type: "stat", cols: 4, rows: 1, props: {}, line: null },
    ],
  } as unknown as maeraAST;

  const handle = mount(container, ast, { run: false });
  const unknownCard = container.querySelector<HTMLElement>('[data-id="w-unknown"]')!;
  const unknownUnsupported = unknownCard.querySelector<HTMLElement>(".maera-unsupported");
  assert.ok(unknownUnsupported, "widget tak dikenal harus merender .maera-unsupported");
  assert.match(unknownUnsupported.textContent ?? "", /belum didukung/);

  const throwsCard = container.querySelector<HTMLElement>('[data-id="w-throws"]')!;
  const throwsUnsupported = throwsCard.querySelector<HTMLElement>(".maera-unsupported");
  assert.ok(throwsUnsupported, "widget yang melempar error harus merender pesan gagal");
  assert.match(throwsUnsupported.textContent ?? "", /Gagal merender widget: boom custom/);

  const okCard = container.querySelector<HTMLElement>('[data-id="w-ok"]')!;
  assert.ok(okCard.querySelector(".maera-stat-value"), "widget stat yang valid tetap ter-render");

  handle.destroy();
});

test("UI-28: seluruh ekspor publik utama tersedia dari packages/ui/src/index.ts", () => {
  assert.equal(typeof uiIndex.mount, "function");
  assert.equal(typeof uiIndex.createDiagnosticsView, "function");
  assert.equal(typeof uiIndex.registerWidget, "function");
  assert.equal(typeof uiIndex.formatValue, "function");
  assert.equal(typeof uiIndex.chartPath, "function");
});

test("stat menampilkan default_value tanpa unit saat kosong lalu digantikan nilai asli", () => {
  const yaml = `
app:
  title: Stat Default Value
sources:
  sensor:
    type: mock
widgets:
  - type: stat
    bind: sensor.temp
    unit: "°C"
    decimals: 1
    default_value: "--"
`;
  const res = compile(yaml);
  assert.ok(res.ok);
  if (!res.ok) return;

  const { container } = setupDOM();
  const store = createStore();
  const handle = mount(container, res.ast, { store, run: false });

  const valueEl = container.querySelector<HTMLElement>(".maera-stat-value")!;
  const unitEl = container.querySelector<HTMLElement>(".maera-stat-unit")!;
  assert.equal(valueEl.textContent, "--");
  assert.equal(unitEl.textContent, "");

  store.set("sensor", { temp: 27.5 });
  assert.equal(valueEl.textContent, "27.5");
  assert.equal(unitEl.textContent, "°C");

  store.set("sensor", { temp: null });
  assert.equal(valueEl.textContent, "--");
  assert.equal(unitEl.textContent, "");

  assert.match(CSS, /\.maera-stat\{[^}]*justify-content:center/);
  assert.match(CSS, /\.maera-widget\[data-type="stat"\] \.maera-caption\{text-align:center\}/);

  handle.destroy();
});
