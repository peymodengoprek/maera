import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile, MAX_YAML_CHARS, parseBinding } from "../src/index.js";

const example = readFileSync(new URL("../../../examples/index.maera", import.meta.url), "utf8");

test("contoh index.maera terkompilasi tanpa error", () => {
  const r = compile(example);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.ast.app.title, "Greenhouse Monitor");
  assert.deepEqual(Object.keys(r.ast.sources), ["temperature", "humidity", "metrics", "snapshot"]);
  assert.equal(r.ast.widgets.length, 5);
  assert.deepEqual(r.ast.widgets[0]!.bind, { s: "temperature", p: ["value"] });
  assert.equal(r.ast.widgets[0]!.props["max"], 40);
  assert.equal(r.ast.widgets[0]!.id, "w0");
  assert.equal(r.ast.widgets[2]!.type, "chart");
  assert.equal(r.ast.widgets[2]!.series?.length, 2);
  assert.deepEqual(r.ast.widgets[2]!.bind, { s: "temperature", p: ["value"] });
  assert.equal(r.ast.widgets[3]!.type, "table");
  assert.equal(r.ast.widgets[3]!.columns?.length, 4);
  assert.equal(r.ast.widgets[4]!.type, "table");
  assert.deepEqual(r.ast.widgets[4]!.bind, { s: "snapshot", p: ["samples"] });
});

test("parseBinding", () => {
  assert.deepEqual(parseBinding("a.b.c"), { s: "a", p: ["b", "c"] });
  assert.equal(parseBinding("noDot"), null);
  assert.equal(parseBinding("a..b"), null);
});

test("sintaks YAML rusak -> error dengan nomor baris", () => {
  const r = compile("app:\n  title: x\n sources: [");
  assert.equal(r.ok, false);
  assert.equal(r.errors[0]!.code, "YAML_SYNTAX");
  assert.ok(r.errors[0]!.line !== null);
});

test("bagian wajib hilang", () => {
  const r = compile("foo: 1");
  assert.equal(r.ok, false);
  const codes = r.errors.map((e) => e.path);
  assert.deepEqual(codes, ["", "", ""]);
  assert.equal(r.errors.length, 3);
});

const base = (widgets: string) => `app:
  title: T
sources:
  temp:
    type: mock
widgets:
${widgets}`;

test("widget tak dikenal dilaporkan dengan baris yang benar", () => {
  const src = base("  - type: stat\n    bind: temp.value\n  - type: banana\n    bind: temp.value\n");
  const r = compile(src);
  assert.equal(r.ok, false);
  const e = r.errors[0]!;
  assert.equal(e.code, "UNKNOWN_WIDGET");
  assert.equal(e.path, "widgets[1].type");
  assert.match(src.split("\n")[e.line! - 1]!, /type: banana/);
});

test("binding ke source yang tidak ada", () => {
  const src = base("  - type: stat\n    bind: ghost.value\n");
  const r = compile(src);
  assert.equal(r.ok, false);
  assert.equal(r.errors[0]!.code, "UNKNOWN_SOURCE");
  assert.equal(r.errors[0]!.path, "widgets[0].bind");
  assert.equal(src.split("\n")[r.errors[0]!.line! - 1]!.trim(), "bind: ghost.value");
});

test("binding berformat salah & tipe properti salah", () => {
  const r = compile(base("  - type: chart\n    bind: tempvalue\n    min: abc\n"));
  assert.equal(r.ok, false);
  const codes = r.errors.map((e) => e.code).sort();
  assert.deepEqual(codes, ["INVALID_BINDING", "INVALID_TYPE"]);
});

test("min >= max ditolak; cols dan rows di luar rentang ditolak", () => {
  const r = compile(base("  - type: chart\n    bind: temp.value\n    min: 10\n    max: 5\n    cols: 20\n    rows: 10\n"));
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors.map((e) => e.code).sort(), ["OUT_OF_RANGE", "OUT_OF_RANGE", "OUT_OF_RANGE"]);
});

test("widget stat dan chart wajib bind", () => {
  const r = compile(base("  - type: stat\n  - type: chart\n"));
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors.map((e) => e.path), ["widgets[0].bind", "widgets[1].bind"]);
});

test("source rest butuh url http(s)", () => {
  const r = compile("app:\n  title: T\nsources:\n  x:\n    type: rest\n    url: ftp://a\nwidgets: []\n");
  assert.equal(r.ok, false);
  assert.equal(r.errors[0]!.path, "sources.x.url");
  assert.equal(r.errors[0]!.line, 6);
});

test("mock static valid: AST mode static dan data tanpa field random", () => {
  const r = compile(`app:
  title: T
sources:
  snapshot:
    type: mock
    mode: static
    data:
      samples:
        - sensor: Suhu Udara
          value: 27.4
          unit: "°C"
          status: Normal
widgets: []
`);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const s = r.ast.sources["snapshot"]!;
  assert.equal(s.type, "mock");
  if (s.type !== "mock") return;
  assert.equal(s.mode, "static");
  assert.deepEqual(s.data, {
    samples: [{ sensor: "Suhu Udara", value: 27.4, unit: "°C", status: "Normal" }],
  });
  assert.equal("interval" in s, false);
  assert.equal("min" in s, false);
  assert.equal("max" in s, false);
  assert.equal("unit" in s, false);
});

