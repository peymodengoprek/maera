/**
 * Generator JSON Schema untuk file `*.maera`.
 * Semua aturan diturunkan dari satu sumber kebenaran: WIDGET_SPECS, SOURCE_SPECS,
 * STATUS_LEVELS, dan pola binding di compiler. Tidak ada daftar kunci/tipe duplikat.
 */
import {
  BINDING_PATTERN,
  COLUMN_KEY_PATTERN,
  SOURCE_SPECS,
  WIDGET_SPECS,
  WIDGET_TYPES,
  type FieldSpec,
  type SourceType,
} from "./compiler.js";
import { STATUS_LEVELS } from "./conditions.js";
import type { WidgetType } from "./types.js";

export type JsonSchema = Record<string, unknown>;

const DRAFT_07 = "http://json-schema.org/draft-07/schema#";
const SCHEMA_ID = "https://maera.dev/schema/maera.schema.json";

const WIDGET_DESCRIPTIONS: Record<WidgetType, string> = {
  stat: "Angka besar dengan unit dan jumlah desimal.",
  chart: "Grafik tren dari riwayat nilai.",
  table: "Tabel dari array of objects dengan kolom eksplisit.",
};

const PROP_DESCRIPTIONS: Record<string, string> = {
  unit: "Satuan yang ditampilkan, mis. \"°C\".",
  decimals: "Jumlah angka desimal.",
  default_value: "Nilai cadangan saat binding belum punya data.",
  min: "Batas bawah rentang.",
  max: "Batas atas rentang.",
  y_label: "Judul sumbu Y (ditampilkan bersama unit).",
  points: "Jumlah titik riwayat yang ditampilkan.",
  bind: "Binding ke data source dengan format `<source>.<path>`.",
  label: "Label seri pada legend dan tooltip.",
  limit: "Jumlah baris pertama yang ditampilkan (1-1000).",
  empty: "Teks yang ditampilkan saat binding bukan array.",
  key: "Jalur properti pada setiap baris, mis. `value` atau `metrics.value`.",
  align: "Perataan kolom: left (default), right, atau center.",
};

function fieldToSchema(field: FieldSpec): JsonSchema {
  const schema: JsonSchema = { type: field.type };
  if (field.const !== undefined) schema["const"] = field.const;
  if (field.enum !== undefined) schema["enum"] = [...field.enum];
  if (field.description !== undefined) schema["description"] = field.description;
  if (field.minimum !== undefined) schema["minimum"] = field.minimum;
  if (field.minLength !== undefined) schema["minLength"] = field.minLength;
  if (field.pattern !== undefined) schema["pattern"] = field.pattern;
  if (field.format !== undefined) schema["format"] = field.format;
  if (field.default !== undefined) schema["default"] = field.default;
  if (field.additionalProperties !== undefined) {
    schema["additionalProperties"] = fieldToSchema(field.additionalProperties);
  }
  return schema;
}

function buildAppSchema(): JsonSchema {
  return {
    type: "object",
    description: "Identitas dan tata letak dashboard.",
    additionalProperties: false,
    required: ["title"],
    properties: {
      title: {
        type: "string",
        minLength: 1,
        description: "Judul dashboard.",
      },
      theme: {
        type: "string",
        default: "default",
        description: "Nama tema tampilan.",
      },
    },
  };
}

function buildSourceSchema(type: SourceType): JsonSchema {
  const spec = SOURCE_SPECS[type];
  const properties: JsonSchema = {};
  for (const [key, field] of Object.entries(spec.fields)) {
    properties[key] = fieldToSchema(field);
  }
  const schema: JsonSchema = {
    type: "object",
    description: spec.description,
    additionalProperties: false,
    required: [...spec.required],
    properties,
  };
  if (type === "mock") {
    schema["allOf"] = [
      {
        if: {
          properties: { mode: { const: "static" } },
          required: ["mode"],
        },
        then: {
          required: ["data"],
          not: {
            anyOf: [
              { required: ["interval"] },
              { required: ["min"] },
              { required: ["max"] },
              { required: ["unit"] },
            ],
          },
        },
        else: {
          not: { required: ["data"] },
        },
      },
    ];
  }
  return schema;
}

