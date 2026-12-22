// The small files the examples read, which the site serves: the pages' Run
// buttons load them from there and hand them to the runtime.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const names = (folder) => {
  const at = new URL(folder, import.meta.url);
  return fs.existsSync(at) ? fs.readdirSync(at, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map((entry) => path.relative(fileURLToPath(at), path.join(entry.parentPath, entry.name)).replaceAll("\\", "/")).sort() : [];
};
export const REFERENCE_FILES = names("reference/files/");
export const DATA_FILES = names("../books/data/");
export const SERVED = new Set([...DATA_FILES, ...REFERENCE_FILES]);
