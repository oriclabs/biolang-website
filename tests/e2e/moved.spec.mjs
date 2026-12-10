// BioPeek, BioGist and BioKhoj moved to their own subdomains. The old pages
// forward with the query and #part intact; moved/export.html hands each app
// its own saved data and nothing else; installed copies of the old BioKhoj
// let go of their cache. https://biolang.dev and the new addresses are
// served from local files or stand-ins, so nothing leaves the machine.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const stub = (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>new</title>" });

for (const [page, target] of [
  ["/viewer.html", "https://peek.biolang.dev/"],
  ["/viewer", "https://peek.biolang.dev/"],
  ["/biogist.html", "https://gist.biolang.dev/"],
  ["/biokhoj/", "https://khoj.biolang.dev/"],
  ["/biokhoj/help.html", "https://khoj.biolang.dev/help"],
]) {
  test(`${page} forwards to ${target} with the query and #part`, async ({ page: tab, context }) => {
    await context.route(target.replace(/\/[^/]*$/, "/") + "**", stub);
    await tab.goto(`${page}?url=https%3A%2F%2Fexample.org%2Fa.vcf#name=a.vcf`);
    await expect(tab).toHaveURL(`${target}?url=https%3A%2F%2Fexample.org%2Fa.vcf#name=a.vcf`);
  });
}

// ── The hand-over page ────────────────────────────────────────────────

function serveMoved(route) {
  const file = path.join(ROOT, "moved", path.basename(new URL(route.request().url()).pathname));
  if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
  return route.fulfill({ status: 200, contentType: file.endsWith(".js") ? "text/javascript" : "text/html", body: fs.readFileSync(file) });
}

/** Asks the hand-over page from `origin`; returns what it answered within a second. */
async function ask(context, origin, parts) {
  await context.route(`${origin}/ask`, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>ask</title>" }));
  const page = await context.newPage();
  await page.goto(`${origin}/ask`);
  return page.evaluate(async (parts) => {
    const got = [];
    const frame = document.createElement("iframe");
    frame.src = "https://biolang.dev/moved/export.html";
    window.addEventListener("message", (e) => {
      if (e.origin !== "https://biolang.dev") return;
      got.push(e.data);
      if (e.data.part === "ready") for (const part of parts) frame.contentWindow.postMessage({ type: "biolang-move/1", part }, "https://biolang.dev");
    });
    document.body.appendChild(frame);
    await new Promise((r) => setTimeout(r, 1000));
    return got;
  }, parts);
}

async function seedOldSite(context) {
  await context.route("https://biolang.dev/moved/**", serveMoved);
  await context.route("https://biolang.dev/seed", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>old</title>" }));
  const old = await context.newPage();
  await old.goto("https://biolang.dev/seed");
  await old.evaluate(() => new Promise((resolve) => {
    localStorage.setItem("theme", "light");
    localStorage.setItem("vw-heatmap", "0");
    localStorage.setItem("biokhoj-theme", "dark");
    const req = indexedDB.open("BioPeekHistory", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files", { keyPath: "id" }).createIndex("date", "date");
    req.onsuccess = () => {
      const tx = req.result.transaction("files", "readwrite");
      tx.objectStore("files").put({ id: "f1", name: "a.vcf", date: 1, content: "x" });
      tx.oncomplete = () => { req.result.close(); resolve(); };
    };
  }));
  return old;
}

test("each app gets only its own data, and clearing leaves the site's theme", async ({ context }) => {
  const old = await seedOldSite(context);
  const peek = await ask(context, "https://peek.biolang.dev", ["send"]);
  expect(peek.map((m) => m.part)).toEqual(["ready", "keys", "database", "done"]);
  expect(peek[1].keys).toEqual({ theme: "light", "vw-heatmap": "0" });
  expect(peek[2].database).toMatchObject({ name: "BioPeekHistory", version: 1 });
  expect(peek[2].database.stores[0]).toMatchObject({ name: "files", keyPath: "id", rows: [{ key: "f1", value: { name: "a.vcf" } }] });

  const khoj = await ask(context, "https://khoj.biolang.dev", ["send"]);
  expect(khoj.map((m) => m.part)).toEqual(["ready", "keys", "done"]); // it has no BioKhoj database
  expect(khoj[1].keys).toEqual({ "biokhoj-theme": "dark" });
  // Asking does not create the database it looked for.
  expect(await old.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).toEqual(["BioPeekHistory"]);

  const cleared = await ask(context, "https://peek.biolang.dev", ["clear"]);
  expect(cleared.map((m) => m.part)).toEqual(["ready", "cleared"]);
  expect(await old.evaluate(async () => ({
    keys: Object.keys(localStorage).sort(),
    databases: (await indexedDB.databases()).map((d) => d.name),
  }))).toEqual({ keys: ["biokhoj-theme", "theme"], databases: [] });
});

test("any other site gets nothing", async ({ context }) => {
  await seedOldSite(context);
  for (const origin of ["https://example.org", "https://biolang.dev.example.org", "http://peek.biolang.dev"]) {
    const got = await ask(context, origin, ["send", "clear"]);
    expect(got.map((m) => m.part), origin).toEqual(["ready"]);
  }
});

// ── Installed copies of the old BioKhoj ───────────────────────────────

test("the old BioKhoj worker deletes its cache and unregisters, leaving the site's cache", async ({ page }) => {
  await page.goto("/index.html");
  const after = await page.evaluate(async () => {
    await (await caches.open("biokhoj-v2")).put("/biokhoj/app.js", new Response("old"));
    await (await caches.open("biolang-site-keep")).put("/x", new Response("site"));
    await navigator.serviceWorker.register("/biokhoj/sw.js", { scope: "/biokhoj/" });
    for (let i = 0; i < 50; i++) {
      const regs = await navigator.serviceWorker.getRegistrations();
      if (!regs.some((r) => r.scope.endsWith("/biokhoj/"))) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    return {
      registered: (await navigator.serviceWorker.getRegistrations()).some((r) => r.scope.endsWith("/biokhoj/")),
      caches: (await caches.keys()).filter((k) => k.startsWith("biokhoj") || k === "biolang-site-keep").sort(),
    };
  });
  expect(after).toEqual({ registered: false, caches: ["biolang-site-keep"] });
});
