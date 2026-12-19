import { load as loadYaml, JSON_SCHEMA, type YAMLException } from "js-yaml";
import { buildLineIndex, lookupLine, type PathSeg } from "./lines.js";
import { isUnsafePathSegment } from "./security.js";
import type {
  AppNode,
  Binding,
  ColumnNode,
  CompileError,
  CompileErrorCode,
  CompileResult,
  Conditional,
  maeraAST,
  Outcome,
  SeriesNode,
  SourceNode,
  Step,
  StatusLevel,
  ThresholdValue,
  WidgetNode,
  WidgetType,
} from "./types.js";
import { STATUS_LEVELS } from "./conditions.js";

/** Spesifikasi widget: apakah wajib `bind`, serta tipe properti tambahan. */
export interface WidgetSpec {
  bind: "required" | "optional" | "none";
  props: Record<string, "number" | "string" | "boolean" | "scalar">;
  cols?: number;
  rows?: number;
  conditions?: boolean;
}

export const WIDGET_SPECS: Record<WidgetType, WidgetSpec> = {
  stat: { bind: "required", props: { unit: "string", decimals: "number", default_value: "scalar" }, cols: 2 },
  chart: {
    bind: "required",
    props: {
      points: "number",
      decimals: "number",
      unit: "string",
      min: "number",
      max: "number",
      y_label: "string",
    },
    cols: 6,
    rows: 3,
  },
  table: {
    bind: "required",
    props: { limit: "number", empty: "string" },
    cols: 6,
    rows: 3,
    conditions: false,
  },
};

export const WIDGET_TYPES = Object.keys(WIDGET_SPECS) as WidgetType[];

/** Deskripsi satu field source; dipakai validasi compiler sekaligus generator JSON Schema. */
export interface FieldSpec {
  type: "string" | "number" | "boolean" | "object";
  const?: string | number | boolean;
  enum?: readonly (string | number)[];
  description?: string;
  minimum?: number;
  minLength?: number;
  pattern?: string;
  format?: string;
  default?: unknown;
  additionalProperties?: FieldSpec;
}

export type SourceType = SourceNode["type"];

export interface SourceSpec {
  description: string;
  fields: Record<string, FieldSpec>;
  required: readonly string[];
}

const PATTERN_HTTP = "^[Hh][Tt][Tt][Pp][Ss]?:\\/\\/";
const PATTERN_WS = "^[Ww][Ss][Ss]?:\\/\\/";
const PATTERN_WRITE_METHOD =
  "^[Pp][Oo][Ss][Tt]$|^[Pp][Uu][Tt]$|^[Pp][Aa][Tt][Cc][Hh]$";

/** Batas ukuran input index.maera (1 MB) agar parser tidak kehabisan memori. */
export const MAX_YAML_CHARS = 1_048_576;

const HTTP_PROTOCOLS = new Set(["http:", "https:"]);
const WS_PROTOCOLS = new Set(["ws:", "wss:"]);
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

/** Validasi URL dengan `new URL()`: protokol, karakter kontrol/CRLF, dan kredensial. */
function isValidSourceUrl(raw: string, protocols: Set<string>): boolean {
  if (raw === "" || CONTROL_CHAR_RE.test(raw)) return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (!protocols.has(parsed.protocol)) return false;
  if (CONTROL_CHAR_RE.test(parsed.href)) return false;
  if (parsed.username !== "" || parsed.password !== "") return false;
  return true;
}

/** Spesifikasi source: satu sumber kebenaran untuk kunci, tipe, dan aturan wajib. */
export const SOURCE_SPECS: Record<SourceType, SourceSpec> = {
  mock: {
    description: "Nilai acak berkala atau data statis untuk demo tanpa backend.",
    fields: {
      type: { type: "string", const: "mock", description: "Jenis source." },
      mode: {
        type: "string",
        enum: ["random", "static"],
        default: "random",
        description: "Mode source: random (default) atau static.",
      },
      interval: {
        type: "number",
        minimum: 50,
        default: 1000,
        description: "Interval emisi data dalam milidetik (minimal 50).",
      },
      min: { type: "number", default: 0, description: "Nilai minimum acak." },
      max: { type: "number", default: 100, description: "Nilai maksimum acak." },
      unit: { type: "string", description: "Satuan nilai, mis. \"°C\"." },
      data: {
        type: "object",
        description: "Data statis (wajib pada mode static).",
      },
    },
    required: ["type"],
  },
  rest: {
    description: "Ambil data JSON dari endpoint HTTP secara polling.",
    fields: {
      type: { type: "string", const: "rest", description: "Jenis source." },
      url: {
        type: "string",
        pattern: PATTERN_HTTP,
        description: "URL endpoint data (http:// atau https://).",
      },
      interval: {
        type: "number",
        minimum: 50,
        default: 5000,
        description: "Interval polling dalam milidetik (minimal 50).",
      },
      path: {
        type: "string",
        description: "Jalur titik ke bagian respons JSON, mis. data.temp.",
      },
      headers: {
        type: "object",
        additionalProperties: { type: "string" },
        description: "Header HTTP tambahan (nama -> nilai).",
      },
      write_url: {
        type: "string",
        pattern: PATTERN_HTTP,
        description: "URL tujuan operasi tulis (default memakai url).",
      },
      write_method: {
        type: "string",
        pattern: PATTERN_WRITE_METHOD,
        description: "Metode HTTP untuk operasi tulis (default POST).",
      },
    },
    required: ["type", "url"],
  },
  websocket: {
    description: "Terima data real-time dari koneksi WebSocket.",
    fields: {
      type: { type: "string", const: "websocket", description: "Jenis source." },
      url: {
        type: "string",
        pattern: PATTERN_WS,
        description: "URL WebSocket (ws:// atau wss://).",
      },
      path: {
        type: "string",
        description: "Jalur titik ke bagian pesan JSON, mis. data.temp.",
      },
      reconnect_ms: {
        type: "number",
        minimum: 50,
        default: 1000,
        description: "Interval reconnect awal dalam milidetik (minimal 50).",
      },
      max_reconnect_ms: {
        type: "number",
        minimum: 50,
        default: 30000,
        description: "Batas maksimum interval reconnect dalam milidetik.",
      },
    },
    required: ["type", "url"],
  },
  mqtt: {
    description: "Terima data real-time dari topik MQTT (WebSocket).",
    fields: {
      type: { type: "string", const: "mqtt", description: "Jenis source." },
      url: {
        type: "string",
        pattern: PATTERN_WS,
        description: "URL broker MQTT over WebSocket (ws:// atau wss://).",
      },
      topic: {
        type: "string",
        minLength: 1,
        description: "Topik MQTT yang di-subscribe.",
      },
      path: {
        type: "string",
        description: "Jalur titik ke bagian payload JSON, mis. data.temp.",
      },
      write_topic: {
        type: "string",
        minLength: 1,
        description: "Topik tujuan publish (default memakai topic).",
      },
      reconnect_ms: {
        type: "number",
        minimum: 50,
        default: 1000,
        description: "Interval reconnect awal dalam milidetik (minimal 50).",
      },
      max_reconnect_ms: {
        type: "number",
        minimum: 50,
        default: 30000,
        description: "Batas maksimum interval reconnect dalam milidetik.",
      },
    },
    required: ["type", "url", "topic"],
  },
};

