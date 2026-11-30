import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const temp = mkdtempSync(join(tmpdir(), "qiudazi-round34-"));
const out = join(temp, "out");
const tsc = join(root, "node_modules", ".bin", "tsc");
const fixtures = [
  "reverse-empty-derived-name.test.cjs",
  "reverse-http-status.test.cjs",
  "reverse-separator-address.test.cjs",
  "explicit-separator-name.test.cjs",
  "search-empty-address.test.cjs",
];

try {
  const compile = spawnSync(
    tsc,
    [
      "src/utils/mapProvider.ts",
      "--strict",
      "--target",
      "ES2022",
      "--module",
      "commonjs",
      "--lib",
      "ES2022,DOM",
      "--outDir",
      out,
    ],
    { cwd: root, encoding: "utf8" },
  );
  if (compile.status !== 0) {
    process.stderr.write(compile.stderr || compile.stdout);
    process.exit(1);
  }
  for (const fixture of fixtures) {
    const result = spawnSync(
      process.execPath,
      [
        join(root, "scripts", "fixtures", "v8-round34", fixture),
        join(out, "mapProvider.js"),
      ],
      { cwd: root, encoding: "utf8" },
    );
    process.stdout.write(result.stdout);
    process.stderr.write(result.stderr);
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
  console.log("V8 round34 map-provider regression suite passed.");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
