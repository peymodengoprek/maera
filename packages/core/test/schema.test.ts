import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "js-yaml";
import Ajv from "ajv";
import {
  compile,
  generateSchema,
  SOURCE_SPECS,
  STATUS_LEVELS,
  WIDGET_TYPES,
  type JsonSchema,
} from "../src/index.js";

const exampleUrl = new URL("../../../examples/index.maera", import.meta.url);
const schemaUrl = new URL("../../../schema/maera.schema.json", import.meta.url);
const readmeUrl = new URL("../../../README.md", import.meta.url);
const syntaxUrl = new URL("../../../docs/syntax.md", import.meta.url);

type Obj = Record<string, unknown>;

function widgetSchemas(schema: JsonSchema): JsonSchema[] {
  const properties = schema["properties"] as Obj;
  const widgets = properties["widgets"] as JsonSchema;
  const items = widgets["items"] as JsonSchema;
  return items["oneOf"] as JsonSchema[];
}

function sourceSchemas(schema: JsonSchema): JsonSchema[] {
  const properties = schema["properties"] as Obj;
  const sources = properties["sources"] as JsonSchema;
  const variants = sources["additionalProperties"] as JsonSchema;
  return variants["oneOf"] as JsonSchema[];
}

function constOf(schema: JsonSchema): unknown {
  const props = schema["properties"] as Obj;
  const type = props["type"] as JsonSchema;
  return type["const"];
}

function collectEnums(node: unknown, out: unknown[]): void {
  if (Array.isArray(node)) {
    for (const item of node) collectEnums(item, out);
    return;
  }
  if (node === null || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node)) {
    if (key === "enum" && Array.isArray(value)) out.push(...value);
    collectEnums(value, out);
  }
}

test("generateSchema() valid sebagai JSON Schema dan sinkron dengan konstanta core", () => {
  const schema = generateSchema();

  assert.equal(schema["$schema"], "http://json-schema.org/draft-07/schema#");
  assert.equal(schema["type"], "object");
  assert.equal(schema["additionalProperties"], false);
  assert.deepEqual(JSON.parse(JSON.stringify(schema)), schema);

  const ajv = new Ajv({ strict: false });
  assert.doesNotThrow(() => ajv.compile(schema));

  const widgetTypes = widgetSchemas(schema).map(constOf).sort();
  assert.deepEqual(widgetTypes, [...WIDGET_TYPES].sort());

  const sourceTypes = sourceSchemas(schema).map(constOf).sort();
  assert.deepEqual(sourceTypes, (Object.keys(SOURCE_SPECS) as string[]).sort());

  const enums: unknown[] = [];
  collectEnums(schema, enums);
  for (const level of STATUS_LEVELS) {
    assert.ok(enums.includes(level), `status '${level}' tidak ada di schema`);
  }

  // Verifikasi app.columns dan widget.span dihapus, cols & rows ditambahkan
  const appSchema = (schema["properties"] as Obj)["app"] as JsonSchema;
  const appProps = appSchema["properties"] as Obj;
  assert.equal("columns" in appProps, false, "app.columns seharusnya tidak ada di schema");

  for (const w of widgetSchemas(schema)) {
    const wProps = (w["properties"] as Obj) || {};
    assert.equal("span" in wProps, false, "span seharusnya tidak ada di widget schema");
    assert.ok("cols" in wProps, "cols seharusnya ada di widget schema");
    assert.ok("rows" in wProps, "rows seharusnya ada di widget schema");
    const type = constOf(w);
    const cols = wProps["cols"] as Obj;
    assert.equal(cols["type"], "integer");
    assert.equal(cols["minimum"], 1);
    assert.equal(cols["maximum"], 12);
    const expectedCols = type === "stat" ? 2 : 6;
    assert.equal(cols["default"], expectedCols, `default cols untuk ${String(type)}`);
    const rows = wProps["rows"] as Obj;
    assert.equal(rows["type"], "integer");
    assert.equal(rows["minimum"], 1);
    assert.equal(rows["maximum"], 6);
    const expectedRows = type === "chart" || type === "table" ? 3 : 1;
    assert.equal(rows["default"], expectedRows, `default rows untuk ${String(type)}`);
  }
});