test("mock default mode random tetap jalan dengan default interval/min/max", () => {
  const defaulted = compile("app:\n  title: T\nsources:\n  t:\n    type: mock\nwidgets: []\n");
  assert.equal(defaulted.ok, true);
  if (!defaulted.ok) return;
  const s = defaulted.ast.sources["t"]!;
  assert.equal(s.type, "mock");
  if (s.type !== "mock") return;
  assert.equal(s.mode, "random");
  assert.equal(s.interval, 1000);
  assert.equal(s.min, 0);
  assert.equal(s.max, 100);

  const explicit = compile(
    "app:\n  title: T\nsources:\n  t:\n    type: mock\n    interval: 50\n    min: 10\n    max: 20\n    unit: C\nwidgets: []\n",
  );
  assert.equal(explicit.ok, true);
  if (!explicit.ok) return;
  const e = explicit.ast.sources["t"]!;
  assert.equal(e.type, "mock");
  if (e.type !== "mock") return;
  assert.equal(e.mode, "random");
  assert.equal(e.interval, 50);
  assert.equal(e.min, 10);
  assert.equal(e.max, 20);
  assert.equal(e.unit, "C");
});

test("mock menolak campuran field dan nilai mode/data tidak valid", () => {
  const mock = (extra: string) =>
    `app:\n  title: T\nsources:\n  s:\n    type: mock\n${extra}widgets: []\n`;
  const dataOnRandom = "    data:\n      value: 1\n";
  const staticBase = "    mode: static\n    data:\n      value: 1\n";
  const cases: Array<[string, string, string]> = [
    ["data pada random default", dataOnRandom, "data"],
    ["data pada random eksplisit", `    mode: random\n${dataOnRandom}`, "data"],
    ["interval pada static", `${staticBase}    interval: 100\n`, "interval"],
    ["min pada static", `${staticBase}    min: 0\n`, "min"],
    ["max pada static", `${staticBase}    max: 10\n`, "max"],
    ["unit pada static", `${staticBase}    unit: C\n`, "unit"],
    ["data array", "    mode: static\n    data: [1, 2]\n", "data"],
    ["data null", "    mode: static\n    data: null\n", "data"],
    ["data hilang", "    mode: static\n", "data"],
    ["mode tidak dikenal", "    mode: periodic\n", "mode"],
  ];
  for (const [label, extra, field] of cases) {
    const r = compile(mock(extra));
    assert.equal(r.ok, false, label);
    const e = r.errors.find((x) => x.path === `sources.s.${field}`)!;
    assert.ok(e, `${label}: ${JSON.stringify(r.errors)}`);
    assert.equal(e.code, "INVALID_TYPE", label);
  }
});

test("sequence sejajar dengan induk (tanpa indentasi) tetap terlacak", () => {
  const src = "app:\n  title: T\nsources:\n  t:\n    type: mock\nwidgets:\n- type: nope\n";
  const r = compile(src);
  assert.equal(r.errors[0]!.line, 7);
});

test("block scalar literal '|' tidak membentuk frame bayangan", () => {
  const src = base(
    "  - type: stat\n" +
      "    unit: |\n" +
      "      title: palsu\n" +
      "      - type: stat\n" +
      "  - type: banana\n" +
      "    bind: temp.value\n",
  );
  const r = compile(src);
  assert.equal(r.ok, false);
  const e = r.errors.find((x) => x.code === "UNKNOWN_WIDGET")!;
  assert.equal(e.path, "widgets[1].type");
  assert.equal(e.line, 11);
  assert.match(src.split("\n")[e.line! - 1]!, /type: banana/);
});

test("block scalar folded '>' dengan komentar inline dan CRLF tetap akurat", () => {
  const src = base(
    "  - type: stat\r\n" +
      "    unit: >- # catatan\n" +
      "      title: palsu\n" +
      "      - type: stat\n" +
      "  - type: banana\r\n" +
      "    bind: temp.value\n",
  ).replace(/\n/g, "\r\n").replace(/\r\r/g, "\r");
  const r = compile(src);
  assert.equal(r.ok, false);
  const e = r.errors.find((x) => x.code === "UNKNOWN_WIDGET")!;
  assert.equal(e.path, "widgets[1].type");
  assert.equal(e.line, 11);
  assert.match(src.split(/\r?\n/)[e.line! - 1]!, /type: banana/);
});

// ── state: / steps: ───────────────────────────────────────────────

const withWidget = (w: string) => base(w);

test("state: bentuk string dan objek terkompilasi", () => {
  const r = compile(
    withWidget(
      "  - type: stat\n    bind: temp.value\n    state:\n      threshold: 30\n      above: { text: Panas, status: danger }\n      below: Normal\n",
    ),
  );
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.deepEqual(r.ast.widgets[0]!.conditional, {
    kind: "state",
    threshold: 30,
    above: { text: "Panas", status: "danger" },
    below: { text: "Normal" },
  });
});

test("steps: diurutkan menurun, cadangan (tanpa at) paling akhir", () => {
  const r = compile(
    withWidget(
      "  - type: chart\n    bind: temp.value\n    steps:\n      - text: Dingin\n      - at: 20\n        status: warning\n      - at: 80\n        text: Penuh\n        status: ok\n",
    ),
  );
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const c = r.ast.widgets[0]!.conditional!;
  assert.equal(c.kind, "steps");
  if (c.kind === "steps") assert.deepEqual(c.steps.map((s) => s.at), [80, 20, null]);
});

