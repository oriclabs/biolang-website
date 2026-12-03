/**
 * The contact page posts to Web3Forms. These tests never reach the real
 * service: the request is intercepted, so nothing is sent to anyone.
 */
import { test, expect } from "@playwright/test";

const ENDPOINT = "https://api.web3forms.com/submit";
const ACCESS_KEY = "eb6b3789-7ae7-48ed-b06f-3b67772db815";

async function fill(page) {
  await page.goto("/contact.html");
  await page.getByLabel("Name").fill("Ada Example");
  await page.getByLabel("Email").fill("ada@example.org");
  await page.getByLabel("Message").fill("Does read_bed keep the strand column?");
}

test("sends the message to Web3Forms and confirms it", async ({ page }) => {
  let posted = null;
  await page.route(ENDPOINT, async (route) => {
    posted = JSON.parse(route.request().postData());
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ success: true }) });
  });
  await fill(page);
  await page.getByRole("button", { name: "Send message" }).click();

  await expect(page.getByRole("status")).toHaveText(/Message sent/);
  expect(posted).toMatchObject({
    access_key: ACCESS_KEY,
    name: "Ada Example",
    email: "ada@example.org",
    message: "Does read_bed keep the strand column?",
  });
  await expect(page.getByLabel("Message")).toHaveValue("");
});

test("keeps the message and says so when sending fails", async ({ page }) => {
  await page.route(ENDPOINT, (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ success: false }) })
  );
  await fill(page);
  await page.getByRole("button", { name: "Send message" }).click();

  await expect(page.getByRole("alert")).toHaveText(/was not sent/);
  await expect(page.getByLabel("Message")).toHaveValue("Does read_bed keep the strand column?");
  await expect(page.getByRole("button", { name: "Send message" })).toBeEnabled();
});

test("the footer links to the contact page, not to the missing discussions page", async ({ page }) => {
  await page.goto("/index.html");
  const footer = page.locator("footer");
  await expect(footer.getByRole("link", { name: "Contact" })).toHaveAttribute("href", /contact\.html$/);
  await expect(footer.locator('a[href*="/discussions"]')).toHaveCount(0);
});
