// The bl update-check endpoint (functions/api/bl/latest.js): what it counts,
// what it refuses to keep, and what it answers.
import assert from "node:assert/strict";
import test from "node:test";
import { tallyFor, utcDay, onRequestGet, SCHEMA } from "../functions/api/bl/latest.js";

const params = (q) => new URL("https://biolang.dev/api/bl/latest?" + q).searchParams;
const RELEASE = {
  tag_name: "v1.9.0", html_url: "https://github.com/oriclabs/biolang/releases/tag/v1.9.0",
  id: 123, author: { login: "someone" }, body: "notes",
  assets: [{ name: "bl-linux-x86_64.tar.gz", browser_download_url: "https://example.org/a", download_count: 5, uploader: {} }],
};

function fakeDb() {
  const runs = [];
  return {
    runs,
    prepare(sql) { return { bind: (...args) => ({ run: async () => { runs.push({ sql, args }); } }) }; },
  };
}
function call(query, { db = fakeDb(), fetchImpl, cache = null, assets } = {}) {
  const pending = [];
  const fetched = [];
  const f = fetchImpl || (async (url) => { fetched.push(url); return new Response(JSON.stringify(RELEASE)); });
  return onRequestGet(
    { request: new Request("https://biolang.dev/api/bl/latest" + (query ? "?" + query : "")), env: { USAGE: db, ASSETS: assets }, waitUntil: (p) => pending.push(p) },
    { fetch: f, cache, now: () => new Date("2026-12-10T23:30:00Z") }
  ).then(async (res) => { await Promise.all(pending); return { res, db, fetched }; });
}

test("known values are counted as sent", () => {
  assert.deepEqual(tallyFor(params("v=1.9.0&os=linux&arch=x86_64&ci=0")), { product: "bl", version: "1.9.0", os: "linux", arch: "x86_64", ci: 0 });
  assert.deepEqual(tallyFor(params("v=2.0.0-rc.1&os=macos&arch=aarch64&ci=1")), { product: "bl", version: "2.0.0-rc.1", os: "macos", arch: "aarch64", ci: 1 });
});

test("anything else becomes 'other', so a caller cannot store something that identifies it", () => {
  assert.deepEqual(tallyFor(params("v=1.9.0-alice.laptop.example.org&os=raj-pc&arch=x86_64;DROP&ci=yes")),
    { product: "bl", version: "other", os: "other", arch: "other", ci: 0 });
  assert.equal(tallyFor(params("v=" + "1".repeat(400))).version, "other");
  assert.equal(tallyFor(params("")), null);
  assert.equal(tallyFor(params("utm=x")), null);
});

test("a check adds one to that day's row and nothing else", async () => {
  const { res, db } = await call("v=1.9.0&os=windows&arch=x86_64&ci=0");
  assert.equal(res.status, 200);
  assert.equal(db.runs.length, 1);
  assert.match(db.runs[0].sql, /ON CONFLICT .* DO UPDATE SET checks = checks \+ 1/);
  assert.deepEqual(db.runs[0].args, ["2026-12-10", "bl", "1.9.0", "windows", "x86_64", 0]);
  assert.equal(utcDay(new Date("2026-12-31T23:59:59Z")), "2026-12-31");
});

test("a request without bl's values is answered but not counted", async () => {
  const { res, db } = await call("");
  assert.equal(res.status, 200);
  assert.equal(db.runs.length, 0);
});

test("the answer is the release fields bl reads, nothing more", async () => {
  const { res } = await call("v=1.9.0&os=linux&arch=x86_64");
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await res.json(), {
    tag_name: "v1.9.0", html_url: RELEASE.html_url,
    assets: [{ name: "bl-linux-x86_64.tar.gz", browser_download_url: "https://example.org/a" }],
  });
});

test("GitHub is asked at most once an hour per cache", async () => {
  const store = new Map();
  const cache = { match: async (k) => store.get(k)?.clone(), put: async (k, v) => { store.set(k, v); } };
  const fetched = [];
  const fetchImpl = async (url) => { fetched.push(url); return new Response(JSON.stringify(RELEASE)); };
  await call("v=1.9.0&os=linux&arch=x86_64", { cache, fetchImpl });
  const { res } = await call("v=1.9.0&os=linux&arch=x86_64", { cache, fetchImpl });
  assert.equal(fetched.length, 1);
  assert.equal((await res.json()).tag_name, "v1.9.0");
});

test("when GitHub fails the check still counts, and bl is told to ask GitHub itself", async () => {
  const { res, db } = await call("v=1.9.0&os=linux&arch=x86_64", { fetchImpl: async () => new Response("rate limited", { status: 403 }) });
  assert.equal(res.status, 502);
  assert.equal(db.runs.length, 1);
});

test("a failing database never fails the answer", async () => {
  const db = { prepare() { return { bind() { return { run: async () => { throw new Error("D1 down"); } }; } }; } };
  const { res } = await call("v=1.9.0&os=linux&arch=x86_64", { db });
  assert.equal(res.status, 200);
});

test("the first check creates the table, then counts", async () => {
  let made = false;
  const runs = [];
  const db = {
    prepare(sql) {
      return { run: async () => { made = true; runs.push(sql); }, bind: (...args) => ({ run: async () => {
        if (!made) throw new Error("D1_ERROR: no such table: update_checks: SQLITE_ERROR");
        runs.push(args);
      } }) };
    },
  };
  const { res } = await call("v=1.9.0&os=linux&arch=x86_64", { db });
  assert.equal(res.status, 200);
  assert.equal(runs[0], SCHEMA);
  assert.deepEqual(runs[1], ["2026-12-10", "bl", "1.9.0", "linux", "x86_64", 0]);
});

test("the release the publish job recorded is served without asking GitHub", async () => {
  const recorded = { tag_name: "v1.9.1", html_url: "h", assets: [{ name: "a", browser_download_url: "b" }] };
  const asked = [];
  const assets = { fetch: async (url) => { asked.push(String(url)); return new Response(JSON.stringify(recorded)); } };
  const { res, fetched } = await call("v=1.9.0&os=linux&arch=x86_64", { assets });
  assert.deepEqual(asked, ["https://biolang.dev/api/bl/release.json"]);
  assert.equal(fetched.length, 0);
  assert.deepEqual(await res.json(), recorded);
});

test("without a recorded release, or with a broken one, GitHub is asked", async () => {
  for (const body of [null, "{not json", JSON.stringify({ tag_name: 5 })]) {
    const assets = { fetch: async () => (body === null ? new Response("missing", { status: 404 }) : new Response(body)) };
    const { res, fetched } = await call("v=1.9.0&os=linux&arch=x86_64", { assets });
    assert.equal(fetched.length, 1);
    assert.equal((await res.json()).tag_name, "v1.9.0");
  }
});