const sourceKeys = (type: SourceType): Set<string> =>
  new Set(Object.keys(SOURCE_SPECS[type].fields));

const APP_KEYS = new Set(["title", "theme"]);
const SOURCE_MOCK_KEYS = sourceKeys("mock");
const SOURCE_REST_KEYS = sourceKeys("rest");
const SOURCE_WEBSOCKET_KEYS = sourceKeys("websocket");
const SOURCE_MQTT_KEYS = sourceKeys("mqtt");

const WIDGET_ALLOWED_KEYS: Record<WidgetType, Set<string>> = Object.fromEntries(
  (Object.keys(WIDGET_SPECS) as WidgetType[]).map((type) => {
    const spec = WIDGET_SPECS[type];
    const keys = ["type", "title", "cols", "rows"];
    if (spec.conditions !== false) keys.push("state", "steps");
    if (spec.bind !== "none") keys.push("bind");
    if (type === "chart") keys.push("series");
    if (type === "table") keys.push("columns");
    keys.push(...Object.keys(spec.props));
    return [type, new Set(keys)];
  }),
) as Record<WidgetType, Set<string>>;

const BINDING_RE = /^[A-Za-z_][\w-]*(\.[A-Za-z_][\w-]*)+$/;

/** Pola teks binding `<source>.<path>` untuk validasi dan autocomplete editor. */
export const BINDING_PATTERN = BINDING_RE.source;

const COLUMN_KEY_RE = /^[A-Za-z_][\w-]*(\.[A-Za-z_][\w-]*)*$/;

/** Pola teks `key` kolom tabel untuk validasi dan autocomplete editor. */
export const COLUMN_KEY_PATTERN = COLUMN_KEY_RE.source;

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

/** Ubah teks `temperature.value` menjadi { s: 'temperature', p: ['value'] } */
export function parseBinding(ref: string): Binding | null {
  if (!BINDING_RE.test(ref)) return null;
  const [s, ...p] = ref.split(".");
  if (s === undefined) return null;
  if (isUnsafePathSegment(s) || p.some(isUnsafePathSegment)) return null;
  return { s, p };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Perkirakan kolom 1-based dari segmen jalur terakhir yang muncul di baris.
 * Kecocokan token kunci YAML (`kunci:`) diprioritaskan agar substring di
 * dalam nilai atau komentar tidak salah dianggap posisi diagnostik.
 */
function findColumn(lineText: string, path: PathSeg[]): number | null {
  for (let i = path.length - 1; i >= 0; i--) {
    const seg = path[i];
    if (typeof seg !== "string" || seg === "") continue;
    const keyRe = new RegExp(`(?:^|[\\s-])["']?${escapeRegExp(seg)}["']?\\s*:`);
    const match = keyRe.exec(lineText);
    if (match) {
      const inner = match[0].indexOf(seg);
      return match.index + (inner >= 0 ? inner : 0) + 1;
    }
  }
  for (let i = path.length - 1; i >= 0; i--) {
    const seg = path[i];
    if (typeof seg !== "string" || seg === "") continue;
    const idx = lineText.indexOf(seg);
    if (idx >= 0) return idx + 1;
  }
  return null;
}

function formatPath(path: PathSeg[]): string {
  return path.reduce<string>(
    (acc, seg) =>
      typeof seg === "number" ? `${acc}[${seg}]` : acc ? `${acc}.${seg}` : seg,
    "",
  );
}

/**
 * Kompilasi teks `index.maera` menjadi AST.
 * Tidak pernah melempar error untuk input tidak valid: kegagalan dikembalikan sebagai daftar `errors`.
 */
function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
    }
    prev = cur;
  }
  return prev[b.length]!;
}

function nearestSuggestion(value: string, options: readonly string[]): string | undefined {
  if (options.length === 0) return undefined;
  let best: string | undefined;
  let bestDist = Infinity;
  const v = value.toLowerCase();
  for (const opt of options) {
    const d = levenshtein(v, opt.toLowerCase());
    if (d < bestDist) {
      bestDist = d;
      best = opt;
    }
  }
  // Saran hanya jika cukup dekat (toleransi).
  if (best === undefined) return undefined;
  const threshold = Math.max(2, Math.floor(value.length / 2));
  return bestDist <= threshold ? best : undefined;
}

function withSuggestion(message: string, suggestion?: string): string {
  if (!suggestion) return message;
  return `${message} Mungkin maksud Anda '${suggestion}'.`;
}

/** State diagnostik yang hidup hanya selama satu pemanggilan `compile()`. */
interface CompileContext {
  group: string;
}

function makeFailure(
  code: CompileErrorCode,
  message: string,
  group = "schema",
): CompileResult {
  const d: CompileError = {
    code,
    message,
    path: "",
    line: null,
    column: null,
    severity: "error",
    group,
    stage: group,
    category: group,
    suggestion: undefined,
    suggestions: [],
    suppressed: false,
  };
  return {
    ok: false,
    ast: null,
    errors: [d],
    diagnostics: [d],
    warnings: [],
    infos: [],
    suppressed: [],
    allDiagnostics: [d],
    summary: { errors: 1, warnings: 0, infos: 0, suppressedCount: 0, total: 1 },
    sourceRegistry: Object.create(null) as Record<string, "valid" | "invalid">,
    invalidSources: [],
    groups: { [group]: [d] },
    grouped: { [group]: [d] },
  };
}

export function compile(source: string): CompileResult {
  try {
    if (typeof source !== "string") {
      return makeFailure("INVALID_TYPE", "Input index.maera harus berupa teks.");
    }
    return compileImpl(source);
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return makeFailure("INVALID_TYPE", `Gagal mengompilasi input: ${detail}`);
  }
}

