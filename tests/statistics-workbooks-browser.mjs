// Page-level validation for every Statistics, Plainly workbook.
//
// Needs a static server on 127.0.0.1:3000 (npm run serve). The optional data
// bundle is fulfilled from its owning sibling repository, exactly as the Pages
// workflow copies it into the deployed site.
import { chromium } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const ORIGIN = "http://127.0.0.1:3000";
const statisticsRoot = path.resolve(
  process.env.BIOLANG_STATISTICS_SOURCE || path.join("..", "biolang-statistics"),
);
const workbookRoot = path.join(statisticsRoot, "workbooks");
const bundle = await fs.readFile(path.join(statisticsRoot, "browser", "statdata.json"), "utf8");
const workbooks = (await fs.readdir(workbookRoot))
  .filter(name => /^w\d.*\.bln$/.test(name))
  .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));

if (workbooks.length < 16) throw new Error(`expected at least 16 workbooks, found ${workbooks.length}`);

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
let bundleRequests = 0;
await page.route("**/notebook/packages/statdata.json", async route => {
  bundleRequests += 1;
  await route.fulfill({ status: 200, contentType: "application/json", body: bundle });
});
const pageErrors = [];
page.on("pageerror", error => pageErrors.push(error.message));

try {
  await page.goto(`${ORIGIN}/notebook/`, { waitUntil: "networkidle" });
  for (const name of workbooks) {
    await page.locator("#notebook-file-input").setInputFiles(path.join(workbookRoot, name));
    await page.locator("#notebook-panel").waitFor();
    await page.locator("#run-all-button").click();
    await page.waitForFunction(
      () => /Notebook finished successfully|Stopped at code cell|could not be downloaded|failed its .*check/.test(
        document.querySelector("#notice")?.textContent || "",
      ),
      null,
      { timeout: 180_000 },
    );
    const message = (await page.locator("#notice").innerText()).trim();
    if (message !== "Notebook finished successfully.") {
      const errors = await page.locator(".nb-cell [data-role='output']").allInnerTexts();
      throw new Error(`${name}: ${message}\n${errors.filter(Boolean).join("\n")}`);
    }
  }

  if (bundleRequests !== 1) {
    throw new Error(`statdata should download once on demand, observed ${bundleRequests} requests`);
  }
  if (pageErrors.length) throw new Error(`browser errors: ${pageErrors.join("; ")}`);
  console.log(`all ${workbooks.length} statistics workbooks passed in /notebook; statdata downloaded once on demand`);
} finally {
  await browser.close();
}
