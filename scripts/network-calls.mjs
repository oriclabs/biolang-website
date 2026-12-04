// The functions that make a request to a remote service, read from the page
// script so that the page and every check agree on one list.
//
// js/playground.js owns the list because it decides what a reader sees: a block
// that calls one of these gets a "CLI only" label instead of a Run button. The
// checks used to carry their own copies, and each copy had drifted.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const playground = fs.readFileSync(path.join(websiteRoot, "js", "playground.js"), "utf8");
const list = playground.match(/var BL_NETWORK_CALLS = \[([\s\S]*?)\];/);
if (!list || playground.split("var BL_NETWORK_CALLS = [").length !== 2) {
  throw new Error("js/playground.js must define BL_NETWORK_CALLS exactly once; scripts/network-calls.mjs needs updating");
}

/** Every network function name, as the page lists them. */
export const NETWORK_CALLS = [...list[1].matchAll(/"([a-z][a-z0-9_]*)"/g)].map((match) => match[1]);

/** The names joined for use inside a larger pattern: `a|b|c`. */
export const NETWORK_CALL_NAMES = NETWORK_CALLS.join("|");
