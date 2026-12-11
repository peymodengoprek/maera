#!/usr/bin/env node
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

const rootPkg = readJson(join(root, "package.json"));
const packagesDir = join(root, "packages");
const packages = readdirSync(packagesDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => join(packagesDir, entry.name))
  .map((dir) => {
    try {
      return { dir, pkg: readJson(join(dir, "package.json")) };
    } catch {
      return null;
    }
  })
  .filter((entry) => entry !== null);

const byName = new Map(packages.map(({ pkg }) => [pkg.name, pkg]));
const issues = [];

for (const { pkg } of packages) {
  for (const field of ["dependencies", "devDependencies", "peerDependencies"]) {
    for (const [dep, range] of Object.entries(pkg[field] ?? {})) {
      if (!dep.startsWith("@maera-js/")) continue;
      const target = byName.get(dep);
      if (!target) {
        issues.push(`${pkg.name}: dependensi internal ${dep} tidak ada di workspace`);
        continue;
      }
      const expected = `^${target.version}`;
      if (range !== expected) {
        issues.push(`${pkg.name}: ${field}.${dep} = ${range}, seharusnya ${expected}`);
      }
    }
  }
}

try {
  const lock = readJson(join(root, "package-lock.json"));
  if (lock.version !== rootPkg.version) {
    issues.push(`package-lock.json: version ${lock.version} != root ${rootPkg.version}`);
  }
  const lockRoot = lock.packages?.[""]?.version;
  if (lockRoot !== rootPkg.version) {
    issues.push(`package-lock.json: packages[""].version ${lockRoot} != root ${rootPkg.version}`);
  }
} catch (error) {
  issues.push(`package-lock.json tidak dapat dibaca: ${error.message}`);
}

const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");
if (!changelog.includes(`## [${rootPkg.version}]`)) {
  issues.push(`CHANGELOG.md: heading "## [${rootPkg.version}]" tidak ditemukan`);
}

console.log(`maera-monorepo ${rootPkg.version}`);
for (const { pkg } of packages) console.log(`  ${pkg.name.padEnd(18)} ${pkg.version}`);

if (issues.length > 0) {
  console.error(`\ncheck:versions gagal (${issues.length} masalah):`);
  for (const issue of issues) console.error(`  - ${issue}`);
  process.exit(1);
}

console.log("\ncheck:versions OK");