test("steps: kesalahan dilaporkan dengan path dan baris yang benar", () => {
  const src = withWidget(
    "  - type: chart\n    bind: temp.value\n    steps:\n      - at: 50\n        status: denger\n      - at: 50\n        text: X\n      - at: 10\n",
  );
  const r = compile(src);
  assert.equal(r.ok, false);
  const byCode = Object.fromEntries(r.errors.map((e) => [e.code, e]));
  assert.equal(byCode["INVALID_STATUS"]!.path, "widgets[0].steps[0].status");
  assert.match(src.split("\n")[byCode["INVALID_STATUS"]!.line! - 1]!, /status: denger/);
  assert.equal(byCode["DUPLICATE_STEP"]!.path, "widgets[0].steps[1].at");
  assert.match(src.split("\n")[byCode["DUPLICATE_STEP"]!.line! - 1]!, /at: 50/);
  assert.equal(byCode["MISSING_FIELD"]!.path, "widgets[0].steps[2]");
});

test("state: threshold wajib, kunci salah ketik ditolak, minimal satu hasil", () => {
  const r1 = compile(withWidget("  - type: stat\n    bind: temp.value\n    state:\n      above: Panas\n"));
  assert.equal(r1.errors[0]!.path, "widgets[0].state.threshold");
  const r2 = compile(withWidget("  - type: stat\n    bind: temp.value\n    state:\n      threshold: 5\n      abov: Panas\n"));
  assert.equal(r2.errors.some((e) => e.code === "UNKNOWN_KEY" && e.path === "widgets[0].state.abov"), true);
  const r3 = compile(withWidget("  - type: stat\n    bind: temp.value\n    state:\n      threshold: 5\n"));
  assert.equal(r3.errors[0]!.code, "MISSING_FIELD");
});

test("state dan steps tidak boleh bersamaan", () => {
  const both = compile(
    withWidget("  - type: stat\n    bind: temp.value\n    state: { threshold: 1, above: A }\n    steps:\n      - at: 1\n        text: A\n"),
  );
  assert.equal(both.ok, false);
});

test("state/steps didukung pada chart dan stat", () => {
  const cases = [
    "  - type: chart\n    bind: temp.value\n    state:\n      threshold: 30\n      above: Panas\n",
    "  - type: stat\n    bind: temp.value\n    steps:\n      - at: 50\n        text: Setengah\n",
  ];
  for (const widget of cases) {
    const r = compile(base(widget));
    assert.equal(r.ok, true, widget);
    if (!r.ok) continue;
    assert.ok(r.ast.widgets[0]!.conditional, widget);
  }
});

test("nilai tepi conditions: -0, string kosong, Infinity, NaN, dan fallback", () => {
  const negZero = compile(
    base("  - type: stat\n    bind: temp.value\n    steps:\n      - at: 0\n        text: Nol\n      - at: -0\n        text: MinNol\n"),
  );
  assert.equal(negZero.ok, false);
  assert.ok(negZero.errors.some((e) => e.code === "DUPLICATE_STEP"));

  const empty = compile(
    base("  - type: stat\n    bind: temp.value\n    state:\n      threshold: \"\"\n      equal: Kosong\n"),
  );
  assert.equal(empty.ok, true);
  if (empty.ok) assert.equal(empty.ast.widgets[0]!.conditional!.kind, "state");

  for (const literal of [".inf", ".nan"]) {
    const r = compile(
      base(`  - type: stat\n    bind: temp.value\n    state:\n      threshold: ${literal}\n      above: Panas\n`),
    );
    assert.equal(r.ok, false, literal);
    assert.equal(r.errors[0]!.code, "INVALID_TYPE", literal);
  }

  const fallback = compile(
    base("  - type: chart\n    bind: temp.value\n    steps:\n      - at: 80\n        text: Tinggi\n      - text: Rendah\n"),
  );
  assert.equal(fallback.ok, true);
  if (fallback.ok) {
    const c = fallback.ast.widgets[0]!.conditional!;
    assert.equal(c.kind, "steps");
    if (c.kind === "steps") assert.deepEqual(c.steps.map((s) => s.at), [80, null]);
  }

  const emptyText = compile(
    base("  - type: stat\n    bind: temp.value\n    steps:\n      - at: 1\n        text: \"\"\n"),
  );
  assert.equal(emptyText.ok, false);
  assert.equal(emptyText.errors[0]!.code, "INVALID_TYPE");
});

test("opsi tulis source rest & mqtt diterima dan divalidasi", () => {
  const ok = compile(`app:
  title: T
sources:
  api:
    type: rest
    url: http://localhost/api
    write_url: http://localhost/api/pump
    write_method: put
  mq:
    type: mqtt
    url: wss://localhost/mqtt
    topic: in/topic
    write_topic: out/topic
widgets: []
`);
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  const rest = ok.ast.sources["api"]!;
  assert.equal(rest.type, "rest");
  if (rest.type === "rest") {
    assert.equal(rest.write_url, "http://localhost/api/pump");
    assert.equal(rest.write_method, "PUT");
  }
  const mq = ok.ast.sources["mq"]!;
  if (mq.type === "mqtt") assert.equal(mq.write_topic, "out/topic");

  const bad = compile(`app:
  title: T
sources:
  api:
    type: rest
    url: http://localhost/api
    write_url: ftp://x
    write_method: DELETE
  mq:
    type: mqtt
    url: wss://localhost/mqtt
    topic: in/topic
    write_topic: ""
widgets: []
`);
  assert.equal(bad.ok, false);
  const byPath = Object.fromEntries(bad.errors.map((e) => [e.path, e]));
  assert.equal(byPath["sources.api.write_url"]?.code, "INVALID_TYPE");
  assert.equal(byPath["sources.api.write_url"]?.line, 7);
  assert.equal(byPath["sources.api.write_method"]?.code, "INVALID_TYPE");
  assert.equal(byPath["sources.mq.write_topic"]?.code, "INVALID_TYPE");
});

