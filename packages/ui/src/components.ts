/**
 * CSS komponen Maera. Semua warna, jarak inti, dan tipografi mengacu ke token
 * di `tokens.ts`; tidak boleh ada literal warna di sini (dijaga style-guard).
 */
export const COMPONENT_CSS = `
html,body{margin:0;padding:0;min-height:100%;background:var(--m-page-bg)}
html:has(.maera[data-theme="dark"]),body:has(.maera[data-theme="dark"]){background:var(--m-page-bg-dark)}
html:has(.maera[data-theme="light"]),body:has(.maera[data-theme="light"]){background:var(--m-page-bg)}
.maera{
  container-type:inline-size;
  box-sizing:border-box; min-height:100vh; min-height:100dvh; padding:var(--m-page-pad);
  background:var(--m-bg); color:var(--m-text); font-family:var(--m-font);
}
.maera *,.maera *::before,.maera *::after{box-sizing:border-box}
.maera-header{margin:0 0 var(--m-gap)}
.maera-title{margin:0;font-size:var(--m-text-title);font-weight:650;letter-spacing:-.01em}
.maera-grid{
  display:grid;
  grid-template-columns:repeat(var(--m-columns, 12), minmax(0, 1fr));
  grid-auto-rows:minmax(var(--m-row-height, 110px), auto);
  grid-auto-flow:row;
  gap:var(--m-space-sm);
}
.maera-widget{
  box-sizing:border-box;
  height:100%;
  min-height:0;
  display:flex;
  flex-direction:column;
  min-width:0;
  grid-column:span var(--m-cols, 3);
  grid-row:span var(--m-rows, 1);
  background:var(--m-surface);
  border:1px solid var(--m-border);
  border-radius:0;
  padding:var(--m-widget-pad-y) var(--m-widget-pad-x);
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
.maera-widget-title{margin:0 0 10px;font-size:var(--m-text-label);font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--m-muted);flex:none}
.maera-stat{display:flex;align-items:baseline;justify-content:center;gap:6px}
.maera-stat-value{font-size:clamp(1.6rem, 5cqi, 2.4rem);font-weight:650;line-height:1.1;font-variant-numeric:tabular-nums;color:var(--m-status,var(--m-text));transition:color .3s}
.maera-caption{margin-top:var(--m-space-sm);font-size:var(--m-text-caption);font-weight:600;color:var(--m-status,var(--m-muted))}
.maera-caption:empty{display:none}
.maera-widget[data-type="stat"] .maera-caption{text-align:center}
.maera-stat-unit{font-size:var(--m-text-unit);color:var(--m-muted)}
.maera-chart-body{position:relative;flex:1;min-height:clamp(120px, calc(var(--m-rows, 3) * 28px), 260px);width:100%}
.maera-chart-svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.maera-chart-grid{stroke:var(--m-border);stroke-width:1;vector-effect:non-scaling-stroke}
.maera-chart-grad-stop{stop-color:var(--m-chart-series-1);stop-opacity:.3}
.maera-chart-grad-2 .maera-chart-grad-stop{stop-color:var(--m-chart-series-2)}
.maera-chart-grad-stop-end{stop-color:var(--m-chart-series-1);stop-opacity:0}
.maera-chart-grad-2 .maera-chart-grad-stop-end{stop-color:var(--m-chart-series-2)}
.maera-chart-area{stroke:none}
.maera-chart-line{fill:none;stroke:var(--m-chart-series-1);stroke-width:2;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
.maera-chart-line[data-series="2"]{stroke:var(--m-chart-series-2);stroke-dasharray:5 4}
.maera-chart-line[data-active="false"],.maera-chart-area[data-active="false"],.maera-chart-point[data-active="false"],.maera-chart-endpoint[data-active="false"],.maera-chart-hover-point[data-active="false"]{display:none}
.maera-chart-point{fill:var(--m-chart-series-1)}
.maera-chart-point[data-series="2"]{fill:var(--m-chart-series-2)}
.maera-chart-point[data-visible="false"]{display:none}
.maera-chart-yaxis{position:absolute;left:0;top:8%;bottom:18%;width:14%;max-width:44px;display:flex;flex-direction:column;justify-content:space-between;align-items:flex-end;padding-right:3px;font-size:var(--m-text-caption-sm);line-height:1;color:var(--m-chart-axis-text);font-variant-numeric:tabular-nums;pointer-events:none}
.maera-chart-y-unit{position:absolute;left:0;top:0;font-size:var(--m-text-caption-sm);line-height:1;font-weight:600;color:var(--m-chart-axis-text);pointer-events:none}
.maera-chart-y-unit:empty{display:none}
.maera-chart-yaxis[data-visible="false"],.maera-chart-y-unit[data-visible="false"]{display:none}
.maera-chart-xaxis{position:absolute;left:14.67%;right:2.67%;bottom:0;display:flex;justify-content:space-between;font-size:var(--m-text-caption-sm);line-height:1;color:var(--m-chart-axis-text);font-variant-numeric:tabular-nums;pointer-events:none}
.maera-chart-x-tick[data-visible="false"]{display:none}
.maera-chart-crosshair{stroke:var(--m-chart-axis-text);stroke-width:1;stroke-dasharray:3 3;vector-effect:non-scaling-stroke}
.maera-chart-crosshair[data-visible="false"]{display:none}
.maera-chart-endpoint{fill:var(--m-chart-series-1);stroke:var(--m-surface);stroke-width:1}
.maera-chart-endpoint[data-series="2"]{fill:var(--m-chart-series-2)}
.maera-chart-endpoint[data-visible="false"]{display:none}
.maera-chart-hover-point{fill:var(--m-chart-series-1);stroke:var(--m-surface);stroke-width:1.5}
.maera-chart-hover-point[data-series="2"]{fill:var(--m-chart-series-2)}
.maera-chart-hover-point[data-visible="false"]{display:none}
.maera-chart-legend{display:flex;flex-wrap:wrap;gap:var(--m-space-md);margin-top:var(--m-space-xs);font-size:var(--m-text-label);color:var(--m-muted);flex:none}
.maera-chart-controls{display:flex;flex-wrap:wrap;align-items:center;gap:var(--m-space-md);margin-top:var(--m-space-xs);flex:none}
.maera-chart-controls .maera-chart-legend{margin-top:0}
.maera-chart-legend-item{appearance:none;background:none;border:0;padding:0;font:inherit;color:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:var(--m-space-xs)}
.maera-chart-legend-item[data-active="false"]{opacity:.45}
.maera-chart-legend-item[data-active="false"] .maera-chart-legend-label{text-decoration:line-through}
.maera-chart-legend-item:focus-visible{outline:2px solid var(--m-accent);outline-offset:2px}
.maera-chart-legend-value{color:var(--m-text);font-weight:600}
.maera-chart-legend-dot,.maera-chart-tooltip-dot{width:8px;height:8px;border-radius:50%;background:var(--m-chart-series-1);flex:none}
.maera-chart-legend-item[data-series="2"] .maera-chart-legend-dot,.maera-chart-tooltip-row[data-series="2"] .maera-chart-tooltip-dot{background:var(--m-chart-series-2);border-radius:0}
.maera-chart-tooltip{--m-chart-tooltip-x:0px;--m-chart-tooltip-y:0px;position:absolute;top:0;left:0;transform:translate(var(--m-chart-tooltip-x),var(--m-chart-tooltip-y));display:flex;flex-direction:column;gap:2px;padding:var(--m-space-xs) var(--m-space-sm);background:var(--m-chart-tooltip-bg);color:var(--m-chart-tooltip-text);border:1px solid var(--m-border);font-size:var(--m-text-caption-sm);font-variant-numeric:tabular-nums;pointer-events:none;z-index:2}
.maera-chart-tooltip[data-visible="false"]{display:none}
.maera-chart-tooltip-time{font-weight:700}
.maera-chart-tooltip-row{display:flex;align-items:center;gap:var(--m-space-xs)}
.maera-chart-tooltip-row[data-active="false"]{display:none}
.maera-chart-tooltip-value{margin-left:auto;font-weight:600}
.maera-widget[data-type="table"]{height:calc(var(--m-rows, 2) * (var(--m-row-height, 110px) + var(--m-space-sm)) - var(--m-space-sm));overflow:hidden}
.maera-table-wrap{flex:1;min-height:0;width:100%;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--m-muted) transparent;scrollbar-gutter:stable;overscroll-behavior:contain}
.maera-table-wrap::-webkit-scrollbar{width:8px;height:8px}
.maera-table-wrap::-webkit-scrollbar-track{background:transparent}
.maera-table-wrap::-webkit-scrollbar-thumb{background:var(--m-muted);border-radius:0}
.maera-table-wrap::-webkit-scrollbar-thumb:hover{background:var(--m-text)}
.maera-table{width:100%;border-collapse:collapse;font-size:var(--m-text-caption-sm);font-variant-numeric:tabular-nums}
.maera-table th,.maera-table td{padding:var(--m-space-xs) var(--m-space-sm);border-bottom:1px solid var(--m-border);text-align:left}
.maera-table td{overflow-wrap:anywhere}
.maera-table tbody tr:hover{background:var(--m-track)}
.maera-table th{position:sticky;top:0;background:var(--m-surface);color:var(--m-muted);font-size:var(--m-text-label);font-weight:600;letter-spacing:.04em;text-transform:uppercase}
.maera-table th[data-align="right"],.maera-table td[data-align="right"]{text-align:right}
.maera-table th[data-align="center"],.maera-table td[data-align="center"]{text-align:center}
.maera-table-empty td{color:var(--m-muted);font-style:italic;text-align:center}
.maera-unsupported{margin:0;color:var(--m-muted);font-size:var(--m-text-note);font-style:italic}
.maera-widget[data-rows="1"] .maera-widget-body{gap:2px}
.maera-widget[data-rows="1"] .maera-widget-title{margin-bottom:6px}
.maera-widget[data-rows="1"] .maera-caption{margin-top:var(--m-space-xs);font-size:var(--m-text-caption-sm)}
.maera-widget:not([data-rows="1"]) .maera-widget-body{gap:clamp(8px, calc(var(--m-rows, 2) * 4px), 20px)}
.maera-widget:not([data-rows="1"]) .maera-stat{justify-content:center}
.maera-widget:not([data-rows="1"]) .maera-stat-value{font-size:clamp(2.2rem, calc(var(--m-rows, 2) * 0.9rem + 2cqi), 4rem)}
.maera-widget:not([data-rows="1"]) .maera-caption{margin-top:clamp(8px, calc(var(--m-rows, 2) * 4px), 18px)}
@container (max-width: 599px){
  .maera-widget{grid-column:1/-1;grid-row:auto}
  .maera-widget[data-type="chart"]{grid-row:span var(--m-rows, 3)}
  .maera-widget[data-type="stat"]{grid-column:span 6}
  .maera-widget[data-type="stat"] .maera-widget-body{gap:2px}
  .maera-widget[data-type="stat"] .maera-widget-title{margin-bottom:6px}
  .maera-widget[data-type="stat"] .maera-stat-value{font-size:clamp(1.6rem, 5cqi, 2.4rem)}
  .maera-widget[data-type="stat"] .maera-caption{margin-top:var(--m-space-xs);font-size:var(--m-text-caption-sm)}
  .maera{padding:var(--m-page-pad-narrow)}
}
@container (min-width: 600px) and (max-width: 959px){
  .maera-widget{grid-column:span 6}
  .maera-widget[data-cols="7"],.maera-widget[data-cols="8"],.maera-widget[data-cols="9"],
  .maera-widget[data-cols="10"],.maera-widget[data-cols="11"],.maera-widget[data-cols="12"]{
    grid-column:span 12;
  }
}
.maera-visually-hidden{position:fixed;top:-9999px;opacity:0}
.maera-diagnostics-overlay{
  position:fixed;inset:0;z-index:2147483000;
  display:flex;align-items:flex-start;justify-content:center;
  padding:clamp(16px,4vw,40px);overflow:auto;
  background:var(--m-diag-overlay-bg);color:var(--m-diag-text);
  font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",Menlo,monospace;
}
.maera-diagnostics{
  width:min(1040px,100%);background:var(--m-diag-surface);color:var(--m-diag-text);
  border:1px solid var(--m-diag-border);border-radius:var(--m-radius);
  box-shadow:var(--m-diag-shadow);overflow:hidden;
}
.maera-diagnostics-header{
  display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:var(--m-space-lg);
  padding:20px var(--m-space-xl);background:var(--m-diag-header-bg);border-bottom:1px solid var(--m-diag-border);
}
.maera-diagnostics-kicker{margin:0 0 4px;font-size:.72rem;letter-spacing:.12em;text-transform:uppercase;color:var(--m-diag-muted)}
.maera-diagnostics-title{margin:0;font-size:1.35rem;font-weight:700;color:var(--m-diag-danger-soft)}
.maera-diagnostics-summary{margin:8px 0 0;font-size:.82rem;color:var(--m-diag-summary)}
.maera-diagnostics-actions{display:flex;gap:var(--m-space-sm);flex-wrap:wrap}
.maera-diagnostics-actions button{
  font:inherit;font-size:.82rem;font-weight:700;border-radius:8px;
  padding:8px 14px;cursor:pointer;border:1px solid transparent;
}
.maera-diagnostics-copy{background:var(--m-diag-copy-bg);color:var(--m-diag-copy-text);border-color:var(--m-diag-copy-border)}
.maera-diagnostics-close{background:var(--m-diag-close-bg);color:var(--m-diag-surface);border-color:var(--m-diag-close-border)}
.maera-diagnostics-actions button:hover{filter:brightness(1.08)}
.maera-diagnostics-actions button:focus-visible{outline:3px solid var(--m-diag-accent);outline-offset:2px}
.maera-diagnostics-copy[data-state="failed"]{background:var(--m-diag-danger-soft);color:var(--m-diag-failed-text)}
.maera-diagnostics-body{
  padding:20px var(--m-space-xl) var(--m-space-xl);display:flex;flex-direction:column;gap:18px;
  max-height:calc(100vh - 220px);overflow:auto;
}
.maera-diagnostic{
  background:var(--m-diag-card-bg);border:1px solid var(--m-diag-item-border);border-left:4px solid var(--m-diag-danger);
  border-radius:10px;padding:var(--m-space-lg);
}
.maera-diagnostic-meta{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:10px}
.maera-diagnostic-code{
  background:var(--m-diag-danger);color:var(--m-diag-code-text);border-radius:6px;padding:2px var(--m-space-sm);
  font-size:.72rem;font-weight:800;letter-spacing:.04em;
}
.maera-diagnostic-location{font-size:.8rem;color:var(--m-diag-location);font-weight:700}
.maera-diagnostic-path{font-size:.76rem;color:var(--m-diag-muted)}
.maera-diagnostic-message{margin:0 0 var(--m-space-sm);font-size:.9rem;line-height:1.5;color:var(--m-diag-text)}
.maera-diagnostic-suggestion{margin:0 0 var(--m-space-md);font-size:.84rem;color:var(--m-diag-suggestion)}
.maera-diagnostic-suggestion code{background:var(--m-diag-suggestion-bg);color:var(--m-diag-suggestion-text);border-radius:4px;padding:1px 5px}
.maera-code-frame{
  margin:0;background:var(--m-diag-frame-bg);border:1px solid var(--m-diag-frame-border);border-radius:8px;
  padding:var(--m-space-md) 14px;overflow:auto;font-size:.8rem;line-height:1.55;color:var(--m-diag-frame-text);
}
.maera-code-frame-body{font:inherit;white-space:pre;display:block}
.maera-code-frame-line{display:block;padding:0 6px;border-left:2px solid transparent}
.maera-code-frame-line[data-highlight="true"]{
  background:var(--m-diag-highlight-bg);border-left-color:var(--m-diag-danger);color:var(--m-diag-highlight-text);font-weight:700;
}
.maera-code-frame-gutter{display:inline-block;width:2.5em;text-align:right;color:var(--m-diag-gutter);user-select:none}
.maera-code-frame-line[data-highlight="true"] .maera-code-frame-gutter{color:var(--m-diag-gutter-active)}
.maera-code-frame-caret{color:var(--m-diag-danger)}
.maera-diagnostics-panel{
  position:fixed;right:16px;bottom:16px;z-index:2147482000;
  width:min(380px,calc(100vw - 32px));
  background:var(--m-diag-surface);color:var(--m-diag-text);border:1px solid var(--m-diag-panel-border);border-radius:12px;
  box-shadow:var(--m-diag-panel-shadow);overflow:hidden;
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
}
.maera-diagnostics-panel-toggle{
  display:flex;align-items:center;gap:10px;width:100%;padding:10px 14px;
  background:var(--m-diag-toggle-bg);color:var(--m-diag-toggle-text);border:0;font:inherit;font-size:.85rem;
  font-weight:700;text-align:left;cursor:pointer;
}
.maera-diagnostics-panel-toggle:focus-visible{outline:3px solid var(--m-diag-accent);outline-offset:-3px}
.maera-diagnostics-panel-icon{
  display:inline-flex;align-items:center;justify-content:center;flex:none;
  width:20px;height:20px;border-radius:50%;background:var(--m-diag-accent);color:var(--m-diag-accent-text);font-weight:900;
}
.maera-diagnostics-panel-list{list-style:none;margin:0;padding:0;max-height:40vh;overflow:auto}
.maera-diagnostics-panel[data-open="false"] .maera-diagnostics-panel-list{display:none}
.maera-diagnostics-panel-item{
  display:flex;flex-wrap:wrap;gap:var(--m-space-sm);padding:10px 14px;
  border-top:1px solid var(--m-diag-item-border);font-size:.8rem;
}
.maera-diagnostics-panel-item .maera-diagnostic-code{background:var(--m-diag-accent);color:var(--m-diag-accent-text)}
.maera-diagnostics-panel-item[data-severity="info"] .maera-diagnostic-code{background:var(--m-diag-info);color:var(--m-diag-info-text)}
`.trim();
