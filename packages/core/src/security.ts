/**
 * Utilitas keamanan bersama untuk mencegah mutasi/bypass prototipe.
 * Murni TypeScript tanpa dependensi DOM maupun Node.
 */

const UNSAFE_PATH_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

/** Apakah satu segmen jalur dapat memicu prototype pollution / akses warisan? */
export function isUnsafePathSegment(segment: string): boolean {
  return UNSAFE_PATH_SEGMENTS.has(segment);
}
