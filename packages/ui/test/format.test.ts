import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatValue,
  formatTime,
  chartPath,
  seriesPath,
  timeDomain,
  valueAt,
  niceTicks,
  valueTicks,
  xTickCount,
  nearestIndex,
  chartDomain,
  EMPTY,
} from "../src/format.js";

test("formatValue", () => {
  assert.equal(formatValue(undefined), EMPTY);
  assert.equal(formatValue(null), EMPTY);
  assert.equal(formatValue(NaN), EMPTY);
  assert.equal(formatValue(24.1234), "24.12");
  assert.equal(formatValue(24), "24");
  assert.equal(formatValue(24.1234, 1), "24.1");
  assert.equal(formatValue(24, 2), "24.00");
  assert.equal(formatValue(true), "true");
  assert.equal(formatValue("ON"), "ON");
});

test("chartPath", () => {
  assert.equal(chartPath([1], 10), null);
  const full = chartPath([0, 10], 2, { min: 0, max: 10, width: 100, height: 100, pad: 0 })!;
  assert.equal(full.line, "M0,100 L100,0");
  assert.equal(full.area, "M0,100 L100,0 L100,100 L0,100 Z");
  // data belum penuh: masuk dari kanan
  const part = chartPath([0, 10], 4, { min: 0, max: 10, width: 100, height: 100, pad: 0 })!;
  assert.equal(part.line, "M66.67,100 L100,0");
  // deret datar tidak menghasilkan NaN
  assert.ok(!chartPath([5, 5, 5], 3)!.line.includes("NaN"));
});

test("formatTime HH:MM:SS dan nilai tidak valid", () => {
  const t = new Date(2024, 0, 2, 3, 4, 5).getTime();
  assert.equal(formatTime(t), "03:04:05");
  assert.equal(formatTime(NaN), EMPTY);
  assert.equal(formatTime(Infinity), EMPTY);
});

test("timeDomain", () => {
  assert.deepEqual(timeDomain([]), { lo: 0, hi: 0 });
  assert.deepEqual(timeDomain([NaN, Infinity, 100, 20, 60]), { lo: 20, hi: 100 });
  assert.deepEqual(timeDomain([{ t: 5, v: 1 }, { t: 5, v: 9 }]), { lo: 5, hi: 5 });
});

test("valueTicks 3 tick termasuk domain datar dan terbalik", () => {
  assert.deepEqual(valueTicks(0, 10, 3), [0, 5, 10]);
  assert.deepEqual(valueTicks(10, 0, 3), [0, 5, 10]);
  assert.deepEqual(valueTicks(5, 5, 3), [4, 5, 6]);
  assert.deepEqual(valueTicks(0, 0, 3), [-1, 0, 1]);
  assert.deepEqual(valueTicks(2, 8, 1), [2]);
  for (const tick of valueTicks(NaN, Infinity, 3)) assert.ok(Number.isFinite(tick));
});

test("nearestIndex", () => {
  assert.equal(nearestIndex([], 5), -1);
  assert.equal(nearestIndex([1, 2, 3], NaN), -1);
  assert.equal(nearestIndex([10, 20, 30], 19), 1);
  assert.equal(nearestIndex([10, 20, 30], 26), 2);
  assert.equal(nearestIndex([{ t: 5, v: 0 }, { t: 15, v: 0 }], 6), 0);
});

test("seriesPath 0/1 titik, timestamp identik, dan nilai tidak valid", () => {
  const domain = { lo: 0, hi: 10 };
  assert.equal(seriesPath([], domain), null);
  assert.equal(seriesPath([{ t: 5, v: 5 }], domain), null);
  assert.equal(
    seriesPath([{ t: NaN, v: 1 }, { t: 1, v: Infinity }], domain),
    null,
  );

  const full = seriesPath(
    [
      { t: 0, v: 0 },
      { t: 10, v: 10 },
    ],
    domain,
    { width: 100, height: 100, pad: 0, min: 0, max: 10 },
  )!;
  assert.equal(full.line, "M0,100 L100,0");
  assert.equal(full.area, "M0,100 L100,0 L100,100 L0,100 Z");

  const sameTime = seriesPath(
    [
      { t: 5, v: 0 },
      { t: 5, v: 10 },
    ],
    { lo: 5, hi: 5 },
    { width: 100, height: 100, pad: 0, min: 0, max: 10 },
  )!;
  assert.equal(sameTime.line, "M100,100 L100,0");
  assert.ok(!/NaN|Infinity/.test(sameTime.line + sameTime.area));

  const flat = seriesPath(
    [
      { t: 0, v: 5 },
      { t: 10, v: 5 },
    ],
    domain,
    { width: 100, height: 100, pad: 0 },
  )!;
  assert.ok(!/NaN|Infinity/.test(flat.line + flat.area));
});