function compileImpl(source: string): CompileResult {
  const ctx: CompileContext = { group: "schema" };
  if (source.length > MAX_YAML_CHARS) {
    return makeFailure(
      "OUT_OF_RANGE",
      `Input index.maera terlalu besar: ${source.length} karakter (maksimum ${MAX_YAML_CHARS}).`,
      "yaml",
    );
  }

  const errors: CompileError[] = [];
  const warnings: CompileError[] = [];
  const infos: CompileError[] = [];
  const suppressed: CompileError[] = [];
  const lineIndex = buildLineIndex(source);
  const sourceLines = source.split(/\r?\n/);

  const diag = (
    code: CompileErrorCode,
    path: PathSeg[],
    message: string,
    severity: "error" | "warning" | "info" = "error",
    suggestion?: string,
    group: string = ctx.group,
    suppressedFlag = false,
  ) => {
    const line = lookupLine(lineIndex, path);
    const d: CompileError = {
      code,
      message: suggestion ? withSuggestion(message, suggestion) : message,
      path: formatPath(path),
      line,
      column: line == null ? null : findColumn(sourceLines[line - 1] ?? "", path),
      severity,
      group,
      stage: group,
      category: group,
      suggestion,
      suggestions: suggestion ? [suggestion] : [],
      suppressed: suppressedFlag,
    };
    if (suppressedFlag) {
      suppressed.push(d);
      return;
    }
    if (severity === "warning") warnings.push(d);
    else if (severity === "info") infos.push(d);
    else errors.push(d);
  };

  const err = (code: CompileErrorCode, path: PathSeg[], message: string, suggestion?: string) => {
    diag(code, path, message, "error", suggestion, ctx.group, false);
  };
  const warn = (code: CompileErrorCode, path: PathSeg[], message: string) => {
    diag(code, path, message, "warning", undefined, ctx.group, false);
  };

  // ── Tahap 1: Parse ──────────────────────────────────────────────
  let doc: unknown;
  try {
    doc = loadYaml(source, { schema: JSON_SCHEMA });
  } catch (e) {
    const ye = e as YAMLException;
    const d = {
      code: "YAML_SYNTAX" as const,
      message: `Sintaks YAML tidak valid: ${ye.reason ?? ye.message}`,
      line: ye.mark ? ye.mark.line + 1 : null,
      column: ye.mark ? ye.mark.column + 1 : null,
      path: "",
      severity: "error" as const,
      group: "yaml",
      stage: "yaml",
      category: "yaml",
      suggestion: undefined,
      suggestions: [],
      suppressed: false,
    };
    return {
      ok: false,
      ast: null,
      errors: [d],
      diagnostics: [d],
      warnings: [],
      infos: [],
      suppressed: [],
      allDiagnostics: [d],
      summary: { errors: 1, warnings: 0, infos: 0, suppressedCount: 0, total: 1 },
      sourceRegistry: Object.create(null) as Record<string, "valid" | "invalid">,
      invalidSources: [],
      groups: { yaml: [d] },
      grouped: { yaml: [d] },
    };
  }

  if (!isObj(doc)) {
    err(
      "INVALID_TYPE",
      [],
      "Isi index.maera harus berupa objek dengan kunci `app`, `sources`, dan `widgets`.",
    );
    const allDiags = [...errors, ...warnings, ...infos];
    const groups: Record<string, CompileError[]> = {};
    for (const d of [...allDiags, ...suppressed]) {
      const g = d.group || "schema";
      if (!groups[g]) groups[g] = [];
      groups[g]!.push(d);
    }
    return {
      ok: false,
      ast: null,
      errors,
      diagnostics: allDiags,
      warnings,
      infos,
      suppressed,
      allDiagnostics: [...allDiags, ...suppressed],
      summary: {
        errors: errors.length,
        warnings: warnings.length,
        infos: infos.length,
        suppressedCount: suppressed.length,
        total: allDiags.length + suppressed.length,
      },
      sourceRegistry: Object.create(null) as Record<string, "valid" | "invalid">,
      invalidSources: [],
      groups,
      grouped: groups,
    };
  }

  // ── Tahap 2: Validasi ───────────────────────────────────────────
  ctx.group = "schema";
  const app = validateApp(doc["app"], err);

  ctx.group = "source";
  const srcResult = validateSources(doc["sources"], err, lineIndex);
  const sources = srcResult.sources;
  const invalidSources = srcResult.invalid;
  const sourceRegistry: Record<string, "valid" | "invalid"> = Object.create(null);
  if (isObj(doc["sources"])) {
    for (const name of Object.keys(doc["sources"] as Obj)) {
      sourceRegistry[name] = invalidSources.includes(name) ? "invalid" : "valid";
    }
  }

  ctx.group = "widget";
  const widgets = validateWidgets(doc["widgets"], err, warn, lineIndex, ctx);

  // ── Tahap 3: Resolve binding ────────────────────────────────────
  ctx.group = "binding";
  const declaredSourceNames = isObj(doc["sources"]) ? Object.keys(doc["sources"] as Obj) : [];
  for (const w of widgets) {
    const idx = Number(w.id.slice(1));
    const targets: { binding: Binding; path: PathSeg[] }[] =
      w.series && w.series.length > 0
        ? w.series.map((s, j) => ({ binding: s.bind, path: ["widgets", idx, "series", j, "bind"] }))
        : w.bind
          ? [{ binding: w.bind, path: ["widgets", idx, "bind"] }]
          : [];
    for (const { binding, path } of targets) {
      const name = binding.s;
      if (Object.hasOwn(sources, name)) continue;
      if (invalidSources.includes(name)) {
        diag(
          "UNKNOWN_SOURCE",
          path,
          `Sumber data '${name}' tidak valid; error turunan ditekan.`,
          "error",
          undefined,
          "binding",
          true,
        );
        continue;
      }
      const suggestion = nearestSuggestion(name, declaredSourceNames);
      err(
        "UNKNOWN_SOURCE",
        path,
        `Sumber data '${name}' tidak ditemukan. Tersedia: ${Object.keys(sources).join(", ") || "(kosong)"}.`,
        suggestion,
      );
    }
  }

  const allDiags = [...errors, ...warnings, ...infos];
  const groups: Record<string, CompileError[]> = {};
  for (const d of [...allDiags, ...suppressed]) {
    const g = d.group || "schema";
    if (!groups[g]) groups[g] = [];
    groups[g]!.push(d);
  }

  const finalSummary = {
    errors: errors.length,
    warnings: warnings.length,
    infos: infos.length,
    suppressedCount: suppressed.length,
    total: allDiags.length + suppressed.length,
  };

  if (errors.length > 0 || !app) {
    return {
      ok: false,
      ast: null,
      errors,
      diagnostics: allDiags,
      warnings,
      infos,
      suppressed,
      allDiagnostics: [...allDiags, ...suppressed],
      summary: finalSummary,
      sourceRegistry,
      invalidSources,
      groups,
      grouped: groups,
    };
  }

  // ── Tahap 4: Output AST ─────────────────────────────────────────
  const ast: maeraAST = { app, sources, widgets };
  return {
    ok: true,
    ast,
    errors: [],
    diagnostics: allDiags,
    warnings,
    infos,
    suppressed,
    allDiagnostics: [...allDiags, ...suppressed],
    summary: finalSummary,
    sourceRegistry,
    invalidSources,
    groups,
    grouped: groups,
  };
}

type ErrFn = (code: CompileErrorCode, path: PathSeg[], message: string, suggestion?: string) => void;
type WarnFn = (code: CompileErrorCode, path: PathSeg[], message: string) => void;

function validateApp(raw: unknown, err: ErrFn): AppNode | null {
  if (raw === undefined) {
    err("MISSING_FIELD", [], "Bagian `app` wajib ada.");
    return null;
  }
  if (!isObj(raw)) {
    err("INVALID_TYPE", ["app"], "`app` harus berupa objek.");
    return null;
  }
  let ok = unknownKeys(raw, APP_KEYS, ["app"], err);
  const title = raw["title"];
  if (typeof title !== "string" || title.trim() === "") {
    err(
      title === undefined ? "MISSING_FIELD" : "INVALID_TYPE",
      ["app", "title"],
      "`app.title` wajib berupa teks tidak kosong.",
    );
    ok = false;
  }
  const theme = raw["theme"] ?? "default";
  if (typeof theme !== "string") {
    err("INVALID_TYPE", ["app", "theme"], "`app.theme` harus berupa teks.");
    ok = false;
  }
  if (!ok) return null;
  return {
    title: title as string,
    theme: theme as string,
    columns: 12,
  };
}