test("schema table: columns dan limit, tanpa state/steps", () => {
  const schema = generateSchema();
  const table = widgetSchemas(schema).find((w) => constOf(w) === "table")!;
  const props = table["properties"] as Obj;

  assert.ok("columns" in props, "table harus punya columns");
  const columns = props["columns"] as Obj;
  assert.equal(columns["type"], "array");
  assert.equal(columns["minItems"], 1);
  const items = columns["items"] as Obj;
  assert.equal(items["type"], "object");
  assert.equal(items["additionalProperties"], false);
  assert.deepEqual(items["required"], ["key"]);
  const itemProps = items["properties"] as Obj;
  assert.equal(
    (itemProps["key"] as Obj)["pattern"],
    "^[A-Za-z_][\\w-]*(\\.[A-Za-z_][\\w-]*)*$",
  );
  assert.deepEqual((itemProps["align"] as Obj)["enum"], ["left", "right", "center"]);
  assert.equal((itemProps["decimals"] as Obj)["type"], "integer");
  assert.equal((itemProps["decimals"] as Obj)["minimum"], 0);
  assert.equal((itemProps["decimals"] as Obj)["maximum"], 20);

  const limit = props["limit"] as Obj;
  assert.equal(limit["type"], "integer");
  assert.equal(limit["minimum"], 1);
  assert.equal(limit["maximum"], 1000);
  assert.equal(limit["default"], 100);

  assert.equal("state" in props, false, "table tidak boleh punya state");
  assert.equal("steps" in props, false, "table tidak boleh punya steps");

  const required = table["required"] as string[];
  assert.ok(required.includes("bind"));
  assert.ok(required.includes("columns"));

  assert.equal("allOf" in table, false, "table tidak punya allOf kondisi");
});

test("schema/maera.schema.json di repo sinkron dengan generateSchema()", () => {
  const onDisk = JSON.parse(readFileSync(schemaUrl, "utf8")) as unknown;
  assert.deepEqual(onDisk, generateSchema());
});

test("examples/index.maera lulus validasi JSON Schema", () => {
  const ajv = new Ajv({ strict: false, allErrors: true });
  const validate = ajv.compile(generateSchema());
  const doc = load(readFileSync(exampleUrl, "utf8"));
  const ok = validate(doc);
  assert.equal(ok, true, JSON.stringify(validate.errors, null, 2));
});

