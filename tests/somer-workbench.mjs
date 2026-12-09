// Runs a script from the Workbench on a real SOMER. Needs:
// - the built site on port 3000 (npm run serve);
// - SOMER in development mode, allowing this site's origin, from a somer
//   checkout: SOMER_DEV_MODE=true SOMER_CORS_ORIGINS=http://127.0.0.1:3000
//   cargo run -p somer-server
// - SOMER_TOKEN set to the user token that SOMER logs when it starts.
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  headless: true,
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
const network = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("response", (response) => {
  if (response.url().includes("/v1/jobs")) {
    void response.json()
      .then((body) => network.push(`${response.status()} ${response.url()} ${body.status || ""}`))
      .catch(() => network.push(`${response.status()} ${response.url()}`));
  }
});

try {
  await page.goto("http://127.0.0.1:3000/workbench.html");
  await page.locator('[data-tab="editor"]').click();
  await page.locator("#editor-code").fill('println("SOMER_STUDIO_OK")');
  await page.locator("#execution-target").selectOption("somer");
  // A development-mode SOMER makes a new token each run and logs it; pass it
  // as SOMER_TOKEN.
  await page.locator("#somer-token").fill(process.env.SOMER_TOKEN ?? "");
  await page.locator("#runtime-test").click();
  await page.getByText(/^SOMER \d+\.\d+\.\d+ as Developer$/).waitFor();
  await page.locator("#runtime-close").click();
  await page.locator("#editor-run").click();
  await page.waitForTimeout(3_000);
  const output = await page.locator("#editor-output").innerText();
  if (!output.includes("SOMER_STUDIO_OK") || !output.includes("SOMER job succeeded")) {
    throw new Error(`Incomplete Studio output: ${output}; browser errors: ${errors.join("; ")}; network: ${network.join("; ")}`);
  }
  if (errors.length) throw new Error(`Browser errors: ${errors.join("; ")}`);
  console.log("Studio SOMER execution passed");
} finally {
  await browser.close();
}