function validateSources(
  raw: unknown,
  err: ErrFn,
  li: Map<string, number>,
): { sources: Record<string, SourceNode>; invalid: string[] } {
  const out: Record<string, SourceNode> = Object.create(null);
  if (raw === undefined) {
    err("MISSING_FIELD", [], "Bagian `sources` wajib ada.");
    return { sources: out, invalid: [] };
  }
  if (!isObj(raw)) {
    err(
      "INVALID_TYPE",
      ["sources"],
      "`sources` harus berupa objek: nama -> definisi.",
    );
    return { sources: out, invalid: [] };
  }

  for (const [name, def] of Object.entries(raw)) {
    const base: PathSeg[] = ["sources", name];
    if (!/^[A-Za-z_][\w-]*$/.test(name)) {
      err(
        "INVALID_TYPE",
        base,
        `Nama source '${name}' tidak valid (huruf/angka/_/-, tidak boleh diawali angka).`,
      );
      continue;
    }
    if (isUnsafePathSegment(name) || name === "toString") {
      err(
        "INVALID_TYPE",
        base,
        `Nama source '${name}' tidak valid (nama terlarang).`,
      );
      continue;
    }
    if (!isObj(def)) {
      err("INVALID_TYPE", base, `Source '${name}' harus berupa objek.`);
      continue;
    }
    const line = lookupLine(li, base);
    const type = def["type"];
    if (
      type !== "mock" &&
      type !== "rest" &&
      type !== "websocket" &&
      type !== "mqtt"
    ) {
      err(
        type === undefined ? "MISSING_FIELD" : "INVALID_TYPE",
        [...base, "type"],
        `Source '${name}' butuh \`type\`: "mock", "rest", "websocket", atau "mqtt".`,
      );
      continue;
    }

    const allowed =
      type === "mock"
        ? SOURCE_MOCK_KEYS
        : type === "rest"
          ? SOURCE_REST_KEYS
          : type === "websocket"
            ? SOURCE_WEBSOCKET_KEYS
            : SOURCE_MQTT_KEYS;
    let ok = unknownKeys(def, allowed, base, err);

    if (type === "rest") {
      const interval = def["interval"];
      if (interval !== undefined && (!isNum(interval) || interval < 50)) {
        err(
          "OUT_OF_RANGE",
          [...base, "interval"],
          `'interval' harus angka ≥ 50 (ms).`,
        );
        ok = false;
      }
    }

    if (type === "websocket" || type === "mqtt") {
      const reconnectMs = def["reconnect_ms"];
      if (reconnectMs !== undefined && (!isNum(reconnectMs) || reconnectMs < 50)) {
        err(
          !isNum(reconnectMs) ? "INVALID_TYPE" : "OUT_OF_RANGE",
          [...base, "reconnect_ms"],
          "'reconnect_ms' harus angka ≥ 50 (ms).",
        );
        ok = false;
      }
      const maxReconnectMs = def["max_reconnect_ms"];
      if (maxReconnectMs !== undefined && (!isNum(maxReconnectMs) || maxReconnectMs < 50)) {
        err(
          !isNum(maxReconnectMs) ? "INVALID_TYPE" : "OUT_OF_RANGE",
          [...base, "max_reconnect_ms"],
          "'max_reconnect_ms' harus angka ≥ 50 (ms).",
        );
        ok = false;
      }
      if (isNum(reconnectMs) && isNum(maxReconnectMs) && reconnectMs > maxReconnectMs) {
        err(
          "OUT_OF_RANGE",
          [...base, "reconnect_ms"],
          "'reconnect_ms' tidak boleh lebih besar dari 'max_reconnect_ms'.",
        );
        ok = false;
      }
    }

    if (type === "mock") {
      const mode = def["mode"] ?? "random";
      if (mode !== "random" && mode !== "static") {
        err(
          "INVALID_TYPE",
          [...base, "mode"],
          '`mode` harus "random" atau "static".',
        );
        continue;
      }
      if (mode === "static") {
        for (const key of ["interval", "min", "max", "unit"]) {
          if (def[key] !== undefined) {
            err(
              "INVALID_TYPE",
              [...base, key],
              `'${key}' tidak boleh dipakai saat mode static.`,
            );
            ok = false;
          }
        }
        const data = def["data"];
        if (!isObj(data)) {
          err(
            "INVALID_TYPE",
            [...base, "data"],
            "`data` wajib berupa objek pada mode static.",
          );
          ok = false;
        }
        if (!ok) continue;
        out[name] = {
          type: "mock",
          mode: "static",
          data: data as Obj,
          line,
        };
        continue;
      }
      const interval = def["interval"];
      if (interval !== undefined && (!isNum(interval) || interval < 50)) {
        err(
          "OUT_OF_RANGE",
          [...base, "interval"],
          `'interval' harus angka ≥ 50 (ms).`,
        );
        ok = false;
      }
      if (def["data"] !== undefined) {
        err(
          "INVALID_TYPE",
          [...base, "data"],
          "`data` hanya boleh dipakai saat mode static.",
        );
        ok = false;
      }
      const min = def["min"] ?? 0;
      const max = def["max"] ?? 100;
      if (!isNum(min) || !isNum(max)) {
        err(
          "INVALID_TYPE",
          [...base, isNum(min) ? "max" : "min"],
          "'min' dan 'max' harus berupa angka.",
        );
        continue;
      }
      if (min >= max) {
        err(
          "OUT_OF_RANGE",
          [...base, "min"],
          "'min' harus lebih kecil dari 'max'.",
        );
        continue;
      }
      const unit = def["unit"];
      if (unit !== undefined && typeof unit !== "string") {
        err("INVALID_TYPE", [...base, "unit"], "'unit' harus berupa teks.");
        continue;
      }
      if (!ok) continue;
      out[name] = {
        type: "mock",
        mode: "random",
        interval: (def["interval"] as number | undefined) ?? 1000,
        min,
        max,
        ...(unit ? { unit } : {}),
        line,
      };
    } else if (type === "rest") {
      const url = def["url"];
      if (typeof url !== "string" || url === "") {
        err(
          url === undefined ? "MISSING_FIELD" : "INVALID_TYPE",
          [...base, "url"],
          "Source `rest` wajib punya `url` berupa teks.",
        );
        continue;
      }
      if (!isValidSourceUrl(url, HTTP_PROTOCOLS)) {
        err(
          "INVALID_TYPE",
          [...base, "url"],
          "`url` harus berupa URL http:// atau https:// yang valid tanpa kredensial.",
        );
        continue;
      }
      const path = def["path"];
      if (path !== undefined && typeof path !== "string") {
        err(
          "INVALID_TYPE",
          [...base, "path"],
          "'path' harus berupa teks, mis. `data.temp`.",
        );
        continue;
      }
      const headers = def["headers"];
      if (
        headers !== undefined &&
        (!isObj(headers) ||
          Object.values(headers).some((v) => typeof v !== "string"))
      ) {
        err(
          "INVALID_TYPE",
          [...base, "headers"],
          "'headers' harus berupa objek nama -> teks.",
        );
        continue;
      }
      const writeUrl = def["write_url"];
      if (writeUrl !== undefined) {
        if (
          typeof writeUrl !== "string" ||
          !isValidSourceUrl(writeUrl, HTTP_PROTOCOLS)
        ) {
          err(
            "INVALID_TYPE",
            [...base, "write_url"],
            "`write_url` harus berupa URL http:// atau https:// yang valid tanpa kredensial.",
          );
          ok = false;
        }
      }
      const writeMethod = def["write_method"];
      let normalizedMethod: string | undefined;
      if (writeMethod !== undefined) {
        if (
          typeof writeMethod !== "string" ||
          !["POST", "PUT", "PATCH"].includes(writeMethod.toUpperCase())
        ) {
          err(
            "INVALID_TYPE",
            [...base, "write_method"],
            "`write_method` harus berupa POST, PUT, atau PATCH.",
          );
          ok = false;
        } else {
          normalizedMethod = writeMethod.toUpperCase();
        }
      }
      if (!ok) continue;
      out[name] = {
        type: "rest",
        url,
        interval: (def["interval"] as number | undefined) ?? 5000,
        ...(typeof path === `string` && path ? { path } : {}),
        ...(headers ? { headers: headers as Record<string, string> } : {}),
        ...(typeof writeUrl === "string" ? { write_url: writeUrl } : {}),
        ...(normalizedMethod ? { write_method: normalizedMethod } : {}),
        line,
      };
    } else if (type === "websocket") {
      const url = def["url"];
      if (typeof url !== "string" || url === "") {
        err(
          url === undefined ? "MISSING_FIELD" : "INVALID_TYPE",
          [...base, "url"],
          "Source `websocket` wajib punya `url` berupa teks.",
        );
        ok = false;
      } else if (!isValidSourceUrl(url, WS_PROTOCOLS)) {
        err(
          "INVALID_TYPE",
          [...base, "url"],
          "`url` harus berupa URL ws:// atau wss:// yang valid tanpa kredensial.",
        );
        ok = false;
      }
      const path = def["path"];
      if (path !== undefined && typeof path !== "string") {
        err(
          "INVALID_TYPE",
          [...base, "path"],
          "'path' harus berupa teks, mis. `data.temp`.",
        );
        ok = false;
      }
      if (!ok) continue;
      out[name] = {
        type: "websocket",
        url: url as string,
        ...(typeof path === `string` && path ? { path } : {}),
        ...(isNum(def["reconnect_ms"]) ? { reconnect_ms: def["reconnect_ms"] } : {}),
        ...(isNum(def["max_reconnect_ms"]) ? { max_reconnect_ms: def["max_reconnect_ms"] } : {}),
        line,
      };
    } else {
      const url = def["url"];
      if (typeof url !== "string" || url === "") {
        err(
          url === undefined ? "MISSING_FIELD" : "INVALID_TYPE",
          [...base, "url"],
          "Source `mqtt` wajib punya `url` berupa teks.",
        );
        ok = false;
      } else if (!isValidSourceUrl(url, WS_PROTOCOLS)) {
        err(
          "INVALID_TYPE",
          [...base, "url"],
          "`url` harus berupa URL ws:// atau wss:// yang valid tanpa kredensial.",
        );
        ok = false;
      }
      const topic = def["topic"];
      if (topic === undefined) {
        err(
          "MISSING_FIELD",
          [...base, "topic"],
          "Source `mqtt` wajib punya `topic` berupa teks.",
        );
        ok = false;
      } else if (typeof topic !== "string" || topic.trim() === "") {
        err(
          "INVALID_TYPE",
          [...base, "topic"],
          "'topic' harus berupa teks tidak kosong.",
        );
        ok = false;
      }
      const path = def["path"];
      if (path !== undefined && typeof path !== "string") {
        err(
          "INVALID_TYPE",
          [...base, "path"],
          "'path' harus berupa teks, mis. `data.temp`.",
        );
        ok = false;
      }
      const writeTopic = def["write_topic"];
      if (
        writeTopic !== undefined &&
        (typeof writeTopic !== "string" || writeTopic.trim() === "")
      ) {
        err(
          "INVALID_TYPE",
          [...base, "write_topic"],
          "'write_topic' harus berupa teks tidak kosong.",
        );
        ok = false;
      }
      if (!ok) continue;
      out[name] = {
        type: "mqtt",
        url: url as string,
        topic: topic as string,
        ...(typeof path === `string` && path ? { path } : {}),
        ...(typeof writeTopic === "string" ? { write_topic: writeTopic } : {}),
        ...(isNum(def["reconnect_ms"]) ? { reconnect_ms: def["reconnect_ms"] } : {}),
        ...(isNum(def["max_reconnect_ms"]) ? { max_reconnect_ms: def["max_reconnect_ms"] } : {}),
        line,
      };
    }
  }
  const invalid = Object.keys(raw as Obj).filter(
    (name) => !Object.hasOwn(out, name),
  );
  return { sources: out, invalid };
}

