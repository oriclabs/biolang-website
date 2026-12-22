#!/usr/bin/env node
/**
 * Run the Playground's plot and data examples with an installed `bl`.
 *
 * The site's own engine is built from BioLang's main branch, which can be
 * ahead of the release: an example that works in the page may not work in the
 * version people install. This one says so.
 *
 *   BIOLANG_CLI=bl node scripts/check-playground-examples.mjs
 *
 * The database examples ask live services, so they are left out.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { examples } from "./build-playground-examples.mjs";

const bl = process.env.BIOLANG_CLI || "bl";
const folder = mkdtempSync(path.join(tmpdir(), "bl-playground-"));
let ran = 0;
let failed = 0;
try {
  for (const { name, code, network } of examples()) {
    if (!code || network) continue;
    const file = path.join(folder, "example.bl");
    writeFileSync(file, code);
    const result = spawnSync(bl, ["run", file], {
      cwd: folder, encoding: "utf8", maxBuffer: 1 << 28, env: { ...process.env, BIOLANG_NO_UPDATE_CHECK: "1" },
    });
    ran += 1;
    if (result.status === 0) continue;
    failed += 1;
    const why = result.error ? String(result.error) : result.stderr.split("\n").find((line) => /error/i.test(line));
    console.error(`FAILED ${name}: ${why ?? `exit ${result.status}`}`);
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
}
console.log(`${ran} Playground examples run, ${failed} failed`);
process.exit(failed || !ran ? 1 : 0);
