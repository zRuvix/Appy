import { readdir, rename, rm } from "node:fs/promises";
import { next, root, run } from "./run.mjs";

/** Turns `a/b.txt` inside a folder into `.a.b.txt` next to it. */
async function flatten(folder, start) {
  for (const item of await readdir(folder, { withFileTypes: true })) {
    const name = `${start}.${item.name}`;
    if (item.isDirectory()) await flatten(`${folder}/${item.name}`, name);
    else await rename(`${folder}/${item.name}`, name);
  }
}

async function fixNames(folder) {
  for (const item of await readdir(folder, { withFileTypes: true })) {
    const path = `${folder}/${item.name}`;
    if (!item.isDirectory() || item.name === "_next") continue;
    if (item.name.startsWith("__next.")) {
      await flatten(path, path);
      await rm(path, { recursive: true });
    } else await fixNames(path);
  }
}

/**
 * Builds the app's pages into `out`. On Windows, Next puts its prefetch files
 * into folders, but the browser asks for them with dots in their names.
 */
export async function buildPages() {
  await run(process.execPath, [next, "build"]);
  await fixNames(`${root}out`);
}
