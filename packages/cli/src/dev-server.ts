import * as esbuild from 'esbuild';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { aliasOptions, baseOptionsLike, cliDir, escapeHtml, loadUiCss, page, renderPageHtml, safeJsonForHtml } from './bundler.js';
import { diagnosticsPlugin, failSafePages, inspectHtmlContent, loadCore } from './diagnostics.js';
import { assetPath, findMaeraOutsidePages, getPagesDir, scanPages } from './router.js';

export function devEntryCode(file: string): string {
  return `
import { compile } from "@maera-js/core";
import { createDiagnosticsView, mount } from "@maera-js/ui";
import source from ${JSON.stringify(file)};
import payload from "maera:diagnostics";

const app = document.getElementById("app");
let active;

window.__MAERA_DIAGNOSTICS__ = payload;
window.dispatchEvent(new CustomEvent("maera:diagnostics", { detail: payload }));

const view = createDiagnosticsView(document, {
  render() {
    const result = compile(source);
    if (!result.ok) return;
    active?.destroy();
    document.title = result.ast.app.title;
    const warned = new Set();
    active = mount(result.ast, app, {
      onError(name, error) {
        if (warned.has(name)) return;
        warned.add(name);
        console.warn("[maera] source '" + name + "' gagal:", error);
      },
    });
  },
});

view.update(payload);
`;
}

export async function serveOnFreePort(
  ctx: esbuild.BuildContext,
  servedir: string,
  host: string,
  start: number,
): Promise<esbuild.ServeResult> {
  for (let port = start; port < start + 10; port++) {
    try {
      return await ctx.serve({ servedir, host, port });
    } catch (e) {
      if (!/address already in use/i.test(String(e))) throw e;
    }
  }
  throw new Error(`Port ${start}-${start + 9} semuanya terpakai. Set PORT=<angka lain>.`);
}

export async function runDevSingle(file: string): Promise<void> {
  const aliases = aliasOptions();

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'maera-dev-'));
  const cleanup = () => fs.rmSync(tmp, { recursive: true, force: true });
  process.on('exit', cleanup);
  fs.writeFileSync(path.join(tmp, 'index.html'), page('maera', '<script src="./app.js"></script>'));

  const ctx = await esbuild.context({
    ...baseOptionsLike(file, devEntryCode(file)),
    outfile: path.join(tmp, 'app.js'),
    logLevel: 'info',
    plugins: [diagnosticsPlugin(file)],
    ...(aliases ? { alias: aliases } : {}),
    banner: { js: `new EventSource('/esbuild').addEventListener('change', () => location.reload());` },
  });
  await ctx.watch();

  const host = process.env.HOST ?? '127.0.0.1';
  const { port } = await serveOnFreePort(ctx, tmp, host, Number(process.env.PORT ?? 3000));
  console.log(`maera dev: ${path.relative(process.cwd(), file) || file}`);
  console.log(`Dashboard aktif di http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);

  const shutdown = () => {
    void ctx.dispose().finally(() => {
      cleanup();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await new Promise(() => {});
}

export function takeSnapshot(root: string): string {
  const scan = scanPages(root);
  const parts: string[] = [];
  for (const p of [...scan.maera, ...scan.html]) {
    try {
      const stat = fs.statSync(p.absPath);
      parts.push(`${p.relPath}:${stat.mtimeMs}:${stat.size}`);
    } catch {
      parts.push(`${p.relPath}:missing`);
    }
  }
  for (const f of scan.codeFiles) {
    try {
      const st = fs.statSync(path.join(getPagesDir(root), f));
      parts.push(`code:${f}:${st.mtimeMs}`);
    } catch {
      /* ignore */
    }
  }
  const outside = findMaeraOutsidePages(root);
  parts.push(`outside:${outside.join(',')}`);
  return parts.join('|');
}

export function mimeFor(ext: string): string {
  switch (ext) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.js':
      return 'application/javascript; charset=utf-8';
    case '.json':
      return 'application/json; charset=utf-8';
    case '.svg':
      return 'image/svg+xml';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.ico':
      return 'image/x-icon';
    default:
      return 'application/octet-stream';
  }
}

export async function runDevPages(root: string): Promise<void> {
  const host = process.env.HOST ?? '127.0.0.1';
  const startPort = Number(process.env.PORT ?? 3000);

  failSafePages(root);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'maera-dev-'));
  const cleanup = () => fs.rmSync(tmp, { recursive: true, force: true });
  process.on('exit', cleanup);
  const genRoot = path.join(tmp, 'public');
  fs.mkdirSync(genRoot, { recursive: true });

  const aliases = aliasOptions();
  const bundleCode = await (async () => {
    const entry = `import { createDiagnosticsView, mount } from "@maera-js/ui";
import { createRouter } from "@maera-js/router";

let diagnosticsView = null;

function initializeApp() {
  const rootEl = document.getElementById("maera-root");
  if (!rootEl) return;

  if (!diagnosticsView) {
    diagnosticsView = createDiagnosticsView(document);
  }

  const payload = window.__MAERA_DIAGNOSTICS__;
  if (payload) {
    diagnosticsView.update(payload);
  }

  const dataScript = document.getElementById("__MAERA_DATA__");
  let ast = null;
  if (dataScript && dataScript.textContent) {
    try { ast = JSON.parse(dataScript.textContent.trim()); } catch (e) { console.error(e); }
  }
  if (ast) {
    try { mount(rootEl, ast); } catch (e) { console.error(e); }
  }
  try { createRouter(rootEl); } catch (e) { console.error(e); }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeApp);
} else {
  initializeApp();
}