test("kunci tidak dikenal pada level app ditolak dengan nomor baris dan pilihan valid", () => {
  const src = "app:\n  title: Test\n  titel: SalahKetik\n  colums: 12\nsources:\n  temp:\n    type: mock\nwidgets: []\n";
  const r = compile(src);
  assert.equal(r.ok, false);
  const errors = r.errors.filter((e) => e.code === "UNKNOWN_KEY");
  assert.equal(errors.length, 2);

  const e1 = errors.find((e) => e.path === "app.titel")!;
  assert.ok(e1);
  assert.equal(e1.line, 3);
  assert.match(e1.message, /title, theme/);

  const e2 = errors.find((e) => e.path === "app.colums")!;
  assert.ok(e2);
  assert.equal(e2.line, 4);
  assert.match(e2.message, /title, theme/);
});

test("kunci tidak dikenal pada level source ditolak (mock dan rest)", () => {
  const src = `app:
  title: T
sources:
  temp:
    type: mock
    intervall: 1000
  api:
    type: rest
    url: http://localhost:3000/api
    urll: http://localhost:3000/api
widgets: []
`;
  const r = compile(src);
  assert.equal(r.ok, false);
  const errors = r.errors.filter((e) => e.code === "UNKNOWN_KEY");
  assert.equal(errors.length, 2);

  const eMock = errors.find((e) => e.path === "sources.temp.intervall")!;
  assert.ok(eMock);
  assert.equal(eMock.line, 6);
  assert.match(eMock.message, /type, mode, interval, min, max, unit, data/);

  const eRest = errors.find((e) => e.path === "sources.api.urll")!;
  assert.ok(eRest);
  assert.equal(eRest.line, 10);
  assert.match(eRest.message, /type, url, interval, path, headers/);
});

test("kunci tidak dikenal pada level widget ditolak untuk setiap tipe widget", () => {
  const src = `app:
  title: T
sources:
  temp:
    type: mock
widgets:
  - type: stat
    bind: temp.value
    titel: Suhu
  - type: chart
    bind: temp.value
    colums: 6
`;
  const r = compile(src);
  assert.equal(r.ok, false);
  const errors = r.errors.filter((e) => e.code === "UNKNOWN_KEY");
  assert.equal(errors.length, 2);

  const eStat = errors.find((e) => e.path === "widgets[0].titel")!;
  assert.ok(eStat);
  assert.equal(eStat.line, 9);
  assert.match(eStat.message, /type, title, cols, rows, state, steps, bind, unit, decimals/);

  const eChart = errors.find((e) => e.path === "widgets[1].colums")!;
  assert.ok(eChart);
  assert.equal(eChart.line, 12);
  assert.match(
    eChart.message,
    /type, title, cols, rows, state, steps, bind, series, points, decimals, unit, min, max, y_label/,
  );

});

test("source websocket dan mqtt terkompilasi valid", () => {
  const src = `app:
  title: Realtime
sources:
  ws:
    type: websocket
    url: ws://localhost:8080/stream
    path: sensor.value
    reconnect_ms: 500
    max_reconnect_ms: 5000
  mq:
    type: mqtt
    url: wss://localhost:8083/mqtt
    topic: telemetry/greenhouse
    path: temp
widgets:
  - type: stat
    bind: ws.value
  - type: stat
    bind: mq.temp
`;
  const r = compile(src);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.ast.sources["ws"]?.type, "websocket");
  assert.equal(r.ast.sources["ws"]?.url, "ws://localhost:8080/stream");
  assert.equal(r.ast.sources["ws"]?.path, "sensor.value");
  assert.equal(r.ast.sources["ws"]?.reconnect_ms, 500);
  assert.equal(r.ast.sources["ws"]?.max_reconnect_ms, 5000);

  assert.equal(r.ast.sources["mq"]?.type, "mqtt");
  assert.equal(r.ast.sources["mq"]?.url, "wss://localhost:8083/mqtt");
  assert.equal(r.ast.sources["mq"]?.topic, "telemetry/greenhouse");
  assert.equal(r.ast.sources["mq"]?.path, "temp");
});

test("validasi kesalahan websocket dan mqtt dilaporkan dengan path dan nomor baris", () => {
  const src = `app:
  title: Realtime Errors
sources:
  bad_ws:
    type: websocket
    url: http://localhost:8080
    path: 123
    unknown_prop: abc
  missing_ws:
    type: websocket
  bad_mq:
    type: mqtt
    url: ftp://localhost:8083
    topic: ""
    reconnect_ms: 10
  missing_mq_topic:
    type: mqtt
    url: ws://localhost:8083
    reconnect_ms: 5000
    max_reconnect_ms: 1000
widgets: []
`;
  const r = compile(src);
  assert.equal(r.ok, false);

  const byPath = Object.fromEntries(r.errors.map((e) => [e.path, e]));

  assert.equal(byPath["sources.bad_ws.url"]?.code, "INVALID_TYPE");
  assert.equal(byPath["sources.bad_ws.url"]?.line, 6);

  assert.equal(byPath["sources.bad_ws.path"]?.code, "INVALID_TYPE");
  assert.equal(byPath["sources.bad_ws.path"]?.line, 7);

  assert.equal(byPath["sources.bad_ws.unknown_prop"]?.code, "UNKNOWN_KEY");
  assert.equal(byPath["sources.bad_ws.unknown_prop"]?.line, 8);
  assert.match(byPath["sources.bad_ws.unknown_prop"]?.message ?? "", /type, url, path, reconnect_ms, max_reconnect_ms/);

  assert.equal(byPath["sources.missing_ws.url"]?.code, "MISSING_FIELD");
  assert.equal(byPath["sources.missing_ws.url"]?.line, 9);

  assert.equal(byPath["sources.bad_mq.url"]?.code, "INVALID_TYPE");
  assert.equal(byPath["sources.bad_mq.url"]?.line, 13);

  assert.equal(byPath["sources.bad_mq.topic"]?.code, "INVALID_TYPE");
  assert.equal(byPath["sources.bad_mq.topic"]?.line, 14);

  assert.equal(byPath["sources.bad_mq.reconnect_ms"]?.code, "OUT_OF_RANGE");
  assert.equal(byPath["sources.bad_mq.reconnect_ms"]?.line, 15);

  assert.equal(byPath["sources.missing_mq_topic.topic"]?.code, "MISSING_FIELD");
  assert.equal(byPath["sources.missing_mq_topic.topic"]?.line, 16);

  assert.equal(byPath["sources.missing_mq_topic.reconnect_ms"]?.code, "OUT_OF_RANGE");
  assert.equal(byPath["sources.missing_mq_topic.reconnect_ms"]?.line, 19);
});