function validateWidgets(
  raw: unknown,
  err: ErrFn,
  warn: WarnFn,
  li: Map<string, number>,
  ctx: CompileContext,
): WidgetNode[] {
  const out: WidgetNode[] = [];
  if (raw === undefined) {
    err("MISSING_FIELD", [], "Bagian `widgets` wajib ada.");
    return out;
  }
  if (!Array.isArray(raw)) {
    err(
      "INVALID_TYPE",
      ["widgets"],
      "`widgets` harus berupa daftar (sequence).",
    );
    return out;
  }

  raw.forEach((w, i) => {
    const base: PathSeg[] = ["widgets", i];
    if (!isObj(w)) {
      err("INVALID_TYPE", base, `Widget #${i + 1} harus berupa objek.`);
      return;
    }
    const type = w["type"];
    if (typeof type !== "string") {
      err(
        "MISSING_FIELD",
        [...base, "type"],
        `Widget #${i + 1} wajib punya \`type\`.`,
      );
      return;
    }
    if (!Object.hasOwn(WIDGET_SPECS, type)) {
      const suggestion = nearestSuggestion(String(type), [...WIDGET_TYPES]);
      err(
        "UNKNOWN_WIDGET",
        [...base, "type"],
        `Tipe widget '${type}' tidak dikenal. Pilihan: ${WIDGET_TYPES.join(", ")}.`,
        suggestion,
      );
      return;
    }
    const spec = WIDGET_SPECS[type as WidgetType];
    let ok = true;

    const allowed = WIDGET_ALLOWED_KEYS[type as WidgetType];
    if (!unknownKeys(w, allowed, base, err)) {
      ok = false;
    }

    const title = w["title"];
    if (title !== undefined && typeof title !== "string") {
      err("INVALID_TYPE", [...base, "title"], "'title' harus berupa teks.");
      ok = false;
    }

    ctx.group = "layout";
    let cols = w["cols"] ?? spec.cols ?? 3;
    if (!isNum(cols) || !Number.isInteger(cols) || cols < 1 || cols > 12) {
      err(
        !isNum(cols) ? "INVALID_TYPE" : "OUT_OF_RANGE",
        [...base, "cols"],
        "'cols' harus bilangan bulat 1–12.",
      );
      ok = false;
    }

    let rows = w["rows"] ?? spec.rows ?? 1;
    if (!isNum(rows) || !Number.isInteger(rows) || rows < 1 || rows > 6) {
      err(
        !isNum(rows) ? "INVALID_TYPE" : "OUT_OF_RANGE",
        [...base, "rows"],
        "'rows' harus bilangan bulat 1–6.",
      );
      ok = false;
    }

    if (type === "chart") {
      if (isNum(cols) && Number.isInteger(cols) && cols >= 1 && cols <= 12 && cols < 6) {
        warn(
          "OUT_OF_RANGE",
          [...base, "cols"],
          "Chart minimal 6 kolom; dinaikkan ke 6.",
        );
        cols = 6;
      }
      if (isNum(rows) && Number.isInteger(rows) && rows >= 1 && rows <= 6 && rows < 3) {
        warn(
          "OUT_OF_RANGE",
          [...base, "rows"],
          "Chart minimal 3 baris; dinaikkan ke 3.",
        );
        rows = 3;
      }
    }

    ctx.group = "widget";
    let bind: Binding | undefined;
    let series: SeriesNode[] = [];
    let columns: ColumnNode[] = [];
    const bindRaw = w["bind"];
    const seriesRaw = type === "chart" ? w["series"] : undefined;
    const columnsRaw = type === "table" ? w["columns"] : undefined;
    if (bindRaw !== undefined && seriesRaw !== undefined) {
      err(
        "INVALID_TYPE",
        [...base, "series"],
        "Pilih salah satu: `bind` atau `series`, tidak keduanya.",
      );
      ok = false;
    }
    if (seriesRaw !== undefined) {
      const parsed = parseSeries(seriesRaw, [...base, "series"], err);
      if (parsed) {
        series = parsed.nodes;
        if (!parsed.ok) ok = false;
      } else {
        ok = false;
      }
    }
    if (columnsRaw !== undefined) {
      const parsed = parseColumns(columnsRaw, [...base, "columns"], err, warn);
      columns = parsed.nodes;
      if (!parsed.ok) ok = false;
    } else if (type === "table") {
      err(
        "MISSING_FIELD",
        [...base, "columns"],
        "Widget 'table' wajib punya `columns` (minimal 1 kolom).",
      );
      ok = false;
    }
    if (bindRaw !== undefined) {
      if (spec.bind === "none") {
        // bind tidak diizinkan pada widget ini; sudah dilaporkan oleh unknownKeys
      } else if (typeof bindRaw !== "string" || !parseBinding(bindRaw)) {
        err(
          "INVALID_BINDING",
          [...base, "bind"],
          `Binding '${String(bindRaw)}' tidak valid. Gunakan format \`source.properti\`.`,
        );
        ok = false;
      } else {
        bind = parseBinding(bindRaw)!;
      }
    } else if (seriesRaw === undefined && spec.bind === "required") {
      err(
        "MISSING_FIELD",
        [...base, "bind"],
        type === "chart"
          ? "Widget 'chart' wajib punya `bind` atau `series`, mis. `temperature.value`."
          : `Widget '${type}' wajib punya \`bind\`, mis. \`temperature.value\`.`,
      );
      ok = false;
    }
    if (series.length > 0) {
      bind = series[0]!.bind;
    }

    const props: Record<string, unknown> = {};
    for (const [key, expected] of Object.entries(spec.props)) {
      const v = w[key];
      if (v === undefined) continue;
      if (expected === "scalar") {
        if (typeof v === "string" || typeof v === "boolean" || isNum(v)) {
          props[key] = String(v);
        } else {
          err(
            "INVALID_TYPE",
            [...base, key],
            `'${key}' pada widget '${type}' harus bertipe string, number, atau boolean.`,
          );
          ok = false;
        }
      } else if (typeof v !== expected || (expected === "number" && !isNum(v))) {
        err(
          "INVALID_TYPE",
          [...base, key],
          `'${key}' pada widget '${type}' harus bertipe ${expected}.`,
        );
        ok = false;
      } else {
        props[key] = v;
      }
    }
    if (
      isNum(props["min"]) &&
      isNum(props["max"]) &&
      props["min"] >= props["max"]
    ) {
      err(
        "OUT_OF_RANGE",
        [...base, "min"],
        "'min' harus lebih kecil dari 'max'.",
      );
      ok = false;
    }
    if (props["limit"] !== undefined) {
      const limit = props["limit"];
      if (!isNum(limit) || !Number.isInteger(limit) || limit < 1 || limit > 1000) {
        err(
          "OUT_OF_RANGE",
          [...base, "limit"],
          "'limit' harus bilangan bulat 1–1000.",
        );
        ok = false;
      }
    }
    const cond: { ok: boolean; value?: Conditional } =
      spec.conditions === false ? { ok: true } : parseConditional(w, base, err);
    if (!cond.ok) ok = false;
    if (series.length > 1 && cond.value) {
      err(
        "UNSUPPORTED",
        [...base, w["state"] !== undefined ? "state" : "steps"],
        "Kondisi `state`/`steps` tidak didukung pada chart dengan lebih dari satu seri.",
      );
      ok = false;
    }

    if (!ok) return;
    out.push({
      id: `w${i}`,
      type: type as WidgetType,
      ...(typeof title === "string" ? { title } : {}),
      ...(bind ? { bind } : {}),
      ...(series.length > 0 ? { series } : {}),
      ...(columns.length > 0 ? { columns } : {}),
      cols: cols as number,
      rows: rows as number,
      props,
      ...(cond.value ? { conditional: cond.value } : {}),
      line: lookupLine(li, base),
    });
  });
  return out;
}

