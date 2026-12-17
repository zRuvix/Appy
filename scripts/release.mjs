// Publishes the version in package.json: tags it and pushes the tag. GitHub
// then builds the Docker image and creates the release, and every Appy that
// checks for updates shows it. Change the version and commit it first.
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { root } from "./run.mjs";

const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

const { version } = JSON.parse(await readFile(`${root}package.json`, "utf8"));
const tag = `v${version}`;

if (git("status", "--porcelain")) {
  console.error("Commit your changes first.");
  process.exit(1);
}
if (git("tag", "--list", tag)) {
  console.error(`${tag} exists already. Raise the version in package.json.`);
  process.exit(1);
}
git("push");
git("tag", "-a", tag, "-m", `Appy ${version}`);
git("push", "origin", tag);
console.log(`Pushed ${tag}. GitHub builds the release now:`);
console.log("https://github.com/zRuvix/Appy/actions/workflows/release.yml");
