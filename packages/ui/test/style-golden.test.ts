import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CSS } from "../src/styles.js";

/**
 * Golden test ekuivalensi visual.
 *
 * `fixtures/styles-baseline.css` direkam dari CSS sebelum refactor token dan
 * TIDAK BOLEH diedit/di-regenerate kecuali ada keputusan perubahan visual yang
 * disengaja. Jangan "memperbaiki" tes merah dengan regenerate fixture.
 */
const baseline = readFileSync(new URL("./fixtures/styles-baseline.css", import.meta.url), "utf8");

const collapse = (s: string): string => s.replace(/\s+/g, " ").trim();
const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");

function parseRules(css: string): Map<string, string[]> {
  const src = stripComments(css);
  const rules = new Map<string, string[]>();
  const add = (selector: string, decls: string[]): void => {
    const key = collapse(selector);
    rules.set(key, [...(rules.get(key) ?? []), ...decls]);
  };
  const findClose = (from: number): number => {
    let depth = 0;
    for (let j = from; j < src.length; j += 1) {
      if (src[j] === "{") depth += 1;
      else if (src[j] === "}") {
        depth -= 1;
        if (depth === 0) return j;
      }
    }
    throw new Error("CSS tidak seimbang");
  };
  let i = 0;
  const walk = (prefix: string, end: number): void => {
    while (i < end) {
      while (i < end && /\s/.test(src[i]!)) i += 1;
      if (i >= end) break;
      const start = i;
      while (i < end && src[i] !== "{" && src[i] !== "}") i += 1;
      if (i >= end) break;
      if (src[i] === "}") {
        i += 1;
        continue;
      }
      const head = src.slice(start, i).trim();
      const open = i;
      const close = findClose(open);
      if (head.startsWith("@")) {
        i = open + 1;
        walk(`${prefix}${head} > `, close);
      } else {
        const body = src.slice(open + 1, close);
        add(
          prefix + head,
          body
            .split(";")
            .map(collapse)
            .filter(Boolean),
        );
      }
      i = close + 1;
    }
  };
  walk("", src.length);
  return rules;
}

/** Ganti `var(--m-*)` yang dikenal, biarkan yang runtime/asing apa adanya. */
function resolveValue(input: string, tokens: Record<string, string>): string {
  let out = "";
  let i = 0;
  while (i < input.length) {
    const idx = input.indexOf("var(", i);
    if (idx === -1) {
      out += input.slice(i);
      break;
    }
    out += input.slice(i, idx);
    let depth = 0;
    let j = idx + 3;
    for (; j < input.length; j += 1) {
      if (input[j] === "(") depth += 1;
      else if (input[j] === ")") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const inner = input.slice(idx + 4, j);
    let comma = -1;
    let level = 0;
    for (let k = 0; k < inner.length; k += 1) {
      if (inner[k] === "(") level += 1;
      else if (inner[k] === ")") level -= 1;
      else if (inner[k] === "," && level === 0) {
        comma = k;
        break;
      }
    }
    const name = (comma === -1 ? inner : inner.slice(0, comma)).trim();
    if (Object.hasOwn(tokens, name)) {
      out += resolveValue(tokens[name]!, tokens);
    } else {
      out += input.slice(idx, j + 1);
    }
    i = j + 1;
  }
  return out;
}

const splitDecl = (decl: string): [string, string] => {
  const idx = decl.indexOf(":");
  return [decl.slice(0, idx).trim(), decl.slice(idx + 1).trim()];
};

const baselineRules = parseRules(baseline);
const newRules = parseRules(CSS);

function tokenDecls(rules: Map<string, string[]>, selector: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const decl of rules.get(selector) ?? []) {
    const [prop, value] = splitDecl(decl);
    if (prop.startsWith("--m-")) out.set(prop, value);
  }
  return out;
}

const toRecord = (rules: Map<string, string[]>, selector: string): Record<string, string> =>
  Object.fromEntries(tokenDecls(rules, selector));

