// GET /api/bl/latest?v=1.9.0&os=linux&arch=x86_64&ci=0
//
// The daily update check of the `bl` command line. It answers with the latest
// BioLang release, the fields bl reads from GitHub's release API, and adds one
// to today's count for the caller's version, operating system, processor and
// whether it is a CI machine.
//
// That count is all that is kept: no IP address, no identifier, no user
// agent, nothing per request. Values outside the known sets are stored as
// "other", so nothing a caller sends can identify it. bl skips this endpoint
// when DO_NOT_TRACK is set, and checks nothing when BIOLANG_NO_UPDATE_CHECK is
// set. See privacy.html#bl.

const RELEASE_API = "https://api.github.com/repos/oriclabs/biolang/releases/latest";
// Written by the publish job (.github/workflows/pages.yml), which runs every
// six hours with a GitHub token. Reading it avoids asking GitHub per request:
// GitHub limits unsigned API calls per IP address, and Cloudflare's addresses
// are shared with many other sites.
const RELEASE_FILE = "/api/bl/release.json";
const CACHE_KEY = "https://biolang.dev/__cache/bl-latest-release";
const CACHE_SECONDS = 3600;

const OS = new Set(["linux", "macos", "windows", "freebsd"]);
const ARCH = new Set(["x86_64", "aarch64", "arm", "x86"]);
const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}(?:-[0-9A-Za-z.]{1,20})?$/;

/** The row a request counts towards, or null when it says nothing to count. */
export function tallyFor(params) {
  const v = params.get("v"), os = params.get("os"), arch = params.get("arch");
  if (!v && !os && !arch) return null;
  return {
    product: "bl",
    version: v && VERSION.test(v) ? v : "other",
    os: os && OS.has(os) ? os : "other",
    arch: arch && ARCH.has(arch) ? arch : "other",
    ci: params.get("ci") === "1" ? 1 : 0,
  };
}

// One row per day and kind of caller; `checks` is how many update checks came
// from it. The endpoint creates the table on first use, so a new database
// needs no setup.
export const SCHEMA = `CREATE TABLE IF NOT EXISTS update_checks (
  day     TEXT    NOT NULL,
  product TEXT    NOT NULL,
  version TEXT    NOT NULL,
  os      TEXT    NOT NULL,
  arch    TEXT    NOT NULL,
  ci      INTEGER NOT NULL,
  checks  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, product, version, os, arch, ci)
)`;

export function utcDay(date) {
  return date.toISOString().slice(0, 10);
}

export async function addCheck(db, day, t) {
  try {
    await countOne(db, day, t);
  } catch (e) {
    if (!/no such table/i.test(String(e && e.message))) throw e;
    await db.prepare(SCHEMA).run();
    await countOne(db, day, t);
  }
}

function countOne(db, day, t) {
  return db
    .prepare(
      "INSERT INTO update_checks (day, product, version, os, arch, ci, checks) VALUES (?, ?, ?, ?, ?, ?, 1) " +
        "ON CONFLICT (day, product, version, os, arch, ci) DO UPDATE SET checks = checks + 1"
    )
    .bind(day, t.product, t.version, t.os, t.arch, t.ci)
    .run();
}

/** The release the publish job recorded, or null when this deploy has none. */
export async function recordedRelease(assets, requestUrl) {
  if (!assets) return null;
  const res = await assets.fetch(new URL(RELEASE_FILE, requestUrl));
  if (!res.ok) return null;
  const r = await res.json();
  return r && typeof r.tag_name === "string" && Array.isArray(r.assets) ? r : null;
}

/** The latest release from GitHub, trimmed to what bl reads; cached for an hour. */
export async function latestRelease(fetchImpl, cache) {
  const hit = cache && (await cache.match(CACHE_KEY));
  if (hit) return hit.json();
  const res = await fetchImpl(RELEASE_API, {
    headers: { "User-Agent": "biolang.dev update check", Accept: "application/vnd.github+json" },
  });
  if (!res.ok) throw new Error("GitHub answered " + res.status);
  const r = await res.json();
  const release = {
    tag_name: r.tag_name,
    html_url: r.html_url,
    assets: (r.assets || []).map((a) => ({ name: a.name, browser_download_url: a.browser_download_url })),
  };
  if (cache) {
    await cache.put(CACHE_KEY, new Response(JSON.stringify(release), {
      headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${CACHE_SECONDS}` },
    }));
  }
  return release;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export async function onRequestGet({ request, env, waitUntil }, deps = {}) {
  const t = tallyFor(new URL(request.url).searchParams);
  if (t && env.USAGE) {
    // Counting never delays or fails the answer.
    waitUntil(addCheck(env.USAGE, utcDay(deps.now ? deps.now() : new Date()), t)
      .catch((e) => console.error("bl update check: count not saved:", e && e.message)));
  }
  try {
    const recorded = await recordedRelease(env.ASSETS, request.url).catch(() => null);
    if (recorded) return json(recorded);
    const cache = deps.cache !== undefined ? deps.cache : typeof caches !== "undefined" ? caches.default : null;
    return json(await latestRelease(deps.fetch || fetch, cache));
  } catch {
    // bl then asks GitHub itself.
    return json({ error: "release information unavailable" }, 502);
  }
}
