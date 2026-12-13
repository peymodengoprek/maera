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

const r2 = (n: number): number => Math.round(n * 100) / 100;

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