const baselineLight = { ...toRecord(baselineRules, ":root"), ...toRecord(baselineRules, ".maera") };
const baselineDark = { ...baselineLight, ...toRecord(baselineRules, '.maera[data-theme="dark"]') };
// Resolver untuk CSS yang diuji dibangun dari blok tokennya sendiri, sehingga
// golden test tidak bergantung pada implementasi tokens.ts.
const newLight: Record<string, string> = { ...toRecord(newRules, ".maera"), ...toRecord(newRules, ":root") };
const newDark: Record<string, string> = { ...newLight, ...toRecord(newRules, '.maera[data-theme="dark"]') };

const isThemeSelector = (s: string): boolean => s === ".maera" || s === '.maera[data-theme="dark"]';

const ALLOWED_NEW_RULES = new Set([
  ":root",
  ".maera-visually-hidden",
  '.maera-chart-point[data-visible="false"]',
]);
const ALLOWED_CHANGED: Record<string, Set<string>> = {
  ".maera-grid": new Set(["grid-template-columns:repeat(var(--m-columns, 12), minmax(0, 1fr))", "gap:var(--m-space-sm)"]),
  ".maera-widget": new Set(["border-radius:0"]),
  // `!important` dihapus: aturan container query kini menang karena urutan sumber.
  "@container (max-width: 599px) > .maera-widget": new Set(["grid-column:1/-1", "grid-row:auto"]),
  '@container (min-width: 600px) and (max-width: 959px) > .maera-widget': new Set(["grid-column:span 6"]),
  '@container (min-width: 600px) and (max-width: 959px) > .maera-widget[data-cols="7"],.maera-widget[data-cols="8"],.maera-widget[data-cols="9"], .maera-widget[data-cols="10"],.maera-widget[data-cols="11"],.maera-widget[data-cols="12"]':
    new Set(["grid-column:span 12"]),
};
const ALLOWED_ADDED: Record<string, Set<string>> = {
  ".maera-widget": new Set(["grid-column:span var(--m-cols, 3)"]),
};

test("golden: nilai token yang ada sama dengan baseline", () => {
  const check = (selector: string, baseResolver: Record<string, string>, nextResolver: Record<string, string>) => {
    const base = tokenDecls(baselineRules, selector);
    const next = tokenDecls(newRules, selector);
    for (const [prop, value] of base) {
      assert.ok(next.has(prop), `${selector}: token ${prop} hilang`);
      assert.equal(
        resolveValue(next.get(prop)!, nextResolver),
        resolveValue(value, baseResolver),
        `${selector}: nilai ${prop} berubah`,
      );
    }
  };
  check(".maera", baselineLight, newLight);
  check('.maera[data-theme="dark"]', baselineDark, newDark);
});

test("golden: aturan komponen ekuivalen dengan baseline", () => {
  for (const [selector, baseDecls] of baselineRules) {
    const nextDecls = newRules.get(selector);
    assert.ok(nextDecls, `rule ${selector} hilang`);

    const filter = (decls: string[]): string[] =>
      isThemeSelector(selector) ? decls.filter((d) => !splitDecl(d)[0].startsWith("--m-")) : decls;
    const pool = filter(nextDecls);

    for (const decl of filter(baseDecls)) {
      const target = resolveValue(decl, baselineLight);
      const idx = pool.findIndex((nd) => resolveValue(nd, newLight) === target);
      if (idx !== -1) {
        pool.splice(idx, 1);
        continue;
      }
      const changed = ALLOWED_CHANGED[selector];
      const changedIdx = changed ? pool.findIndex((nd) => changed.has(nd)) : -1;
      assert.notEqual(changedIdx, -1, `deklarasi berubah/hilang di ${selector}: ${decl}`);
      pool.splice(changedIdx, 1);
    }

    for (const leftover of pool) {
      const added = ALLOWED_ADDED[selector];
      assert.ok(added?.has(leftover), `deklarasi baru tak terduga di ${selector}: ${leftover}`);
    }
  }

  for (const selector of newRules.keys()) {
    if (baselineRules.has(selector)) continue;
    assert.ok(ALLOWED_NEW_RULES.has(selector), `rule baru tak terduga: ${selector}`);
  }
});