// ── state: / steps: / series: ─────────────────────────────────────

const SERIES_KEYS = new Set(["bind", "label"]);

function parseSeries(
  raw: unknown,
  path: PathSeg[],
  err: ErrFn,
): { ok: boolean; nodes: SeriesNode[] } {
  if (!Array.isArray(raw)) {
    err("INVALID_TYPE", path, "`series` harus berupa daftar 1–2 seri.");
    return { ok: false, nodes: [] };
  }
  let ok = true;
  if (raw.length < 1 || raw.length > 2) {
    err("OUT_OF_RANGE", path, "'series' harus berisi 1 sampai 2 item.");
    ok = false;
  }
  const nodes: SeriesNode[] = [];
  const seen = new Set<string>();
  raw.forEach((item, i) => {
    const p: PathSeg[] = [...path, i];
    if (!isObj(item)) {
      err("INVALID_TYPE", p, "Setiap seri harus berupa objek: bind, label.");
      ok = false;
      return;
    }
    if (!unknownKeys(item, SERIES_KEYS, p, err)) ok = false;
    const bindRaw = item["bind"];
    let bind: Binding | undefined;
    if (bindRaw === undefined) {
      err(
        "MISSING_FIELD",
        [...p, "bind"],
        "Setiap seri wajib punya `bind`, mis. `temperature.value`.",
      );
      ok = false;
    } else if (typeof bindRaw !== "string" || !parseBinding(bindRaw)) {
      err(
        "INVALID_BINDING",
        [...p, "bind"],
        `Binding '${String(bindRaw)}' tidak valid. Gunakan format \`source.properti\`.`,
      );
      ok = false;
    } else {
      bind = parseBinding(bindRaw)!;
    }
    const labelRaw = item["label"];
    let label: string | undefined;
    if (labelRaw !== undefined) {
      if (typeof labelRaw !== "string" || labelRaw.trim() === "") {
        err(
          "INVALID_TYPE",
          [...p, "label"],
          "`label` harus berupa teks tidak kosong.",
        );
        ok = false;
      } else {
        label = labelRaw;
      }
    }
    if (bind) {
      const key = `${bind.s}.${bind.p.join(".")}`;
      if (seen.has(key)) {
        err(
          "INVALID_BINDING",
          [...p, "bind"],
          `Binding '${String(bindRaw)}' duplikat dalam series.`,
        );
        ok = false;
      } else {
        seen.add(key);
      }
      nodes.push({ bind, ...(label !== undefined ? { label } : {}) });
    }
  });
  return { ok, nodes };
}

