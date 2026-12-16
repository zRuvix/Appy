// Builds the app and the server for this computer.
import { buildPages } from "./pages.mjs";
import { root, run } from "./run.mjs";

await buildPages();
await run("cargo", [
  "build",
  "--release",
  "--manifest-path",
  `${root}server/Cargo.toml`,
]);
