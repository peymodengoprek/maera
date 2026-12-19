/** Fungsi murni (tanpa DOM) untuk memformat nilai widget. */

export const EMPTY = "—";

/** Format nilai untuk ditampilkan. `decimals` memaksa jumlah desimal; tanpa itu dibulatkan maksimal 2 desimal. */
export function formatValue(v: unknown, decimals?: number): string {
  if (v === undefined || v === null) return EMPTY;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return EMPTY;
    if (decimals === undefined) return String(Math.round(v * 100) / 100);
    const digits = Math.max(0, Math.min(20, Math.trunc(decimals)));
    return v.toFixed(digits);
  }
  return String(v);
}

export interface ChartOptions {
  /** Batas sumbu Y; default mengikuti data */
  min?: number | undefined;
  max?: number | undefined;
  width?: number;
  height?: number;
  /** Ruang atas/bawah agar garis tidak menempel tepi */
  pad?: number;
}

export interface ChartGeometry {
  /** Atribut `d` untuk garis */
  line: string;
  /** Atribut `d` untuk area di bawah garis */
  area: string;
}

export interface TimePoint {
  t: number;
  v: number;
}

export interface Domain {
  lo: number;
  hi: number;
}

export interface SeriesPathOptions {
  width?: number;
  height?: number;
  pad?: number;
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
  min?: number | undefined;
  max?: number | undefined;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

const normZero = (n: number): number => (Object.is(n, -0) ? 0 : n);

const timeOf = (value: number | { t: number }): number =>
  typeof value === "number" ? value : value.t;

/** Format epoch ms menjadi jam lokal `HH:MM:SS`. */
export function formatTime(t: number): string {
  if (!Number.isFinite(t)) return EMPTY;
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return EMPTY;
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

/** Rentang waktu dari daftar timestamp atau titik `{ t, v }`. */
export function timeDomain(times: readonly (number | { t: number })[]): Domain {
  let lo = Infinity;
  let hi = -Infinity;
  for (const item of times) {
    const t = timeOf(item);
    if (!Number.isFinite(t)) continue;
    if (t < lo) lo = t;
    if (t > hi) hi = t;
  }
  if (lo === Infinity || hi === -Infinity) return { lo: 0, hi: 0 };
  return { lo, hi };
}

/** `count` tick nilai linear dari `lo` sampai `hi`; domain datar diperluas agar tidak nol. */
export function valueTicks(lo: number, hi: number, count = 3): number[] {
  const n = Number.isFinite(count) ? Math.max(1, Math.trunc(count)) : 3;
  let a = Number.isFinite(lo) ? lo : 0;
  let b = Number.isFinite(hi) ? hi : a + 1;
  if (b < a) [a, b] = [b, a];
  if (a === b) {
    a -= 1;
    b += 1;
  }
  if (n === 1) return [normZero(a)];
  const out: number[] = [];
  for (let i = 0; i < n; i += 1) {
    out.push(normZero(a + ((b - a) * i) / (n - 1)));
  }
  return out;
}

export interface NiceTicksOptions {
  /** Bulatkan langkah ke kelipatan ini (mis. `5` untuk persen). */
  multipleOf?: number;
}

/**
 * Tick nilai "rapi" (kelipatan 1/2/5 x 10^n) yang mencakup [lo, hi].
 * Batas domain ikut dibulatkan ke kelipatan step agar tick pertama/terakhir
 * jatuh tepat di tepi plot. `multipleOf` memaksa langkah (dan karena itu tick)
 * menjadi kelipatan tertentu.
 */
export function niceTicks(
  lo: number,
  hi: number,
  count = 6,
  opts: NiceTicksOptions = {},
): { lo: number; hi: number; ticks: number[] } {
  let a = Number.isFinite(lo) ? lo : 0;
  let b = Number.isFinite(hi) ? hi : a + 1;
  if (b < a) [a, b] = [b, a];
  if (a === b) {
    a -= 1;
    b += 1;
  }
  const target = Math.max(2, Math.trunc(count));
  const raw = (b - a) / (target - 1);
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const norm = raw / mag;
  let step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const multiple = opts.multipleOf;
  if (typeof multiple === "number" && Number.isFinite(multiple) && multiple > 0) {
    step = Math.max(multiple, Math.ceil(step / multiple - 1e-9) * multiple);
  }
  const start = Math.floor(a / step) * step;
  const end = Math.ceil(b / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 1e6; v += step) {
    ticks.push(normZero(Math.round(v * 1e6) / 1e6));
  }
  return { lo: normZero(start), hi: normZero(end), ticks };
}

export interface ChartDomainOptions {
  min?: number | undefined;
  max?: number | undefined;
}

/**
 * Domain nilai chart: `min`/`max` widget bila keduanya diisi, selain itu
 * rentang data. Dihitung dari semua seri agar hide/show tidak mengubah skala.
 */
export function chartDomain(
  points: readonly TimePoint[],
  opts: ChartDomainOptions = {},
): Domain {
  const { min, max } = opts;
  if (min !== undefined && max !== undefined) return { lo: min, hi: max };
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    if (!Number.isFinite(p.v)) continue;
    if (p.v < lo) lo = p.v;
    if (p.v > hi) hi = p.v;
  }
  if (lo === Infinity) return { lo: 0, hi: 1 };
  return { lo, hi };
}

/**
 * Jumlah tick sumbu X yang aman: dibatasi rentang waktu (satu tick per detik),
 * lebar plot (label `HH:MM:SS` butuh ~70px), dan maksimum elemen tick.
 */
export function xTickCount(
  spanMs: number,
  plotWidthPx: number,
  maxTicks = 5,
): number {
  const span = Number.isFinite(spanMs) ? Math.max(0, spanMs) : 0;
  const width = Number.isFinite(plotWidthPx) ? Math.max(0, plotWidthPx) : 0;
  const cap = Number.isFinite(maxTicks) ? Math.max(2, Math.trunc(maxTicks)) : 5;
  if (span <= 0) return 1;
  const byTime = Math.floor(span / 1000) + 1;
  const byWidth = Math.max(2, Math.floor(width / 70));
  return Math.max(1, Math.min(cap, byTime, byWidth));
}

/** Indeks timestamp terdekat dari `t`; `-1` bila daftar kosong atau `t` tidak valid. */export function nearestIndex(
  times: readonly (number | { t: number })[],
  t: number,
): number {
  if (!Number.isFinite(t)) return -1;
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; i < times.length; i += 1) {
    const value = timeOf(times[i]!);
    if (!Number.isFinite(value)) continue;
    const dist = Math.abs(value - t);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  return best;
}

/** Nilai seri pada waktu `t` (interpolasi linear); `null` bila `t` sebelum titik pertama. */
export function valueAt(points: readonly TimePoint[], t: number): number | null {
  if (points.length === 0 || !Number.isFinite(t)) return null;
  const first = points[0]!;
  if (t < first.t) return null;
  const last = points[points.length - 1]!;
  if (t >= last.t) return last.v;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    if (t < a.t) continue;
    if (t <= b.t) {
      const span = b.t - a.t;
      if (span <= 0) return b.v;
      return a.v + ((b.v - a.v) * (t - a.t)) / span;
    }
  }
  return last.v;
}

