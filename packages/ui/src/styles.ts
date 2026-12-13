/**
 * Titik masuk tunggal gaya Maera: merakit CSS dari token desain dan CSS
 * komponen, lalu menyuntikkannya sekali per dokumen.
 *
 * Arah desain didefinisikan di `tokens.ts`; aturan komponen di `components.ts`.
 */
import { COMPONENT_CSS } from "./components.js";
import { buildThemeCss } from "./tokens.js";

export const STYLE_ID = "maera-styles";

export const CSS = `${buildThemeCss()}\n${COMPONENT_CSS}`;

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