const COLUMNS_KEYS = new Set(["key", "label", "align", "decimals"]);
const COLUMN_ALIGNS = ["left", "right", "center"] as const;

function parseColumns(
  raw: unknown,
  path: PathSeg[],
  err: ErrFn,
  warn: WarnFn,
): { ok: boolean; nodes: ColumnNode[] } {
  if (!Array.isArray(raw)) {
    err("INVALID_TYPE", path, "`columns` harus berupa daftar kolom.");
    return { ok: false, nodes: [] };
  }
  let ok = true;
  if (raw.length < 1) {
    err("OUT_OF_RANGE", path, "'columns' harus berisi minimal 1 kolom.");
    ok = false;
  }
  const nodes: ColumnNode[] = [];
  const seen = new Set<string>();
  raw.forEach((item, i) => {
    const p: PathSeg[] = [...path, i];
    if (!isObj(item)) {
      err("INVALID_TYPE", p, "Setiap kolom harus berupa objek: key, label, align, decimals.");
      ok = false;
      return;
    }
    if (!unknownKeys(item, COLUMNS_KEYS, p, err)) ok = false;

    const keyRaw = item["key"];
    let key: string | undefined;
    if (keyRaw === undefined) {
      err("MISSING_FIELD", [...p, "key"], "Setiap kolom wajib punya `key`.");
      ok = false;
    } else if (
      typeof keyRaw !== "string" ||
      !COLUMN_KEY_RE.test(keyRaw) ||
      keyRaw.split(".").some(isUnsafePathSegment)
    ) {
      err(
        "INVALID_TYPE",
        [...p, "key"],
        `Key kolom '${String(keyRaw)}' tidak valid. Gunakan format \`properti\` atau \`induk.properti\`.`,
      );
      ok = false;
    } else {
      key = keyRaw;
    }

    const labelRaw = item["label"];
    let label: string | undefined;
    if (labelRaw !== undefined) {
      if (typeof labelRaw !== "string" || labelRaw.trim() === "") {
        err(
          "INVALID_TYPE",
          [...p, "label"],
          "`label` harus berupa teks tidak kosong.",
        );
        ok = false;
      } else {
        label = labelRaw;
      }
    }

    const alignRaw = item["align"];
    let align: "left" | "right" | "center" | undefined;
    if (alignRaw !== undefined) {
      if (
        typeof alignRaw !== "string" ||
        !(COLUMN_ALIGNS as readonly string[]).includes(alignRaw)
      ) {
        err(
          "INVALID_TYPE",
          [...p, "align"],
          `\`align\` harus salah satu: ${COLUMN_ALIGNS.join(", ")}.`,
        );
        ok = false;
      } else {
        align = alignRaw as "left" | "right" | "center";
      }
    }

    const decimalsRaw = item["decimals"];
    let decimals: number | undefined;
    if (decimalsRaw !== undefined) {
      if (
        !isNum(decimalsRaw) ||
        !Number.isInteger(decimalsRaw) ||
        decimalsRaw < 0 ||
        decimalsRaw > 20
      ) {
        err(
          !isNum(decimalsRaw) ? "INVALID_TYPE" : "OUT_OF_RANGE",
          [...p, "decimals"],
          "'decimals' harus bilangan bulat 0–20.",
        );
        ok = false;
      } else {
        decimals = decimalsRaw;
      }
    }

    if (key !== undefined) {
      if (seen.has(key)) {
        warn(
          "DUPLICATE_KEY",
          [...p, "key"],
          `Key kolom '${key}' duplikat; kolom tetap ditampilkan.`,
        );
      } else {
        seen.add(key);
      }
      nodes.push({
        key,
        ...(label !== undefined ? { label } : {}),
        ...(align !== undefined ? { align } : {}),
        ...(decimals !== undefined ? { decimals } : {}),
      });
    }
  });
  return { ok, nodes };
}

const STATE_KEYS = new Set(["threshold", "above", "below", "equal"]);
const STEP_KEYS = new Set(["at", "text", "status"]);

function unknownKeys(
  raw: Obj,
  allowed: Set<string>,
  path: PathSeg[],
  err: ErrFn,
  ignore?: Set<string>,
): boolean {
  let ok = true;
  for (const key of Object.keys(raw)) {
    if (allowed.has(key) || ignore?.has(key)) continue;
    const hint = key === "span" ? " Gunakan 'cols' untuk menentukan lebar kolom." : "";
    const suggestion = nearestSuggestion(key, [...allowed]);
    err(
      "UNKNOWN_KEY",
      [...path, key],
      `Kunci '${key}' tidak dikenal.${hint} Pilihan: ${[...allowed].join(", ")}.`,
      suggestion,
    );
    ok = false;
  }
  return ok;
}

