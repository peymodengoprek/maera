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
    rows: 3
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

  // rows: 3 pada chart (cols: 8)
  assert.equal(chartCard.style.getPropertyValue("--m-cols"), "8");
  assert.equal(chartCard.style.getPropertyValue("--m-rows"), "3");
  assert.equal(chartCard.dataset["cols"], "8");
  assert.equal(chartCard.dataset["rows"], "3");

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
  assert.match(chartBody, /min-height:\s*clamp\(/);
  assert.match(chartBody, /width:\s*100%/);
  assert.match(chartSvg, /position:\s*absolute/);
  assert.match(chartSvg, /inset:\s*0/);
  assert.match(chartSvg, /width:\s*100%/);
  assert.match(chartSvg, /height:\s*100%/);
  assert.doesNotMatch(chartSvg, /min-height/);
  assert.doesNotMatch(chartSvg, /max-(width|height)/);
});

test("CSS @container mobile mempertahankan tinggi chart", () => {
  const mobile = CSS.match(/@container\s*\(max-width:\s*599px\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";

  assert.ok(mobile, "Blok @container (max-width: 599px) harus ada");
  assert.match(
    mobile,
    /\.maera-widget\[data-type="chart"\]\s*\{[^}]*grid-row:\s*span var\(--m-rows,\s*3\)/,
  );
  assert.doesNotMatch(mobile, /\.maera-chart-body\s*\{[^}]*min-height:\s*56px/);
  assert.match(
    mobile,
    /\.maera-widget\[data-type="stat"\]\s*\{[^}]*grid-column:\s*span 6/,
  );
  assert.match(
    mobile,
    /\.maera-widget\[data-type="stat"\] \.maera-stat-value\s*\{[^}]*font-size:\s*clamp\(1\.6rem, 5cqi, 2\.4rem\)/,
  );
  assert.match(
    mobile,
    /\.maera-widget\[data-type="stat"\] \.maera-widget-body\s*\{[^}]*gap:\s*2px/,
  );
  assert.match(
    mobile,
    /\.maera-widget\[data-type="stat"\] \.maera-caption\s*\{[^}]*margin-top:\s*var\(--m-space-xs\)/,
  );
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

test("stat dan chart ter-render bersih pada rows: 1, 2 dan rows: 3, 4", () => {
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
    rows: 3
  - type: chart
    bind: dev.value
    rows: 4
`;
  const res = compile(yaml);
  assert.ok(res.ok, "YAML harus valid");
  if (!res.ok) return;

  const { container } = setupDOM();
  const store = createStore();
  store.set("dev", { value: 42 });
  const handle = mount(res.ast, container, { store, run: false });

  assert.equal(container.querySelectorAll(".maera-widget").length, 4);

  const cases: Array<[string, string, string[]]> = [
    ["stat", ".maera-stat-value", ["1", "2"]],
    ["chart", ".maera-chart-body > .maera-chart-svg", ["3", "4"]],
  ];

  for (const [type, selector, rowsList] of cases) {
    for (const rows of rowsList) {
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
      sources: { dev: { type: "mock", mode: "random", interval: 1000, min: 0, max: 10, line: null } },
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
    sources: { dev: { type: "mock", mode: "random", interval: 1000, min: 0, max: 10, line: null } },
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

// ---------------------------------------------------------------------------
// 9. Chart multi-seri: sumbu, legend, tooltip, meta, cleanup
// ---------------------------------------------------------------------------

const multiChartYaml = `
app:
  title: Multi Series
sources:
  temp:
    type: mock
  hum:
    type: mock
widgets:
  - type: chart
    title: Suhu & Kelembapan
    series:
      - bind: temp.value
        label: Suhu
      - bind: hum.value
        label: Kelembapan
    min: 0
    max: 100
    unit: "%"
    points: 60
`;

test("CSS chart multi-seri memakai token seri, sumbu, legend, dan tooltip", () => {
  assert.match(CSS, /\.maera-chart-line\{[^}]*var\(--m-chart-series-1\)/);
  assert.match(CSS, /\.maera-chart-line\[data-series="2"\]\{[^}]*var\(--m-chart-series-2\)/);
  assert.match(CSS, /\.maera-chart-line\[data-series="2"\]\{[^}]*stroke-dasharray/);
  assert.match(CSS, /\.maera-chart-grad-stop\{[^}]*var\(--m-chart-series-1\)/);
  assert.match(CSS, /\.maera-chart-grad-2 \.maera-chart-grad-stop\{[^}]*var\(--m-chart-series-2\)/);
  assert.match(CSS, /\.maera-chart-area\{[^}]*stroke:none/);
  assert.match(CSS, /\.maera-chart-legend-item\[data-active="false"\]\{[^}]*opacity/);
  assert.match(CSS, /\.maera-chart-legend-value\{[^}]*font-weight:600/);
  assert.match(CSS, /\.maera-chart-legend-value\{[^}]*color:var\(--m-text\)/);
  assert.match(CSS, /\.maera-chart-legend-item\[data-series="2"\] \.maera-chart-legend-dot[^}]*border-radius:0/);
  assert.match(CSS, /\.maera-chart-tooltip-row\[data-series="2"\] \.maera-chart-tooltip-dot[^}]*border-radius:0/);
  assert.doesNotMatch(CSS, /\.maera-chart-meta/);
  assert.doesNotMatch(CSS, /\.maera-chart-scale/);
  assert.doesNotMatch(CSS, /\.maera-chart-band/);
  assert.doesNotMatch(CSS, /\.maera-chart-line\{[^}]*--m-status/);
  assert.match(CSS, /\.maera-chart-yaxis\{[^}]*--m-chart-axis-text/);
  assert.match(CSS, /\.maera-chart-xaxis\{[^}]*--m-chart-axis-text/);
  assert.match(CSS, /\.maera-chart-legend\{/);
  assert.match(CSS, /\.maera-chart-tooltip\{[^}]*--m-chart-tooltip-bg/);
  assert.match(CSS, /\.maera-chart-tooltip\[data-visible="false"\]\{display:none\}/);
  const tooltipRule = CSS.match(/\.maera-chart-tooltip\{([^}]+)\}/)?.[1] ?? "";
  assert.doesNotMatch(tooltipRule, /border-radius/);
  assert.match(
    CSS,
    /\.maera-chart-yaxis\[data-visible="false"\],\.maera-chart-y-unit\[data-visible="false"\]\{display:none\}/,
  );
});

test("chart multi-seri merender legend, sumbu, meta terbaru, dan tooltip hover", () => {
  const res = compile(multiChartYaml);
  assert.ok(res.ok, "YAML multi-seri harus valid");
  if (!res.ok) return;

  const { window, container } = setupDOM();
  let now = new Date(2024, 0, 1, 10, 0, 0).getTime();
  const store = createStore({ now: () => now });
  const handle = mount(res.ast, container, { store, run: false });

  store.set("temp", { value: 20 });
  now += 1000;
  store.set("hum", { value: 60 });
  now += 1000;
  store.set("temp", { value: 22 });
  now += 1000;
  store.set("hum", { value: 65 });

  const card = container.querySelector<HTMLElement>('[data-type="chart"]')!;
  assert.equal(card.dataset["rows"], "3");

  const lines = [...card.querySelectorAll<SVGElement>(".maera-chart-line")];
  const areas = [...card.querySelectorAll<SVGElement>(".maera-chart-area")];
  assert.equal(lines.length, 2);
  assert.equal(areas.length, 2);
  assert.equal(lines[0]!.dataset["series"], "1");
  assert.equal(lines[1]!.dataset["series"], "2");
  for (const line of lines) {
    assert.match(line.getAttribute("d") ?? "", /^M/);
    assert.ok(!/NaN/.test(line.getAttribute("d") ?? ""));
  }
  for (const area of areas) {
    assert.ok(!/NaN/.test(area.getAttribute("d") ?? ""));
  }

  const legend = card.querySelector<HTMLElement>(".maera-chart-legend")!;
  assert.ok(legend, "legend harus ada untuk >= 2 seri");
  const legendItems = [...legend.querySelectorAll<HTMLButtonElement>(".maera-chart-legend-item")];
  assert.equal(legendItems.length, 2);
  const legendLabels = [...legend.querySelectorAll(".maera-chart-legend-label")].map(
    (n) => n.textContent,
  );
  assert.deepEqual(legendLabels, ["Suhu", "Kelembapan"]);
  const legendValues = [...legend.querySelectorAll(".maera-chart-legend-value")].map(
    (n) => n.textContent,
  );
  assert.deepEqual(legendValues, ["22.0 %", "65.0 %"]);
  assert.equal(card.querySelector(".maera-chart-meta"), null);
  for (const item of legendItems) {
    assert.equal(item.tagName, "BUTTON");
    assert.equal(item.getAttribute("type"), "button");
  }

  const xTicks = [
    ...card.querySelectorAll('.maera-chart-x-tick[data-visible="true"]'),
  ].map((n) => n.textContent ?? "");
  assert.equal(xTicks.length, 3);
  for (const tick of xTicks) assert.match(tick, /^\d{2}:\d{2}:\d{2}$/);
  assert.deepEqual(xTicks, ["10:00:00", "10:00:01", "10:00:03"]);

  const yTicks = [...card.querySelectorAll(".maera-chart-y-tick")].map(
    (n) => n.textContent,
  );
  assert.deepEqual(yTicks, ["100", "80", "60", "40", "20", "0"]);
  assert.equal(card.querySelector(".maera-chart-y-unit")?.textContent, "%");

  const chartText = card.textContent ?? "";
  assert.ok(!/min|maks/i.test(chartText), "legend tidak boleh lagi memuat teks min/maks");

  const chartBody = card.querySelector<HTMLElement>(".maera-chart-body")!;
  const tooltip = card.querySelector<HTMLElement>(".maera-chart-tooltip")!;
  assert.equal(tooltip.dataset["visible"], "false");
  const dBefore = lines.map((line) => line.getAttribute("d"));

  const move = new window.Event("pointermove") as Event & {
    clientX: number;
    clientY: number;
  };
  move.clientX = 44 + (2 / 3) * (292 - 44);
  move.clientY = 50;
  chartBody.dispatchEvent(move);

  assert.equal(tooltip.dataset["visible"], "true");
  assert.equal(card.querySelector(".maera-chart-tooltip-time")?.textContent, "10:00:02");
  const tipValues = [...card.querySelectorAll(".maera-chart-tooltip-value")].map(
    (n) => n.textContent,
  );
  assert.deepEqual(tipValues, ["22.0 %", "62.5 %"]);
  const crosshair = card.querySelector<SVGElement>(".maera-chart-crosshair")!;
  assert.equal(crosshair.dataset["visible"], "true");
  const hoverPoints = [...card.querySelectorAll<SVGElement>(".maera-chart-hover-point")];
  assert.equal(hoverPoints.length, 2);
  for (const point of hoverPoints) assert.equal(point.dataset["visible"], "true");
  const tx = tooltip.style.getPropertyValue("--m-chart-tooltip-x");
  const ty = tooltip.style.getPropertyValue("--m-chart-tooltip-y");
  assert.match(tx, /^\d+px$/);
  assert.match(ty, /^\d+px$/);
  assert.ok(parseInt(tx, 10) >= 4 && parseInt(tx, 10) <= 176);
  assert.ok(parseInt(ty, 10) >= 4 && parseInt(ty, 10) <= 48);
  assert.deepEqual(
    lines.map((line) => line.getAttribute("d")),
    dBefore,
    "pointermove tidak boleh memicu redraw path",
  );

  chartBody.dispatchEvent(new window.Event("pointerleave"));
  assert.equal(tooltip.dataset["visible"], "false");
  assert.equal(crosshair.dataset["visible"], "false");
  for (const point of hoverPoints) assert.equal(point.dataset["visible"], "false");

  handle.destroy();
});

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const autoChartYaml = `
app:
  title: Auto
sources:
  temp:
    type: mock
  hum:
    type: mock
widgets:
  - type: chart
    title: Auto Scale
    series:
      - bind: temp.value
        label: Suhu
      - bind: hum.value
        label: Kelembapan
    unit: "%"
    points: 60
`;

test("chart merender gradasi area unik per seri dan per instance", () => {
  const res = compile(`
    app:
      title: Gradients
    sources:
      a:
        type: mock
      b:
        type: mock
    widgets:
      - type: chart
        series:
          - bind: a.value
            label: A
          - bind: b.value
            label: B
        cols: 6
        rows: 3
      - type: chart
        series:
          - bind: a.value
            label: A2
          - bind: b.value
            label: B2
        cols: 6
        rows: 3
  `);
  assert.ok(res.ok);
  if (!res.ok) return;

  const { container } = setupDOM();
  let now = new Date(2024, 0, 1, 10, 0, 0).getTime();
  const store = createStore({ now: () => now });
  const handle = mount(res.ast, container, { store, run: false });
  store.set("a", { value: 10 });
  store.set("b", { value: 80 });
  now += 1000;
  store.set("a", { value: 20 });
  store.set("b", { value: 90 });

  const gradients = [...container.querySelectorAll("linearGradient")];
  assert.equal(gradients.length, 4);
  const ids = gradients.map((g) => g.id);
  assert.equal(new Set(ids).size, 4);
  for (const gradient of gradients) {
    assert.equal(gradient.querySelectorAll("stop").length, 2);
  }
  const areas = [...container.querySelectorAll<SVGElement>(".maera-chart-area")];
  assert.equal(areas.length, 4);
  for (const area of areas) {
    const fill = area.getAttribute("fill") ?? "";
    const match = /^url\(#(.+)\)$/.exec(fill);
    assert.ok(match, `area harus memakai gradasi, dapat '${fill}'`);
    assert.ok(ids.includes(match[1]!));
    assert.match(area.getAttribute("d") ?? "", /^M/);
  }

  handle.destroy();
});

test("legend mengubah seri aktif, sumbu tetap, dan tooltip", async () => {
  const res = compile(autoChartYaml);
  assert.ok(res.ok);
  if (!res.ok) return;

  const { window, container } = setupDOM();
  let now = new Date(2024, 0, 1, 10, 0, 0).getTime();
  const store = createStore({ now: () => now });
  const handle = mount(res.ast, container, { store, run: false });
  store.set("temp", { value: 20 });
  now += 1000;
  store.set("hum", { value: 60 });
  now += 1000;
  store.set("temp", { value: 22 });
  now += 1000;
  store.set("hum", { value: 65 });

  const card = container.querySelector<HTMLElement>('[data-type="chart"]')!;
  const legendItems = [...card.querySelectorAll<HTMLButtonElement>(".maera-chart-legend-item")];
  assert.equal(legendItems.length, 2);
  assert.equal(card.querySelector(".maera-chart-meta"), null);
  for (const item of legendItems) {
    assert.equal(item.tagName, "BUTTON");
    assert.equal(item.getAttribute("type"), "button");
  }

  legendItems[0]!.click();
  await wait(300);

  const lines = [...card.querySelectorAll<SVGElement>(".maera-chart-line")];
  const areas = [...card.querySelectorAll<SVGElement>(".maera-chart-area")];
  const endpoints = [...card.querySelectorAll<SVGElement>(".maera-chart-endpoint")];
  assert.equal(lines[0]!.dataset["active"], "false");
  assert.equal(areas[0]!.dataset["active"], "false");
  assert.equal(endpoints[0]!.dataset["active"], "false");
  assert.equal(lines[1]!.dataset["active"], "true");
  assert.equal(legendItems[0]!.dataset["active"], "false");
  assert.equal(legendItems[0]!.getAttribute("aria-pressed"), "false");
  assert.equal(legendItems[0]!.querySelector(".maera-chart-legend-value")?.textContent, "22.0 %");

  const yTicks = [...card.querySelectorAll(".maera-chart-y-tick")].map((n) => n.textContent ?? "");
  assert.ok(yTicks.length >= 2);
  for (const tick of yTicks) {
    assert.equal(Number(tick) % 5, 0, `tick '${tick}' harus kelipatan 5`);
  }
  assert.deepEqual(yTicks, ["70", "60", "50", "40", "30", "20"]);
  assert.notEqual(yTicks[0], "100");
  assert.notEqual(yTicks[yTicks.length - 1], "0");

  // Semua seri boleh dimatikan; sumbu dan grid disembunyikan.
  legendItems[1]!.click();
  await wait(300);
  assert.equal(lines[0]!.dataset["active"], "false");
  assert.equal(lines[1]!.dataset["active"], "false");
  assert.equal(areas[0]!.dataset["active"], "false");
  assert.equal(areas[1]!.dataset["active"], "false");
  assert.equal(endpoints[0]!.dataset["active"], "false");
  assert.equal(endpoints[1]!.dataset["active"], "false");
  assert.equal(legendItems[0]!.dataset["active"], "false");
  assert.equal(legendItems[1]!.dataset["active"], "false");
  assert.equal(legendItems[0]!.getAttribute("aria-pressed"), "false");
  assert.equal(legendItems[1]!.getAttribute("aria-pressed"), "false");
  const yAxis = card.querySelector<HTMLElement>(".maera-chart-yaxis")!;
  const yUnit = card.querySelector<HTMLElement>(".maera-chart-y-unit")!;
  assert.equal(yAxis.dataset["visible"], "false");
  assert.equal(yUnit.dataset["visible"], "false");
  assert.equal(card.querySelector(".maera-chart-grid-group")?.children.length, 0);
  assert.equal(
    card.querySelectorAll('.maera-chart-x-tick[data-visible="true"]').length,
    0,
  );
  assert.equal(
    card.querySelector<HTMLElement>(".maera-chart-tooltip")!.dataset["visible"],
    "false",
  );
  assert.equal(
    card.querySelector<SVGElement>(".maera-chart-crosshair")!.dataset["visible"],
    "false",
  );
  assert.equal(
    legendItems[0]!.querySelector(".maera-chart-legend-value")?.textContent,
    "22.0 %",
  );
  assert.equal(
    legendItems[1]!.querySelector(".maera-chart-legend-value")?.textContent,
    "65.0 %",
  );

  // Menyalakan lagi seri merender ulang sumbu, grid, dan tick.
  legendItems[1]!.click();
  await wait(300);
  assert.equal(lines[1]!.dataset["active"], "true");
  assert.equal(legendItems[1]!.dataset["active"], "true");
  assert.equal(yAxis.dataset["visible"], "true");
  assert.equal(yUnit.dataset["visible"], "true");
  assert.ok(card.querySelectorAll(".maera-chart-y-tick").length >= 2);
  assert.ok(card.querySelectorAll(".maera-chart-grid").length >= 2);
  assert.ok(
    card.querySelectorAll('.maera-chart-x-tick[data-visible="true"]').length >= 1,
  );

  const chartBody = card.querySelector<HTMLElement>(".maera-chart-body")!;
  const tooltip = card.querySelector<HTMLElement>(".maera-chart-tooltip")!;
  const move = new window.Event("pointermove") as Event & {
    clientX: number;
    clientY: number;
  };
  move.clientX = 44 + (2 / 3) * (292 - 44);
  move.clientY = 50;
  chartBody.dispatchEvent(move);
  assert.equal(tooltip.dataset["visible"], "true");
  const rows = [...card.querySelectorAll<HTMLElement>(".maera-chart-tooltip-row")];
  assert.equal(rows[0]!.dataset["active"], "false");
  assert.equal(rows[1]!.dataset["active"], "true");
  assert.equal(rows[1]!.querySelector(".maera-chart-tooltip-value")?.textContent, "62.5 %");
  const hoverPoints = [...card.querySelectorAll<SVGElement>(".maera-chart-hover-point")];
  assert.equal(hoverPoints[0]!.dataset["visible"], "false");
  assert.equal(hoverPoints[1]!.dataset["visible"], "true");

  // Klik legend seri yang off menyalakannya kembali.
  legendItems[0]!.click();
  await wait(300);
  assert.equal(lines[0]!.dataset["active"], "true");
  assert.equal(legendItems[0]!.dataset["active"], "true");
  assert.equal(tooltip.dataset["visible"], "false");

  handle.destroy();
});

test("chart non-persen memakai auto domain dari data dengan tick kelipatan 5", () => {
  const res = compile(`
    app:
      title: Generic Scale
    sources:
      room:
        type: mock
        unit: "°C"
    widgets:
      - type: chart
        title: Suhu
        bind: room.temp
  `);
  assert.ok(res.ok);
  if (!res.ok) return;

  const { container } = setupDOM();
  let now = new Date(2024, 0, 1, 10, 0, 0).getTime();
  const store = createStore({ now: () => now });
  const handle = mount(res.ast, container, { store, run: false });
  store.set("room", { temp: 60, unit: "°C" });
  now += 1000;
  store.set("room", { temp: 65, unit: "°C" });

  const card = container.querySelector<HTMLElement>('[data-type="chart"]')!;
  const ticks = [...card.querySelectorAll(".maera-chart-y-tick")].map(
    (n) => n.textContent ?? "",
  );
  assert.deepEqual(ticks, ["65", "60"]);
  for (const tick of ticks) {
    assert.equal(Number(tick) % 5, 0, `tick '${tick}' harus kelipatan 5`);
  }

  handle.destroy();
});

test("chart single bind tetap 1 seri dengan 1 legend item dan tanpa baris meta", () => {
  const res = compile(`
    app:
      title: Single
    sources:
      dev:
        type: mock
        unit: "°C"
    widgets:
      - type: chart
        bind: dev.load
        min: 0
        max: 100
  `);
  assert.ok(res.ok);
  if (!res.ok) return;

  const { container } = setupDOM();
  let now = new Date(2024, 0, 1, 8, 0, 0).getTime();
  const store = createStore({ now: () => now });
  const handle = mount(res.ast, container, { store, run: false });
  store.set("dev", { load: 10, unit: "°C" });
  now += 1000;
  store.set("dev", { load: 20, unit: "°C" });

  const card = container.querySelector<HTMLElement>('[data-type="chart"]')!;
  assert.equal(card.querySelectorAll(".maera-chart-line").length, 1);
  const legend = card.querySelector<HTMLElement>(".maera-chart-legend");
  assert.ok(legend, "chart 1 seri tetap punya legend");
  const legendItems = card.querySelectorAll<HTMLButtonElement>(".maera-chart-legend-item");
  assert.equal(legendItems.length, 1);
  assert.equal(card.querySelector(".maera-chart-meta"), null);
  assert.equal(legend.querySelector(".maera-chart-legend-label")?.textContent, "Dev");
  assert.equal(legend.querySelector(".maera-chart-legend-value")?.textContent, "20.0 °C");
  assert.equal(card.querySelector(".maera-chart-line")?.getAttribute("data-series"), "1");
  assert.equal(card.querySelector(".maera-chart-y-unit")?.textContent, "°C");

  legendItems[0]!.click();
  assert.equal(legendItems[0]!.dataset["active"], "false");
  assert.equal(legend.querySelector(".maera-chart-legend-value")?.textContent, "20.0 °C");

  handle.destroy();
});

test("chart multi-seri melepas semua subscription source saat destroy", () => {
  const res = compile(multiChartYaml);
  assert.ok(res.ok);
  if (!res.ok) return;

  const { container } = setupDOM();
  let now = new Date(2024, 0, 1, 9, 0, 0).getTime();
  const store = createStore({ now: () => now });
  const handle = mount(res.ast, container, { store, run: false });
  store.set("temp", { value: 10 });
  now += 1000;
  store.set("hum", { value: 40 });

  const card = container.querySelector<HTMLElement>('[data-type="chart"]')!;
  const line = card.querySelector<SVGElement>(".maera-chart-line")!;
  const dBefore = line.getAttribute("d");
  const legendBefore = card.querySelector<HTMLElement>(".maera-chart-legend-value")?.textContent;

  handle.destroy();

  now += 1000;
  store.set("temp", { value: 99 });
  now += 1000;
  store.set("hum", { value: 99 });
  assert.equal(line.getAttribute("d"), dBefore);
  assert.equal(
    card.querySelector<HTMLElement>(".maera-chart-legend-value")?.textContent,
    legendBefore,
  );
});

// ---------------------------------------------------------------------------
// 10. Widget table
// ---------------------------------------------------------------------------

const tableYaml = `
app:
  title: Table
sources:
  metrics:
    type: rest
    url: http://localhost:8080/api/metrics
widgets:
  - type: table
    bind: metrics.samples
    columns:
      - key: Time
        label: Waktu
      - key: instance
      - key: Value
        align: right
        decimals: 3
    limit: 2
`;

test("table merender array of objects dengan label default, align, decimals, dan limit", () => {
  const res = compile(tableYaml);
  assert.ok(res.ok, "YAML table harus valid");
  if (!res.ok) return;

  const { container } = setupDOM();
  const store = createStore();
  const handle = mount(res.ast, container, { store, run: false });
  store.set("metrics", {
    samples: [
      { Time: "t1", instance: "a", Value: 1.23456 },
      { Time: "t2", instance: "b", Value: 2 },
      { Time: "t3", instance: "c", Value: 3 },
    ],
  });

  const card = container.querySelector<HTMLElement>('[data-type="table"]')!;
  const headers = [...card.querySelectorAll("th")];
  assert.deepEqual(headers.map((h) => h.textContent), ["Waktu", "instance", "Value"]);
  assert.equal(headers[2]!.dataset["align"], "right");
  assert.equal(headers[1]!.dataset["align"], undefined);

  const rows = [...card.querySelectorAll("tbody tr")];
  assert.equal(rows.length, 2, "limit memotong baris pertama menjadi 2");
  const cells = [...rows[0]!.querySelectorAll("td")];
  assert.deepEqual(cells.map((c) => c.textContent), ["t1", "a", "1.235"]);
  assert.equal(cells[2]!.dataset["align"], "right");

  handle.destroy();
});

test("table menampilkan empty untuk non-array dan sel kosong untuk baris non-objek", () => {
  const res = compile(`
app:
  title: Table Empty
sources:
  metrics:
    type: rest
    url: http://localhost:8080/api/metrics
widgets:
  - type: table
    bind: metrics.samples
    columns:
      - key: value
  - type: table
    bind: metrics.samples
    columns:
      - key: value
    empty: Kosong
`);
  assert.ok(res.ok, "YAML table harus valid");
  if (!res.ok) return;

  const { container } = setupDOM();
  const store = createStore();
  const handle = mount(res.ast, container, { store, run: false });
  const cards = [...container.querySelectorAll<HTMLElement>('[data-type="table"]')];

  store.set("metrics", { samples: {} });
  assert.equal(
    cards[0]!.querySelector("tbody tr.maera-table-empty td")?.textContent,
    "Tidak ada data.",
  );
  assert.equal(
    cards[1]!.querySelector("tbody tr.maera-table-empty td")?.textContent,
    "Kosong",
  );
  const emptyCell = cards[0]!.querySelector<HTMLTableCellElement>(
    "tbody tr.maera-table-empty td",
  )!;
  assert.equal(emptyCell.colSpan, 1);

  store.set("metrics", { samples: [null, 42, { value: "ok" }] });
  const rows = [...cards[0]!.querySelectorAll("tbody tr")];
  assert.equal(rows.length, 3);
  assert.deepEqual(
    [...rows[0]!.querySelectorAll("td")].map((c) => c.textContent),
    [""],
  );
  assert.deepEqual(
    [...rows[1]!.querySelectorAll("td")].map((c) => c.textContent),
    [""],
  );
  assert.deepEqual(
    [...rows[2]!.querySelectorAll("td")].map((c) => c.textContent),
    ["ok"],
  );

  handle.destroy();
});

test("CSS table: wrapper scroll, tabel penuh, dan header sticky memakai token", () => {
  assert.match(CSS, /\.maera-table-wrap\{[^}]*overflow:auto/);
  assert.match(CSS, /\.maera-table\{[^}]*width:100%/);
  assert.match(CSS, /\.maera-table\{[^}]*border-collapse:collapse/);
  const th = CSS.match(/\.maera-table th\{([^}]+)\}/)?.[1] ?? "";
  assert.match(th, /position:sticky/);
  assert.match(th, /top:0/);
  assert.match(th, /background:var\(--m-surface\)/);
  assert.match(
    CSS,
    /\.maera-table th\[data-align="right"\],\.maera-table td\[data-align="right"\]\{text-align:right\}/,
  );
  assert.match(
    CSS,
    /\.maera-table th\[data-align="center"\],\.maera-table td\[data-align="center"\]\{text-align:center\}/,
  );
  assert.match(CSS, /\.maera-table-wrap\{[^}]*scrollbar-width:thin/);
  assert.match(
    CSS,
    /\.maera-table-wrap\{[^}]*scrollbar-color:var\(--m-muted\) transparent/,
  );
  assert.match(
    CSS,
    /\.maera-table-wrap::-webkit-scrollbar-thumb\{background:var\(--m-muted\);border-radius:0\}/,
  );
  assert.match(
    CSS,
    /\.maera-table-wrap::-webkit-scrollbar-thumb:hover\{background:var\(--m-text\)\}/,
  );
  assert.match(CSS, /\.maera-table td\{overflow-wrap:anywhere\}/);
  assert.match(
    CSS,
    /\.maera-table tbody tr:hover\{background:var\(--m-track\)\}/,
  );
  assert.match(
    CSS,
    /\.maera-widget\[data-type="table"\]\{height:calc\([^}]*var\(--m-rows, 2\)[^}]*\);overflow:hidden\}/,
  );
});
