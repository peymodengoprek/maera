/**
 * Kontrak publik @maera-js/core: AST, Binding, Source, dan CompileError.
 * File ini murni tipe — tidak ada logika runtime.
 */

/** Referensi data: `temperature.value` -> { s: 'temperature', p: ['value'] } */
export interface Binding {
  /** Nama source */
  s: string;
  /** Jalur properti di dalam data source */
  p: string[];
}

export interface AppNode {
  title: string;
  theme: string;
  /** Jumlah kolom grid (selalu 12) */
  columns: number;
}

export interface MockSource {
  type: "mock";
  mode: "random" | "static";
  data?: SourceData;
  /** Interval emisi data dalam ms */
  interval?: number;
  min?: number;
  max?: number;
  unit?: string;
  line: number | null;
}

export interface RestSource {
  type: "rest";
  url: string;
  /** Interval polling dalam ms */
  interval: number;
  /** Jalur titik ke bagian respons JSON yang diambil, mis. `data.temp` */
  path?: string;
  headers?: Record<string, string>;
  /** URL tujuan untuk operasi tulis (default menggunakan `url`) */
  write_url?: string;
  /** Metode HTTP untuk operasi tulis (default `"POST"`) */
  write_method?: string;
  line: number | null;
}

export interface WebSocketSource {
  type: "websocket";
  url: string;
  /** Jalur titik ke bagian pesan JSON yang diambil, mis. `data.temp` */
  path?: string;
  /** Interval reconnect awal dalam ms (default 1000) */
  reconnect_ms?: number;
  /** Batas maksimum interval reconnect dalam ms (default 30000) */
  max_reconnect_ms?: number;
  line: number | null;
}

export interface MqttSource {
  type: "mqtt";
  url: string;
  topic: string;
  /** Jalur titik ke bagian payload JSON yang diambil, mis. `data.temp` */
  path?: string;
  /** Topik tujuan untuk operasi tulis/publish (default menggunakan `topic`) */
  write_topic?: string;
  /** Interval reconnect awal dalam ms (default 1000) */
  reconnect_ms?: number;
  /** Batas maksimum interval reconnect dalam ms (default 30000) */
  max_reconnect_ms?: number;
  line: number | null;
}

export type SourceNode = MockSource | RestSource | WebSocketSource | MqttSource;

export type WidgetType = "stat" | "chart" | "table";

export type StatusLevel = "ok" | "info" | "warning" | "danger";

export interface Outcome {
  text?: string;
  status?: StatusLevel;
}

export type StepValue = number | string | boolean;
export type ThresholdValue = number | string | boolean;

export interface Step {
  at: StepValue | null;
  outcome: Outcome;
}

export type Conditional =
  | { kind: "steps"; steps: Step[] }
  | {
      kind: "state";
      threshold: ThresholdValue;
      above?: Outcome;
      below?: Outcome;
      equal?: Outcome;
    };

export interface SeriesNode {
  bind: Binding;
  label?: string;
}

export interface ColumnNode {
  key: string;
  label?: string;
  align?: "left" | "right" | "center";
  decimals?: number;
}

export interface WidgetNode {
  id: string;
  type: WidgetType;
  title?: string;
  bind?: Binding;
  series?: SeriesNode[];
  columns?: ColumnNode[];
  cols: number;
  rows: number;
  props: Record<string, unknown>;
  line: number | null;
  conditional?: Conditional;
}

export interface maeraAST {
  app: AppNode;
  sources: Record<string, SourceNode>;
  widgets: WidgetNode[];
}

export type CompileErrorCode =
  | "YAML_SYNTAX"
  | "INVALID_TYPE"
  | "MISSING_FIELD"
  | "UNKNOWN_WIDGET"
  | "UNKNOWN_SOURCE"
  | "INVALID_BINDING"
  | "OUT_OF_RANGE"
  | "INVALID_STATUS"
  | "DUPLICATE_STEP"
  | "DUPLICATE_KEY"
  | "UNKNOWN_KEY"
  | "UNSUPPORTED";

export type Severity = "error" | "warning" | "info";

export interface DiagnosticSummary {
  errors: number;
  warnings: number;
  infos: number;
  suppressedCount: number;
  total?: number;
}

export interface Diagnostic {
  code: CompileErrorCode;
  message: string;
  /** Nomor baris 1-based di index.maera, atau null jika tidak bisa dilacak */
  line: number | null;
  /** Kolom 1-based bila parser dapat menentukannya */
  column?: number | null;
  /** Jalur logis, mis. `widgets[1].bind` */
  path: string;
  /** Tingkat keparahan diagnostik */
  severity: Severity;
  /** Tahap pipeline yang menghasilkan diagnostik */
  group?: string;
  /** @deprecated Alias dari `group`; dipertahankan demi kompatibilitas. */
  stage?: string;
  /** @deprecated Alias dari `group`; dipertahankan demi kompatibilitas. */
  category?: string;
  /** Saran kunci/nilai terdekat (typo suggestion) */
  suggestion?: string;
  suggestions?: string[];
  /** Apakah diagnostik ditahan (cascade suppression) */
  suppressed?: boolean;
}

export type CompileError = Diagnostic;

export type CompileResult =
  | {
      ok: true;
      ast: maeraAST;
      errors: [];
      diagnostics: Diagnostic[];
      warnings: Diagnostic[];
      infos: Diagnostic[];
      suppressed: Diagnostic[];
      /** @deprecated Turunan dari `diagnostics` + `suppressed`; dipertahankan demi kompatibilitas. */
      allDiagnostics?: Diagnostic[];
      summary: DiagnosticSummary;
      /** @deprecated Turunan dari hasil validasi source; dipertahankan demi kompatibilitas. */
      sourceRegistry: Record<string, "valid" | "invalid">;
      /** @deprecated Turunan dari hasil validasi source; dipertahankan demi kompatibilitas. */
      invalidSources: string[];
      groups: Record<string, Diagnostic[]>;
      /** @deprecated Alias dari `groups`; dipertahankan demi kompatibilitas. */
      grouped?: Record<string, Diagnostic[]>;
    }
  | {
      ok: false;
      ast: null;
      errors: Diagnostic[];
      diagnostics: Diagnostic[];
      warnings: Diagnostic[];
      infos: Diagnostic[];
      suppressed: Diagnostic[];
      /** @deprecated Turunan dari `diagnostics` + `suppressed`; dipertahankan demi kompatibilitas. */
      allDiagnostics?: Diagnostic[];
      summary: DiagnosticSummary;
      /** @deprecated Turunan dari hasil validasi source; dipertahankan demi kompatibilitas. */
      sourceRegistry: Record<string, "valid" | "invalid">;
      /** @deprecated Turunan dari hasil validasi source; dipertahankan demi kompatibilitas. */
      invalidSources: string[];
      groups: Record<string, Diagnostic[]>;
      /** @deprecated Alias dari `groups`; dipertahankan demi kompatibilitas. */
      grouped?: Record<string, Diagnostic[]>;
    };

/** Nilai satu source pada satu waktu: objek bebas, mis. { value: 24.1, unit: '°C' } */
export type SourceData = Record<string, unknown>;

export interface HistoryEntry {
  /** Epoch ms */
  t: number;
  data: SourceData;
}

export type Listener = (data: SourceData, source: string) => void;
export type Unsubscribe = () => void;
export type WriteHandler = (binding: Binding, value: unknown) => Promise<void> | void;