test("penolakan app.columns dengan UNKNOWN_KEY dan nomor baris akurat", () => {
  const src = `app:
  title: Test
  columns: 12
sources:
  temp:
    type: mock
widgets: []
`;
  const r = compile(src);
  assert.equal(r.ok, false);
  const err = r.errors.find((e) => e.path === "app.columns")!;
  assert.ok(err);
  assert.equal(err.code, "UNKNOWN_KEY");
  assert.equal(err.line, 3);
  assert.match(err.message, /title, theme/);
});

test("penolakan widget.span dengan UNKNOWN_KEY, nomor baris akurat, dan saran cols", () => {
  const src = base("  - type: stat\n    bind: temp.value\n    span: 4\n");
  const r = compile(src);
  assert.equal(r.ok, false);
  const err = r.errors.find((e) => e.path === "widgets[0].span")!;
  assert.ok(err);
  assert.equal(err.code, "UNKNOWN_KEY");
  assert.equal(err.line, 9);
  assert.match(err.message, /cols/);
});

test("penerimaan dan default nilai cols (1..12) serta rows (1..6) di AST", () => {
  const src = base("  - type: stat\n    bind: temp.value\n");
  const r = compile(src);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.ast.app.columns, 12);
  assert.equal(r.ast.widgets[0]!.cols, 2);
  assert.equal(r.ast.widgets[0]!.rows, 1);

  const custom = base("  - type: chart\n    bind: temp.value\n    cols: 8\n    rows: 4\n");
  const r2 = compile(custom);
  assert.equal(r2.ok, true);
  if (!r2.ok) return;
  assert.equal(r2.ast.widgets[0]!.cols, 8);
  assert.equal(r2.ast.widgets[0]!.rows, 4);
});

test("default cols per tipe: chart 6, stat 2", () => {
  const src = base(`  - type: chart
    bind: temp.value
  - type: stat
    bind: temp.value
`);
  const r = compile(src);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const cols = Object.fromEntries(r.ast.widgets.map((w) => [w.type, w.cols]));
  assert.equal(cols["chart"], 6);
  assert.equal(cols["stat"], 2);
});

test("chart di bawah minimum dinaikkan dengan warning tanpa menggagalkan compile", () => {
  const src = base(`  - type: chart
    bind: temp.value
    cols: 4
    rows: 1
`);
  const r = compile(src);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.warnings.length, 2);
  assert.deepEqual(
    r.warnings.map((w) => w.path).sort(),
    ["widgets[0].cols", "widgets[0].rows"],
  );
  assert.ok(r.warnings.every((w) => w.code === "OUT_OF_RANGE"));
  assert.equal(r.ast.widgets[0]!.cols, 6);
  assert.equal(r.ast.widgets[0]!.rows, 3);
});

test("chart yang memenuhi minimum tidak menghasilkan warning", () => {
  const r = compile(
    base("  - type: chart\n    bind: temp.value\n    cols: 8\n    rows: 3\n"),
  );
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.warnings.length, 0);
  assert.equal(r.ast.widgets[0]!.cols, 8);
  assert.equal(r.ast.widgets[0]!.rows, 3);
});

test("default rows per tipe: chart 3, stat 1", () => {
  const src = base(`  - type: chart
    bind: temp.value
  - type: stat
    bind: temp.value
`);
  const r = compile(src);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const rows = Object.fromEntries(r.ast.widgets.map((w) => [w.type, w.rows]));
  assert.equal(rows["chart"], 3);
  assert.equal(rows["stat"], 1);
});

test("rows eksplisit menimpa default chart", () => {
  const src = base(`  - type: chart
    bind: temp.value
    rows: 4
  - type: chart
    bind: temp.value
    rows: 5
`);
  const r = compile(src);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.deepEqual(
    r.ast.widgets.map((w) => w.rows),
    [4, 5],
  );
});

test("cascade suppression: source invalid tidak memicu UNKNOWN_SOURCE", () => {
  const src = `app:
  title: T
sources:
  temp:
    type: mock
    maxaaaaaaa: 1
widgets:
  - type: stat
    bind: temp.value
`;
  const r = compile(src);
  assert.equal(r.ok, false);
  assert.equal(r.errors.some((e) => e.code === "UNKNOWN_SOURCE"), false);
  assert.equal(r.summary.suppressedCount, 1);
  assert.equal(r.suppressed[0]?.code, "UNKNOWN_SOURCE");
});