const OUTCOME_SCHEMA: JsonSchema = {
  description: "Teks saja atau objek { text, status }.",
  oneOf: [
    { type: "string", minLength: 1 },
    {
      type: "object",
      additionalProperties: false,
      anyOf: [{ required: ["text"] }, { required: ["status"] }],
      properties: {
        text: { type: "string", minLength: 1, description: "Teks hasil." },
        status: {
          enum: [...STATUS_LEVELS],
          description: `Warna status: ${STATUS_LEVELS.join(", ")}.`,
        },
      },
    },
  ],
};

const STATE_SCHEMA: JsonSchema = {
  type: "object",
  description: "Kondisi berbasis ambang batas tunggal.",
  additionalProperties: false,
  required: ["threshold"],
  anyOf: [{ required: ["above"] }, { required: ["below"] }, { required: ["equal"] }],
  properties: {
    threshold: {
      type: ["number", "string", "boolean"],
      description: "Batas pembanding (angka, teks, atau boolean).",
    },
    above: OUTCOME_SCHEMA,
    below: OUTCOME_SCHEMA,
    equal: OUTCOME_SCHEMA,
  },
  allOf: [
    {
      if: {
        properties: { threshold: { type: ["string", "boolean"] } },
        required: ["threshold"],
      },
      then: {
        not: { anyOf: [{ required: ["above"] }, { required: ["below"] }] },
      },
    },
  ],
};

const STEPS_SCHEMA: JsonSchema = {
  type: "array",
  description:
    "Daftar langkah; langkah dengan `at` terbesar yang cocok dipakai. Satu langkah tanpa `at` menjadi cadangan.",
  minItems: 1,
  items: {
    type: "object",
    additionalProperties: false,
    anyOf: [{ required: ["text"] }, { required: ["status"] }],
    properties: {
      at: {
        type: ["number", "string", "boolean"],
        description: "Ambang batas pembanding (angka, teks, atau boolean). Kosongkan untuk cadangan.",
      },
      text: { type: "string", minLength: 1, description: "Teks hasil." },
      status: {
        enum: [...STATUS_LEVELS],
        description: `Warna status: ${STATUS_LEVELS.join(", ")}.`,
      },
    },
  },
};

const SERIES_SCHEMA: JsonSchema = {
  type: "array",
  description: "Daftar seri chart (1-2 item) untuk ditampilkan sebagai overlay.",
  minItems: 1,
  maxItems: 2,
  uniqueItems: true,
  items: {
    type: "object",
    additionalProperties: false,
    required: ["bind"],
    properties: {
      bind: {
        type: "string",
        pattern: BINDING_PATTERN,
        description: PROP_DESCRIPTIONS["bind"],
      },
      label: {
        type: "string",
        minLength: 1,
        description: PROP_DESCRIPTIONS["label"],
      },
    },
  },
};

const COLUMNS_SCHEMA: JsonSchema = {
  type: "array",
  description: "Daftar kolom tabel (minimal 1) dengan key eksplisit.",
  minItems: 1,
  items: {
    type: "object",
    additionalProperties: false,
    required: ["key"],
    properties: {
      key: {
        type: "string",
        pattern: COLUMN_KEY_PATTERN,
        description: PROP_DESCRIPTIONS["key"],
      },
      label: {
        type: "string",
        minLength: 1,
        description: PROP_DESCRIPTIONS["label"],
      },
      align: {
        enum: ["left", "right", "center"],
        description: PROP_DESCRIPTIONS["align"],
      },
      decimals: {
        type: "integer",
        minimum: 0,
        maximum: 20,
        description: PROP_DESCRIPTIONS["decimals"],
      },
    },
  },
};

