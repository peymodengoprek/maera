import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DESIGN_TOKENS } from "../src/tokens.js";

/**
 * Kontrak publik `--m-*`. Manifest adalah file terpisah yang dikomit agar
 * perubahan kontrak muncul sebagai diff tersendiri, bukan terselip di kode.
 * Untuk perubahan kontrak yang disengaja: perbarui manifest dengan sengaja.
 */
const manifestUrl = new URL("../token-manifest.json", import.meta.url);

test("token-manifest.json sinkron dengan DESIGN_TOKENS", () => {
  const manifest = JSON.parse(readFileSync(manifestUrl, "utf8")) as { tokens: string[] };
  assert.deepEqual(
    [...manifest.tokens].sort(),
    Object.keys(DESIGN_TOKENS).sort(),
    "Manifest token tidak sinkron - perbarui packages/ui/token-manifest.json secara sengaja",
  );
});