window.addEventListener("maera:diagnostics", (event) => {
  const payload = event.detail;
  if (diagnosticsView) {
    diagnosticsView.update(payload);
  }
});
`;
    const built = await esbuild.build({
      stdin: { contents: entry, resolveDir: cliDir, sourcefile: 'maera-entry.js', loader: 'js' },
      bundle: true,
      format: 'iife',
      target: 'es2022',
      write: false,
      minify: false,
      ...(aliases ? { alias: aliases } : {}),
      logLevel: 'silent',
    });
    return built.outputFiles[0]!.text;
  })();

  const css = await loadUiCss();

  const sseClients = new Set<http.ServerResponse>();

  let isGenerating = false;
  let pending = false;
  let activeGenerate: Promise<void> | null = null;

  async function runGenerate(): Promise<void> {
    fs.rmSync(genRoot, { recursive: true, force: true });
    fs.mkdirSync(genRoot, { recursive: true });
    const srcDir = path.join(genRoot, 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'maera.css'), css);
    fs.writeFileSync(path.join(srcDir, 'maera.js'), bundleCode);

    const scan = scanPages(root);
    const { compile } = await loadCore();
    const allDiagnostics: Array<Record<string, unknown>> = [];

    for (const f of findMaeraOutsidePages(root)) {
      allDiagnostics.push({
        severity: 'warning',
        code: 'MAERA_OUTSIDE_PAGES',
        message: `file .maera di luar pages/ diabaikan: ${f}`,
        location: '',
        path: '',
      });
    }

    const compiledPages: Array<{ pageItem: (typeof scan.maera)[number]; result: ReturnType<typeof compile> }> = [];
    for (const pageItem of scan.maera) {
      const source = fs.readFileSync(pageItem.absPath, 'utf8');
      const result = compile(source);
      compiledPages.push({ pageItem, result });
      if (!result.ok) {
        for (const e of result.errors) {
          allDiagnostics.push({
            ...e,
            severity: e.severity ?? 'error',
            code: e.code ?? 'UNKNOWN',
            message: e.message ?? 'Unknown error',
            location: e.line != null ? `baris ${e.line}` : undefined,
            path: e.path ?? pageItem.relPath,
          });
        }
      } else {
        for (const d of result.diagnostics) {
          allDiagnostics.push({
            ...d,
            severity: d.severity,
            code: d.code,
            message: d.message,
            location: d.line != null ? `baris ${d.line}` : d.path ?? undefined,
            path: d.path,
          });
        }
      }
    }

    for (const p of scan.html) {
      const content = fs.readFileSync(p.absPath, 'utf8');
      for (const issue of inspectHtmlContent(content)) {
        allDiagnostics.push({
          severity: issue.severity,
          code: issue.code,
          message: issue.message,
          location: issue.line != null ? `baris ${issue.line}` : undefined,
          path: `pages/${p.relPath}`,
        });
      }
    }

    const sseClientSnippet = `<script>(function(){try{var es=new EventSource('/__maera_events');es.onmessage=function(){location.reload();};es.onerror=function(){};}catch(e){}})();</script>`;

    for (const { pageItem, result } of compiledPages) {
      const outPath = path.join(genRoot, pageItem.outRel);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      const depth = pageItem.depth;
      if (!result.ok) {
        const pageErrors = result.errors.map((e) => ({
          ...e,
          severity: e.severity ?? 'error',
          code: e.code ?? 'UNKNOWN',
          message: e.message ?? 'Unknown error',
          location: e.line != null ? `baris ${e.line}` : undefined,
          path: e.path ?? pageItem.relPath,
        }));
        const diagnostics = [...allDiagnostics.filter((d) => d.severity !== 'error'), ...pageErrors];
        const diagPayload = {
          summary: {
            errors: pageErrors.length,
            warnings: diagnostics.filter((d) => d.severity === 'warning').length,
            infos: diagnostics.filter((d) => d.severity === 'info').length,
          },
          diagnostics,
        };
        const errText = result.errors.map((e) => `baris ${e.line ?? '?'} [${e.code}] ${e.message}`).join('\n');
        const html = renderPageHtml({
          title: 'Error - Maera',
          cssPath: assetPath(depth, 'maera.css'),
          jsPath: assetPath(depth, 'maera.js'),
          bodyHtml: `<pre style="color:#b00020;white-space:pre-wrap;padding:16px">${escapeHtml(errText)}</pre>`,
          extraBody: `<script>window.__MAERA_DIAGNOSTICS__ = ${safeJsonForHtml(diagPayload)};</script>${sseClientSnippet}`,
        });
        fs.writeFileSync(outPath, html);
        continue;
      }

      const diagnostics = allDiagnostics.filter((d) => d.severity !== 'error');
      const diagPayload = {
        summary: {
          errors: 0,
          warnings: diagnostics.filter((d) => d.severity === 'warning').length,
          infos: diagnostics.filter((d) => d.severity === 'info').length,
        },
        diagnostics,
      };
      const html = renderPageHtml({
        title: result.ast.app.title,
        cssPath: assetPath(depth, 'maera.css'),
        jsPath: assetPath(depth, 'maera.js'),
        ast: result.ast,
        extraBody: `<script>window.__MAERA_DIAGNOSTICS__ = ${JSON.stringify(diagPayload)};</script>${sseClientSnippet}`,
      });
      fs.writeFileSync(outPath, html);
    }

    for (const p of scan.html) {
      const outPath = path.join(genRoot, p.outRel);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      let htmlContent = fs.readFileSync(p.absPath, 'utf8');
      const diagnostics = allDiagnostics.filter((d) => d.severity !== 'error');
      const diagPayload = {
        summary: {
          errors: 0,
          warnings: diagnostics.filter((d) => d.severity === 'warning').length,
          infos: diagnostics.filter((d) => d.severity === 'info').length,
        },
        diagnostics,
      };
      const devInject = `<script>window.__MAERA_DIAGNOSTICS__ = ${safeJsonForHtml(diagPayload)};</script><script src="${assetPath(p.depth, 'maera.js')}" defer></script>${sseClientSnippet}`;
      if (/<\/body>/i.test(htmlContent)) {
        htmlContent = htmlContent.replace(/<\/body>/i, (match) => `${devInject}${match}`);
      } else {
        htmlContent += devInject;
      }
      fs.writeFileSync(outPath, htmlContent);
    }

    const notFound = path.join(genRoot, '404.html');
    if (!fs.existsSync(notFound)) {
      fs.writeFileSync(
        notFound,
        `<!doctype html><html><head><meta charset="utf-8"><title>404</title><link rel="stylesheet" href="/src/maera.css"></head><body><div id="maera-root"><div class="maera"><h1>404</h1><p>Halaman tidak ditemukan.</p><a href="/">Kembali</a></div></div><script src="/src/maera.js" defer></script></body></html>`,
      );
    }
  }

  async function generate(): Promise<void> {
    if (isGenerating) {
      pending = true;
      await activeGenerate;
      return;
    }
    isGenerating = true;
    activeGenerate = (async () => {
      try {
        do {
          pending = false;
          await runGenerate();
        } while (pending);
      } finally {
        isGenerating = false;
        activeGenerate = null;
      }
    })();
    await activeGenerate;
  }

  await generate();

  let snapshot = takeSnapshot(root);
  const watcher = setInterval(() => {
    const next = takeSnapshot(root);
    if (next !== snapshot) {
      snapshot = next;
      void generate().then(() => {
        const events: Array<{ type: string; payload: unknown }> = [];
        const outside = findMaeraOutsidePages(root);
        if (outside.length > 0) {
          events.push({ type: 'outside', payload: outside });
        }
        events.push({ type: 'update', payload: next });
        for (const res of sseClients) {
          try {
            res.write(`data: ${JSON.stringify(events)}\n\n`);
          } catch {
            /* ignore */
          }
        }
      }).catch((e) => console.error(e));
    }
  }, 100);

  const resolvedGenRoot = path.resolve(genRoot);

  const server = http.createServer((req, res) => {
    let urlPath: string;
    try {
      urlPath = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('400 Bad Request');
      return;
    }

    if (urlPath.includes('\0')) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('400 Bad Request');
      return;
    }

    if (urlPath === '/__maera_events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write('retry: 500\n\n');
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    const normalized = urlPath.replace(/\\/g, '/');
    let rel = normalized.replace(/^\/+/, '');
    if (rel === '') rel = 'index.html';
    const resolved = path.resolve(resolvedGenRoot, rel);
    if (resolved !== resolvedGenRoot && !resolved.startsWith(resolvedGenRoot + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('403 Forbidden');
      return;
    }

    let filePath = resolved;
    if (!fs.existsSync(filePath) && !path.extname(rel)) {
      const candidate = filePath + '.html';
      if (fs.existsSync(candidate)) filePath = candidate;
    }
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }

    if (
      filePath.startsWith(resolvedGenRoot + path.sep) &&
      fs.existsSync(filePath) &&
      fs.statSync(filePath).isFile()
    ) {
      const ext = path.extname(filePath).toLowerCase();
      const mime = mimeFor(ext);
      const data = fs.readFileSync(filePath);
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
      res.end(data);
      return;
    }

    const notFoundPath = path.join(resolvedGenRoot, '404.html');
    if (fs.existsSync(notFoundPath)) {
      const data = fs.readFileSync(notFoundPath);
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
    }
  });

  function listen(port: number): Promise<number> {
    return new Promise((resolve, reject) => {
      const onError = (err: Error) => reject(err);
      server.once('error', onError);
      server.listen(port, host, () => {
        server.removeListener('error', onError);
        resolve(port);
      });
    });
  }

  let port: number | undefined;
  for (let p = startPort; p < startPort + 10; p++) {
    try {
      port = await listen(p);
      break;
    } catch (e) {
      if (!/address already in use/i.test(String(e))) throw e;
    }
  }
  if (port === undefined) {
    cleanup();
    throw new Error(`Port ${startPort}-${startPort + 9} semuanya terpakai. Set PORT=<angka lain>.`);
  }

  console.log(`maera dev: pages/`);
  console.log(`Dashboard aktif di http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);

  const shutdown = () => {
    clearInterval(watcher);
    for (const client of sseClients) {
      try {
        client.end();
      } catch {
        /* ignore */
      }
    }
    sseClients.clear();
    server.closeAllConnections?.();
    server.close(() => {
      cleanup();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  await new Promise(() => {});
}