function propSchema(key: string, propType: string): JsonSchema {
  const type = propType === "scalar" ? ["string", "number", "boolean"] : propType;
  const schema: JsonSchema = { type };
  if (PROP_DESCRIPTIONS[key] !== undefined) {
    schema["description"] = PROP_DESCRIPTIONS[key];
  }
  return schema;
}

function buildWidgetSchema(type: WidgetType): JsonSchema {
  const spec = WIDGET_SPECS[type];
  const properties: JsonSchema = {
    type: {
      const: type,
      description: `Widget ${type}: ${WIDGET_DESCRIPTIONS[type]}`,
    },
    title: { type: "string", description: "Judul widget (opsional)." },
    cols: {
      type: "integer",
      minimum: 1,
      maximum: 12,
      default: spec.cols ?? 3,
      description: "Lebar widget dalam kolom grid (1-12).",
    },
    rows: {
      type: "integer",
      minimum: 1,
      maximum: 6,
      default: spec.rows ?? 1,
      description: "Tinggi widget dalam baris grid (1-6).",
    },
  };
  const required: string[] = ["type"];

  if (spec.bind !== "none") {
    properties["bind"] = {
      type: "string",
      pattern: BINDING_PATTERN,
      description: PROP_DESCRIPTIONS["bind"],
    };
    if (spec.bind === "required" && type !== "chart") required.push("bind");
  }

  if (type === "chart") {
    properties["series"] = SERIES_SCHEMA;
  }

  if (type === "table") {
    properties["columns"] = COLUMNS_SCHEMA;
    required.push("columns");
  }

  for (const [key, propType] of Object.entries(spec.props)) {
    properties[key] = propSchema(key, propType);
  }

  if (type === "table") {
    properties["limit"] = {
      type: "integer",
      minimum: 1,
      maximum: 1000,
      default: 100,
      description: PROP_DESCRIPTIONS["limit"],
    };
  }

  const allOf: JsonSchema[] = [];
  if (spec.conditions !== false) {
    properties["state"] = STATE_SCHEMA;
    properties["steps"] = STEPS_SCHEMA;
    allOf.push({ not: { required: ["state", "steps"] } });
  }
  if (type === "chart") {
    allOf.push({
      oneOf: [{ required: ["bind"] }, { required: ["series"] }],
    });
    allOf.push({
      if: {
        properties: { series: { type: "array", minItems: 2 } },
        required: ["series"],
      },
      then: {
        not: { anyOf: [{ required: ["state"] }, { required: ["steps"] }] },
      },
    });
  }

  const schema: JsonSchema = {
    type: "object",
    description: WIDGET_DESCRIPTIONS[type],
    additionalProperties: false,
    required,
    properties,
  };
  if (allOf.length > 0) schema["allOf"] = allOf;
  return schema;
}

/** Bangun JSON Schema draft-07 untuk file `*.maera` dari spesifikasi core. */
export function generateSchema(): JsonSchema {
  const sourceSchemas = (Object.keys(SOURCE_SPECS) as SourceType[]).map(
    buildSourceSchema,
  );
  return {
    $schema: DRAFT_07,
    $id: SCHEMA_ID,
    title: "Maera Dashboard",
    description:
      "Skema untuk file *.maera: satu file mendefinisikan satu dashboard IoT deklaratif.",
    type: "object",
    additionalProperties: false,
    required: ["app", "sources", "widgets"],
    properties: {
      app: buildAppSchema(),
      sources: {
        type: "object",
        description: "Peta nama source -> definisi source.",
        additionalProperties: { oneOf: sourceSchemas },
      },
      widgets: {
        type: "array",
        description: "Daftar widget yang ditampilkan pada grid.",
        items: { oneOf: WIDGET_TYPES.map(buildWidgetSchema) },
      },
    },
  };
}
