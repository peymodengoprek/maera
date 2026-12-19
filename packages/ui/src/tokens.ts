/**
 * Token desain Maera - sumber kebenaran tunggal untuk warna, jarak, radius,
 * tipografi, dan palet diagnostik.
 *
 * Nama `--m-*` adalah kontrak publik: pengguna menimpanya lewat CSS variables.
 * `token-manifest.json` mengunci daftar nama tersebut; jangan mengganti nama
 * token yang sudah ada tanpa memperbarui manifest secara sengaja.
 *
 * Token hanya dibuat untuk nilai yang benar-benar dipakai. Jangan membulatkan
 * nilai ke skala yang "rapi" - tampilan harus identik dengan baseline.
 */

/** Token tema terang (default) untuk dashboard. */
export const LIGHT_TOKENS = {
  "--m-bg": "#f4f6f8",
  "--m-surface": "#ffffff",
  "--m-border": "#e2e6ea",
  "--m-text": "#14202b",
  "--m-muted": "#667785",
  "--m-accent": "#0f9d8a",
  "--m-track": "#e6ebef",
  "--m-ok": "#15803d",
  "--m-info": "#2563eb",
  "--m-warning": "#b45309",
  "--m-danger": "#dc2626",
  "--m-chart-series-1": "#0f9d8a",
  "--m-chart-series-2": "#d97706",
  "--m-chart-axis-text": "#52616e",
  "--m-chart-tooltip-bg": "#ffffff",
  "--m-chart-tooltip-text": "#14202b",
  "--m-radius": "14px",
  "--m-row-height": "110px",
  "--m-font": 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
  "--m-space-xs": "4px",
  "--m-space-sm": "8px",
  "--m-space-md": "12px",
  "--m-space-lg": "16px",
  "--m-space-xl": "24px",
  "--m-gap": "var(--m-space-lg)",
  "--m-page-pad": "var(--m-space-xl)",
  "--m-page-pad-narrow": "var(--m-space-lg)",
  "--m-widget-pad-y": "var(--m-space-lg)",
  "--m-widget-pad-x": "18px",
  "--m-text-title": "1.5rem",
  "--m-text-label": ".8rem",
  "--m-text-caption": ".9rem",
  "--m-text-caption-sm": ".82rem",
  "--m-text-unit": "1rem",
  "--m-text-note": ".85rem",
} as const;

/** Token tema gelap - hanya nilai yang berbeda dari tema terang. */
export const DARK_TOKENS = {
  "--m-bg": "#0d141b",
  "--m-surface": "#16212b",
  "--m-border": "#243240",
  "--m-text": "#e7eef4",
  "--m-muted": "#8b9eae",
  "--m-accent": "#3ddbc0",
  "--m-track": "#243240",
  "--m-ok": "#4ade80",
  "--m-info": "#60a5fa",
  "--m-warning": "#fbbf24",
  "--m-danger": "#f87171",
  "--m-chart-series-1": "#3ddbc0",
  "--m-chart-series-2": "#fbbf24",
  "--m-chart-axis-text": "#b8c8d6",
  "--m-chart-tooltip-bg": "#16212b",
  "--m-chart-tooltip-text": "#e7eef4",
} as const;

/** Warna latar halaman di luar dashboard (html/body), per tema. */
export const PAGE_TOKENS = {
  "--m-page-bg": "#f4f6f8",
  "--m-page-bg-dark": "#0d141b",
} as const;

/**
 * Palet overlay diagnostik. Sengaja independen dari `data-theme`: nilai sama
 * di tema terang maupun gelap, dan dideklarasikan di `:root` agar terjangkau
 * overlay yang disuntikkan ke `document.body` (bukan ke dalam `.maera`).
 */
export const DIAGNOSTIC_TOKENS = {
  "--m-diag-text": "#f2f7fb",
  "--m-diag-overlay-bg": "rgba(4,8,12,.86)",
  "--m-diag-surface": "#0f1720",
  "--m-diag-border": "#33465a",
  "--m-diag-header-bg": "#16232f",
  "--m-diag-muted": "#9fb3c8",
  "--m-diag-danger-soft": "#ffd7d7",
  "--m-diag-summary": "#c6d4e1",
  "--m-diag-danger": "#ff8f8f",
  "--m-diag-code-text": "#2a0505",
  "--m-diag-location": "#d7e2ec",
  "--m-diag-suggestion": "#bae6fd",
  "--m-diag-suggestion-bg": "#153046",
  "--m-diag-suggestion-text": "#e0f2fe",
  "--m-diag-card-bg": "#0b1218",
  "--m-diag-frame-bg": "#060b10",
  "--m-diag-frame-border": "#223140",
  "--m-diag-frame-text": "#dbe7f1",
  "--m-diag-highlight-bg": "rgba(255,143,143,.16)",
  "--m-diag-highlight-text": "#ffe4e4",
  "--m-diag-gutter": "#7c8b99",
  "--m-diag-gutter-active": "#ffb4b4",
  "--m-diag-panel-border": "#b45309",
  "--m-diag-toggle-bg": "#1f2937",
  "--m-diag-toggle-text": "#fef3c7",
  "--m-diag-accent": "#fbbf24",
  "--m-diag-accent-text": "#3b2503",
  "--m-diag-item-border": "#2a3a4a",
  "--m-diag-copy-bg": "#5eead4",
  "--m-diag-copy-text": "#04211d",
  "--m-diag-copy-border": "#99f6e4",
  "--m-diag-close-bg": "#f8fafc",
  "--m-diag-close-border": "#cbd5e1",
  "--m-diag-failed-text": "#6b0f0f",
  "--m-diag-info": "#60a5fa",
  "--m-diag-info-text": "#041a33",
  "--m-diag-shadow": "0 24px 80px rgba(0,0,0,.55)",
  "--m-diag-panel-shadow": "0 16px 40px rgba(0,0,0,.4)",
} as const;

/** Semua token yang dideklarasikan; dipakai guard dan manifest kontrak. */
export const DESIGN_TOKENS: Record<string, string> = {
  ...LIGHT_TOKENS,
  ...DARK_TOKENS,
  ...PAGE_TOKENS,
  ...DIAGNOSTIC_TOKENS,
};

function declarations(tokens: Record<string, string>): string {
  return Object.entries(tokens)
    .map(([name, value]) => `${name}:${value}`)
    .join("; ");
}

/** CSS untuk blok token: tema terang, override gelap, halaman, dan diagnostik. */
export function buildThemeCss(): string {
  return [
    `.maera{\n  ${declarations(LIGHT_TOKENS)}\n}`,
    `.maera[data-theme="dark"]{\n  ${declarations(DARK_TOKENS)}\n}`,
    `:root{\n  ${declarations({ ...PAGE_TOKENS, ...DIAGNOSTIC_TOKENS })}\n}`,
  ].join("\n");
}