/** Ambil semua blok fenced `yaml` atau `maera` yang dianggap dashboard lengkap. */
function extractDashboardBlocks(markdown: string): string[] {
  const blocks: string[] = [];
  let language: string | null = null;
  let buffer: string[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    const fence = /^\s*```\s*([A-Za-z0-9_-]*)\s*$/.exec(line);
    if (language === null) {
      if (fence) {
        language = fence[1]!.toLowerCase();
        buffer = [];
      }
    } else if (fence) {
      if (language === "yaml" || language === "maera") {
        const code = buffer.join("\n");
        // Hanya blok dashboard lengkap (app + sources + widgets) yang diuji.
        if (
          /(^|\n)app:/.test(code) &&
          /(^|\n)sources:/.test(code) &&
          /(^|\n)widgets:/.test(code)
        ) {
          blocks.push(code);
        }
      }
      language = null;
      buffer = [];
    } else {
      buffer.push(line);
    }
  }
  return blocks;
}

function parity(source: string): { compiled: boolean; schema: boolean } {
  const ajv = new Ajv({ strict: false, allErrors: true });
  const validate = ajv.compile(generateSchema());
  return {
    compiled: compile(source).ok,
    schema: validate(load(source)) === true,
  };
}

test("paritas: write_method case-insensitive dan URL case-insensitive", () => {
  const rest = `app:
  title: T
sources:
  api:
    type: rest
    url: HTTPS://example.com/api
    write_method: patch
widgets: []
`;
  assert.deepEqual(parity(rest), { compiled: true, schema: true });

  const ws = `app:
  title: T
sources:
  mq:
    type: mqtt
    url: WSS://example.com/mqtt
    topic: in/topic
widgets: []
`;
  assert.deepEqual(parity(ws), { compiled: true, schema: true });

  for (const method of ["POST", "put", "PATCH", "DeLeTe"]) {
    const source = rest.replace("patch", method);
    const result = parity(source);
    assert.equal(result.compiled, result.schema, method);
    assert.equal(result.compiled, method.toLowerCase() !== "delete", method);
  }
});

test("paritas: above/below ditolak untuk threshold string/boolean", () => {
  const widget = (threshold: string, branch: string) => `app:
  title: T
sources:
  temp:
    type: mock
widgets:
  - type: stat
    bind: temp.value
    state:
      threshold: ${threshold}
      ${branch}: Panas
`;
  for (const [threshold, branch] of [
    ["\"panas\"", "above"],
    ["\"panas\"", "below"],
    ["true", "above"],
    ["false", "below"],
  ] as const) {
    const result = parity(widget(threshold, branch));
    assert.deepEqual(result, { compiled: false, schema: false }, `${threshold} ${branch}`);
  }

  assert.deepEqual(parity(widget("30", "above")), { compiled: true, schema: true });
});

test("paritas: outcome { text: \"\" } ditolak compiler dan JSON Schema", () => {
  const state = `app:
  title: T
sources:
  temp:
    type: mock
widgets:
  - type: stat
    bind: temp.value
    state:
      threshold: 30
      above:
        text: ""
`;
  assert.deepEqual(parity(state), { compiled: false, schema: false });

  const steps = `app:
  title: T
sources:
  temp:
    type: mock
widgets:
  - type: stat
    bind: temp.value
    steps:
      - at: 30
        text: ""
`;
  assert.deepEqual(parity(steps), { compiled: false, schema: false });
});

test("schema series dan aturan kondisi chart 2 seri", () => {
  const schema = generateSchema();
  const chart = widgetSchemas(schema).find((w) => constOf(w) === "chart")!;
  const props = chart["properties"] as Obj;
  const series = props["series"] as Obj;
  assert.equal(series["type"], "array");
  assert.equal(series["minItems"], 1);
  assert.equal(series["maxItems"], 2);
  assert.equal(series["uniqueItems"], true);
  const items = series["items"] as Obj;
  assert.equal(items["type"], "object");
  assert.equal(items["additionalProperties"], false);
  assert.deepEqual(items["required"], ["bind"]);
  const itemProps = items["properties"] as Obj;
  assert.equal((itemProps["bind"] as Obj)["pattern"], "^[A-Za-z_][\\w-]*(\\.[A-Za-z_][\\w-]*)+$");
  assert.equal((itemProps["label"] as Obj)["minLength"], 1);
  assert.equal("series" in (widgetSchemas(schema).find((w) => constOf(w) === "stat")!["properties"] as Obj), false);

  const baseYaml = (seriesBlock: string, cond: string) => `app:
  title: T
sources:
  temp:
    type: mock
  hum:
    type: mock
widgets:
  - type: chart
    series:
${seriesBlock}${cond}`;

  assert.deepEqual(
    parity(baseYaml("      - bind: temp.value\n", "")),
    { compiled: true, schema: true },
  );
  assert.deepEqual(
    parity(
      baseYaml(
        "      - bind: temp.value\n      - bind: hum.value\n",
        "    state:\n      threshold: 30\n      above: Panas\n",
      ),
    ),
    { compiled: false, schema: false },
  );
  assert.deepEqual(
    parity(
      baseYaml(
        "      - bind: temp.value\n      - bind: hum.value\n      - bind: temp.other\n",
        "",
      ),
    ),
    { compiled: false, schema: false },
  );
  assert.deepEqual(
    parity(
      baseYaml("      - bind: temp.value\n", "    state:\n      threshold: 30\n      above: Panas\n"),
    ),
    { compiled: true, schema: true },
  );
});

test("paritas: mock mode static/random dan larangan campur field", () => {
  const mock = (body: string) =>
    `app:
  title: T
sources:
  s:
    type: mock
${body}widgets: []
`;
  const cases: Array<[string, string, boolean]> = [
    ["random default", "", true],
    ["random eksplisit", "    mode: random\n    interval: 1000\n    min: 1\n    max: 2\n    unit: C\n", true],
    ["static valid", "    mode: static\n    data:\n      value: 1\n", true],
    ["static data array", "    mode: static\n    data: [1, 2]\n", false],
    ["static data null", "    mode: static\n    data: null\n", false],
    ["static tanpa data", "    mode: static\n", false],
    ["static dengan interval", "    mode: static\n    data:\n      value: 1\n    interval: 1000\n", false],
    ["static dengan min", "    mode: static\n    data:\n      value: 1\n    min: 1\n", false],
    ["static dengan max", "    mode: static\n    data:\n      value: 1\n    max: 2\n", false],
    ["static dengan unit", "    mode: static\n    data:\n      value: 1\n    unit: C\n", false],
    ["random dengan data", "    data:\n      value: 1\n", false],
    ["random eksplisit dengan data", "    mode: random\n    data:\n      value: 1\n", false],
    ["mode tidak dikenal", "    mode: periodic\n", false],
  ];
  for (const [label, body, ok] of cases) {
    assert.deepEqual(parity(mock(body)), { compiled: ok, schema: ok }, label);
  }
});

test("contoh dashboard di README.md dan docs/syntax.md valid (compile + JSON Schema)", () => {
  const ajv = new Ajv({ strict: false, allErrors: true });
  const validate = ajv.compile(generateSchema());

  for (const file of [readmeUrl, syntaxUrl]) {
    const blocks = extractDashboardBlocks(readFileSync(file, "utf8"));
    assert.ok(blocks.length > 0, `${file.pathname} tidak punya blok yaml/maera`);

    blocks.forEach((code, index) => {
      const result = compile(code);
      const label = `${file.pathname} blok #${index + 1}`;
      assert.equal(
        result.ok,
        true,
        `${label} gagal compile: ${result.ok ? "" : JSON.stringify(result.errors, null, 2)}\n${code}`,
      );
      const valid = validate(load(code));
      assert.equal(
        valid,
        true,
        `${label} gagal JSON Schema: ${JSON.stringify(validate.errors, null, 2)}\n${code}`,
      );
    });
  }
});
