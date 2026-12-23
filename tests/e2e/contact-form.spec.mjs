/**
 * The contact page posts to our own Worker. These
 * tests never reach it or Turnstile: both are intercepted, so nothing is sent.
 */
import { test, expect } from "@playwright/test";

const ENDPOINT = "https://contact.oriclabs.com/send";
const TURNSTILE = "https://challenges.cloudflare.com/turnstile/**";
const MESSAGE = "Does read_bed keep the strand column?";

/** A stand-in for Turnstile, which adds its answer to the form as the real one does. */
const widget = (token) => `window.turnstile = {
  render(box, options) { window.asked = options; box.innerHTML = '<input type="hidden" name="cf-turnstile-response" value="${token}">'; return "1"; },
  reset() { window.resets = (window.resets || 0) + 1; }
};`;

async function fill(page, token = "token-1") {
  await page.route(TURNSTILE, (route) => route.fulfill({ contentType: "text/javascript", body: widget(token) }));
  await page.goto("/contact.html");
  await page.waitForFunction(() => window.asked);
  await page.getByLabel("Name").fill("Ada Example");
  await page.getByLabel("Email").fill("ada@example.org");
  await page.getByLabel("Subject").fill("BED files");
  await page.getByLabel("Message").fill(MESSAGE);
}

const send = (page) => page.getByRole("button", { name: "Send message" }).click();
const answer = (status, success) => ({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ success }) });

test("the page has the Turnstile widget's site key", async ({ page }) => {
  await page.goto("/contact.html");
  await expect(page.locator("#contact-check")).toHaveAttribute("data-sitekey", /^0x[\w-]{20,}$/);
});

test("sends the message with its check and confirms it", async ({ page }) => {
  let posted = "";
  await page.route(ENDPOINT, async (route) => {
    posted = route.request().postData();
    await route.fulfill(answer(200, true));
  });
  await fill(page);
  await send(page);

  await expect(page.getByRole("status")).toHaveText(/Message sent/);
  for (const [name, value] of [["name", "Ada Example"], ["email", "ada@example.org"], ["subject", "BED files"], ["message", MESSAGE], ["screen", "1280x720"], ["cf-turnstile-response", "token-1"]]) {
    expect(posted).toContain(`name="${name}"\r\n\r\n${value}\r\n`);
  }
  expect(posted).toMatch(/name="tz"\r\n\r\n\S+/);
  expect(await page.evaluate(() => [window.asked.action, window.resets])).toEqual(["contact", 1]);
  await expect(page.getByLabel("Message")).toHaveValue("");
});

test("keeps the message and says so when sending fails", async ({ page }) => {
  await page.route(ENDPOINT, (route) => route.fulfill(answer(502, false)));
  await fill(page);
  await send(page);

  await expect(page.getByRole("alert")).toHaveText(/was not sent/);
  await expect(page.getByLabel("Message")).toHaveValue(MESSAGE);
  await expect(page.getByRole("button", { name: "Send message" })).toBeEnabled();
});

test("sends nothing before the check has finished", async ({ page }) => {
  let posts = 0;
  await page.route(ENDPOINT, (route) => { posts += 1; return route.fulfill(answer(200, true)); });
  await fill(page, "");
  await send(page);
  await expect(page.getByRole("alert")).toHaveText(/has not finished/);
  expect(posts).toBe(0);
});

test("says so when the check cannot load", async ({ page }) => {
  await page.route(TURNSTILE, (route) => route.abort());
  await page.goto("/contact.html");
  await expect(page.getByRole("alert")).toHaveText(/did not load/);
});

test("the footer links to the contact page, not to the missing discussions page", async ({ page }) => {
  await page.goto("/index.html");
  const footer = page.locator("footer");
  await expect(footer.getByRole("link", { name: "Contact" })).toHaveAttribute("href", /contact\.html$/);
  await expect(footer.locator('a[href*="/discussions"]')).toHaveCount(0);
});
