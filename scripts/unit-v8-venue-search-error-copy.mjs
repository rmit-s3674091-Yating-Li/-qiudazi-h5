import assert from "node:assert/strict";
import { readFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = await readFile("src/utils/venueSearchError.ts", "utf8");
const temp = await mkdtemp(join(tmpdir(), "qiudazi-v8-search-copy-"));
try {
  const compiled = ts.transpileModule(source, {
    fileName: "VenueSearchFailureCopy.tsx",
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ES2022,
    },
    reportDiagnostics: true,
  });
  assert.equal(compiled.diagnostics?.length ?? 0, 0);
  const modulePath = join(temp, "VenueSearchFailureCopy.mjs");
  await writeFile(modulePath, compiled.outputText, "utf8");
  const { venueSearchFailureMessage } = await import(
    pathToFileURL(modulePath).href
  );
  const cases = [
    ["PLACE_SEARCH_RATE_LIMITED", "地点查询触发频率限制，请稍候再试。"],
    ["VENUE_PROVIDER_TIMEOUT", "地点查询超时，请重试或手动填写场馆。"],
    [
      "PLACE_SEARCH_NETWORK_ERROR",
      "无法连接地点服务，请检查网络或手动填写场馆。",
    ],
    [
      "PLACE_SEARCH_PROVIDER_UNAVAILABLE",
      "地点服务暂时不可用，你可以手动填写场馆。",
    ],
    [
      "PLACE_SEARCH_INVALID_RESPONSE",
      "地点服务返回了无效数据，你可以手动填写场馆。",
    ],
  ];
  for (const [code, expected] of cases) {
    assert.equal(venueSearchFailureMessage(new Error(code), false), expected);
  }
  assert.match(
    venueSearchFailureMessage(new Error("UNKNOWN"), false),
    /暂时不可用/,
  );
  assert.match(
    venueSearchFailureMessage(new Error("UNKNOWN"), true),
    /temporarily unavailable/,
  );
  console.log(`${cases.length + 2} venue search error-copy assertions passed`);
} finally {
  await rm(temp, { recursive: true, force: true });
}