/** Path SVG berbasis waktu untuk satu seri; mengembalikan `null` bila titik valid < 2. */
export function seriesPath(
  points: readonly TimePoint[],
  domain: Domain,
  opts: SeriesPathOptions = {},
): ChartGeometry | null {
  const valid = points.filter(
    (p) => Number.isFinite(p.t) && Number.isFinite(p.v),
  );
  if (valid.length < 2) return null;

  const width = Number.isFinite(opts.width) ? opts.width! : 300;
  const height = Number.isFinite(opts.height) ? opts.height! : 100;
  const pad = Number.isFinite(opts.pad) ? opts.pad! : 4;
  const left = opts.left ?? pad;
  const right = opts.right ?? pad;
  const top = opts.top ?? pad;
  const bottom = opts.bottom ?? pad;
  const plotLeft = left;
  const plotRight = Math.max(left, width - right);
  const plotTop = top;
  const plotBottom = Math.max(top, height - bottom);

  let tlo = Number.isFinite(domain?.lo) ? domain.lo : valid[0]!.t;
  let thi = Number.isFinite(domain?.hi) ? domain.hi : valid[0]!.t;
  if (thi < tlo) [tlo, thi] = [thi, tlo];
  const tSpan = thi - tlo;

  let dataLo = valid[0]!.v;
  let dataHi = valid[0]!.v;
  for (const p of valid) {
    if (p.v < dataLo) dataLo = p.v;
    if (p.v > dataHi) dataHi = p.v;
  }
  let vlo = Number.isFinite(opts.min) ? opts.min! : dataLo;
  let vhi = Number.isFinite(opts.max) ? opts.max! : dataHi;
  if (vhi < vlo) [vlo, vhi] = [vhi, vlo];
  if (vhi === vlo) {
    vlo -= 1;
    vhi += 1;
  }
  const vSpan = vhi - vlo;

  const pts = valid.map((p) => {
    const tx = tSpan > 0 ? (p.t - tlo) / tSpan : 1;
    const clampedX = Math.min(1, Math.max(0, tx));
    const x = r2(plotLeft + clampedX * (plotRight - plotLeft));
    const ty = Math.min(1, Math.max(0, (p.v - vlo) / vSpan));
    const y = r2(plotTop + (1 - ty) * (plotBottom - plotTop));
    return { x, y };
  });
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  return {
    line,
    area: `${line} L${last.x},${r2(plotBottom)} L${first.x},${r2(plotBottom)} Z`,
  };
}

/**
 * Hitung path SVG dari deret nilai. Data baru masuk dari kanan; jika data belum
 * penuh (`values.length < capacity`), sisi kiri dibiarkan kosong. Butuh ≥ 2 nilai.
 */
export function chartPath(values: number[], capacity: number, opts: ChartOptions = {}): ChartGeometry | null {
  const n = values.length;
  if (n < 2) return null;
  const { width = 300, height = 100, pad = 4 } = opts;
  const cap = Math.max(capacity, n);

  let dataLo = values[0]!;
  let dataHi = values[0]!;
  for (let i = 1; i < n; i += 1) {
    const v = values[i]!;
    if (v < dataLo) dataLo = v;
    if (v > dataHi) dataHi = v;
  }

  let lo = opts.min ?? dataLo;
  let hi = opts.max ?? dataHi;
  if (hi <= lo) {
    lo -= 1;
    hi += 1;
  }

  const pts = values.map((v, i) => {
    const x = r2(((cap - n + i) / (cap - 1)) * width);
    const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
    const y = r2(pad + (1 - t) * (height - 2 * pad));
    return { x, y };
  });
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  return { line, area: `${line} L${last.x},${height} L${first.x},${height} Z` };
}