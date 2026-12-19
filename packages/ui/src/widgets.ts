import {
  evaluate,
  readPath,
  type ColumnNode,
  type Outcome,
  type SeriesNode,
  type Store,
  type WidgetNode,
} from "@maera-js/core";
import { el, svg } from "./dom.js";
import {
  EMPTY,
  formatTime,
  formatValue,
  chartDomain,
  niceTicks,
  seriesPath,
  timeDomain,
  valueAt,
  valueTicks,
  xTickCount,
  type Domain,
  type TimePoint,
} from "./format.js";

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

/** Penomoran unik per instance chart agar id gradasi tidak bentrok antar chart. */
let chartSequence = 0;

registerWidget("chart", (ctx) => {
  const { doc, body, node, store } = ctx;
  const seriesNodes: SeriesNode[] =
    node.series && node.series.length > 0
      ? node.series.slice(0, 2)
      : node.bind
        ? [{ bind: node.bind }]
        : [];
  if (seriesNodes.length === 0) return;

  const chartId = ++chartSequence;
  const rawPoints = node.props["points"];
  const requestedPoints =
    typeof rawPoints === "number" && Number.isFinite(rawPoints)
      ? Math.trunc(rawPoints)
      : 60;
  const capacity = Math.max(2, Math.min(1000, requestedPoints));
  const minProp =
    typeof node.props["min"] === "number" ? node.props["min"] : undefined;
  const maxProp =
    typeof node.props["max"] === "number" ? node.props["max"] : undefined;
  const decimals =
    typeof node.props["decimals"] === "number" ? node.props["decimals"] : 1;
  const fmt = (v: unknown): string => formatValue(v, decimals);
  const W = 300;
  const H = 100;
  const MARGIN = { left: 44, right: 8, top: 8, bottom: 18 };
  const currentUnit = (): string => {
    const own = node.props["unit"];
    if (typeof own === "string") return own;
    const first = seriesNodes[0]?.bind ?? node.bind;
    const fromSource = first ? store.get(first.s)?.["unit"] : undefined;
    return typeof fromSource === "string" ? fromSource : "";
  };
  const unitLabel = (): string => {
    const unit = currentUnit();
    const own = node.props["y_label"];
    const title = typeof own === "string" ? own.trim() : "";
    if (title === "") return unit;
    return unit ? `${title} (${unit})` : title;
  };
  const isSingleSeries = seriesNodes.length === 1;
  const humanize = (name: string): string =>
    name
      .split(/[_-]+/)
      .filter((part) => part.length > 0)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  const labelOf = (s: SeriesNode): string => {
    if (s.label !== undefined) return s.label;
    if (isSingleSeries) {
      const own = node.props["y_label"];
      const title = typeof own === "string" ? own.trim() : "";
      if (title !== "") return title;
      return humanize(s.bind.s);
    }
    return `${s.bind.s}.${s.bind.p.join(".")}`;
  };

  const chartBody = el(doc, "div", "maera-chart-body");
  const root = svg(doc, "svg", {
    viewBox: `0 0 ${W} ${H}`,
    preserveAspectRatio: "none",
    class: "maera-chart-svg",
    role: "img",
  });
  const defs = svg(doc, "defs");
  const gridGroup = svg(doc, "g", { class: "maera-chart-grid-group" });
  const crosshair = svg(doc, "line", {
    x1: 0,
    x2: 0,
    y1: MARGIN.top,
    y2: H - MARGIN.bottom,
    class: "maera-chart-crosshair",
  });
  crosshair.dataset["visible"] = "false";
  root.append(defs, gridGroup, crosshair);

  const yAxis = el(doc, "div", "maera-chart-yaxis");
  const yUnit = el(doc, "span", "maera-chart-y-unit", unitLabel());

  const xAxis = el(doc, "div", "maera-chart-xaxis");
  const xTicks = Array.from({ length: 5 }, () =>
    el(doc, "span", "maera-chart-x-tick"),
  );
  xAxis.append(...xTicks);

  const legend = el(doc, "div", "maera-chart-legend");

  interface SeriesView {
    node: SeriesNode;
    label: string;
    index: number;
    area: SVGPathElement;
    line: SVGPathElement;
    point: SVGCircleElement;
    endpoint: SVGCircleElement;
    hoverPoint: SVGCircleElement;
    legendItem: HTMLButtonElement;
    legendLabel: HTMLElement;
    legendValue: HTMLElement;
    tipRow: HTMLElement;
    tipValue: HTMLElement;
  }

  const views: SeriesView[] = seriesNodes.map((series, index) => {
    const gradientId = `maera-chart-grad-${chartId}-${index + 1}`;
    const gradient = svg(doc, "linearGradient", {
      id: gradientId,
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 1,
      class: `maera-chart-grad maera-chart-grad-${index + 1}`,
    });
    gradient.append(
      svg(doc, "stop", { offset: "0%", class: "maera-chart-grad-stop" }),
      svg(doc, "stop", { offset: "100%", class: "maera-chart-grad-stop-end" }),
    );
    defs.append(gradient);

    const area = svg(doc, "path", { class: "maera-chart-area" });
    area.setAttribute("fill", `url(#${gradientId})`);
    const line = svg(doc, "path", { class: "maera-chart-line" });
    const point = svg(doc, "circle", {
      cx: 0,
      cy: 0,
      r: 3,
      class: "maera-chart-point",
    });
    area.dataset["series"] = String(index + 1);
    line.dataset["series"] = String(index + 1);
    point.dataset["series"] = String(index + 1);
    point.dataset["visible"] = "false";
    const endpoint = svg(doc, "circle", { cx: 0, cy: 0, r: 2.5, class: "maera-chart-endpoint" });
    endpoint.dataset["series"] = String(index + 1);
    endpoint.dataset["visible"] = "false";
    const hoverPoint = svg(doc, "circle", { cx: 0, cy: 0, r: 3.5, class: "maera-chart-hover-point" });
    hoverPoint.dataset["series"] = String(index + 1);
    hoverPoint.dataset["visible"] = "false";
    root.append(area, line, point, endpoint, hoverPoint);

    const legendLabel = el(doc, "span", "maera-chart-legend-label", labelOf(series));
    const legendValue = el(doc, "span", "maera-chart-legend-value");
    const legendItem = el(doc, "button", "maera-chart-legend-item");
    legendItem.type = "button";
    legendItem.dataset["series"] = String(index + 1);
    legendItem.dataset["active"] = "true";
    legendItem.setAttribute("aria-pressed", "true");
    legendItem.append(
      el(doc, "span", "maera-chart-legend-dot"),
      legendLabel,
      legendValue,
    );
    legend.append(legendItem);

    const tipRow = el(doc, "div", "maera-chart-tooltip-row");
    tipRow.dataset["series"] = String(index + 1);
    tipRow.dataset["active"] = "true";
    const tipDot = el(doc, "span", "maera-chart-tooltip-dot");
    const tipLabel = el(doc, "span", "maera-chart-tooltip-label", labelOf(series));
    const tipValue = el(doc, "span", "maera-chart-tooltip-value");
    tipRow.append(tipDot, tipLabel, tipValue);

    return {
      node: series,
      label: labelOf(series),
      index,
      area,
      line,
      point,
      endpoint,
      hoverPoint,
      legendItem,
      legendLabel,
      legendValue,
      tipRow,
      tipValue,
    };
  });

  chartBody.append(root, yAxis, xAxis, yUnit);

  const controls = el(doc, "div", "maera-chart-controls");
  controls.append(legend);

  const tooltip = el(doc, "div", "maera-chart-tooltip");
  tooltip.dataset["visible"] = "false";
  const tipTime = el(doc, "div", "maera-chart-tooltip-time");
  tooltip.append(tipTime, ...views.map((v) => v.tipRow));
  chartBody.append(tooltip);

  body.append(chartBody, controls);

  const seriesData: TimePoint[][] = views.map(() => []);
  const active: boolean[] = views.map(() => true);
  let timeDomainState: Domain = { lo: 0, hi: 0 };
  let valueDomainState: Domain = { lo: 0, hi: 1 };
  let targetTicks: number[] = [];

  const hasActiveData = (): boolean =>
    seriesData.some((points, i) => active[i] && points.length > 0);

  const valueDomainOf = (): Domain =>
    chartDomain(seriesData.flat(), { min: minProp, max: maxProp });

  const computeTargets = (): { domain: Domain; ticks: number[] } => {
    timeDomainState = timeDomain(seriesData.flat());
    const d = valueDomainOf();
    const nice = niceTicks(d.lo, d.hi, 6, { multipleOf: 5 });
    return { domain: { lo: nice.lo, hi: nice.hi }, ticks: nice.ticks };
  };

  const project = (p: TimePoint): { x: number; y: number } => {
    const td = timeDomainState;
    const vd = valueDomainState;
    const plotLeft = MARGIN.left;
    const plotRight = W - MARGIN.right;
    const plotTop = MARGIN.top;
    const plotBottom = H - MARGIN.bottom;
    const tSpan = td.hi - td.lo;
    const tx = tSpan > 0 ? (p.t - td.lo) / tSpan : 1;
    const x = plotLeft + Math.min(1, Math.max(0, tx)) * (plotRight - plotLeft);
    const vSpan = vd.hi - vd.lo;
    const ty = vSpan > 0 ? (p.v - vd.lo) / vSpan : 0;
    const y = plotTop + (1 - Math.min(1, Math.max(0, ty))) * (plotBottom - plotTop);
    return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
  };

  const extendTo = (points: TimePoint[], hi: number): TimePoint[] => {
    const last = points[points.length - 1];
    if (!last || !(last.t < hi)) return points;
    return [...points, { t: hi, v: last.v }];
  };

  const hideTooltip = (): void => {
    tooltip.dataset["visible"] = "false";
    crosshair.dataset["visible"] = "false";
    views.forEach((view) => {
      view.hoverPoint.dataset["visible"] = "false";
    });
  };

  const render = (updateLabels: boolean): void => {
    const vd = valueDomainState;
    const ticks = targetTicks;
    const anyActive = active.some(Boolean);

    if (!anyActive) {
      gridGroup.replaceChildren();
      yAxis.replaceChildren();
      yAxis.dataset["visible"] = "false";
      yUnit.dataset["visible"] = "false";
      xTicks.forEach((tick) => {
        tick.textContent = "";
        tick.dataset["visible"] = "false";
      });
      hideTooltip();
    } else {
      yAxis.dataset["visible"] = "true";
      yUnit.dataset["visible"] = "true";
      gridGroup.replaceChildren(
        ...ticks.map((t) => {
          const y = project({ t: timeDomainState.lo, v: t }).y;
          return svg(doc, "line", {
            x1: MARGIN.left,
            x2: W - MARGIN.right,
            y1: y,
            y2: y,
            class: "maera-chart-grid",
          });
        }),
      );

      yUnit.textContent = unitLabel();

      if (updateLabels) {
        yAxis.replaceChildren(
          ...[...ticks].reverse().map((t) =>
            el(doc, "span", "maera-chart-y-tick", formatValue(t)),
          ),
        );

        if (hasActiveData()) {
          const td = timeDomainState;
          const span = td.hi - td.lo;
          const plotWidthPx =
            (chartBody.clientWidth || W) * ((W - MARGIN.left - MARGIN.right) / W);
          const count = xTickCount(span, plotWidthPx, xTicks.length);
          xTicks.forEach((tick, i) => {
            if (i >= count) {
              tick.textContent = "";
              tick.dataset["visible"] = "false";
              return;
            }
            const t = count === 1 ? td.lo : td.lo + (span * i) / (count - 1);
            tick.dataset["visible"] = "true";
            tick.textContent = formatTime(t);
            tick.title = new Date(t).toLocaleString();
          });
        } else {
          xTicks.forEach((tick) => {
            tick.textContent = "";
            tick.dataset["visible"] = "false";
          });
        }
      }
    }

    const values: string[] = [];
    views.forEach((view, i) => {
      const points = extendTo(seriesData[i]!, timeDomainState.hi);
      const g = seriesPath(points, timeDomainState, {
        width: W,
        height: H,
        left: MARGIN.left,
        right: MARGIN.right,
        top: MARGIN.top,
        bottom: MARGIN.bottom,
        min: vd.lo,
        max: vd.hi,
      });
      view.line.setAttribute("d", g?.line ?? "");
      view.area.setAttribute("d", g?.area ?? "");
      const single = points.length === 1;
      view.point.dataset["visible"] = single ? "true" : "false";
      if (single) {
        const pos = project(points[0]!);
        view.point.setAttribute("cx", String(pos.x));
        view.point.setAttribute("cy", String(pos.y));
      }

      const lastPoint = points[points.length - 1];
      if (lastPoint) {
        const pos = project(lastPoint);
        view.endpoint.dataset["visible"] = "true";
        view.endpoint.setAttribute("cx", String(pos.x));
        view.endpoint.setAttribute("cy", String(pos.y));
      } else {
        view.endpoint.dataset["visible"] = "false";
      }

      const latest = lastPoint?.v;
      const unit = currentUnit();
      const text =
        latest === undefined
          ? EMPTY
          : `${fmt(latest)}${unit ? ` ${unit}` : ""}`;
      view.legendValue.textContent = text;
      if (active[i]) values.push(`${view.label} ${text}`);
    });

    root.setAttribute(
      "aria-label",
      `${node.title ?? "Grafik"}: ${values.join(" · ")}`,
    );
  };

  const win = doc.defaultView;
  const requestFrame = (cb: FrameRequestCallback): number => {
    if (win?.requestAnimationFrame) return win.requestAnimationFrame(cb);
    return Number(setTimeout(() => cb(Date.now()), 16));
  };
  const cancelFrame = (id: number): void => {
    if (win?.cancelAnimationFrame) win.cancelAnimationFrame(id);
    else clearTimeout(id);
  };
  const reducedMotion =
    win?.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const TWEEN_MS = 220;
  let tweenFrame: number | null = null;
  let tweenStart = 0;
  let tweenFrom: Domain = { lo: 0, hi: 1 };
  let tweenTo: Domain = { lo: 0, hi: 1 };

  const cancelTween = (): void => {
    if (tweenFrame !== null) {
      cancelFrame(tweenFrame);
      tweenFrame = null;
    }
  };

  const animateTo = (domain: Domain, ticks: number[]): void => {
    cancelTween();
    targetTicks = ticks;
    const from = { ...valueDomainState };
    if (reducedMotion || (from.lo === domain.lo && from.hi === domain.hi)) {
      valueDomainState = { ...domain };
      render(true);
      return;
    }
    tweenFrom = from;
    tweenTo = { ...domain };
    tweenStart = Date.now();
    const frame = (): void => {
      const p = Math.min(1, (Date.now() - tweenStart) / TWEEN_MS);
      const eased = 1 - (1 - p) ** 3;
      valueDomainState = {
        lo: tweenFrom.lo + (tweenTo.lo - tweenFrom.lo) * eased,
        hi: tweenFrom.hi + (tweenTo.hi - tweenFrom.hi) * eased,
      };
      render(false);
      if (p < 1) {
        tweenFrame = requestFrame(frame);
      } else {
        tweenFrame = null;
        valueDomainState = { ...tweenTo };
        render(true);
      }
    };
    tweenFrame = requestFrame(frame);
  };

  const syncActive = (): void => {
    views.forEach((view, i) => {
      const flag = String(active[i]);
      view.line.dataset["active"] = flag;
      view.area.dataset["active"] = flag;
      view.point.dataset["active"] = flag;
      view.endpoint.dataset["active"] = flag;
      view.hoverPoint.dataset["active"] = flag;
      view.tipRow.dataset["active"] = flag;
      view.legendItem.dataset["active"] = flag;
      view.legendItem.setAttribute("aria-pressed", flag);
    });
  };

  const toggleSeries = (index: number): void => {
    active[index] = !active[index];
    syncActive();
    hideTooltip();
    const target = computeTargets();
    animateTo(target.domain, target.ticks);
  };

  const clickHandlers: Array<[HTMLElement, () => void]> = [];
  views.forEach((view, i) => {
    const handler = () => toggleSeries(i);
    view.legendItem.addEventListener("click", handler);
    clickHandlers.push([view.legendItem, handler]);
  });

  const refresh = (): void => {
    cancelTween();
    views.forEach((view, i) => {
      const raw = store.historyOf(view.node.bind, capacity);
      const points: TimePoint[] = [];
      for (const e of raw) {
        if (typeof e.v === "number" && Number.isFinite(e.v) && Number.isFinite(e.t)) {
          points.push({ t: e.t, v: e.v });
        }
      }
      seriesData[i] = points;
    });

    const target = computeTargets();
    targetTicks = target.ticks;
    valueDomainState = target.domain;
    render(true);
  };

  const pointerMove = (event: Event) => {
    const ev = event as PointerEvent;
    const rect = chartBody.getBoundingClientRect();
    const width = rect.width || chartBody.clientWidth || W;
    const height = rect.height || chartBody.clientHeight || H;
    const plotLeftPx = width * (MARGIN.left / W);
    const plotRightPx = width * ((W - MARGIN.right) / W);
    const x = ev.clientX - rect.left;
    const frac =
      plotRightPx > plotLeftPx
        ? Math.min(1, Math.max(0, (x - plotLeftPx) / (plotRightPx - plotLeftPx)))
        : 0;
    const td = timeDomainState;
    const hoverT = td.lo + frac * (td.hi - td.lo);

    if (!hasActiveData()) {
      hideTooltip();
      return;
    }

    const cross = project({ t: hoverT, v: valueDomainState.lo });
    crosshair.dataset["visible"] = "true";
    crosshair.setAttribute("x1", String(cross.x));
    crosshair.setAttribute("x2", String(cross.x));

    tipTime.textContent = formatTime(hoverT);
    const unit = currentUnit();
    views.forEach((view, i) => {
      if (!active[i]) {
        view.hoverPoint.dataset["visible"] = "false";
        return;
      }
      const v = valueAt(seriesData[i]!, hoverT);
      if (v === null) {
        view.tipValue.textContent = EMPTY;
        view.hoverPoint.dataset["visible"] = "false";
      } else {
        view.tipValue.textContent = `${fmt(v)}${unit ? ` ${unit}` : ""}`;
        const pos = { x: cross.x, y: project({ t: hoverT, v }).y };
        view.hoverPoint.dataset["visible"] = "true";
        view.hoverPoint.setAttribute("cx", String(pos.x));
        view.hoverPoint.setAttribute("cy", String(pos.y));
      }
    });

    tooltip.dataset["visible"] = "true";
    const tipWidth = tooltip.offsetWidth || 120;
    const tipHeight = tooltip.offsetHeight || 48;
    const maxX = Math.max(4, width - tipWidth - 4);
    const maxY = Math.max(4, height - tipHeight - 4);
    const left = Math.min(maxX, Math.max(4, x + 10));
    const top = Math.min(maxY, Math.max(4, (ev.clientY - rect.top) - tipHeight - 8));
    tooltip.style.setProperty("--m-chart-tooltip-x", `${Math.round(left)}px`);
    tooltip.style.setProperty("--m-chart-tooltip-y", `${Math.round(top)}px`);
  };
  chartBody.addEventListener("pointermove", pointerMove);
  chartBody.addEventListener("pointerleave", hideTooltip);

  refresh();
  const unsubs: Array<() => void> = [];
  const seenSources = new Set<string>();
  for (const view of views) {
    const source = view.node.bind.s;
    if (seenSources.has(source)) continue;
    seenSources.add(source);
    // Chart perlu semua emisi (riwayat bertambah walau nilainya sama), jadi pakai sub, bukan subBinding.
    unsubs.push(store.sub(source, refresh));
  }

  return () => {
    cancelTween();
    for (const unsub of unsubs) unsub();
    for (const [element, handler] of clickHandlers) {
      element.removeEventListener("click", handler);
    }
    chartBody.removeEventListener("pointermove", pointerMove);
    chartBody.removeEventListener("pointerleave", hideTooltip);
  };
});