/** Hasil tampilan: teks saja (`Panas`) atau objek `{ text, status }`. */
function parseOutcome(
  raw: unknown,
  path: PathSeg[],
  err: ErrFn,
): Outcome | null {
  if (typeof raw === "string") {
    if (raw === "") {
      err("INVALID_TYPE", path, "Teks tidak boleh kosong.");
      return null;
    }
    return { text: raw };
  }
  if (!isObj(raw)) {
    err(
      "INVALID_TYPE",
      path,
      "Harus berupa teks atau objek { text, status }. Angka perlu tanda kutip jika dimaksudkan sebagai teks.",
    );
    return null;
  }
  let ok = unknownKeys(raw, new Set(["text", "status"]), path, err);
  const text = raw["text"];
  const status = raw["status"];
  if (text !== undefined && typeof text !== "string") {
    err(
      "INVALID_TYPE",
      [...path, "text"],
      "'text' harus berupa teks (beri tanda kutip jika berupa angka).",
    );
    ok = false;
  } else if (typeof text === "string" && text === "") {
    err("INVALID_TYPE", [...path, "text"], "Teks tidak boleh kosong.");
    ok = false;
  }
  if (
    status !== undefined &&
    !(STATUS_LEVELS as readonly unknown[]).includes(status)
  ) {
    err(
      "INVALID_STATUS",
      [...path, "status"],
      `Status '${String(status)}' tidak valid. Pilihan: ${STATUS_LEVELS.join(", ")}.`,
    );
    ok = false;
  }
  if (ok && text === undefined && status === undefined) {
    err("MISSING_FIELD", path, "Isi minimal salah satu: text atau status.");
    ok = false;
  }
  if (!ok) return null;
  return {
    ...(typeof text === "string" ? { text } : {}),
    ...(status !== undefined ? { status: status as StatusLevel } : {}),
  };
}

function parseConditional(
  w: Obj,
  base: PathSeg[],
  err: ErrFn,
): { ok: boolean; value?: Conditional } {
  const hasState = w["state"] !== undefined;
  const hasSteps = w["steps"] !== undefined;
  if (!hasState && !hasSteps) return { ok: true };
  if (hasState && hasSteps) {
    err(
      "INVALID_TYPE",
      [...base, "steps"],
      "Pilih salah satu: `state` atau `steps`, tidak keduanya.",
    );
    return { ok: false };
  }
  const value = hasState
    ? parseState(w["state"], [...base, "state"], err)
    : parseSteps(w["steps"], [...base, "steps"], err);
  return value ? { ok: true, value } : { ok: false };
}

function parseState(
  raw: unknown,
  path: PathSeg[],
  err: ErrFn,
): Conditional | null {
  if (!isObj(raw)) {
    err(
      "INVALID_TYPE",
      path,
      "`state` harus berupa objek: threshold, above, below, equal.",
    );
    return null;
  }
  let ok = unknownKeys(raw, STATE_KEYS, path, err);
  const threshold = raw["threshold"];
  const isNumber = isNum(threshold);
  const isString = typeof threshold === "string";
  const isBool = typeof threshold === "boolean";

  if (threshold === undefined) {
    err(
      "MISSING_FIELD",
      [...path, "threshold"],
      "`state.threshold` wajib berupa angka, teks, atau boolean.",
    );
    ok = false;
  } else if (!isNumber && !isString && !isBool) {
    err(
      "INVALID_TYPE",
      [...path, "threshold"],
      "`state.threshold` wajib berupa angka, teks, atau boolean.",
    );
    ok = false;
  }

  if (!isNumber && (isString || isBool)) {
    if (raw["above"] !== undefined) {
      err(
        "INVALID_TYPE",
        [...path, "above"],
        "'above' hanya diperbolehkan untuk threshold numerik.",
      );
      ok = false;
    }
    if (raw["below"] !== undefined) {
      err(
        "INVALID_TYPE",
        [...path, "below"],
        "'below' hanya diperbolehkan untuk threshold numerik.",
      );
      ok = false;
    }
  }

  const outs: { above?: Outcome; below?: Outcome; equal?: Outcome } = {};
  let any = false;
  for (const k of ["above", "below", "equal"] as const) {
    if (raw[k] === undefined) continue;
    any = true;
    const o = parseOutcome(raw[k], [...path, k], err);
    if (o) outs[k] = o;
    else ok = false;
  }
  if (ok && !any) {
    err(
      "MISSING_FIELD",
      path,
      "Isi minimal salah satu: above, below, atau equal.",
    );
    ok = false;
  }
  return ok ? { kind: "state", threshold: threshold as ThresholdValue, ...outs } : null;
}

function parseSteps(
  raw: unknown,
  path: PathSeg[],
  err: ErrFn,
): Conditional | null {
  if (!Array.isArray(raw) || raw.length === 0) {
    err(
      "INVALID_TYPE",
      path,
      "`steps` harus berupa daftar tidak kosong, mis. `- at: 50` lalu `text` / `status`.",
    );
    return null;
  }
  let ok = true;
  const steps: Step[] = [];
  const seen = new Set<unknown>();
  let hasFallback = false;
  let atType: "number" | "string" | "boolean" | null = null;

  raw.forEach((item, i) => {
    const p: PathSeg[] = [...path, i];
    if (!isObj(item)) {
      err(
        "INVALID_TYPE",
        p,
        "Setiap langkah harus berupa objek: at, text, status.",
      );
      ok = false;
      return;
    }
    if (!unknownKeys(item, STEP_KEYS, p, err)) ok = false;

    let at: number | string | boolean | null = null;
    const rawAt = item["at"];
    if (rawAt === undefined) {
      if (hasFallback) {
        err(
          "DUPLICATE_STEP",
          p,
          "Hanya satu langkah tanpa `at` (cadangan) yang diperbolehkan.",
        );
        ok = false;
      }
      hasFallback = true;
    } else {
      const isNumber = isNum(rawAt);
      const isString = typeof rawAt === "string";
      const isBool = typeof rawAt === "boolean";

      if (!isNumber && !isString && !isBool) {
        err("INVALID_TYPE", [...p, "at"], "`at` harus berupa angka, teks, atau boolean.");
        ok = false;
      } else {
        const currentType: "number" | "string" | "boolean" = isNumber
          ? "number"
          : isString
            ? "string"
            : "boolean";

        if (atType === null) {
          atType = currentType;
        } else if (atType !== currentType) {
          err(
            "INVALID_TYPE",
            [...p, "at"],
            "Tipe `at` tidak boleh dicampur dalam satu blok `steps`.",
          );
          ok = false;
        }

        if (seen.has(rawAt)) {
          err(
            "DUPLICATE_STEP",
            [...p, "at"],
            `Nilai at: ${String(rawAt)} sudah dipakai langkah lain.`,
          );
          ok = false;
        }
        seen.add(rawAt);
        at = rawAt as number | string | boolean;
      }
    }

    const outcomeRaw: Obj = {};
    if (item["text"] !== undefined) outcomeRaw["text"] = item["text"];
    if (item["status"] !== undefined) outcomeRaw["status"] = item["status"];
    const outcome = parseOutcome(outcomeRaw, p, err);
    if (outcome) steps.push({ at, outcome });
    else ok = false;
  });

  if (!ok) return null;
  // Urutkan: terbesar dulu jika angka; cadangan (at = null) paling akhir.
  steps.sort((a, b) => {
    if (a.at === null) return 1;
    if (b.at === null) return -1;
    if (typeof a.at === "number" && typeof b.at === "number") {
      return b.at - a.at;
    }
    return 0;
  });
  return { kind: "steps", steps };
}
