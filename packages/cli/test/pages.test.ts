import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inspectHtmlContent, warnOutsidePages } from "../src/diagnostics.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.resolve(here, "../src/bin.ts");
const tsxLoader = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;

function runCli(args: string[], cwd: string) {
  return spawnSync(process.execPath, ["--import", tsxLoader, cli, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
  });
}

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "maera-pages-"));
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitFor(predicate: () => boolean, timeoutMs = 20000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Waktu tunggu habis.");
}

async function stopProcess(child: ChildProcess): Promise<void> {
  child.stdout?.destroy();
  child.stderr?.destroy();
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  const closed = new Promise<void>((resolve) => {
    child.once("close", () => resolve());
    setTimeout(resolve, 2000).unref();
  });
  if (process.platform === "win32") {
    const res = spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    if (res.status !== 0) {
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
    }
  } else {
    child.kill("SIGKILL");
  }
  await closed;
}

test("maera init creates pages/index.maera", () => {
  const dir = tempDir();
  try {
    const result = runCli(["init"], dir);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.existsSync(path.join(dir, "pages", "index.maera")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("maera init refuses overwrite without --force", () => {
  const dir = tempDir();
  try {
    runCli(["init"], dir);
    const result = runCli(["init"], dir);
    assert.notEqual(result.status, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("maera add 404 creates pages/404.html", () => {
  const dir = tempDir();
  try {
    fs.mkdirSync(path.join(dir, "pages"));
    const result = runCli(["add", "404"], dir);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.existsSync(path.join(dir, "pages", "404.html")));
    const content = fs.readFileSync(path.join(dir, "pages", "404.html"), "utf8");
    assert.match(content, /\/src\/maera\.css/);
    assert.match(content, /\/src\/maera\.js/);
    assert.match(content, /Kembali/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("maera build pages creates public modular output", () => {
  const dir = tempDir();
  try {
    runCli(["init"], dir);
    // add a nested page
    fs.mkdirSync(path.join(dir, "pages", "lantai-1"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "pages", "lantai-1", "hvac.maera"),
      "app:\n  title: HVAC\nsources:\n  temp:\n    type: mock\nwidgets:\n  - type: stat\n    bind: temp.value\n",
    );
    const result = runCli(["build"], dir);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.existsSync(path.join(dir, "public", "index.html")));
    assert.ok(fs.existsSync(path.join(dir, "public", "lantai-1", "hvac.html")));
    assert.ok(fs.existsSync(path.join(dir, "public", "src", "maera.css")));
    assert.ok(fs.existsSync(path.join(dir, "public", "src", "maera.js")));
    const indexHtml = fs.readFileSync(path.join(dir, "public", "index.html"), "utf8");
    assert.match(indexHtml, /id="maera-root"/);
    assert.match(indexHtml, /id="__MAERA_DATA__"/);
    assert.match(indexHtml, /\.\/src\/maera\.css/);
    assert.match(indexHtml, /\.\/src\/maera\.js/);
    const nestedHtml = fs.readFileSync(path.join(dir, "public", "lantai-1", "hvac.html"), "utf8");
    assert.match(nestedHtml, /\.\.\/src\/maera\.css/);
    assert.match(nestedHtml, /defer/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("maera build fails on missing pages", () => {
  const dir = tempDir();
  try {
    const result = runCli(["build"], dir);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /pages\//);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("static html inspection blocks build on server template tag", () => {
  const dir = tempDir();
  try {
    runCli(["init"], dir);
    fs.writeFileSync(path.join(dir, "pages", "bad.html"), "<html><body><?php echo 1; ?></body></html>");
    const result = runCli(["build"], dir);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /SERVER_TEMPLATE_TAG/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("pass-through html copied to public", () => {
  const dir = tempDir();
  try {
    runCli(["init"], dir);
    fs.writeFileSync(path.join(dir, "pages", "about.html"), "<html><body>about</body></html>");
    const result = runCli(["build"], dir);
    assert.equal(result.status, 0, result.stderr);
    const copied = fs.readFileSync(path.join(dir, "public", "about.html"), "utf8");
    assert.match(copied, /about/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("maera schema writes default schema/maera.schema.json and supports -o", () => {
  const dir = tempDir();
  try {
    const defRes = runCli(["schema"], dir);
    assert.equal(defRes.status, 0, defRes.stderr);
    const defaultPath = path.join(dir, "schema", "maera.schema.json");
    assert.ok(fs.existsSync(defaultPath));
    const parsedDef = JSON.parse(fs.readFileSync(defaultPath, "utf8"));
    assert.ok(parsedDef.$schema || parsedDef.type);

    const outRes = runCli(["schema", "-o", "custom/out.schema.json"], dir);
    assert.equal(outRes.status, 0, outRes.stderr);
    const customPath = path.join(dir, "custom", "out.schema.json");
    assert.ok(fs.existsSync(customPath));
    const parsedCustom = JSON.parse(fs.readFileSync(customPath, "utf8"));
    assert.deepEqual(parsedCustom, parsedDef);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("diagnostic rules: ROUTE_COLLISION, MAERA_OUTSIDE_PAGES, FRAMEWORK_FILE_IN_PAGES", () => {
  const dir = tempDir();
  try {
    runCli(["init"], dir);
    fs.writeFileSync(path.join(dir, "outside.maera"), "app:\n  title: Out\nwidgets: []\n");
    fs.writeFileSync(path.join(dir, "pages", "helper.ts"), "export const x = 1;\n");

    const outsideWarnings = warnOutsidePages(dir);
    assert.equal(outsideWarnings.length, 1);
    assert.equal(outsideWarnings[0]?.code, "MAERA_OUTSIDE_PAGES");

    const okBuild = runCli(["build"], dir);
    assert.equal(okBuild.status, 0, okBuild.stderr);
    assert.match(okBuild.stderr, /MAERA_OUTSIDE_PAGES/);
    assert.match(okBuild.stderr, /FRAMEWORK_FILE_IN_PAGES/);

    fs.writeFileSync(path.join(dir, "pages", "dup.maera"), "app:\n  title: Dup\nsources:\n  temp:\n    type: mock\nwidgets:\n  - type: stat\n    bind: temp.value\n");
    fs.writeFileSync(path.join(dir, "pages", "dup.html"), "<html><body>dup</body></html>");
    const collisionBuild = runCli(["build"], dir);
    assert.notEqual(collisionBuild.status, 0);
    assert.match(collisionBuild.stderr, /ROUTE_COLLISION/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("inspectHtmlContent: LOCAL_ASSET_REFERENCE with query, CDN_EXTERNAL_DEPENDENCY, and script-scoped JS_MODULE_IMPORT", () => {
  const html = [
    "<!doctype html>",
    "<html>",
    "<head>",
    '  <link rel="stylesheet" href="/src/maera.css?v=1">',
    '  <link rel="stylesheet" href="/styles/local.css?v=1">',
    '  <script src="https://cdn.example.com/chart.js"></script>',
    "</head>",
    "<body>",
    "  <p>Contoh teks import 'foo' from 'bar' dan import('baz') di luar script</p>",
    "  <script>",
    "    import x from './mod.js';",
    "  </script>",
    "</body>",
    "</html>",
  ].join("\n");

  const issues = inspectHtmlContent(html);
  const codes = issues.map((i) => i.code);
  assert.ok(codes.includes("LOCAL_ASSET_REFERENCE"), "should detect /styles/local.css?v=1");
  assert.ok(!issues.some((i) => i.code === "LOCAL_ASSET_REFERENCE" && i.message.includes("maera.css")), "should allow /src/maera.css?v=1");
  assert.ok(codes.includes("CDN_EXTERNAL_DEPENDENCY"), "should detect CDN https://");

  const importIssues = issues.filter((i) => i.code === "JS_MODULE_IMPORT");
  assert.equal(importIssues.length, 1, "should only detect JS_MODULE_IMPORT inside <script>");
  assert.equal(importIssues[0]?.line, 11);
});

test("runDevPages lifecycle: root, nested route, SSE /__maera_events, nested 404 fallback, clean shutdown", { timeout: 30000 }, async () => {
  const dir = tempDir();
  const port = await freePort();
  runCli(["init"], dir);
  fs.mkdirSync(path.join(dir, "pages", "lantai-1"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "pages", "lantai-1", "hvac.maera"),
    "app:\n  title: HVAC\nsources:\n  temp:\n    type: mock\nwidgets:\n  - type: stat\n    bind: temp.value\n",
  );

  const child = spawn(
    process.execPath,
    ["--import", tsxLoader, cli, "dev"],
    {
      cwd: dir,
      env: {
        ...process.env,
        NO_COLOR: "1",
        HOST: "127.0.0.1",
        PORT: String(port),
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  let output = "";
  child.stdout?.on("data", (chunk) => {
    output += String(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    output += String(chunk);
  });

  try {
    await waitFor(() => output.includes("Dashboard aktif di"));

    const rootRes = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(rootRes.status, 200);
    const rootHtml = await rootRes.text();
    assert.match(rootHtml, /id="maera-root"/);
    assert.match(rootHtml, /\/__maera_events/);

    const nestedRes = await fetch(`http://127.0.0.1:${port}/lantai-1/hvac`);
    assert.equal(nestedRes.status, 200);
    const nestedHtml = await nestedRes.text();
    assert.match(nestedHtml, /\.\.\/src\/maera\.css/);
    assert.match(nestedHtml, /\.\.\/src\/maera\.js/);

    const notFoundRes = await fetch(`http://127.0.0.1:${port}/lantai-1/tidak-ada`);
    assert.equal(notFoundRes.status, 404);
    const notFoundHtml = await notFoundRes.text();
    assert.match(notFoundHtml, /href="\/src\/maera\.css"/);
    assert.match(notFoundHtml, /src="\/src\/maera\.js"/);

    const controller = new AbortController();
    const sseRes = await fetch(`http://127.0.0.1:${port}/__maera_events`, { signal: controller.signal });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get("content-type") ?? "", /text\/event-stream/);
    const reader = sseRes.body!.getReader();
    const { value } = await reader.read();
    const chunk = new TextDecoder().decode(value);
    assert.match(chunk, /retry:\s*500/);
    controller.abort();

    // Regresi keamanan: path traversal, null-byte, malformed percent-encoding
    const traversalRes = await fetch(`http://127.0.0.1:${port}/%2e%2e%2fpackage.json`);
    assert.equal(traversalRes.status, 403);

    const backslashTraversalRes = await fetch(`http://127.0.0.1:${port}/..%5cpackage.json`);
    assert.equal(backslashTraversalRes.status, 403);

    const nullByteRes = await fetch(`http://127.0.0.1:${port}/index%00.html`);
    assert.equal(nullByteRes.status, 400);

    const badEncodingRes = await fetch(`http://127.0.0.1:${port}/%ZZ`);
    assert.equal(badEncodingRes.status, 400);

    // Server tetap hidup setelah request malformed
    const afterBadRes = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(afterBadRes.status, 200);
  } finally {
    await stopProcess(child);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
