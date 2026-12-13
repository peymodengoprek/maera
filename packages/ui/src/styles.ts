/** Gaya dasar + tema lewat CSS variables `--m-*`. Tema dipilih lewat atribut `data-theme`. */
export const STYLE_ID = "maera-styles";

export const CSS = `
html,body{margin:0;padding:0;min-height:100%;background:var(--m-bg,#f4f6f8)}
html:has(.maera[data-theme="dark"]),body:has(.maera[data-theme="dark"]){background:#0d141b}
html:has(.maera[data-theme="light"]),body:has(.maera[data-theme="light"]){background:#f4f6f8}
.maera{
  --m-bg:#f4f6f8; --m-surface:#ffffff; --m-border:#e2e6ea;
  --m-text:#14202b; --m-muted:#667785; --m-accent:#0f9d8a; --m-track:#e6ebef;
  --m-ok:#15803d; --m-info:#2563eb; --m-warning:#b45309; --m-danger:#dc2626;
  --m-radius:14px; --m-gap:16px; --m-row-height:110px;
  --m-font:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  container-type:inline-size;
  box-sizing:border-box; min-height:100vh; min-height:100dvh; padding:24px;
  background:var(--m-bg); color:var(--m-text); font-family:var(--m-font);
}
.maera[data-theme="dark"]{
  --m-bg:#0d141b; --m-surface:#16212b; --m-border:#243240;
  --m-text:#e7eef4; --m-muted:#8b9eae; --m-accent:#3ddbc0; --m-track:#243240;
  --m-ok:#4ade80; --m-info:#60a5fa; --m-warning:#fbbf24; --m-danger:#f87171;
}
.maera *,.maera *::before,.maera *::after{box-sizing:border-box}
.maera-header{margin:0 0 var(--m-gap)}
.maera-title{margin:0;font-size:1.5rem;font-weight:650;letter-spacing:-.01em}
.maera-grid{
  display:grid;
  grid-template-columns:repeat(12, minmax(0, 1fr));
  grid-auto-rows:minmax(var(--m-row-height, 110px), auto);
  grid-auto-flow:row;
  gap:var(--m-gap);
}
.maera-widget{
  box-sizing:border-box;
  height:100%;
  min-height:0;
  display:flex;
  flex-direction:column;
  min-width:0;
  grid-row:span var(--m-rows, 1);
  background:var(--m-surface);
  border:1px solid var(--m-border);
  border-radius:var(--m-radius);
  padding:16px 18px;
}
.maera-widget-body{
  display:flex;
  flex-direction:column;
  flex:1 1 auto;
  min-height:0;
  justify-content:center;
}
.maera-widget[data-status="ok"]{--m-status:var(--m-ok)}
.maera-widget[data-status="info"]{--m-status:var(--m-info)}
.maera-widget[data-status="warning"]{--m-status:var(--m-warning)}
.maera-widget[data-status="danger"]{--m-status:var(--m-danger)}
.maera-widget-title{margin:0 0 10px;font-size:.8rem;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--m-muted);flex:none}
.maera-stat{display:flex;align-items:baseline;gap:6px}
.maera-stat-value{font-size:clamp(1.6rem, 5cqi, 2.4rem);font-weight:650;line-height:1.1;font-variant-numeric:tabular-nums;color:var(--m-status,var(--m-text));transition:color .3s}
.maera-caption{margin-top:8px;font-size:.9rem;font-weight:600;color:var(--m-status,var(--m-muted))}
.maera-caption:empty{display:none}
.maera-stat-unit{font-size:1rem;color:var(--m-muted)}
.maera-chart-body{position:relative;flex:1;min-height:0;width:100%}
.maera-chart-svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.maera-chart-grid{stroke:var(--m-border);stroke-width:1;vector-effect:non-scaling-stroke}
.maera-chart-area{fill:var(--m-status,var(--m-accent));opacity:.14;stroke:none}
.maera-chart-line{fill:none;stroke:var(--m-status,var(--m-accent));stroke-width:2;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
.maera-chart-meta{display:flex;justify-content:space-between;gap:12px;margin-top:8px;font-size:.8rem;color:var(--m-muted);font-variant-numeric:tabular-nums;flex:none}
.maera-chart-now{color:var(--m-text);font-weight:600}
.maera-unsupported{margin:0;color:var(--m-muted);font-size:.85rem;font-style:italic}
.maera-widget[data-rows="1"] .maera-widget-body{gap:2px}
.maera-widget[data-rows="1"] .maera-widget-title{margin-bottom:6px}
.maera-widget[data-rows="1"] .maera-caption{margin-top:4px;font-size:.82rem}
.maera-widget[data-rows="1"] .maera-chart-meta{margin-top:4px}
.maera-widget:not([data-rows="1"]) .maera-widget-body{gap:clamp(8px, calc(var(--m-rows, 2) * 4px), 20px)}
.maera-widget:not([data-rows="1"]) .maera-stat{justify-content:center}
.maera-widget:not([data-rows="1"]) .maera-stat-value{font-size:clamp(2.2rem, calc(var(--m-rows, 2) * 0.9rem + 2cqi), 4rem)}
.maera-widget:not([data-rows="1"]) .maera-caption{margin-top:clamp(8px, calc(var(--m-rows, 2) * 4px), 18px)}
@container (max-width: 599px){
  .maera-widget{grid-column:1/-1 !important;grid-row:auto !important}
  .maera-chart-body{min-height:56px}
  .maera{padding:16px}
}
@container (min-width: 600px) and (max-width: 959px){
  .maera-widget{grid-column:span 6 !important}
  .maera-widget[data-cols="7"],.maera-widget[data-cols="8"],.maera-widget[data-cols="9"],
  .maera-widget[data-cols="10"],.maera-widget[data-cols="11"],.maera-widget[data-cols="12"]{
    grid-column:span 12 !important;
  }
}
.maera-diagnostics-overlay{
  position:fixed;inset:0;z-index:2147483000;
  display:flex;align-items:flex-start;justify-content:center;
  padding:clamp(16px,4vw,40px);overflow:auto;
  background:rgba(4,8,12,.86);color:#f2f7fb;
  font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",Menlo,monospace;
}
.maera-diagnostics{
  width:min(1040px,100%);background:#0f1720;color:#f2f7fb;
  border:1px solid #33465a;border-radius:14px;
  box-shadow:0 24px 80px rgba(0,0,0,.55);overflow:hidden;
}
.maera-diagnostics-header{
  display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:16px;
  padding:20px 24px;background:#16232f;border-bottom:1px solid #33465a;
}
.maera-diagnostics-kicker{margin:0 0 4px;font-size:.72rem;letter-spacing:.12em;text-transform:uppercase;color:#9fb3c8}
.maera-diagnostics-title{margin:0;font-size:1.35rem;font-weight:700;color:#ffd7d7}
.maera-diagnostics-summary{margin:8px 0 0;font-size:.82rem;color:#c6d4e1}
.maera-diagnostics-actions{display:flex;gap:8px;flex-wrap:wrap}
.maera-diagnostics-actions button{
  font:inherit;font-size:.82rem;font-weight:700;border-radius:8px;
  padding:8px 14px;cursor:pointer;border:1px solid transparent;
}
.maera-diagnostics-copy{background:#5eead4;color:#04211d;border-color:#99f6e4}
.maera-diagnostics-close{background:#f8fafc;color:#0f1720;border-color:#cbd5e1}
.maera-diagnostics-actions button:hover{filter:brightness(1.08)}
.maera-diagnostics-actions button:focus-visible{outline:3px solid #fbbf24;outline-offset:2px}
.maera-diagnostics-copy[data-state="failed"]{background:#ffd7d7;color:#6b0f0f}
.maera-diagnostics-body{
  padding:20px 24px 24px;display:flex;flex-direction:column;gap:18px;
  max-height:calc(100vh - 220px);overflow:auto;
}
.maera-diagnostic{
  background:#0b1218;border:1px solid #2a3a4a;border-left:4px solid #ff8f8f;
  border-radius:10px;padding:16px;
}
.maera-diagnostic-meta{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:10px}
.maera-diagnostic-code{
  background:#ff8f8f;color:#2a0505;border-radius:6px;padding:2px 8px;
  font-size:.72rem;font-weight:800;letter-spacing:.04em;
}
.maera-diagnostic-location{font-size:.8rem;color:#d7e2ec;font-weight:700}
.maera-diagnostic-path{font-size:.76rem;color:#9fb3c8}
.maera-diagnostic-message{margin:0 0 8px;font-size:.9rem;line-height:1.5;color:#f2f7fb}
.maera-diagnostic-suggestion{margin:0 0 12px;font-size:.84rem;color:#bae6fd}
.maera-diagnostic-suggestion code{background:#153046;color:#e0f2fe;border-radius:4px;padding:1px 5px}
.maera-code-frame{
  margin:0;background:#060b10;border:1px solid #223140;border-radius:8px;
  padding:12px 14px;overflow:auto;font-size:.8rem;line-height:1.55;color:#dbe7f1;
}
.maera-code-frame-body{font:inherit;white-space:pre;display:block}
.maera-code-frame-line{display:block;padding:0 6px;border-left:2px solid transparent}
.maera-code-frame-line[data-highlight="true"]{
  background:rgba(255,143,143,.16);border-left-color:#ff8f8f;color:#ffe4e4;font-weight:700;
}
.maera-code-frame-gutter{display:inline-block;width:2.5em;text-align:right;color:#7c8b99;user-select:none}
.maera-code-frame-line[data-highlight="true"] .maera-code-frame-gutter{color:#ffb4b4}
.maera-code-frame-caret{color:#ff8f8f}
.maera-diagnostics-panel{
  position:fixed;right:16px;bottom:16px;z-index:2147482000;
  width:min(380px,calc(100vw - 32px));
  background:#0f1720;color:#f2f7fb;border:1px solid #b45309;border-radius:12px;
  box-shadow:0 16px 40px rgba(0,0,0,.4);overflow:hidden;
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
}
.maera-diagnostics-panel-toggle{
  display:flex;align-items:center;gap:10px;width:100%;padding:10px 14px;
  background:#1f2937;color:#fef3c7;border:0;font:inherit;font-size:.85rem;
  font-weight:700;text-align:left;cursor:pointer;
}
.maera-diagnostics-panel-toggle:focus-visible{outline:3px solid #fbbf24;outline-offset:-3px}
.maera-diagnostics-panel-icon{
  display:inline-flex;align-items:center;justify-content:center;flex:none;
  width:20px;height:20px;border-radius:50%;background:#fbbf24;color:#3b2503;font-weight:900;
}
.maera-diagnostics-panel-list{list-style:none;margin:0;padding:0;max-height:40vh;overflow:auto}
.maera-diagnostics-panel[data-open="false"] .maera-diagnostics-panel-list{display:none}
.maera-diagnostics-panel-item{
  display:flex;flex-wrap:wrap;gap:8px;padding:10px 14px;
  border-top:1px solid #2a3a4a;font-size:.8rem;
}
.maera-diagnostics-panel-item .maera-diagnostic-code{background:#fbbf24;color:#3b2503}
.maera-diagnostics-panel-item[data-severity="info"] .maera-diagnostic-code{background:#60a5fa;color:#041a33}
`;

const styleRefs = new WeakMap<Document, number>();

/** Pasang gaya sekali per dokumen (idempoten dengan reference counter). Mengembalikan fungsi untuk melepas gaya. */
export function injectStyles(doc: Document): () => void {
  const count = styleRefs.get(doc) ?? 0;
  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    doc.head.appendChild(style);
  }
  styleRefs.set(doc, count + 1);

  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = styleRefs.get(doc) ?? 1;
    const next = current - 1;
    if (next <= 0) {
      styleRefs.delete(doc);
      doc.getElementById(STYLE_ID)?.remove();
    } else {
      styleRefs.set(doc, next);
    }
  };
}