test("niceTicks membulatkan domain ke kelipatan rapi", () => {
  const auto = niceTicks(41.66, 78.49, 6);
  assert.deepEqual(auto, { lo: 40, hi: 80, ticks: [40, 50, 60, 70, 80] });
  const locked = niceTicks(0, 100, 6);
  assert.deepEqual(locked, { lo: 0, hi: 100, ticks: [0, 20, 40, 60, 80, 100] });
  const flat = niceTicks(5, 5, 4);
  assert.ok(flat.ticks.length >= 2);
  assert.ok(flat.ticks.every((t) => Number.isFinite(t)));
});

test("niceTicks dengan multipleOf memaksa tick kelipatan tertentu", () => {
  const narrow = niceTicks(1, 9, 4, { multipleOf: 5 });
  assert.deepEqual(narrow, { lo: 0, hi: 10, ticks: [0, 5, 10] });
  const pct = niceTicks(51, 88, 6, { multipleOf: 5 });
  assert.ok(pct.lo <= 51 && pct.hi >= 88);
  assert.ok(pct.ticks.every((t) => Number.isInteger(t) && t % 5 === 0));
  const full = niceTicks(0, 100, 6, { multipleOf: 5 });
  assert.deepEqual(full, { lo: 0, hi: 100, ticks: [0, 20, 40, 60, 80, 100] });
});

test("chartDomain memakai min/max hanya bila keduanya ada, selain itu rentang data", () => {
  const points = [
    { t: 1, v: 20 },
    { t: 2, v: 30 },
  ];
  assert.deepEqual(chartDomain(points, { min: 15, max: 40 }), { lo: 15, hi: 40 });
  assert.deepEqual(chartDomain(points, { min: 15 }), { lo: 20, hi: 30 });
  assert.deepEqual(chartDomain(points, { max: 40 }), { lo: 20, hi: 30 });
  assert.deepEqual(chartDomain(points), { lo: 20, hi: 30 });
  assert.deepEqual(chartDomain([], {}), { lo: 0, hi: 1 });
  assert.deepEqual(
    chartDomain([
      { t: 1, v: -10 },
      { t: 2, v: 30 },
    ]),
    { lo: -10, hi: 30 },
  );
  assert.deepEqual(
    chartDomain([
      { t: 1, v: NaN },
      { t: 2, v: 5 },
    ]),
    { lo: 5, hi: 5 },
  );
});

test("xTickCount dibatasi waktu, lebar plot, dan maksimum", () => {
  assert.equal(xTickCount(0, 300), 1);
  assert.equal(xTickCount(3000, 248), 3);
  assert.equal(xTickCount(3000, 800), 4);
  assert.equal(xTickCount(60000, 300), 4);
  assert.equal(xTickCount(60000, 800), 5);
  assert.equal(xTickCount(3000, 0), 2);
});

test("valueAt interpolasi linear, hold di ujung, dan null sebelum data", () => {
  const points = [
    { t: 10, v: 20 },
    { t: 20, v: 40 },
  ];
  assert.equal(valueAt(points, 5), null);
  assert.equal(valueAt(points, 10), 20);
  assert.equal(valueAt(points, 15), 30);
  assert.equal(valueAt(points, 20), 40);
  assert.equal(valueAt(points, 25), 40);
  assert.equal(valueAt([], 10), null);
  assert.equal(valueAt(points, NaN), null);
});