registerWidget("table", (ctx) => {
  const { doc, body, node } = ctx;
  const columns: ColumnNode[] = node.columns ?? [];
  const rawLimit = node.props["limit"];
  const limit =
    typeof rawLimit === "number" && Number.isInteger(rawLimit)
      ? Math.max(1, Math.min(1000, rawLimit))
      : 100;
  const emptyText =
    typeof node.props["empty"] === "string" ? node.props["empty"] : "Tidak ada data.";

  const wrap = el(doc, "div", "maera-table-wrap");
  const table = el(doc, "table", "maera-table");
  const thead = el(doc, "thead");
  const headRow = el(doc, "tr");
  for (const col of columns) {
    const th = el(doc, "th", undefined, col.label ?? col.key);
    if (col.align === "right" || col.align === "center") th.dataset["align"] = col.align;
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = el(doc, "tbody");
  table.append(thead, tbody);
  wrap.append(table);
  body.append(wrap);

  const cellText = (row: unknown, col: ColumnNode): string => {
    if (row === null || typeof row !== "object" || Array.isArray(row)) return "";
    const value = readPath(row, col.key.split("."));
    if (value === undefined || value === null) return "";
    if (typeof value === "number" && col.decimals !== undefined) {
      return formatValue(value, col.decimals);
    }
    if (typeof value === "object") {
      try {
        return JSON.stringify(value);
      } catch {
        return String(value);
      }
    }
    return String(value);
  };

  return follow(ctx, (value) => {
    tbody.replaceChildren();
    if (!Array.isArray(value)) {
      const tr = el(doc, "tr", "maera-table-empty");
      const td = el(doc, "td", undefined, emptyText);
      td.colSpan = Math.max(1, columns.length);
      tr.append(td);
      tbody.append(tr);
      return;
    }
    for (const row of value.slice(0, limit)) {
      const tr = el(doc, "tr");
      for (const col of columns) {
        const td = el(doc, "td", undefined, cellText(row, col));
        if (col.align === "right" || col.align === "center") td.dataset["align"] = col.align;
        tr.append(td);
      }
      tbody.append(tr);
    }
  });
});
