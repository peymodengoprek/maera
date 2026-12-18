import { evaluate, type Outcome, type Store, type WidgetNode } from "@maera-js/core";
import { el, svg } from "./dom.js";
import { EMPTY, chartPath, formatValue } from "./format.js";

export interface WidgetContext {
  doc: Document;
  node: WidgetNode;
  /** Kartu pembungkus widget (menerima atribut `data-status`) */
  card: HTMLElement;
  /** Elemen kosong tempat widget menggambar isinya */
  body: HTMLElement;
  store: Store;
}

/** Renderer menggambar ke `ctx.body`; boleh mengembalikan fungsi pembersih. */
export type WidgetRenderer = (ctx: WidgetContext) => void | (() => void);

const registry = new Map<string, WidgetRenderer>();

/** Daftarkan (atau ganti) renderer untuk sebuah tipe widget. */
export function registerWidget(type: string, renderer: WidgetRenderer): void {
  registry.set(type, renderer);
}

export function getRenderer(type: string): WidgetRenderer | undefined {
  return registry.get(type);
}

/** Panggil `apply` dengan nilai binding sekarang, lalu setiap kali nilainya berubah. */
function follow(ctx: WidgetContext, apply: (value: unknown) => void): () => void {
  const b = ctx.node.bind;
  if (!b) return () => {};
  apply(ctx.store.getBinding(b));
  return ctx.store.subBinding(b, apply);
}

/** Hasil `state:`/`steps:` untuk nilai ini (undefined jika widget tidak punya kondisi atau tidak ada yang cocok). */
function outcomeOf(ctx: WidgetContext, v: unknown): Outcome | undefined {
  return ctx.node.conditional ? evaluate(ctx.node.conditional, v) : undefined;
}

/** `status` mewarnai kartu lewat `data-status` (CSS: --m-status); `text` ditulis ke `caption`. */
function applyOutcome(ctx: WidgetContext, out: Outcome | undefined, caption?: HTMLElement): void {
  if (out?.status) ctx.card.dataset["status"] = out.status;
  else delete ctx.card.dataset["status"];
  if (caption) caption.textContent = out?.text ?? "";
}

const num = (v: unknown, fallback: number): number => (typeof v === "number" ? v : fallback);

/** Satuan: `unit` pada widget, jika tidak ada pakai `unit` dari data source. */
function unitOf(ctx: WidgetContext): string {
  const own = ctx.node.props["unit"];
  if (typeof own === "string") return own;
  const fromSource = ctx.node.bind ? ctx.store.get(ctx.node.bind.s)?.["unit"] : undefined;
  return typeof fromSource === "string" ? fromSource : "";
}

registerWidget("stat", (ctx) => {
  const { doc, body, node } = ctx;
  const wrap = el(doc, "div", "maera-stat");
  const value = el(doc, "span", "maera-stat-value");
  const unit = el(doc, "span", "maera-stat-unit");
  const caption = el(doc, "div", "maera-caption");
  wrap.append(value, unit);
  body.append(wrap, caption);
  const decimals = typeof node.props["decimals"] === "number" ? node.props["decimals"] : undefined;
  const defaultValue = typeof node.props["default_value"] === "string" ? node.props["default_value"] : undefined;

  return follow(ctx, (v) => {
    const empty = v === undefined || v === null;
    value.textContent = empty && defaultValue !== undefined ? defaultValue : formatValue(v, decimals);
    unit.textContent = empty ? "" : unitOf(ctx);
  });
});

registerWidget("chart", (ctx) => {
  const { doc, body, node, store } = ctx;
  const b = node.bind;
  if (!b) return;

  const rawPoints = node.props["points"];
  const requestedPoints = typeof rawPoints === "number" && Number.isFinite(rawPoints) ? Math.trunc(rawPoints) : 60;
  const capacity = Math.max(2, Math.min(1000, requestedPoints));
  const min = typeof node.props["min"] === "number" ? node.props["min"] : undefined;
  const max = typeof node.props["max"] === "number" ? node.props["max"] : undefined;
  const W = 300;
  const H = 100;

  const root = svg(doc, "svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", class: "maera-chart-svg", role: "img" });
  for (const y of [25, 50, 75]) root.append(svg(doc, "line", { x1: 0, x2: W, y1: y, y2: y, class: "maera-chart-grid" }));
  const area = svg(doc, "path", { class: "maera-chart-area" });
  const line = svg(doc, "path", { class: "maera-chart-line" });
  const point = svg(doc, "circle", { cx: W / 2, cy: H / 2, r: 3, class: "maera-chart-point" });
  point.dataset["visible"] = "false";
  root.append(area, line, point);

  const meta = el(doc, "div", "maera-chart-meta");
  const now = el(doc, "span", "maera-chart-now");
  const range = el(doc, "span", "maera-chart-range");
  meta.append(now, range);
  const chartBody = el(doc, "div", "maera-chart-body");
  chartBody.append(root);
  body.append(chartBody, meta);

  const redraw = () => {
    const values = store
      .historyOf(b, capacity)
      .map((e) => e.v)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const g = chartPath(values, capacity, { min, max, width: W, height: H, pad: 4 });
    line.setAttribute("d", g?.line ?? "");
    area.setAttribute("d", g?.area ?? "");
    point.dataset["visible"] = values.length === 1 ? "true" : "false";

    let lo = values[0];
    let hi = values[0];
    for (let i = 1; i < values.length; i += 1) {
      const value = values[i]!;
      if (value < lo!) lo = value;
      if (value > hi!) hi = value;
    }

    const last = values[values.length - 1];
    now.textContent = last === undefined ? EMPTY : `${formatValue(last)} ${unitOf(ctx)}`.trim();
    range.textContent = values.length ? `min ${formatValue(lo)} · maks ${formatValue(hi)}` : "";
    root.setAttribute("aria-label", `${node.title ?? "Grafik"}: ${now.textContent}`);
  };

  redraw();
  // Chart perlu semua emisi (riwayat bertambah walau nilainya sama), jadi pakai sub, bukan subBinding.
  return store.sub(b.s, redraw);
});
