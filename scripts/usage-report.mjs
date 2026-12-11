// How many people use bl, from the two counts we have; nothing else exists.
//
//   node scripts/usage-report.mjs [days]     (default 30)
//
// - Update checks: daily totals kept by functions/api/bl/latest.js in the D1
//   database biolang-usage. Each install checks at most once a day, so a
//   day's total is about the number of machines that used bl that day.
// - Downloads: GitHub's count for each release file (installs and upgrades).
//
// Needs `npx wrangler` signed in to the account and `gh` signed in to GitHub.
// Extension users are in the Chrome, Edge and Firefox store dashboards.
import { execFileSync } from "node:child_process";

const days = Number(process.argv[2] || 30);
if (!Number.isInteger(days) || days < 1) throw new Error("days must be a whole number");
const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", shell: process.platform === "win32", maxBuffer: 64 << 20 });

function d1(sql) {
  const out = run("npx", ["--yes", "wrangler@4", "d1", "execute", "biolang-usage", "--remote", "--json", "--command", JSON.stringify(sql)]);
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
}

const since = `date('now', '-${days} days')`;
const perDay = d1(`SELECT day, SUM(checks) AS n, SUM(CASE WHEN ci = 1 THEN checks ELSE 0 END) AS ci FROM update_checks WHERE day > ${since} GROUP BY day ORDER BY day`);
const people = perDay.map((r) => r.n - r.ci);
console.log(`bl update checks, last ${days} days (one per machine per day at most)`);
if (perDay.length === 0) console.log("  none yet");
else {
  const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
  console.log(`  average a day: ${avg(people)} machines, plus ${avg(perDay.map((r) => r.ci))} CI runs`);
  console.log(`  busiest day:   ${Math.max(...people)} machines`);
}
for (const [label, col] of [["version", "version"], ["system", "os || ' ' || arch"]]) {
  const rows = d1(`SELECT ${col} AS k, SUM(checks) AS n FROM update_checks WHERE day > ${since} AND ci = 0 GROUP BY k ORDER BY n DESC`);
  if (rows.length) console.log(`  by ${label}: ` + rows.map((r) => `${r.k} ${r.n}`).join(", "));
}

const releases = JSON.parse(run("gh", ["api", "repos/oriclabs/biolang/releases?per_page=100"]));
console.log("\nbl release downloads from GitHub (archives only, all time)");
let total = 0;
for (const r of releases) {
  const n = r.assets.filter((a) => /\.(zip|tar\.gz)$/.test(a.name)).reduce((s, a) => s + a.download_count, 0);
  total += n;
  if (n) console.log(`  ${r.tag_name.padEnd(10)} ${String(n).padStart(6)}`);
}
console.log(`  ${"total".padEnd(10)} ${String(total).padStart(6)}`);