test("typo suggestion pada UNKNOWN_KEY menyertakan saran", () => {
  const src = `app:
  title: T
  titel: X
sources:
  temp:
    type: mock
widgets: []
`;
  const r = compile(src);
  const e = r.errors.find((x) => x.path === "app.titel")!;
  assert.ok(e.suggestion === "title" || /title/.test(e.message));
});

test("severity dan summary tersedia", () => {
  const src = `app:
  title: T
sources:
  temp:
    type: mock
widgets: []
`;
  const r = compile(src);
  // valid -> no errors
  assert.equal(r.ok, true);
  assert.equal(r.summary.errors, 0);
  assert.equal(r.summary.warnings, 0);
  assert.equal(r.summary.infos, 0);
  assert.ok(r.summary.suppressedCount === 0);
});

test("UNKNOWN_SOURCE typo suggestion", () => {
  const src = `app:
  title: T
sources:
  temp:
    type: mock
widgets:
  - type: stat
    bind: tempp.value
`;
  const r = compile(src);
  const e = r.errors.find((x) => x.code === "UNKNOWN_SOURCE")!;
  assert.ok(e);
  assert.ok(e.suggestion === "temp" || /temp/.test(e.message));
});

test("penolakan cols < 1, cols > 12, rows < 1, rows > 6, dan nilai non-integer", () => {
  const src = base(`  - type: stat
    bind: temp.value
    cols: 0
  - type: stat
    bind: temp.value
    cols: 13
  - type: stat
    bind: temp.value
    cols: 2.5
  - type: stat
    bind: temp.value
    cols: "bukan angka"
  - type: stat
    bind: temp.value
    rows: 0
  - type: stat
    bind: temp.value
    rows: 7
  - type: stat
    bind: temp.value
    rows: 1.5
  - type: stat
    bind: temp.value
    rows: "bukan angka"
`);
  const r = compile(src);
  assert.equal(r.ok, false);
  const byPath = r.errors;
  assert.equal(byPath.length, 8);

  assert.equal(byPath[0]!.path, "widgets[0].cols");
  assert.equal(byPath[0]!.code, "OUT_OF_RANGE");
  assert.equal(byPath[0]!.line, 9);

  assert.equal(byPath[1]!.path, "widgets[1].cols");
  assert.equal(byPath[1]!.code, "OUT_OF_RANGE");
  assert.equal(byPath[1]!.line, 12);

  assert.equal(byPath[2]!.path, "widgets[2].cols");
  assert.equal(byPath[2]!.code, "OUT_OF_RANGE");
  assert.equal(byPath[2]!.line, 15);

  assert.equal(byPath[3]!.path, "widgets[3].cols");
  assert.equal(byPath[3]!.code, "INVALID_TYPE");
  assert.equal(byPath[3]!.line, 18);

  assert.equal(byPath[4]!.path, "widgets[4].rows");
  assert.equal(byPath[4]!.code, "OUT_OF_RANGE");
  assert.equal(byPath[4]!.line, 21);

  assert.equal(byPath[5]!.path, "widgets[5].rows");
  assert.equal(byPath[5]!.code, "OUT_OF_RANGE");
  assert.equal(byPath[5]!.line, 24);

  assert.equal(byPath[6]!.path, "widgets[6].rows");
  assert.equal(byPath[6]!.code, "OUT_OF_RANGE");
  assert.equal(byPath[6]!.line, 27);

  assert.equal(byPath[7]!.path, "widgets[7].rows");
  assert.equal(byPath[7]!.code, "INVALID_TYPE");
  assert.equal(byPath[7]!.line, 30);
});

// ── Keamanan parser & prototipe ───────────────────────────────────

test("hardening: type widget warisan prototipe tidak membuat compile() crash", () => {
  for (const type of ["constructor", "__proto__", "toString"]) {
    const src = `app:
  title: T
sources:
  temp:
    type: mock
widgets:
  - type: ${type}
    bind: temp.value
`;
    let result: ReturnType<typeof compile> | undefined;
    assert.doesNotThrow(() => {
      result = compile(src);
    }, type);
    assert.equal(result!.ok, false, type);
    assert.ok(
      result!.errors.some((e) => e.code === "UNKNOWN_WIDGET"),
      `type '${type}' harus ditolak sebagai widget tak dikenal`,
    );
  }
});

test("hardening: nama source warisan prototipe ditolak", () => {
  for (const name of ["__proto__", "constructor", "prototype", "toString"]) {
    const src = `app:
  title: T
sources:
  ${JSON.stringify(name)}:
    type: mock
widgets: []
`;
    const r = compile(src);
    assert.equal(r.ok, false, name);
    const e = r.errors.find((d) => d.path === `sources.${name}`);
    assert.ok(e, `path sources.${name} harus dilaporkan`);
    assert.equal(e!.code, "INVALID_TYPE");
  }
});

test("parseBinding menolak segmen prototipe", () => {
  for (const ref of [
    "__proto__.value",
    "a.__proto__",
    "constructor.value",
    "a.constructor",
    "prototype.value",
    "a.prototype",
  ]) {
    assert.equal(parseBinding(ref), null, ref);
  }
  assert.deepEqual(parseBinding("a.value"), { s: "a", p: ["value"] });
});

test("hardening: tag YAML non-JSON ditolak", () => {
  for (const title of [
    "!!js/function 'function () { return 1; }'",
    "!!binary aGVsbG8=",
  ]) {
    const r = compile(`app:\n  title: ${title}\nsources: {}\nwidgets: []\n`);
    assert.equal(r.ok, false, title);
    assert.equal(r.errors[0]!.code, "YAML_SYNTAX", title);
  }
});

