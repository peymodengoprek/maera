import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { COMPONENT_CSS } from "../src/components.js";
import { DESIGN_TOKENS } from "../src/tokens.js";

const srcDir = fileURLToPath(new URL("../src/", import.meta.url));
const sourceFiles = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));

function read(name: string): string {
  return readFileSync(srcDir + name, "utf8");
}

/** Variabel yang memang di-set dari JavaScript (mount.ts), bukan token desain. */
const RUNTIME_VARS = new Set(["--m-cols", "--m-rows", "--m-columns"]);

const manifestUrl = new URL("../token-manifest.json", import.meta.url);

test("guard: tidak ada literal warna di luar tokens.ts", () => {
  const color = /(#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\()/;
  for (const file of sourceFiles) {
    if (file === "tokens.ts") continue;
    const match = read(file).match(color);
    assert.equal(
      match,
      null,
      `${file} memuat literal warna '${match?.[0]}' - pindahkan ke tokens.ts`,
    );
  }
});

test("guard: box-shadow memakai token di luar tokens.ts", () => {
  for (const file of sourceFiles) {
    if (file === "tokens.ts") continue;
    const text = read(file);
    const literal = /box-shadow:\s*(?!var\()/.exec(text);
    assert.equal(literal, null, `${file} memuat box-shadow literal - gunakan var(--m-*)`);
  }
});

test("guard: tidak ada inline style selain setProperty(--m-*)", () => {
  for (const file of sourceFiles) {
    const text = read(file);

    assert.doesNotMatch(text, /setAttribute\(\s*["']style["']/, `${file} memakai setAttribute("style")`);

    for (const m of text.matchAll(/\.style\.([A-Za-z]+)\s*=/g)) {
      const prop = m[1]!;
      assert.equal(prop, "setProperty", `${file} menetapkan .style.${prop} secara langsung`);
      const after = text.slice(m.index! + m[0].length - 1);
      assert.match(
        after,
        /^\s*=\s*\(?\s*["']--m-/,
        `${file}: setProperty hanya boleh untuk custom property --m-*`,
      );
    }
  }
});

test("guard: var(--m-*) terdeklarasi dan token terpakai", () => {
  const declaredInTokens = new Set(Object.keys(DESIGN_TOKENS));
  const declaredInComponents = new Set(
    [...COMPONENT_CSS.matchAll(/(--m-[A-Za-z0-9-]+)\s*:/g)].map((m) => m[1]!),
  );
  const used = new Set([...COMPONENT_CSS.matchAll(/var\(\s*(--m-[A-Za-z0-9-]+)/g)].map((m) => m[1]!));
  const manifest = JSON.parse(readFileSync(manifestUrl, "utf8")) as { tokens: string[] };

  for (const name of used) {
    const known = declaredInTokens.has(name) || declaredInComponents.has(name) || RUNTIME_VARS.has(name);
    assert.ok(known, `var(${name}) dipakai tetapi tidak terdeklarasi`);
  }

  for (const name of declaredInComponents) {
    assert.ok(used.has(name), `${name} dideklarasikan di components.ts tetapi tidak dipakai`);
  }

  for (const name of declaredInTokens) {
    const publicToken = manifest.tokens.includes(name);
    assert.ok(
      used.has(name) || publicToken,
      `${name} tidak dipakai dan tidak tercantum di token-manifest.json`,
    );
  }

  for (const name of RUNTIME_VARS) {
    assert.equal(declaredInTokens.has(name), false, `${name} adalah variabel runtime, bukan token desain`);
  }
});