test("hardening: input YAML melebihi batas ukuran ditolak", () => {
  const r = compile("a".repeat(MAX_YAML_CHARS + 1));
  assert.equal(r.ok, false);
  assert.equal(r.errors[0]!.code, "OUT_OF_RANGE");
  assert.match(r.errors[0]!.message, /terlalu besar/);
});

test("hardening: URL menolak CRLF/kontrol & kredensial, menerima host lokal/privat", () => {
  const rest = (url: string) =>
    `app:\n  title: T\nsources:\n  x:\n    type: rest\n    url: ${JSON.stringify(url)}\nwidgets: []\n`;
  const ws = (url: string) =>
    `app:\n  title: T\nsources:\n  x:\n    type: websocket\n    url: ${JSON.stringify(url)}\nwidgets: []\n`;

  assert.equal(compile(rest("http://127.0.0.1:8080")).ok, true);
  assert.equal(compile(rest("http://localhost:3000/api")).ok, true);
  assert.equal(compile(ws("ws://192.168.1.10:9001")).ok, true);
  assert.equal(compile(ws("wss://localhost/mqtt")).ok, true);

  for (const bad of [
    "http://user:pass@localhost:8080",
    "http://localhost:8080/\r\nX-Injected: 1",
    "http://localhost:8080/\u0000",
  ]) {
    const r = compile(rest(bad));
    assert.equal(r.ok, false, bad);
    assert.equal(r.errors[0]!.path, "sources.x.url", bad);
  }

  const wsBad = compile(ws("ws://localhost:9001/\r\n"));
  assert.equal(wsBad.ok, false);
  assert.equal(wsBad.errors[0]!.path, "sources.x.url");
});

test("stat default_value menerima string, number, boolean sebagai string dan menolak non-skalar", () => {
  const okYaml = base(`  - type: stat
    bind: temp.value
    default_value: N/A
  - type: stat
    bind: temp.value
    default_value: 0
  - type: stat
    bind: temp.value
    default_value: false
`);
  const r = compile(okYaml);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.ast.widgets[0]!.props["default_value"], "N/A");
  assert.equal(r.ast.widgets[1]!.props["default_value"], "0");
  assert.equal(r.ast.widgets[2]!.props["default_value"], "false");

  for (const invalid of ["{ a: 1 }", "[1, 2]", "null"]) {
    const bad = compile(base(`  - type: stat\n    bind: temp.value\n    default_value: ${invalid}\n`));
    assert.equal(bad.ok, false, invalid);
    if (!bad.ok) {
      assert.equal(bad.errors[0]!.code, "INVALID_TYPE", invalid);
      assert.equal(bad.errors[0]!.path, "widgets[0].default_value", invalid);
    }
  }
});

// ── series (chart multi-seri) ──────────────────────────────────────

const twoSources = `app:
  title: T
sources:
  temp:
    type: mock
  hum:
    type: mock
widgets:
`;

test("chart series valid: 1-2 seri, label opsional, bind = seri pertama", () => {
  const r = compile(
    twoSources +
      `  - type: chart
    series:
      - bind: temp.value
        label: Suhu
      - bind: hum.value
`,
  );
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const w = r.ast.widgets[0]!;
  assert.deepEqual(w.bind, { s: "temp", p: ["value"] });
  assert.deepEqual(w.series, [
    { bind: { s: "temp", p: ["value"] }, label: "Suhu" },
    { bind: { s: "hum", p: ["value"] } },
  ]);

  const one = compile(
    twoSources +
      `  - type: chart
    series:
      - bind: temp.value
`,
  );
  assert.equal(one.ok, true);
  if (one.ok) assert.equal(one.ast.widgets[0]!.series?.length, 1);
});

test("series > 2 dan series kosong ditolak", () => {
  const many = compile(
    twoSources +
      `  - type: chart
    series:
      - bind: temp.a
      - bind: temp.b
      - bind: hum.c
`,
  );
  assert.equal(many.ok, false);
  assert.equal(many.errors[0]!.code, "OUT_OF_RANGE");
  assert.equal(many.errors[0]!.path, "widgets[0].series");

  const empty = compile(twoSources + `  - type: chart\n    series: []\n`);
  assert.equal(empty.ok, false);
  assert.equal(empty.errors[0]!.path, "widgets[0].series");
});

test("bind dan series bersamaan ditolak", () => {
  const r = compile(
    twoSources +
      `  - type: chart
    bind: temp.value
    series:
      - bind: hum.value
`,
  );
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.path === "widgets[0].series"));
});

test("series: bind duplikat, kunci asing, label kosong, dan bind tidak valid ditolak", () => {
  const dup = compile(
    twoSources +
      `  - type: chart
    series:
      - bind: temp.value
      - bind: temp.value
`,
  );
  assert.equal(dup.ok, false);
  assert.ok(dup.errors.some((e) => e.code === "INVALID_BINDING" && e.path === "widgets[0].series[1].bind"));

  const bad = compile(
    twoSources +
      `  - type: chart
    series:
      - bind: temp.value
        label: ""
        warna: merah
      - bind: noDot
`,
  );
  assert.equal(bad.ok, false);
  const paths = bad.errors.map((e) => `${e.code}:${e.path}`);
  assert.ok(paths.includes("INVALID_TYPE:widgets[0].series[0].label"));
  assert.ok(paths.includes("UNKNOWN_KEY:widgets[0].series[0].warna"));
  assert.ok(paths.includes("INVALID_BINDING:widgets[0].series[1].bind"));
});

test("chart tanpa bind maupun series ditolak", () => {
  const r = compile(twoSources + "  - type: chart\n    unit: '%'\n");
  assert.equal(r.ok, false);
  assert.equal(r.errors[0]!.code, "MISSING_FIELD");
  assert.equal(r.errors[0]!.path, "widgets[0].bind");
});

test("kondisi state/steps ditolak pada chart 2 seri, tetap boleh 1 seri", () => {
  for (const cond of [
    "    state:\n      threshold: 30\n      above: Panas\n",
    "    steps:\n      - at: 50\n        text: Tiba\n",
  ]) {
    const two = compile(
      twoSources +
        `  - type: chart
    series:
      - bind: temp.value
      - bind: hum.value
` +
        cond,
    );
    assert.equal(two.ok, false, cond);
    assert.ok(two.errors.some((e) => e.code === "UNSUPPORTED" && e.path.startsWith("widgets[0].")), cond);

    const one = compile(
      twoSources +
        `  - type: chart
    series:
      - bind: temp.value
` +
        cond,
    );
    assert.equal(one.ok, true, cond);
  }
});

test("series dengan source tidak dikenal dilaporkan pada path seri", () => {
  const r = compile(
    twoSources +
      `  - type: chart
    series:
      - bind: temp.value
      - bind: ghost.value
`,
  );
  assert.equal(r.ok, false);
  const e = r.errors.find((x) => x.code === "UNKNOWN_SOURCE")!;
  assert.ok(e);
  assert.equal(e.path, "widgets[0].series[1].bind");
});

// ── table ──────────────────────────────────────────────────────────

test("table valid: columns, limit, dan empty masuk AST dengan layout 6x3", () => {
  const r = compile(
    base(
      `  - type: table
    bind: temp.samples
    columns:
      - key: Time
        label: Waktu
      - key: instance
      - key: Value
        align: right
        decimals: 3
    limit: 20
    empty: Kosong
`,
    ),
  );
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const w = r.ast.widgets[0]!;
  assert.equal(w.type, "table");
  assert.equal(w.cols, 6);
  assert.equal(w.rows, 3);
  assert.deepEqual(w.bind, { s: "temp", p: ["samples"] });
  assert.equal(w.props["limit"], 20);
  assert.equal(w.props["empty"], "Kosong");
  assert.deepEqual(w.columns, [
    { key: "Time", label: "Waktu" },
    { key: "instance" },
    { key: "Value", align: "right", decimals: 3 },
  ]);
  assert.equal(w.conditional, undefined);
});

test("table wajib columns dan bind", () => {
  const r = compile(base("  - type: table\n"));
  assert.equal(r.ok, false);
  const paths = r.errors.map((e) => `${e.code}:${e.path}`).sort();
  assert.deepEqual(paths, [
    "MISSING_FIELD:widgets[0].bind",
    "MISSING_FIELD:widgets[0].columns",
  ]);
});

test("table menolak key invalid/prototipe, align salah, decimals di luar 0..20, dan kunci asing", () => {
  const r = compile(
    base(
      `  - type: table
    bind: temp.samples
    columns:
      - key: "no dot."
      - key: __proto__.value
      - key: ok
        align: tengah
      - key: ok
        decimals: 21
      - key: ok
        warna: merah
`,
    ),
  );
  assert.equal(r.ok, false);
  const paths = r.errors.map((e) => `${e.code}:${e.path}`);
  assert.ok(paths.includes("INVALID_TYPE:widgets[0].columns[0].key"));
  assert.ok(paths.includes("INVALID_TYPE:widgets[0].columns[1].key"));
  assert.ok(paths.includes("INVALID_TYPE:widgets[0].columns[2].align"));
  assert.ok(paths.includes("OUT_OF_RANGE:widgets[0].columns[3].decimals"));
  assert.ok(paths.includes("UNKNOWN_KEY:widgets[0].columns[4].warna"));
});

test("table: key duplikat tetap valid dengan warning DUPLICATE_KEY", () => {
  const r = compile(
    base(
      `  - type: table
    bind: temp.samples
    columns:
      - key: value
      - key: value
`,
    ),
  );
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.ast.widgets[0]!.columns?.length, 2);
  const warning = r.warnings.find((w) => w.code === "DUPLICATE_KEY")!;
  assert.ok(warning);
  assert.equal(warning.severity, "warning");
  assert.equal(warning.path, "widgets[0].columns[1].key");
});

test("table: limit 0, 1001, dan non-integer ditolak OUT_OF_RANGE", () => {
  for (const limit of ["0", "1001", "2.5"]) {
    const r = compile(
      base(`  - type: table\n    bind: temp.samples\n    columns:\n      - key: value\n    limit: ${limit}\n`),
    );
    assert.equal(r.ok, false, limit);
    const e = r.errors.find((x) => x.path === "widgets[0].limit")!;
    assert.ok(e, limit);
    assert.equal(e.code, "OUT_OF_RANGE", limit);
  }
});

test("table menolak state dan steps sebagai UNKNOWN_KEY", () => {
  for (const block of [
    "    state:\n      threshold: 1\n      above: A\n",
    "    steps:\n      - at: 1\n        text: A\n",
  ]) {
    const r = compile(
      base(
        `  - type: table
    bind: temp.samples
    columns:
      - key: value
` + block,
      ),
    );
    assert.equal(r.ok, false, block);
    assert.ok(
      r.errors.some(
        (e) => e.code === "UNKNOWN_KEY" && e.path.startsWith("widgets[0]."),
      ),
      block,
    );
  }
});
